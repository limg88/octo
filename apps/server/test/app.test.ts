import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  Company,
  SharedAsk,
  SharedDeliverables,
  TicketLedger,
  TodayView,
} from '@octo/application'
import { type AuditEvent, createAccessPolicy } from '@octo/application'
import {
  DomainError,
  type Identity,
  type Membership,
  NO_OPEN_POINTS,
  type SharedProject,
} from '@octo/domain'
import { createAccessTokenVerifier } from '@octo/infrastructure'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  type FakeEntra,
  startFakeEntra,
} from '../../../packages/infrastructure/test/support/fake-entra.ts'
import { buildApp } from '../src/app.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const MARCO = { id: 'u-marco', name: 'Marco Neri', email: 'marco@example.test' }
const PROJECTS: SharedProject[] = [
  { id: 'aurora', name: 'Aurora', codes: ['AUR-1'] },
  { id: 'boreale', name: 'Boreale', codes: [] },
]

/** The page of the day as the use case gives it: here only that the server passes it on. */
const PAGE = { day: '2026-11-21', count: 2 } as TodayView
const WEB = { authority: 'https://login.example/t/v2.0', clientId: 'octo-web', scope: API.scope }
const refused = async (): Promise<never> => {
  throw new Error('not reached')
}
const NO_INGESTION = { open: refused, upload: refused, confirm: refused, register: refused }
const NO_POINTS = {
  view: refused,
  add: refused,
  update: refused,
  keepTheirs: refused,
  history: refused,
  confirm: refused,
  close: refused,
}
const NOT_USED = {
  today: async () => PAGE,
  ingestion: NO_INGESTION,
  points: NO_POINTS,
  ask: {} as SharedAsk,
  readings: null,
  tickets: null,
  company: {} as Company,
  ledger: {} as TicketLedger,
  deliverables: {} as SharedDeliverables,
  publisher: null,
  web: null,
  webFolder: null,
}

