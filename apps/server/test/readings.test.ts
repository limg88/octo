import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type Company,
  createAccessPolicy,
  type Ingestion,
  type ServerFeedView,
  type ServerReadings,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type TicketLedger,
  type TodayJudge,
  type TodayView,
  type TrackerAdvisor,
} from '@octo/application'
import {
  DEFAULT_TIER_SETTINGS,
  type Identity,
  type JiraFeedConfig,
  NO_OPEN_POINTS,
  NO_SOURCES,
  RISKS_FILE,
  type SharedProject,
} from '@octo/domain'
import {
  createAccessTokenVerifier,
  createEnvelopeCipher,
  createFsGlossaryStore,
  createFsRunViews,
  createFsSourceSettings,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAuditLog,
  createPgEngineSettings,
  createPgMemberships,
  createPgModelRequests,
  createPgSharedProjects,
  createPgUsageRegister,
  openRunQueue,
} from '@octo/persistence'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type FakeJira,
  jiraIssue,
  startFakeJira,
} from '../../../packages/connectors/test/support/fake-jira.ts'
import {
  callsTool,
  startFakeOpenAi,
} from '../../../packages/infrastructure/test/openai/fake-openai.ts'
import {
  type FakeEntra,
  startFakeEntra,
} from '../../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { createSharedAdvice, type SharedAdvice } from '../src/advice.ts'
import { buildApp } from '../src/app.ts'
import { openAiEngineOf, openAiPortsOf } from '../src/openai-engine.ts'
import { serverReadingsOf } from '../src/readings.ts'
import { createSectionsOnServer, projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
const TOKEN = 'token-di-jira-di-prova'
const AURORA = { id: '10000', key: 'AUR', name: 'Aurora' }
const FOLDER = '_octo/fonti/Jira'
const JIRA: JiraFeedConfig = {
  since: '2026-01-01',
  targetFolder: FOLDER,
  site: 'demo',
  email: 'chi-ha-collegato@example.test',
  projects: [AURORA.key],
}
const SEARCH = '/rest/api/3/search/jql'
const REFUSED = 401

const ADVICE_BUDGET = { monthlyCapUsd: 0.5, reservationUsd: 0.4 }
const NO_TOKENS = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 }

