import { type AuditEvent, createAccessPolicy } from '@octo/application'
import type { Membership, SharedProject } from '@octo/domain'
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

describe('the API of the server', () => {
  let entra: FakeEntra
  let app: FastifyInstance
  let held: Record<string, Membership[]>
  let projects: SharedProject[]
  let events: AuditEvent[]

  const call = (url: string, token?: string) =>
    app.inject({ url, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}) })

  beforeAll(async () => {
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
    })
    await app.ready()
  })
  afterAll(async () => {
    await app.close()
    await entra.close()
  })
  beforeEach(() => {
    entra.fault(null)
    held = { 'u-paola': [{ projectId: 'aurora', role: 'owner' }] }
    projects = PROJECTS
    events = []
  })

  it('says it is up to anyone, without a token', async () => {
    const response = await call('/health')

    expect([response.statusCode, response.json()]).toEqual([200, { status: 'ok' }])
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

  it('answers an address of no operation without asking who calls', async () => {
    const response = await call('/api/nulla')

    expect(response.statusCode).toBe(404)
  })

  it('does not start with an operation that names no action', () => {
    const open = buildApp({
      verify: async () => {
        throw new Error('not reached')
      },
      policy: { allowed: async () => [], require: async () => 'owner' },
      projects: { byIds: async () => [] },
    })

    expect(() => open.get('/api/aperta', async () => 'tutti')).toThrow(/names no action/)
  })

  it('says an unexpected failure without telling what it was', async () => {
    const broken = buildApp({
      verify: async () => {
        throw new Error('la base dati non risponde: postgres://utente:segreto@db')
      },
      policy: { allowed: async () => [], require: async () => 'owner' },
      projects: { byIds: async () => [] },
    })

    const response = await broken.inject({
      url: '/api/projects',
      headers: { authorization: 'Bearer x' },
    })

    expect([response.statusCode, response.json()]).toEqual([500, { error: 'internal' }])
  })
})