describe('the API of the server', () => {
  let entra: FakeEntra
  let app: FastifyInstance
  let held: Record<string, Membership[]>
  let projects: SharedProject[]
  let events: AuditEvent[]
  let asked: Array<[Identity, string]>
  let webFolder: string
  let page: TodayView
  const kept = new Map<string, unknown>()

  const call = (url: string, token?: string) =>
    app.inject({ url, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}) })

  beforeAll(async () => {
    webFolder = await mkdtemp(join(tmpdir(), 'octo-web-'))
    await writeFile(join(webFolder, 'index.html'), '<!doctype html><title>Octo</title>')
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [MARCO],
      api: API,
    })
    app = buildApp({
      verify: createAccessTokenVerifier({
        config: {
          authority: entra.authority,
          tenantId: TENANT,
          audience: API.audience,
          scope: 'octo.access',
        },
        allowLoopbackAuthority: true,
      }),
      policy: createAccessPolicy({
        memberships: { of: async (identity) => held[identity.id] ?? [] },
        audit: {
          record: async (event) => {
            events.push(event)
          },
        },
        now: () => new Date('2026-11-21T10:00:00Z'),
      }),
      projects: { byIds: async (ids) => projects.filter((project) => ids.includes(project.id)) },
      today: async (person, project) => {
        asked.push([person, project.id])
        return page
      },
      ingestion: NO_INGESTION,
      points: {
        ...NO_POINTS,
        view: async () => ({ register: NO_OPEN_POINTS, versions: { 'p-1': 2 }, closing: 0 }),
      },
      ask: {} as SharedAsk,
      readings: null,
      tickets: null,
      company: {} as Company,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      publisher: null,
      web: WEB,
      webFolder,
      agentStatus: async () => ({ available: true, version: 'modello-standard', computes: true }),
      preferences: {
        read: async (personId) => kept.get(personId) ?? null,
        write: async (personId, value) => void kept.set(personId, value),
      },
    })
    await app.ready()
  })
  afterAll(async () => {
    await app.close()
    await entra.close()
    await rm(webFolder, { recursive: true, force: true })
  })
  beforeEach(() => {
    entra.fault(null)
    held = { 'u-paola': [{ projectId: 'aurora', role: 'owner' }] }
    projects = PROJECTS
    events = []
    asked = []
    page = PAGE
  })

  it('says it is up to anyone, without a token', async () => {
    const response = await call('/health')

    expect([response.statusCode, response.json()]).toEqual([200, { status: 'ok' }])
  })

  it('says to whoever is signed in whether the model of the server answers', async () => {
    const asked = await call('/api/agent', entra.accessTokenOf())

    expect([asked.statusCode, asked.json()]).toEqual([
      200,
      { available: true, version: 'modello-standard', computes: true },
    ])
    expect((await call('/api/agent')).statusCode).toBe(401)
  })

  it('keeps the preferences of each person, cleaned, for whoever is signed in', async () => {
    const put = (token: string, payload: object) =>
      app.inject({
        method: 'PUT',
        url: '/api/preferences',
        headers: { authorization: `Bearer ${token}` },
        payload,
      })

    expect((await call('/api/preferences', entra.accessTokenOf())).json()).toBeNull()
    const saved = await put(entra.accessTokenOf(), { theme: 'dark', other: 'x' })
    expect([saved.statusCode, saved.json()]).toEqual([200, { theme: 'dark' }])
    expect((await call('/api/preferences', entra.accessTokenOf())).json()).toEqual({
      theme: 'dark',
    })
    expect((await call('/api/preferences', entra.accessTokenOf(MARCO.email))).json()).toBeNull()
    expect((await call('/api/preferences')).statusCode).toBe(401)
  })

  it('lists the shared projects only to who has a role, with the role', async () => {
    const paola = await call('/api/projects', entra.accessTokenOf())
    const marco = await call('/api/projects', entra.accessTokenOf(MARCO.email))

    expect([paola.statusCode, paola.json()]).toEqual([
      200,
      [{ id: 'aurora', name: 'Aurora', codes: ['AUR-1'], role: 'owner' }],
    ])
    expect([marco.statusCode, marco.json()]).toEqual([200, []])
  })

  it('refuses who sends no token, or something that is not one', async () => {
    const none = await call('/api/projects')
    const notOne = await app.inject({ url: '/api/projects', headers: { authorization: 'Basic x' } })
    const garbage = await call('/api/projects', 'non.un.token')

    expect([none.statusCode, none.json()]).toEqual([401, { error: 'not_signed_in' }])
    expect(notOne.statusCode).toBe(401)
    expect([garbage.statusCode, garbage.json()]).toEqual([401, { error: 'sign_in_failed' }])
  })

  it('refuses a person of another organization, whatever role their address would have', async () => {
    entra.fault('access_tenant')

    const response = await call('/api/projects', entra.accessTokenOf())

    expect([response.statusCode, response.json()]).toEqual([403, { error: 'sign_in_refused' }])
    expect(events).toEqual([])
  })

  it.each([
    'access_signature',
    'access_audience',
    'access_issuer',
    'access_expired',
    'access_scope',
  ] as const)('refuses a token wrong by %s', async (fault) => {
    entra.fault(fault)

    const response = await call('/api/projects', entra.accessTokenOf())

    expect([response.statusCode, response.json()]).toEqual([401, { error: 'sign_in_failed' }])
  })

  it('opens a project by its address only to who has a role on it', async () => {
    const paola = await call('/api/projects/aurora', entra.accessTokenOf())
    const marco = await call('/api/projects/aurora', entra.accessTokenOf(MARCO.email))
    const other = await call('/api/projects/boreale', entra.accessTokenOf())

    expect([paola.statusCode, paola.json().role]).toEqual([200, 'owner'])
    expect([marco.statusCode, marco.json()]).toEqual([403, { error: 'access_denied' }])
    expect([other.statusCode, other.json()]).toEqual([403, { error: 'access_denied' }])
  })

  it('stops showing a project the moment the role is taken back', async () => {
    const token = entra.accessTokenOf()
    expect((await call('/api/projects/aurora', token)).statusCode).toBe(200)

    held = {}

    expect((await call('/api/projects/aurora', token)).statusCode).toBe(403)
    expect((await call('/api/projects', token)).json()).toEqual([])
  })

  it('tells a project granted and gone as one the person has no role on', async () => {
    projects = []

    const response = await call('/api/projects/aurora', entra.accessTokenOf())

    expect([response.statusCode, response.json()]).toEqual([403, { error: 'access_denied' }])
  })

  it('writes in the audit log who asked what and how it ended', async () => {
    await call('/api/projects', entra.accessTokenOf())
    await call('/api/projects/aurora', entra.accessTokenOf(MARCO.email))

    expect(
      events.map(({ personId, action, projectId, outcome }) => [
        personId,
        action,
        projectId,
        outcome,
      ]),
    ).toEqual([
      ['u-paola', 'project.see', null, 'allowed'],
      ['u-marco', 'project.see', 'aurora', 'denied'],
    ])
  })

  it('says who is signed in to whoever sent a token of the organization, role or not', async () => {
    const response = await call('/api/session', entra.accessTokenOf(MARCO.email))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      configured: true,
      identity: { id: 'u-marco', name: 'Marco Neri' },
    })
    expect((await call('/api/session')).statusCode).toBe(401)
    expect(events).toEqual([])
  })

  it('gives the page of the day of a project to who works on it, composed for that person', async () => {
    const response = await call('/api/projects/aurora/today', entra.accessTokenOf())

    expect([response.statusCode, response.json()]).toEqual([
      200,
      { ...PAGE, pointVersions: { 'p-1': 2 } },
    ])
    expect(asked.map(([person, projectId]) => [person.id, projectId])).toEqual([
      ['u-paola', 'aurora'],
    ])
  })

  it('gives all the projects a person works on in one overview, none archived or only seen', async () => {
    held = {
      'u-paola': [
        { projectId: 'aurora', role: 'owner' },
        { projectId: 'boreale', role: 'bu_manager' },
        { projectId: 'cirro', role: 'delegate' },
      ],
    }
    projects = [...PROJECTS, { id: 'cirro', name: 'Cirro', codes: [], archived: true }]
    page = { items: [], now: [], evaluation: { at: '2026-11-21T09:00:00.000Z' } } as never

    const response = await call('/api/today/overview', entra.accessTokenOf())

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject([
      {
        project: { id: 'aurora', name: 'Aurora', folder: '', shared: true, role: 'owner' },
        first: [],
        evaluatedAt: '2026-11-21T09:00:00.000Z',
        failed: false,
      },
    ])
    expect(response.json()).toHaveLength(1)
    expect((await call('/api/today/overview', entra.accessTokenOf(MARCO.email))).json()).toEqual([])
  })

  it('does not give the page of the day to who only sees the project, or has no role', async () => {
    held = { 'u-paola': [{ projectId: 'aurora', role: 'bu_manager' }] }

    const manager = await call('/api/projects/aurora/today', entra.accessTokenOf())
    const nobody = await call('/api/projects/aurora/today', entra.accessTokenOf(MARCO.email))

    expect([manager.statusCode, nobody.statusCode]).toEqual([403, 403])
    expect(asked).toEqual([])
    expect((await call('/api/projects', entra.accessTokenOf())).json()).toHaveLength(1)
  })

  it('tells anyone how a browser signs in, and serves the web app', async () => {
    const config = await call('/web-config')
    const page = await call('/')

    expect(config.json()).toEqual(WEB)
    expect([page.statusCode, page.body]).toEqual([200, '<!doctype html><title>Octo</title>'])
    // The page comes with what it may load and run: the scripts of the site and no other.
    const policy = String(page.headers['content-security-policy'])
    expect(policy).toContain("script-src 'self';")
    expect(policy).toContain("connect-src 'self' https://login.example;")
    // What is not a page carries none: an answer of the API is data.
    expect(config.headers['content-security-policy']).toBeUndefined()
  })

  it('never lets a browser keep the page, so that its policy is always the one of today', async () => {
    for (const address of ['/', '/progetti/aurora/oggi']) {
      const first = await call(address)
      const again = await app.inject({
        method: 'GET',
        url: address,
        headers: {
          'if-none-match': String(first.headers.etag ?? '*'),
          'if-modified-since': new Date().toUTCString(),
        },
      })
      expect(first.headers['cache-control']).toBe('no-store')
      expect([first.headers.etag, first.headers['last-modified']]).toEqual([undefined, undefined])
      expect(again.statusCode).toBe(200)
      expect(again.headers['content-security-policy']).toContain("script-src 'self';")
    }
  })

  it('answers an address of no operation without asking who calls', async () => {
    const response = await call('/api/nulla')

    expect(response.statusCode).toBe(404)
  })

  it('serves the web app at the address of a place of it, so that a reload and a link open it', async () => {
    const place = await call('/progetti/aurora/chiedi/c-1')
    const missing = await call('/assets/non-esiste.js')
    const written = await app.inject({ method: 'POST', url: '/progetti/aurora/chiedi' })

    expect([place.statusCode, place.body]).toEqual([200, '<!doctype html><title>Octo</title>'])
    expect(place.headers['content-security-policy']).toContain("script-src 'self';")
    expect(place.headers['content-type']).toContain('text/html')
    expect(missing.statusCode).toBe(404)
    expect(written.statusCode).toBe(404)
  })

  it('gives who comes back from linking a service the way back to the web app', async () => {
    const back = await call('/links/brainy/callback?state=nessuno&code=c')

    expect(back.statusCode).toBe(400)
    expect(back.body).toContain('<a href="/">Torna a Octo</a>')
    expect(back.headers['content-security-policy']).toContain("script-src 'self';")
  })

  it('does not start with an operation that names no action', () => {
    const open = buildApp({
      verify: async () => {
        throw new Error('not reached')
      },
      policy: { allowed: async () => [], require: async () => 'owner' },
      projects: { byIds: async () => [] },
      ...NOT_USED,
    })

    expect(() => open.get('/api/aperta', async () => 'tutti')).toThrow(/names no action/)
  })

  it('tells nothing of a web app it does not have', async () => {
    const bare = buildApp({
      verify: async () => {
        throw new Error('not reached')
      },
      policy: { allowed: async () => [], require: async () => 'owner' },
      projects: { byIds: async () => [] },
      ...NOT_USED,
    })

    expect((await bare.inject({ url: '/web-config' })).json()).toEqual({})
    expect((await bare.inject({ url: '/' })).statusCode).toBe(404)
  })

  it('writes in its log why it refused a sign-in, and never the token', async () => {
    const lines: string[] = []
    const refusing = buildApp({
      verify: async () => {
        throw new DomainError('sign_in_failed', 'token issuer')
      },
      policy: { allowed: async () => [], require: async () => 'owner' },
      projects: { byIds: async () => [] },
      logger: { write: (line: string) => void lines.push(line) },
      ...NOT_USED,
    })

    const response = await refusing.inject({
      url: '/api/session',
      headers: { authorization: 'Bearer token-segreto' },
    })

    expect(response.statusCode).toBe(401)
    const refusal = lines
      .map((line) => JSON.parse(line))
      .find((line) => line.msg === 'sign-in refused')
    expect(refusal?.reason).toBe('sign_in_failed: token issuer')
    expect(lines.join('')).not.toContain('token-segreto')
  })

  it('says an unexpected failure without telling what it was', async () => {
    const broken = buildApp({
      verify: async () => {
        throw new Error('la base dati non risponde: postgres://utente:segreto@db')
      },
      policy: { allowed: async () => [], require: async () => 'owner' },
      projects: { byIds: async () => [] },
      ...NOT_USED,
    })

    const response = await broken.inject({
      url: '/api/projects',
      headers: { authorization: 'Bearer x' },
    })

    expect([response.statusCode, response.json()]).toEqual([500, { error: 'internal' }])
  })
})
