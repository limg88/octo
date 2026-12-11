import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type Company,
  createAccessPolicy,
  createRequestedReadings,
  type Ingestion,
  type RequestedReadings,
  type ServerFeedView,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type TicketLedger,
} from '@octo/application'
import type { JiraFeedConfig } from '@octo/domain'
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
  type FakeJira,
  jiraIssue,
  startFakeJira,
} from '../../../packages/connectors/test/support/fake-jira.ts'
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
import { serverReadingsOf } from '../src/readings.ts'
import { readingsReader } from '../src/requested.ts'
import { projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
const TOKEN = 'token-di-jira-di-prova'
const BOREALE = { id: '10000', key: 'BOR', name: 'Boreale' }
const FOLDER = '_octo/fonti/Jira'
const SETTINGS_FILE = '_octo/.impostazioni/sources.json'
const JIRA: JiraFeedConfig = {
  since: '2026-01-01',
  targetFolder: FOLDER,
  site: 'demo',
  email: PAOLA.email,
  projects: [BOREALE.key],
}

describe('what a feed of the server reads, set from the web on a project with no settings', () => {
  let entra: FakeEntra
  let jira: FakeJira
  let database: TestDatabase
  let app: FastifyInstance
  let dataFolder: string
  let origin: string

  let requested: RequestedReadings
  const worker = {
    off: false,
    held: [] as Array<{ projectId: string; questionId: string }>,
    start: async (): Promise<void> => undefined,
  }
  const ACCEPTED = 202
  // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the test expects it.
  type Answer = { status: number; body: any }
  const call = async (
    person: { email: string },
    method: string,
    path: string,
    body?: object,
  ): Promise<Answer> => {
    const response = await fetch(`${origin}/api/projects/boreale/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${entra.accessTokenOf(person.email)}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the test expects it.
    const answer = { status: response.status, body: (await response.json()) as any }
    return answer.status === ACCEPTED ? outcomeOf(person, answer.body.reading) : answer
  }
  /** A reading is put in line: the test follows it to its outcome, as the page does. */
  const outcomeOf = async (person: { email: string }, reading: string): Promise<Answer> => {
    for (;;) {
      const state = (await call(person, 'GET', `readings/${reading}`)).body
      if (state.status === 'done') {
        return state.error === null
          ? { status: 200, body: state.result }
          : { status: 400, body: { error: state.error } }
      }
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
  }
  /** What the server answers at once to who asks a reading, before any worker took it. */
  const asked = async (person: { email: string }, path: string) => {
    const response = await fetch(`${origin}/api/projects/boreale/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${entra.accessTokenOf(person.email)}` },
    })
    return { status: response.status, body: (await response.json()) as { reading: string } }
  }
  const jiraOf = (views: ServerFeedView[]) => views.find((view) => view.feed === 'jira')
  const settingsFile = (): Promise<string> =>
    readFile(join(projectFolderOf(dataFolder, 'boreale'), SETTINGS_FILE), 'utf8')

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-fonti-'))
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [LUCIA],
      api: API,
    })
    jira = await startFakeJira({
      email: PAOLA.email,
      token: TOKEN,
      projects: [BOREALE],
      issues: [
        jiraIssue(1, 'BOR-1', BOREALE, {
          updated: '2026-11-20T10:00:00.000+0000',
          summary: 'Migrazione del magazzino',
        }),
        jiraIssue(2, 'BOR-2', BOREALE, {
          updated: '2026-11-20T11:00:00.000+0000',
          summary: 'Collaudo degli ordini',
        }),
      ],
    })
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'boreale',
      name: 'Boreale',
      codes: [],
      owners: [PAOLA.email, LUCIA.email],
    })
    const sources = serverReadingsOf(
      database.db,
      dataFolder,
      createEnvelopeCipher(randomBytes(32)),
      { jira: jira.server.origin },
    )
    // The worker, in this process: what is put in line is read as soon as it can be, unless held.
    const reader = readingsReader(sources, createPgSharedProjects(database.db))
    requested = createRequestedReadings({
      requests: createPgModelRequests(database.db, 'readings'),
      queue: {
        send: async (job) => {
          if (worker.off) worker.held.push(job)
          else setImmediate(() => void requested.run(job, reader))
        },
      },
      clock: { now: () => new Date() },
      ids: { next: () => randomBytes(8).toString('hex') },
    })
    worker.start = async () => {
      worker.off = false
      for (const job of worker.held.splice(0)) await requested.run(job, reader)
    }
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
        memberships: createPgMemberships(database.db),
        audit: createPgAuditLog(database.db),
        now: () => new Date(),
      }),
      projects: createPgSharedProjects(database.db),
      today: async () => {
        throw new Error('not asked here')
      },
      points: {} as SharedPoints,
      ingestion: {} as Ingestion,
      ask: {} as SharedAsk,
      company: {} as Company,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      advice: {} as SharedAdvice,
      publisher: null,
      web: null,
      webFolder: null,
      ...sources,
      requested,
    })
    await app.listen({ host: '127.0.0.1', port: 0 })
    origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await app.close()
    await database.drop()
    await jira.server.close()
    await entra.close()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('says that a feed nobody set is not configured, and proposes where its texts go', async () => {
    const feeds = await call(PAOLA, 'GET', 'feeds')
    expect(jiraOf(feeds.body)).toEqual({
      feed: 'jira',
      configured: false,
      mine: false,
      holders: [],
      last: null,
    })

    const feed = await call(PAOLA, 'GET', 'feeds/jira')

    expect(feed.status).toBe(200)
    expect(feed.body).toMatchObject({
      feed: 'jira',
      config: null,
      hasSecret: false,
      suggestedFolder: FOLDER,
      suggestedOwner: PAOLA.email,
    })
  })

  it('lists what the credential typed sees in the system, and keeps nothing', async () => {
    const found = await call(PAOLA, 'POST', 'feeds/jira/choices', { config: JIRA, secret: TOKEN })

    expect(found.status).toBe(200)
    expect(found.body.projects).toEqual([expect.objectContaining({ value: BOREALE.key })])
    expect(await database.db.selectFrom('source_credential').selectAll().execute()).toEqual([])
    expect(jiraOf((await call(PAOLA, 'GET', 'feeds')).body)?.configured).toBe(false)
  })

  it('saves nothing the system refuses, nor what is not a configuration', async () => {
    const refused = await call(PAOLA, 'PUT', 'feeds/jira', { config: JIRA, secret: 'sbagliato' })
    expect(refused).toEqual({ status: 400, body: { error: 'feed_credential_refused' } })

    const noSecret = await call(PAOLA, 'PUT', 'feeds/jira', { config: JIRA, secret: null })
    expect(noSecret).toEqual({ status: 400, body: { error: 'secret_missing' } })

    const notOne = await call(PAOLA, 'PUT', 'feeds/jira', { config: { site: 7 }, secret: TOKEN })
    expect(notOne).toEqual({ status: 400, body: { error: 'source_config_invalid' } })

    const notRead = await call(PAOLA, 'PUT', 'feeds/dwsi', { config: JIRA, secret: TOKEN })
    expect(notRead).toEqual({ status: 400, body: { error: 'source_not_configured' } })

    expect(jiraOf((await call(PAOLA, 'GET', 'feeds')).body)?.configured).toBe(false)
  })

  it('saves what the feed reads in the folder of the server, with the credential of who set it', async () => {
    const saved = await call(PAOLA, 'PUT', 'feeds/jira', { config: JIRA, secret: `  ${TOKEN} ` })

    expect(saved.status).toBe(200)
    expect(saved.body).toMatchObject({ feed: 'jira', hasSecret: true, config: JIRA })
    expect(JSON.stringify(saved.body)).not.toContain(TOKEN)
    expect(JSON.parse(await settingsFile()).jira).toMatchObject({
      site: 'demo',
      projects: [BOREALE.key],
    })
    expect(await settingsFile()).not.toContain(TOKEN)
    expect(jiraOf((await call(PAOLA, 'GET', 'feeds')).body)).toMatchObject({
      configured: true,
      mine: true,
      holders: ['Paola Verdi'],
    })
  })

  it('shows the feed to another person with her own account and without a credential', async () => {
    const hers = await call(LUCIA, 'GET', 'feeds/jira')

    expect(hers.body).toMatchObject({
      hasSecret: false,
      config: { site: 'demo', email: LUCIA.email, projects: [BOREALE.key] },
    })
  })

  it('keeps the account a person enters the system with, when it is not her address', async () => {
    const saved = await call(LUCIA, 'PUT', 'feeds/jira', { config: JIRA, secret: TOKEN })

    expect(saved.body).toMatchObject({ hasSecret: true, config: { email: PAOLA.email } })
    expect((await call(LUCIA, 'GET', 'feeds/jira')).body.config.email).toBe(PAOLA.email)
    // The account of one person is not written over that of the other.
    expect((await call(PAOLA, 'GET', 'feeds/jira')).body.config.email).toBe(PAOLA.email)
  })

  it('forgets the credentials of the others when what the feed reads changes', async () => {
    const holders = async () => jiraOf((await call(PAOLA, 'GET', 'feeds')).body)?.holders
    // The same perimeter saved again leaves everybody's credential where it is.
    await call(PAOLA, 'PUT', 'feeds/jira', { config: JIRA, secret: null })
    expect(await holders()).toEqual(['Paola Verdi', 'Lucia Bruno'])

    // A new perimeter is read only as who named it: nobody reads for them what only others see.
    const wider = { ...JIRA, since: '2026-02-01' }
    const saved = await call(PAOLA, 'PUT', 'feeds/jira', { config: wider, secret: null })

    expect(saved.body).toMatchObject({ hasSecret: true, config: { since: '2026-02-01' } })
    expect(await holders()).toEqual(['Paola Verdi'])
    expect((await call(LUCIA, 'GET', 'feeds/jira')).body.hasSecret).toBe(false)
  })

  it('reads the feed now, into the project and into the register of the evidence', async () => {
    const run = await call(PAOLA, 'POST', 'feeds/jira/readings')

    expect(run.status).toBe(200)
    expect(run.body).toMatchObject({ error: null })
    expect(run.body.written).toBeGreaterThanOrEqual(2)
    const register = await createPgAcquisitions(database.db).register('boreale')
    expect(register.filter((evidence) => evidence.path.includes('bor-'))).toHaveLength(2)
    expect(jiraOf((await call(PAOLA, 'GET', 'feeds')).body)?.last).toMatchObject({
      outcome: 'read',
      by: { name: 'Paola Verdi' },
    })
    expect((await call(PAOLA, 'GET', 'feeds/jira')).body.state.lastRun).toMatchObject({
      error: null,
    })
    // Where the server is with each source is kept in the database, not in its data folder.
    const states = await database.db
      .selectFrom('kept_document')
      .select(['owner', 'area'])
      .where('project_id', '=', 'boreale')
      .execute()
    expect(states).toContainEqual({ owner: '', area: 'sources.states' })
  })

  it('says what of the project is set up, and reads all of it when asked', async () => {
    const status = await call(LUCIA, 'GET', 'feeding')
    expect(status.body).toEqual({ mail: false, meetings: false, feeds: ['jira'] })

    const steps = await call(LUCIA, 'POST', 'feeding')

    expect(steps.status).toBe(200)
    expect(steps.body).toEqual([
      { source: 'jira', run: expect.objectContaining({ error: null, written: 0 }), error: null },
    ])
  })

  it('takes the picture of the tracker and its hours when asked, with one’s own credential', async () => {
    const picture = await call(PAOLA, 'POST', 'dashboard/readings')
    expect(picture.status).toBe(200)
    expect(picture.body).toMatchObject({ tracker: 'jira', items: 2 })
    const kept = join(projectFolderOf(dataFolder, 'boreale'), '_octo/cruscotto/jira.json')
    expect(JSON.parse(await readFile(kept, 'utf8'))).toHaveProperty('exported_at')
    // With no reading running, nobody is said to be reading.
    expect((await call(PAOLA, 'GET', 'dashboard/readings')).body).toEqual({ reading: null })
    // A page that asks by itself finds the reading just made: the tracker is not read again.
    expect((await call(PAOLA, 'POST', 'dashboard/refresh')).body).toBeNull()
    const period = { from: '2026-11-01', to: '2026-11-30' }
    expect((await call(PAOLA, 'POST', 'hours/readings', period)).status).toBe(200)

    const hours = await call(PAOLA, 'POST', 'hours/readings', {
      from: '2026-11-01',
      to: '2026-11-30',
    })
    expect(hours.status).toBe(200)
    expect(hours.body).toMatchObject({ months: ['2026-11'], folder: '_octo/ore/jira' })
    expect(await call(PAOLA, 'POST', 'hours/readings', { from: 'ieri', to: 'oggi' })).toEqual({
      status: 400,
      body: { error: 'hours_period_invalid' },
    })

    // Who gave no credential reads nothing as somebody else: she is told hers is missing.
    expect(await call(LUCIA, 'POST', 'dashboard/readings')).toEqual({
      status: 400,
      body: { error: 'secret_missing' },
    })
    expect((await call(LUCIA, 'POST', 'dashboard/refresh')).body).toBeNull()
  })

  it('puts a reading in line and answers at once: it waits for a worker, and is one for everyone', async () => {
    worker.off = true
    const first = await asked(PAOLA, 'dashboard/readings')
    expect(first.status).toBe(202)
    // With no worker taking it, it stays in line: nobody reads inside the request.
    expect((await call(PAOLA, 'GET', `readings/${first.body.reading}`)).body).toEqual({
      status: 'queued',
      result: null,
      error: null,
      by: 'Paola Verdi',
    })
    // Who asks the same meanwhile is given that reading, and told whose it is.
    expect((await asked(LUCIA, 'dashboard/readings')).body).toEqual(first.body)
    expect((await call(LUCIA, 'GET', 'dashboard/readings')).body).toEqual({
      reading: { by: 'Paola Verdi' },
    })
    // What closes the requests to the model no worker took leaves a reading in line alone.
    const later = new Date(Date.now() + 60_000)
    expect(await createPgModelRequests(database.db).forget(later, 'agent_failed')).toEqual([])
    expect((await call(PAOLA, 'GET', `readings/${first.body.reading}`)).body.status).toBe('queued')
    expect(await createPgModelRequests(database.db).interrupted()).toEqual([])
    // A reading of another project's is nobody's to see from here.
    expect((await call(PAOLA, 'GET', 'readings/non-esiste')).status).toBe(404)

    await worker.start()

    expect((await call(LUCIA, 'GET', `readings/${first.body.reading}`)).body).toMatchObject({
      status: 'done',
      result: { tracker: 'jira', items: 2 },
      error: null,
    })
    expect((await call(PAOLA, 'GET', 'dashboard/readings')).body).toEqual({ reading: null })
  })

  it('reads nothing of a feed nobody set, and says so', async () => {
    const run = await call(PAOLA, 'POST', 'feeds/confluence/readings')

    expect(run).toEqual({ status: 400, body: { error: 'source_not_configured' } })
  })

  it('unlinks the feed for the project, and then offers no reading', async () => {
    const off = await call(PAOLA, 'PUT', 'feeds/jira', { config: null, secret: null })

    expect(off.body).toMatchObject({ config: null, hasSecret: false })
    expect(jiraOf((await call(PAOLA, 'GET', 'feeds')).body)).toMatchObject({
      configured: false,
      mine: false,
      holders: [],
    })
    expect(await call(PAOLA, 'POST', 'feeds/jira/readings')).toEqual({
      status: 400,
      body: { error: 'source_not_configured' },
    })
  })

  describe('the people and the glossary of the project, kept by the server', () => {
    const TEAM = {
      people: [{ name: 'Marta Neri', role: 'Analista', side: 'client' }],
      periods: [{ name: 'Sprint 1', from: '2026-11-02', to: '2026-11-13' }],
    }
    const GLOSSARY = { entries: [{ heard: 'boreal', right: 'Boreale' }], proposed: [] }

    it('starts with nobody and no word, and refuses what is not a team or a glossary', async () => {
      expect((await call(PAOLA, 'GET', 'team')).body).toEqual({ people: [], periods: [] })
      expect((await call(PAOLA, 'GET', 'glossary')).body).toEqual({ entries: [], proposed: [] })
      expect(await call(PAOLA, 'PUT', 'team', { people: 'tutti' })).toEqual({
        status: 400,
        body: { error: 'team_invalid' },
      })
      expect(await call(PAOLA, 'PUT', 'glossary', { entries: [7] })).toEqual({
        status: 400,
        body: { error: 'glossary_invalid' },
      })
    })

    it('keeps the people for everyone who works on the project, as a text that can be cited', async () => {
      const saved = await call(PAOLA, 'PUT', 'team', TEAM)

      expect(saved.status).toBe(200)
      expect(saved.body.people).toEqual([expect.objectContaining({ name: 'Marta Neri' })])
      expect((await call(LUCIA, 'GET', 'team')).body.periods).toEqual(TEAM.periods)
      const written = await readFile(
        join(projectFolderOf(dataFolder, 'boreale'), '_octo/progetto/persone-e-calendario.md'),
        'utf8',
      )
      expect(written).toContain('Marta Neri')
    })

    it('keeps the glossary, tidy, for everyone who works on the project', async () => {
      const saved = await call(PAOLA, 'PUT', 'glossary', {
        ...GLOSSARY,
        entries: [...GLOSSARY.entries, { heard: ' ', right: 'nulla' }],
      })

      expect(saved.body).toEqual(GLOSSARY)
      expect((await call(LUCIA, 'GET', 'glossary')).body).toEqual(GLOSSARY)
    })
  })
})
