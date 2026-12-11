import { randomBytes } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type Company,
  createAccessPolicy,
  createRequestedReadings,
  type Ingestion,
  type LinkedSourcesView,
  type RequestedReadings,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type TicketLedger,
} from '@octo/application'
import { type Identity, MEETINGS_FOLDER, NO_OPEN_POINTS, type SharedProject } from '@octo/domain'
import { createAccessTokenVerifier, createEnvelopeCipher } from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAuditLog,
  createPgMemberships,
  createPgModelRequests,
  createPgSharedProjects,
} from '@octo/persistence'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type FakeBrainy,
  startFakeBrainy,
} from '../../../packages/connectors/test/support/fake-brainy.ts'
import {
  type FakeEntra,
  startFakeEntra,
} from '../../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import type { SharedAdvice } from '../src/advice.ts'
import { buildApp } from '../src/app.ts'
import { linkReturnPath, serverReadingsOf } from '../src/readings.ts'
import { readingsReader } from '../src/requested.ts'
import { createSectionsOnServer, projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
/** Where the fake Brainy is told to send a person back: nothing listens there. */
const PUBLIC = 'http://127.0.0.1:1'

describe('Brainy for a shared project, through the server', () => {
  let entra: FakeEntra
  let brainy: FakeBrainy
  let database: TestDatabase
  let app: FastifyInstance
  let withoutKey: FastifyInstance
  let dataFolder: string
  let origin: string

  const call = async (person: { email: string }, method: string, path: string, body?: object) => {
    const response = await fetch(`${origin}/api/projects/aurora/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${entra.accessTokenOf(person.email)}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return {
      status: response.status,
      // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the test expects it.
      body: (await response.json()) as any,
      /** What a browser would keep and send back: the name and the value of the cookie given. */
      cookie: (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '',
    }
  }
  const brainyOf = (view: LinkedSourcesView) =>
    view.services.find(({ service }) => service === 'brainy')
  const links = () => database.db.selectFrom('service_link').selectAll().execute()

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-collegati-'))
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [LUCIA],
      api: API,
    })
    brainy = await startFakeBrainy()
    brainy.groups.add('Aurora')
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'aurora',
      name: 'Aurora',
      codes: [],
      owners: [PAOLA.email],
    })
    const sources = serverReadingsOf(
      database.db,
      dataFolder,
      createEnvelopeCipher(randomBytes(32)),
      {},
      { brainy: brainy.url, publicUrl: PUBLIC },
    )
    const sections = createSectionsOnServer(
      dataFolder,
      () => new Date(),
      async () => NO_OPEN_POINTS,
    )
    const base = {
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
        memberships: createPgMemberships(database.db),
        audit: createPgAuditLog(database.db),
        now: () => new Date(),
      }),
      projects: createPgSharedProjects(database.db),
      today: (person: Identity, project: SharedProject) => sections(person, project).today(),
      points: {} as SharedPoints,
      ingestion: {} as Ingestion,
      ask: {} as SharedAsk,
      sections,
      company: {} as Company,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      advice: {} as SharedAdvice,
      publisher: null,
      web: null,
      webFolder: null,
    }
    // The worker, in this process: what is put in line is read as soon as it can be.
    const reader = readingsReader(sources, createPgSharedProjects(database.db))
    const requested: RequestedReadings = createRequestedReadings({
      requests: createPgModelRequests(database.db, 'readings'),
      queue: { send: async (job) => void setImmediate(() => void requested.run(job, reader)) },
      clock: { now: () => new Date() },
      ids: { next: () => randomBytes(8).toString('hex') },
    })
    app = buildApp({ ...base, ...sources, requested })
    withoutKey = buildApp({ ...base, readings: null, tickets: null, linked: null })
    await app.listen({ host: '127.0.0.1', port: 0 })
    origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await app.close()
    await withoutKey.close()
    await database.drop()
    await brainy.close()
    await entra.close()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('links nothing on a server with no main key', async () => {
    const response = await withoutKey.inject({
      method: 'GET',
      url: '/api/projects/aurora/linked',
      headers: { authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}` },
    })
    expect(response.json()).toEqual({ error: 'secret_store_unavailable' })
  })

  it('says Galley cannot be linked where the server has no address for it', async () => {
    const { body } = await call(PAOLA, 'GET', 'linked')
    expect(body.services).toMatchObject([
      { service: 'brainy', available: true, mine: false },
      { service: 'galley', available: false },
    ])
    expect((await call(PAOLA, 'POST', 'linked/galley/link')).body).toEqual({
      error: 'source_not_configured',
    })
  })

  it('signs a person in from the browser and keeps the tokens sealed', async () => {
    const started = await call(PAOLA, 'POST', 'linked/brainy/link')
    expect(new URL(started.body.url).searchParams.get('redirect_uri')).toBe(
      `${PUBLIC}${linkReturnPath('brainy')}`,
    )
    const sent = await brainy.approve(started.body.url)

    const back$ = (state: string, cookie: string | null) =>
      fetch(`${origin}/links/brainy/callback?code=${sent.code}&state=${state}`, {
        headers: cookie === null ? {} : { cookie },
      })
    // The cookie keeps, with the state, the project the sign-in started from.
    expect(decodeURIComponent(started.cookie ?? '')).toMatch(/^octo-link-brainy=.+\|aurora/)

    // A return with a state nobody was given is refused, and links nobody.
    expect((await back$('altro', started.cookie)).status).toBe(400)
    // The right state in a browser that did not start the sign-in: somebody was handed the
    // address by who started it. Their sign-in is not linked to the other person.
    expect((await back$(sent.state, null)).status).toBe(400)
    expect((await back$(sent.state, 'octo-link-brainy=un-altro-stato')).status).toBe(400)
    expect((await links()).map((row) => row.linked)).toEqual([false])

    // The browser that started it comes back with no token of Octo: the state says whose
    // sign-in it is, the cookie that it is the same browser.
    const back = await back$(sent.state, started.cookie)
    expect(back.status).toBe(200)
    const page = await back.text()
    expect(page).toContain('Collegamento riuscito')
    // This server serves no web app: there is nowhere of its own to lead back to.
    expect(page).not.toContain('href')

    const [row] = await links()
    expect(row).toMatchObject({ service: 'brainy', person_id: PAOLA.id, linked: true })
    expect(row?.pending_state).toBeNull()
    expect(row?.sealed).not.toMatch(/access_token|refresh_token/)
    const { body } = await call(PAOLA, 'GET', 'linked')
    expect(brainyOf(body)).toMatchObject({ mine: true, holders: ['Paola Verdi'] })
    expect(JSON.stringify(body)).not.toMatch(/token/i)
  })

  it('sets a project up from lists, sorts its meetings and reads them into the register', async () => {
    const workspaces = await call(PAOLA, 'GET', 'linked/choices?kind=workspaces')
    expect(workspaces.body).toEqual([{ id: brainy.workspaceId, name: 'Octo' }])
    const typed = await call(PAOLA, 'GET', 'linked/choices?kind=spaces&workspaceId=non-un-id')
    expect(typed).toMatchObject({ status: 400, body: { error: 'source_config_invalid' } })

    const made = await call(PAOLA, 'POST', 'linked/brainy/space', {
      workspaceId: brainy.workspaceId,
      title: 'Aurora',
      group: 'Aurora',
      archiveCollectionId: brainy.archiveId,
      project: 'Aurora',
      since: null,
    })
    expect(made.status).toBe(200)
    const space: string = made.body.brainy.collectionId
    const kickoff = brainy.addMeeting(brainy.archiveId, {
      title: 'Kickoff Aurora',
      day: '2026-11-10',
      project: 'Aurora',
    })
    brainy.addMeeting(brainy.archiveId, {
      title: 'Colloquio',
      day: '2026-11-11',
      project: 'Colloqui',
    })

    const dry = await call(PAOLA, 'POST', 'linked/brainy/sort', { dryRun: true })
    expect(dry.body).toMatchObject({ archiveSeen: true, moved: 0, rows: [{ id: kickoff }] })
    expect(brainy.rowsOf(space)).toEqual([])

    // Asked from the page, the reading is put in line and made by the worker, as the others.
    const asked = await call(PAOLA, 'POST', 'linked/read')
    expect(asked.status).toBe(202)
    for (;;) {
      const state = await call(PAOLA, 'GET', `readings/${asked.body.reading}`)
      if (state.body.status === 'done') {
        expect(state.body).toMatchObject({ error: null, by: PAOLA.name })
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const read = await call(PAOLA, 'GET', 'linked')
    expect(brainyOf(read.body)?.last).toMatchObject({ outcome: 'read', by: { id: PAOLA.id } })
    expect(brainy.rowsOf(space)).toEqual([kickoff])
    const folder = join(projectFolderOf(dataFolder, 'aurora'), MEETINGS_FOLDER)
    const held = (await readdir(folder)).filter((name) => !name.startsWith('_'))
    expect(held).toHaveLength(1)
    expect(held[0]).toMatch(/^2026-11-10_kickoff-aurora_/)
    const register = await createPgAcquisitions(database.db).register('aurora')
    expect(register.map((evidence) => evidence.path)).toContain(
      `${MEETINGS_FOLDER}/${held[0]}/report.md`,
    )
  })

  it('is not open to who has no role in the project, and forgets a link when asked', async () => {
    expect((await call(LUCIA, 'GET', 'linked')).status).toBe(403)

    const { body } = await call(PAOLA, 'DELETE', 'linked/brainy/link')
    expect(brainyOf(body)).toMatchObject({ mine: false, holders: [] })
    expect(await links()).toEqual([])
  })
})