describe('the readings of the server, with nobody’s computer on', () => {
  let entra: FakeEntra
  let jira: FakeJira
  let database: TestDatabase
  let app: FastifyInstance
  let withoutKey: FastifyInstance
  let readings: ServerReadings
  let advice: SharedAdvice
  /** The runs the server put in line, taken by hand as a worker would. */
  const inLine: Array<{ projectId: string; questionId: string }> = []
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
    // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the test expects it.
    return { status: response.status, body: (await response.json()) as any }
  }
  const jiraOf = (views: ServerFeedView[]) => views.find((view) => view.feed === 'jira')
  const shared = { id: 'aurora', name: 'Aurora', codes: [] }
  /** The files of the feed in the folder of the project, as paths from the folder of the feed. */
  const written = async (): Promise<string[]> => {
    const root = join(projectFolderOf(dataFolder, 'aurora'), FOLDER)
    const entries = await readdir(root, { recursive: true, withFileTypes: true })
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
      .sort()
  }
  const issueFile = async (key: string): Promise<string> =>
    (await written()).find((path) => path.includes(key)) ?? ''
  const revisionsOf = async (path: string) =>
    (await createPgAcquisitions(database.db).register('aurora')).find(
      (evidence) => evidence.path === path,
    )?.revision

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-letture-'))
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
      projects: [AURORA],
      issues: [
        jiraIssue(1, 'AUR-1', AURORA, {
          updated: '2026-11-20T10:00:00.000+0000',
          summary: 'Integrazione con il magazzino',
        }),
        jiraIssue(2, 'AUR-2', AURORA, {
          updated: '2026-11-20T11:00:00.000+0000',
          summary: 'Collaudo del modulo ordini',
        }),
      ],
    })
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'aurora',
      name: 'Aurora',
      codes: [],
      owners: [PAOLA.email, LUCIA.email],
    })
    await createFsSourceSettings().save(projectFolderOf(dataFolder, 'aurora'), {
      ...NO_SOURCES,
      jira: JIRA,
    })
    const sources = serverReadingsOf(
      database.db,
      dataFolder,
      createEnvelopeCipher(randomBytes(32)),
      {
        jira: jira.server.origin,
      },
    )
    const sectionsWith = (judge?: TodayJudge) =>
      createSectionsOnServer(
        dataFolder,
        () => new Date(),
        async () => NO_OPEN_POINTS,
        undefined,
        judge,
      )
    const sections = sectionsWith()
    advice = createSharedAdvice({
      requests: createPgModelRequests(database.db),
      usage: createPgUsageRegister(database.db),
      budget: ADVICE_BUDGET,
      queue: { send: async (run) => void inLine.push(run) },
      projects: createPgSharedProjects(database.db),
      register: (projectId) => createPgAcquisitions(database.db).register(projectId),
      sections,
      sectionsWith,
      projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
      glossaryStore: createFsGlossaryStore(),
      clock: { now: () => new Date() },
      ids: { next: () => randomBytes(8).toString('hex') },
    })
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
      points: {
        view: async () => ({ register: NO_OPEN_POINTS, versions: {}, closing: 0 }),
      } as unknown as SharedPoints,
      ingestion: {} as Ingestion,
      ask: {} as SharedAsk,
      sections,
      company: {} as Company,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      advice,
      publisher: null,
      web: null,
      webFolder: null,
    }
    readings = sources.readings
    app = buildApp({ ...base, ...sources })
    withoutKey = buildApp({ ...base, readings: null, tickets: null })
    await app.listen({ host: '127.0.0.1', port: 0 })
    origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await app.close()
    await withoutKey.close()
    await database.drop()
    await jira.server.close()
    await entra.close()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('keeps no credential and reads nothing on a server with no main key', async () => {
    const response = await withoutKey.inject({
      method: 'GET',
      url: '/api/projects/aurora/feeds',
      headers: { authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}` },
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ error: 'secret_store_unavailable' })
  })

  it('keeps a credential only once the system accepted it, sealed, and never gives it back', async () => {
    const wrong = await call(PAOLA, 'PUT', 'feeds/jira/credential', { secret: 'sbagliato' })
    expect(wrong).toEqual({ status: 400, body: { error: 'feed_credential_refused' } })
    expect(await database.db.selectFrom('source_credential').selectAll().execute()).toEqual([])

    const kept = await call(PAOLA, 'PUT', 'feeds/jira/credential', { secret: `  ${TOKEN} ` })

    expect(kept.status).toBe(200)
    expect(jiraOf(kept.body)).toEqual({
      feed: 'jira',
      configured: true,
      mine: true,
      holders: ['Paola Verdi'],
      last: null,
    })
    expect(JSON.stringify(kept.body)).not.toContain(TOKEN)
    const [row] = await database.db.selectFrom('source_credential').selectAll().execute()
    expect(JSON.stringify(row)).not.toContain(TOKEN)
    // Who did not give one sees who did, and that theirs is not there.
    const hers = await call(LUCIA, 'GET', 'feeds')
    expect(jiraOf(hers.body)).toMatchObject({ mine: false, holders: ['Paola Verdi'] })
  })

  it('refuses what is not a credential, a feed with no settings and one the server does not read', async () => {
    expect(await call(PAOLA, 'PUT', 'feeds/jira/credential', {})).toMatchObject({
      body: { error: 'secret_value_invalid' },
    })
    expect(await call(PAOLA, 'PUT', 'feeds/jira/credential', { secret: '   ' })).toMatchObject({
      body: { error: 'secret_missing' },
    })
    expect(await call(PAOLA, 'PUT', 'feeds/ado/credential', { secret: 'x' })).toMatchObject({
      body: { error: 'source_not_configured' },
    })
    expect(await call(PAOLA, 'PUT', 'feeds/dwsi/credential', { secret: 'x' })).toMatchObject({
      body: { error: 'source_not_configured' },
    })
  })

  it('proposes a change of state of a ticket and writes nothing until it is confirmed', async () => {
    const proposal = await call(PAOLA, 'POST', 'tickets/AUR-2/state/proposal', { to: 'done' })

    expect(proposal).toEqual({
      status: 200,
      body: { key: 'AUR-2', from: 'In Progress', to: 'Done' },
    })
    expect(jira.moved).toEqual([])
  })

  it('changes the state once confirmed, reads the ticket again and keeps what the tracker says', async () => {
    const confirmed = { from: 'In Progress', to: 'Done' }

    const change = await call(PAOLA, 'POST', 'tickets/AUR-2/state', confirmed)

    expect(change.body).toMatchObject({
      key: 'AUR-2',
      outcome: 'done',
      now: 'Done',
      by: { id: PAOLA.id, name: 'Paola Verdi' },
    })
    expect(jira.moved).toEqual([{ key: 'AUR-2', to: 'Done' }])
    // Confirmed again, it is read first: the ticket is already there and nothing is sent.
    const again = await call(PAOLA, 'POST', 'tickets/AUR-2/state', confirmed)
    expect(again.body).toMatchObject({ outcome: 'done' })
    expect(jira.moved).toHaveLength(1)
  })

  it('does not change a ticket that is no longer where the person saw it', async () => {
    const change = await call(PAOLA, 'POST', 'tickets/AUR-1/state', { from: 'To Do', to: 'Done' })

    expect(change.body).toMatchObject({ outcome: 'changed_meanwhile', now: 'In Progress' })
    expect(jira.moved).toHaveLength(1)
  })

  it('reads the ticket again when the answer to the change is lost, before saying how it went', async () => {
    jira.loseNextStep = true

    const change = await call(PAOLA, 'POST', 'tickets/AUR-1/state', {
      from: 'In Progress',
      to: 'To Do',
    })

    expect(change.body).toMatchObject({ outcome: 'done', now: 'To Do' })
    expect(jira.moved).toHaveLength(2)
  })

  it('refuses what is not a ticket, a state it cannot take, and who gave no credential', async () => {
    const invalid = { status: 400, body: { error: 'ticket_change_invalid' } }
    expect(await call(PAOLA, 'POST', 'tickets/aur-1/state/proposal', { to: 'Done' })).toEqual(
      invalid,
    )
    expect(await call(PAOLA, 'POST', 'tickets/AUR-1/state/proposal', { to: 'Chiuso' })).toEqual(
      invalid,
    )
    expect(await call(PAOLA, 'POST', 'tickets/AUR-1/state/proposal', {})).toEqual(invalid)
    expect(
      await call(PAOLA, 'POST', 'tickets/AUR-99/state/proposal', { to: 'Done' }),
    ).toMatchObject({ body: { error: 'feed_not_found' } })
    expect(await call(LUCIA, 'POST', 'tickets/AUR-1/state/proposal', { to: 'Done' })).toMatchObject(
      {
        body: { error: 'secret_missing' },
      },
    )
    expect(jira.moved).toHaveLength(2)
  })

  it('keeps every confirmed change with who confirmed it, apart from the records of Octo', async () => {
    const history = await call(LUCIA, 'GET', 'ticket-changes')

    expect(history.body).toMatchObject([
      { key: 'AUR-2', outcome: 'done' },
      { key: 'AUR-2', outcome: 'done' },
      { key: 'AUR-1', outcome: 'changed_meanwhile' },
      { key: 'AUR-1', outcome: 'done', by: { name: 'Paola Verdi' } },
    ])
  })

  it('reads the feed into the folder of the project and into the register of the evidence', async () => {
    const [reading] = await readings.readAll()

    expect(reading).toMatchObject({
      feed: 'jira',
      outcome: 'read',
      by: { id: PAOLA.id, name: 'Paola Verdi' },
      error: null,
    })
    // The two issues, and what the feed writes about itself.
    expect(reading?.written).toBeGreaterThanOrEqual(2)
    const files = await written()
    expect(files.filter((path) => path.startsWith('aur-'))).toHaveLength(2)
    expect(await revisionsOf(`${FOLDER}/${await issueFile('aur-1-')}`)).toBe(1)
  })

  it('takes the picture of the tracker with the reading, and computes the dashboard from it', async () => {
    // With the same reading the hours logged on Jira are kept, whole months, for «Ore».
    const kept = await readdir(join(projectFolderOf(dataFolder, 'aurora'), '_octo/ore/jira'))
    expect(kept.filter((name) => /^worklog_\d{4}-\d{2}\.csv$/.test(name))).toHaveLength(2)
    expect((await call(PAOLA, 'GET', 'hours/settings')).body.worklogPath).toBe('_octo/ore/jira')
    const snapshot = join(projectFolderOf(dataFolder, 'aurora'), '_octo/cruscotto/jira.json')
    expect(existsSync(snapshot)).toBe(true)

    const query = 'from=2026-10-01&to=2026-11-30&granularity=week'
    const view = await call(PAOLA, 'GET', `dashboard?${query}`)

    expect(view.status).toBe(200)
    expect(view.body.exportedAt).not.toBeNull()
    // The page asks for the whole last day, as an instant: the same period, the same answer.
    const whole = encodeURIComponent('2026-11-30T23:59:59.999Z')
    const asked = await call(PAOLA, 'GET', `dashboard?from=2026-10-01&to=${whole}&granularity=week`)
    expect(asked.status).toBe(200)
    expect((await call(PAOLA, 'GET', 'dashboard/settings')).body.exportPath).toBe(
      '_octo/cruscotto/jira.json',
    )
    const item = await call(PAOLA, 'GET', 'dashboard/items/AUR-1')
    expect(item.body.url).toContain('/browse/AUR-1')
    // Who works on the project sets its perimeter; where the picture is stays the server's to say.
    const settings = (await call(PAOLA, 'GET', 'dashboard/settings')).body
    const saved = await call(LUCIA, 'PUT', 'dashboard/settings', {
      ...settings,
      exportPath: '../altrove.json',
      stuckDays: 9,
    })
    expect(saved.body).toMatchObject({ exportPath: '_octo/cruscotto/jira.json', stuckDays: 9 })
    expect((await call(PAOLA, 'PUT', 'dashboard/settings', { stuckDays: 'molti' })).body).toEqual({
      error: 'dashboard_settings_invalid',
    })
    // What is not a period is refused, and who has no credential of their own still reads it.
    expect((await call(PAOLA, 'GET', 'dashboard?from=ieri&to=oggi&granularity=week')).status).toBe(
      400,
    )
    expect((await call(LUCIA, 'GET', `dashboard?${query}`)).status).toBe(200)
  })

  it('asks Claude a comment of the dashboard in line, checks its numbers and counts what it used', async () => {
    const range = { from: '2026-10-01', to: '2026-11-30', granularity: 'week' }
    const { body: view } = await call(
      PAOLA,
      'GET',
      'dashboard?from=2026-10-01&to=2026-11-30&granularity=week',
    )
    const told: Array<{ folder: string; figures: unknown; place: unknown }> = []
    const advisor: TrackerAdvisor = {
      async comment(request) {
        told.push({ folder: request.projectFolder, figures: request.figures, place: request.place })
        request.onModel?.('claude-test')
        request.onUsage?.({ ...NO_TOKENS, costUsd: 0.02 })
        return [
          { text: `I bug nel perimetro sono ${view.bugs.total}.`, ids: [] },
          { text: 'Ne restano 98765 da chiudere.', ids: [] },
        ]
      },
      reminder: async () => ({ to: null, text: 'mai chiesto' }),
    }
    const judged: string[] = []
    const judge: TodayJudge = {
      mails: async () => [],
      risks: async () => [],
      async summary(request) {
        judged.push(request.projectFolder)
        request.onUsage?.({ ...NO_TOKENS, costUsd: 0.01 })
        return []
      },
    }
    const run = { advisor, judge, views: createFsRunViews(join(dataFolder, 'viste')) }
    const spent = () => createPgUsageRegister(database.db).spent(PAOLA.id, new Date())

    const queued = await call(PAOLA, 'POST', 'dashboard/comments', range)
    expect(queued.status).toBe(202)
    const waiting = await call(PAOLA, 'GET', `advice/${queued.body.id}`)
    expect(waiting.body).toEqual({ status: 'queued', result: null, error: null })
    // While it waits its share of the month is set aside; it is of who asked, and of nobody else.
    expect(await spent()).toBe(ADVICE_BUDGET.reservationUsd)
    expect((await call(LUCIA, 'GET', `advice/${queued.body.id}`)).status).toBe(404)

    await advice.run(inLine.shift() as never, run)

    const done = await call(PAOLA, 'GET', `advice/${queued.body.id}`)
    expect(done.body.status).toBe('done')
    // The sentence with a number of its own is thrown away by the code, and said.
    expect(done.body.result.sentences).toEqual([
      { text: `I bug nel perimetro sono ${view.bugs.total}.`, ids: [] },
    ])
    expect(done.body.result.dropped).toBe(1)
    // Claude read a view of the project, never its folder; the run is counted for what it used.
    expect(told[0]?.folder).not.toBe(projectFolderOf(dataFolder, 'aurora'))
    // An engine on the desk is told the project and what who asked may reach of it.
    expect(told[0]?.place).toEqual({
      projectId: 'aurora',
      reach: { role: 'owner', destination: 'interna' },
    })
    expect(await spent()).toBeCloseTo(0.02)

    // A reminder for an item that waits for nothing never reaches Claude, and costs nothing.
    const asked = await call(PAOLA, 'POST', 'dashboard/reminders', { itemId: 'AUR-NESSUNO' })
    await advice.run(inLine.shift() as never, run)
    expect((await call(PAOLA, 'GET', `advice/${asked.body.id}`)).body).toEqual({
      status: 'done',
      result: null,
      error: 'tracker_item_not_waiting',
    })
    expect(await spent()).toBeCloseTo(0.02)
    // The page of the day is judged the same way: asked in line, then read again.
    const before = await call(PAOLA, 'GET', 'today')
    expect(before.body.evaluation.at).toBeNull()
    const weighing = await call(PAOLA, 'POST', 'today/evaluations', { all: false })
    expect(weighing.status).toBe(202)
    await advice.run(inLine.shift() as never, run)
    expect((await call(PAOLA, 'GET', `advice/${weighing.body.id}`)).body).toEqual({
      status: 'done',
      result: null,
      error: null,
    })
    expect((await call(PAOLA, 'GET', 'today')).body.evaluation.at).not.toBeNull()
    // The judgement is of who asked for it: the page of Lucia was not judged.
    expect((await call(LUCIA, 'GET', 'today')).body.evaluation.at).toBeNull()
    expect(judged.every((folder) => folder !== projectFolderOf(dataFolder, 'aurora'))).toBe(true)
    expect((await call(PAOLA, 'POST', 'today/evaluations', { all: 'sì' })).status).toBe(400)
    // What is not a period or an item is refused; a month with no room takes no request.
    expect((await call(PAOLA, 'POST', 'dashboard/comments', { from: 'ieri' })).status).toBe(400)
    expect((await call(PAOLA, 'POST', 'dashboard/reminders', {})).status).toBe(400)
    await call(PAOLA, 'POST', 'dashboard/comments', range)
    const full = await call(PAOLA, 'POST', 'dashboard/comments', range)
    expect(full.body).toEqual({ error: 'usage_cap_reached' })
    // A worker that stopped half way leaves a failure, counted as a run that may have spent.
    await createPgModelRequests(database.db).running(
      'aurora',
      (inLine.shift() as never as { questionId: string }).questionId,
    )
    expect(await advice.recover()).toBe(1)
  })

  it('asks the engine of the server through the queue, on the desk (A12.6 on a fake provider)', async () => {
    const fake = await startFakeOpenAi({
      models: ['m'],
      script: [
        callsTool('final_answer', { sentences: [{ text: 'Il perimetro è stabile.', ids: [] }] }),
      ],
    })
    try {
      await createPgEngineSettings(database.db).save(
        {
          standard: { model: 'm', effort: null },
          strong: null,
          contextWindow: 64_000,
          prices: {},
          tasks: DEFAULT_TIER_SETTINGS,
        },
        PAOLA as never,
      )
      const ports = openAiPortsOf(openAiEngineOf(database.db, { apiKey: 'k', baseUrl: fake.url }))
      const run = {
        advisor: ports.advisor,
        judge: ports.judge,
        reader: ports.reader,
        views: createFsRunViews(join(dataFolder, 'viste')),
      }
      // Paola spent her month on the requests before: a new month, for this test alone.
      await database.db.deleteFrom('llm_usage').execute()
      const range = { from: '2026-10-01', to: '2026-11-30', granularity: 'week' }
      const queued = await call(PAOLA, 'POST', 'dashboard/comments', range)
      expect(queued.status).toBe(202)
      await advice.run(inLine.shift() as never, run)
      const done = (await call(PAOLA, 'GET', `advice/${queued.body.id}`)).body
      expect(done).toMatchObject({ status: 'done', error: null })
      expect(done.result.sentences).toEqual([{ text: 'Il perimetro è stabile.', ids: [] }])
      // The run reads the project through the desk, never a folder.
      const [posted] = fake.requests.filter(({ method }) => method === 'POST')
      const sent = (posted?.body ?? {}) as { messages?: Array<{ content?: string }> }
      const system = sent.messages?.[0]
      expect(system?.content).toContain('search and read the project with the tools')
    } finally {
      await fake.close()
    }
  })

  it('keeps one register of the risks for who works on the project, and takes what Claude proposes in line', async () => {
    const added = await call(PAOLA, 'POST', 'risks', { title: '  Il fornitore può tardare  ' })
    expect(added.status).toBe(200)
    const [risk] = added.body.risks
    expect(risk.title).toBe('Il fornitore può tardare')
    // The register is of the project: Lucia reads what Paola wrote, and changes it.
    const noted = await call(LUCIA, 'PATCH', `risks/${risk.id}`, { note: 'Sentito il fornitore' })
    expect(noted.body.risks[0].note).toBe('Sentito il fornitore')
    expect((await call(PAOLA, 'GET', 'risks')).body.risks[0].note).toBe('Sentito il fornitore')
    expect(
      await readFile(join(projectFolderOf(dataFolder, 'aurora'), RISKS_FILE), 'utf8'),
    ).toContain('Il fornitore può tardare')

    // What Claude proposes waits in line; what it found is left as a candidate with its source.
    const judge: TodayJudge = {
      mails: async () => [],
      summary: async () => [],
      async risks(request) {
        expect(request.known).toEqual(['Il fornitore può tardare'])
        request.onUsage?.({ ...NO_TOKENS, costUsd: 0.01 })
        return [
          { title: 'Collaudo senza date', why: 'Nessuno le ha fissate', path: 'no.md', quote: 'x' },
        ]
      },
    }
    const run = {
      advisor: {} as TrackerAdvisor,
      judge,
      views: createFsRunViews(join(dataFolder, 'viste')),
    }
    const asked = await call(LUCIA, 'POST', 'risks/proposals')
    expect(asked.status).toBe(202)
    await advice.run(inLine.shift() as never, run)
    expect((await call(LUCIA, 'GET', `advice/${asked.body.id}`)).body.error).toBeNull()
    const [candidate] = (await call(PAOLA, 'GET', 'risks')).body.candidates
    expect(candidate).toMatchObject({ title: 'Collaudo senza date', source: { verified: false } })

    const accepted = await call(PAOLA, 'POST', `risks/candidates/${candidate.id}`, {
      title: 'Collaudo senza date',
    })
    expect(accepted.body.risks).toHaveLength(2)
    expect(accepted.body.candidates).toEqual([])
    // What is not a risk or a change is refused, as a candidate that is not there.
    expect((await call(PAOLA, 'POST', 'risks', { title: ' ' })).status).toBe(400)
    expect((await call(PAOLA, 'PATCH', `risks/${risk.id}`, { state: 'forse' })).status).toBe(400)
    expect((await call(PAOLA, 'DELETE', 'risks/candidates/nessuno')).status).toBe(400)
    // Changes that arrive together are taken one at a time: none is lost.
    await Promise.all(['Uno', 'Due', 'Tre'].map((title) => call(PAOLA, 'POST', 'risks', { title })))
    expect((await call(PAOLA, 'GET', 'risks')).body.risks).toHaveLength(5)
  })

  it('proposes pairs for the glossary in line, and keeps them proposed, applied to nothing', async () => {
    const asked = await call(LUCIA, 'POST', 'glossary/proposals')
    expect(asked.status).toBe(202)
    // One at a time: a second proposal would write over what the first proposed.
    expect((await call(PAOLA, 'POST', 'glossary/proposals')).body).toEqual({ error: 'source_busy' })
    const run = {
      advisor: {} as TrackerAdvisor,
      judge: {} as TodayJudge,
      views: createFsRunViews(join(dataFolder, 'viste')),
      glossary: {
        async propose(request: {
          place?: { projectId: string }
          onUsage?: (usage: typeof NO_TOKENS & { costUsd: number }) => void
        }) {
          expect(request.place?.projectId).toBe('aurora')
          request.onUsage?.({ ...NO_TOKENS, costUsd: 0.01 })
          return [{ heard: 'Boreal', right: 'Boreale' }]
        },
      },
    }
    await advice.run(inLine.shift() as never, run as never)

    expect((await call(LUCIA, 'GET', `advice/${asked.body.id}`)).body.error).toBeNull()
    const kept = await createFsGlossaryStore().load(projectFolderOf(dataFolder, 'aurora'))
    expect(kept).toMatchObject({ entries: [], proposed: [{ heard: 'Boreal', right: 'Boreale' }] })
  })

  it('takes what a person says of their own page of the day, and refuses what is not that', async () => {
    // The closing of the day waits in line, one at a time for a project.
    const closing = await call(LUCIA, 'POST', 'today/closings')
    expect(closing.status).toBe(202)
    expect((await call(LUCIA, 'POST', 'today/closings')).body).toEqual({ error: 'source_busy' })
    inLine.length = 0
    // A meeting that is not left in doubt cannot be placed, nor one placed nowhere.
    const unknown = await call(PAOLA, 'PUT', 'today/meetings/nessuna', { place: 'project' })
    expect(unknown.body).toEqual({ error: 'meeting_not_found' })
    expect((await call(PAOLA, 'PUT', 'today/meetings/nessuna', { place: 'forse' })).status).toBe(
      400,
    )
    const silent = await call(PAOLA, 'PUT', 'today/notify', { notify: false })
    expect(silent.status).toBe(200)
    expect(silent.body.notify).toBe(false)
    expect((await call(LUCIA, 'GET', 'today')).body.notify).not.toBe(false)
    const muted = await call(PAOLA, 'PUT', 'today/muted', { kind: 'mail_reply', muted: true })
    expect(muted.body.mutedKinds).toEqual(['mail_reply'])
    expect((await call(PAOLA, 'POST', 'today/seen')).status).toBe(200)
    const own = { addresses: ['altro@example.test'] }
    expect((await call(PAOLA, 'PUT', 'today/addresses', own)).status).toBe(200)

    const invalid = { status: 400, body: { error: 'today_decision_invalid' } }
    expect(await call(PAOLA, 'POST', 'today/decisions', { key: 'x', state: 'forse' })).toEqual(
      invalid,
    )
    expect(await call(PAOLA, 'PUT', 'today/muted', { kind: 'altro', muted: true })).toEqual(invalid)
    expect(await call(PAOLA, 'PUT', 'today/notify', {})).toEqual(invalid)
    // A signal and a conversation that are not on the page cannot be decided.
    const later = { key: 'source:non-esiste', state: 'later', until: '2026-12-01' }
    expect(await call(PAOLA, 'POST', 'today/decisions', later)).toEqual(invalid)
    const turn = { key: 'conversazione-che-non-c-e', turn: 'not_mine' }
    expect(await call(PAOLA, 'PUT', 'today/mail-turns', turn)).toEqual(invalid)
  })

  it('tells a reading that found nothing new from one that read something', async () => {
    const [again] = await readings.read(shared)
    expect(again).toMatchObject({ outcome: 'no_news', written: 0 })

    const issue = jira.options.issues[0]
    if (!issue) throw new Error('the fake Jira has no issue')
    issue.fields.summary = 'Integrazione con il magazzino, sbloccata'
    issue.fields.updated = '2026-11-20T12:00:00.000+0000'
    const [changed] = await readings.read(shared)

    expect(changed).toMatchObject({ outcome: 'read' })
    expect(changed?.written).toBeGreaterThanOrEqual(1)
    const one = await issueFile('aur-1-')
    const text = await readFile(join(projectFolderOf(dataFolder, 'aurora'), FOLDER, one), 'utf8')
    expect(text).toContain('sbloccata')
    expect(await revisionsOf(`${FOLDER}/${one}`)).toBe(2)
    const view = await call(LUCIA, 'GET', 'feeds')
    expect(jiraOf(view.body)?.last).toMatchObject({ outcome: 'read', by: { name: 'Paola Verdi' } })
  })

  it('says whose credential was refused, which is not a reading with nothing new', async () => {
    jira.failNext.set(SEARCH, REFUSED)

    const [refused] = await readings.read(shared)

    expect(refused).toMatchObject({
      outcome: 'credential_expired',
      error: 'feed_credential_refused',
      by: { id: PAOLA.id, name: 'Paola Verdi' },
    })
    const view = await call(PAOLA, 'GET', 'feeds')
    expect(jiraOf(view.body)?.last).toMatchObject({ outcome: 'credential_expired' })
  })

  it('goes on as the next person when the credential of the first is refused', async () => {
    // Lucia enters Jira with an account that is not her own address.
    const kept = await call(LUCIA, 'PUT', 'feeds/jira/credential', {
      secret: TOKEN,
      account: PAOLA.email,
    })
    expect(jiraOf(kept.body)).toMatchObject({ mine: true, holders: ['Paola Verdi', 'Lucia Bruno'] })
    jira.failNext.set(SEARCH, REFUSED)

    const [last] = await readings.read(shared)

    expect(last).toMatchObject({ outcome: 'no_news', by: { name: 'Lucia Bruno' } })
  })

  it('forgets the credentials of who lost the role, before using them', async () => {
    await database.db.deleteFrom('project_owner').where('email', '=', PAOLA.email).execute()

    const [last] = await readings.read(shared)

    expect(last?.by.name).toBe('Lucia Bruno')
    const holders = await database.db.selectFrom('source_credential').select('person_id').execute()
    expect(holders).toEqual([{ person_id: LUCIA.id }])
  })

  it('forgets a credential when its person says so, and then reads nothing', async () => {
    const view = await call(LUCIA, 'DELETE', 'feeds/jira/credential')

    expect(jiraOf(view.body)).toMatchObject({ mine: false, holders: [] })
    expect(await readings.readAll()).toEqual([])
  })

  it('reads at the hours of its schedule, and when a reading is asked now', async () => {
    const queue = await openRunQueue(database.url)
    let read = 0
    try {
      await queue.readEvery('0 3 * * *', async () => {
        read += 1
      })
      await queue.readNow()
      const deadline = Date.now() + 10_000
      while (read === 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      expect(read).toBe(1)
    } finally {
      await queue.stop()
    }
  })
})
