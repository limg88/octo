import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type AgentRunner,
  type AskRequest,
  type Company,
  createAccessPolicy,
  createIngestion,
  type Ingestion,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type TicketLedger,
  type TodayView,
} from '@octo/application'
import { DomainError, type DraftAnswer, PRIVATE_FOLDER } from '@octo/domain'
import {
  createAccessTokenVerifier,
  createFsEvidenceContents,
  createFsRunViews,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAskedQuestions,
  createPgAuditLog,
  createPgMemberships,
  createPgSharedProjects,
  createPgUsageRegister,
  openRunQueue,
  type PgRunQueue,
} from '@octo/persistence'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type FakeEntra,
  startFakeEntra,
} from '../../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { createHttpApi } from '../../../packages/ui/src/http-api.ts'
import { buildApp } from '../src/app.ts'
import { sharedAskOf, viewsFolderOf } from '../src/asking.ts'
import { contentsFolderOf, projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
/** Two people who ask nothing else: what they stop does not move the budget of the others. */
const CARLA = { id: 'u-carla', name: 'Carla Riva', email: 'carla@example.test' }
const DARIO = { id: 'u-dario', name: 'Dario Sala', email: 'dario@example.test' }
const BUDGET = { monthlyCapUsd: 1, reservationUsd: 0.4 }
const STATE = 'wiki/stato.md'
const SECRET = `${PRIVATE_FOLDER}/compensi.md`
const DELIVERY = 'La consegna del modulo ordini è fissata al 12 dicembre 2026.'
const USED = {
  inputTokens: 1200,
  outputTokens: 80,
  cacheWriteTokens: 0,
  cacheReadTokens: 300,
  costUsd: 0.03,
}

describe('«Chiedi» on a shared project, from the page to the worker and back', () => {
  let entra: FakeEntra
  let database: TestDatabase
  let app: FastifyInstance
  let queue: PgRunQueue
  let ask: SharedAsk
  let ingestion: Ingestion
  let dataFolder: string
  let origin: string
  /** What the run saw of the project, by the question asked. */
  const seen = new Map<string, { secret: boolean; folder: string }>()

  /** Stands in for the model: reads the folder it is given and quotes the state of the project. */
  const agent: AgentRunner = {
    status: async () => ({ available: true, version: 'test' }),
    async ask(request: AskRequest): Promise<DraftAnswer> {
      seen.set(request.question, {
        secret: existsSync(join(request.projectFolder, SECRET)),
        folder: request.projectFolder,
      })
      if (request.question.includes('fallisci')) throw new Error('the run broke')
      // A run that lasts until who asked stops it: it lets go as an engine does.
      if (request.question.includes('a lungo')) {
        request.onProgress?.({ kind: 'reading', target: STATE })
        await new Promise((_resolve, reject) =>
          request.signal?.addEventListener('abort', () =>
            reject(new DomainError('agent_cancelled')),
          ),
        )
      }
      request.onModel?.('claude-test')
      request.onProgress?.({ kind: 'reading', target: STATE })
      // Slow enough for who follows the question to be told the step.
      await new Promise((resolve) => setTimeout(resolve, 120))
      request.onUsage?.(USED)
      return {
        text: `La consegna è il 12 dicembre [1]. I compensi sono riservati [2].`,
        citations: [
          { n: 1, path: STATE, quote: DELIVERY },
          { n: 2, path: SECRET, quote: 'Il compenso di Luca Neri è di 400 euro al giorno.' },
        ],
        missing: [],
      }
    },
    compute: async () => {
      throw new Error('not asked here')
    },
  }

  const SIGNED = (person: { email: string }) => ({
    token: () => entra.accessTokenOf(person.email),
    start: async () => undefined,
    complete: async () => null,
    signOut: () => undefined,
    adopt: async () => true,
    onEnded: () => () => undefined,
    failure: () => null,
  })
  const pageOf = (person: { email: string }) =>
    createHttpApi({ origin, fetch, signIn: SIGNED(person) })

  async function publish(id: string, files: Record<string, string>) {
    await ingestion.open('aurora', id, { source: 'import', mode: 'partial' }, true)
    const parts = []
    for (const [path, text] of Object.entries(files)) {
      const content = new TextEncoder().encode(text)
      const kept = await createFsEvidenceContents({
        projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
        contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
      }).keep('aurora', content)
      const part = { path, sha256: kept.sha256 }
      await ingestion.upload('aurora', id, part, content)
      parts.push(part)
    }
    await ingestion.confirm('aurora', id, parts)
  }

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-ask-'))
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [LUCIA, CARLA, DARIO],
      api: API,
    })
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'aurora',
      name: 'Aurora',
      codes: [],
      owners: [PAOLA.email, LUCIA.email, CARLA.email, DARIO.email],
    })
    queue = await openRunQueue(database.url)
    ask = sharedAskOf(database.db, dataFolder, BUDGET, queue)
    ingestion = createIngestion({
      acquisitions: createPgAcquisitions(database.db),
      contents: createFsEvidenceContents({
        projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
        contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
      }),
      ids: { next: () => crypto.randomUUID() },
      clock: { now: () => new Date() },
    })
    const policy = createAccessPolicy({
      memberships: createPgMemberships(database.db),
      audit: createPgAuditLog(database.db),
      now: () => new Date(),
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
      policy,
      projects: createPgSharedProjects(database.db),
      today: async () => ({ day: '2026-11-21' }) as TodayView,
      points: {} as SharedPoints,
      ingestion,
      ask,
      readings: null,
      tickets: null,
      company: {} as Company,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      publisher: null,
      pollMs: 20,
      web: null,
      webFolder: null,
    })
    await app.listen({ host: '127.0.0.1', port: 0 })
    origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
    await publish('a-1', {
      [STATE]: `# Stato del progetto Aurora\n\n${DELIVERY}\n`,
      [SECRET]: '# Compensi\n\nIl compenso di Luca Neri è di 400 euro al giorno.\n',
    })
    await queue.work(2, (run) =>
      ask.run(run, { agent, views: createFsRunViews(viewsFolderOf(dataFolder)) }),
    )
  })

  afterAll(async () => {
    await app.close()
    await queue.stop()
    await database.drop()
    await entra.close()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('answers with a citation checked at its revision, and tells the steps of the run', async () => {
    const page = pageOf(PAOLA)
    const steps: string[] = []
    page.onProgress((projectId, step) => steps.push(`${projectId} ${step.kind} ${step.target}`))

    const result = await page.ask('aurora', '  Quando è la consegna?  ', null)

    if (!result.ok) throw new Error(result.code)
    const { answer } = result.value
    expect(result.value).toMatchObject({ question: 'Quando è la consegna?', error: null })
    expect(result.value.model).toBe('claude-test')
    expect(answer?.citations[0]).toMatchObject({
      path: STATE,
      status: 'verified',
      evidence: { revision: 1 },
    })
    expect(steps).toContain(`aurora reading ${STATE}`)
    // The original of the source is given to who works on the project, to keep a copy of.
    const saved: Array<{ name: string; file: Blob }> = []
    const saving = createHttpApi({
      origin,
      fetch,
      signIn: SIGNED(PAOLA),
      save: (name, file) => void saved.push({ name, file }),
    })
    expect(await saving.openEvidence('aurora', STATE)).toEqual({ ok: true, value: null })
    expect(saved.map((one) => one.name)).toEqual(['stato.md'])
    expect(await saved[0]?.file.text()).toContain(DELIVERY)
    expect(await saving.openEvidence('aurora', 'wiki/non-esiste.md')).toEqual({
      ok: false,
      code: 'evidence_not_found',
    })
    // The question is in the history of who asked, and of nobody else.
    expect(await page.listQuestions('aurora')).toMatchObject({ ok: true, value: [result.value] })
    expect(await pageOf(LUCIA).listQuestions('aurora')).toEqual({ ok: true, value: [] })
  })

  it('keeps out of the run what is not sent to the provider, and refuses its citation', async () => {
    const result = await pageOf(PAOLA).ask('aurora', 'Quanto costa Luca?', null)

    if (!result.ok) throw new Error(result.code)
    expect(seen.get('Quanto costa Luca?')?.secret).toBe(false)
    expect(result.value.answer?.citations[1]).toMatchObject({
      path: SECRET,
      status: 'file_not_found',
    })
    expect(result.value.answer?.citations[1]?.evidence).toBeUndefined()
    // The view of the run is gone with the run; the file of the project is where it was.
    expect(existsSync(seen.get('Quanto costa Luca?')?.folder ?? '')).toBe(false)
    const kept = await readFile(join(projectFolderOf(dataFolder, 'aurora'), SECRET), 'utf8')
    expect(kept).toContain('400 euro')
  })

  it('opens the passage of the revision cited, and says when the file has changed since', async () => {
    const page = pageOf(PAOLA)
    expect(await page.sourceAt?.('aurora', STATE, 1)).toEqual({
      ok: true,
      value: { text: `# Stato del progetto Aurora\n\n${DELIVERY}\n`, revision: 1, current: 1 },
    })

    await publish('a-2', { [STATE]: '# Stato del progetto Aurora\n\nConsegna rinviata.\n' })

    expect(await page.sourceAt?.('aurora', STATE, 1)).toMatchObject({
      ok: true,
      value: { text: expect.stringContaining(DELIVERY), revision: 1, current: 2 },
    })
    expect(await page.readEvidence('aurora', STATE)).toEqual({
      ok: true,
      value: '# Stato del progetto Aurora\n\nConsegna rinviata.\n',
    })
    // What is never a source is not opened by its revision either, whoever asks.
    expect(await page.sourceAt?.('aurora', SECRET, 1)).toMatchObject({ value: { text: null } })
    expect(await page.readEvidence('aurora', SECRET)).toEqual({ ok: true, value: null })
    // A revision the file never had, and a path out of the project, are nothing to read.
    expect(await page.sourceAt?.('aurora', STATE, 9)).toMatchObject({ value: { text: null } })
    expect(await page.readEvidence('aurora', '../../etc/passwd')).toEqual({ ok: true, value: null })
  })

  it('counts what each run used, and refuses a question over the cap of the month', async () => {
    const usage = await database.db.selectFrom('llm_usage').selectAll().execute()
    expect(usage).toHaveLength(2)
    expect(usage[0]).toMatchObject({
      person_id: PAOLA.id,
      project_id: 'aurora',
      purpose: 'ask',
      reserved: false,
      model: 'claude-test',
      input_tokens: '1200',
      cache_read_tokens: '300',
    })
    expect(Number(usage[0]?.cost_usd)).toBe(USED.costUsd)

    // 0.06 spent: one more run of 0.4 fits under 1, two at the same time do not.
    const page = pageOf(PAOLA)
    const [first, second, third] = await Promise.all([
      page.ask('aurora', 'Prima', null),
      page.ask('aurora', 'Seconda', null),
      page.ask('aurora', 'Terza', null),
    ])
    const refused = [first, second, third].filter((result) => !result.ok)
    expect(refused).toEqual([{ ok: false, code: 'usage_cap_reached' }])
    // The cap is of the person: another one still asks.
    expect((await pageOf(LUCIA).ask('aurora', 'Quando è la consegna?', null)).ok).toBe(true)
  })

  it('gives a run that broke its outcome, and still counts it: it was handed to the model', async () => {
    const before = await database.db.selectFrom('llm_usage').select('run_id').execute()

    const result = await pageOf(LUCIA).ask('aurora', 'Ora fallisci', null)

    expect(result).toMatchObject({ ok: true, value: { answer: null, error: 'agent_failed' } })
    const after = await database.db.selectFrom('llm_usage').selectAll().execute()
    expect(after).toHaveLength(before.length + 1)
    expect(after.every((row) => !row.reserved)).toBe(true)
  })

  it('refuses what is not a question before anything is set aside', async () => {
    const before = await database.db.selectFrom('llm_usage').select('run_id').execute()
    const page = pageOf(LUCIA)

    expect(await page.ask('aurora', '   ', null)).toEqual({ ok: false, code: 'empty_question' })
    expect(await page.ask('aurora', 'x'.repeat(20_001), null)).toEqual({
      ok: false,
      code: 'empty_question',
    })
    expect(await database.db.selectFrom('llm_usage').select('run_id').execute()).toEqual(before)
  })

  it('never shows a question to who did not ask it', async () => {
    const [mine] = (await ask.history('aurora', PAOLA.id)).slice(-1)
    const events = await fetch(`${origin}/api/projects/aurora/questions/${mine?.id}/events`, {
      headers: { authorization: `Bearer ${entra.accessTokenOf(LUCIA.email)}` },
    })
    expect(events.status).toBe(404)
    expect(await events.json()).toEqual({ error: 'question_not_found' })
  })

  it('closes what a worker that stopped left without an outcome', async () => {
    const person = { id: LUCIA.id, name: LUCIA.name }
    const asked = createPgAskedQuestionsOf()
    await asked.queue({
      id: 'q-left',
      projectId: 'aurora',
      person,
      role: 'owner',
      question: 'Rimasta a metà',
      conversationId: 'c-1',
      compute: false,
      askedAt: new Date().toISOString(),
    })
    await asked.running('aurora', 'q-left', { kind: 'reading', target: STATE })

    expect(await ask.recover()).toBe(1)

    expect(await ask.state('aurora', LUCIA.id, 'q-left')).toMatchObject({
      status: 'done',
      record: { error: 'agent_failed', conversationId: 'c-1' },
    })
    // A run for a question already answered, or never asked, does nothing.
    await ask.run({ projectId: 'aurora', questionId: 'q-left' }, { agent, views: noViews })
    await ask.run({ projectId: 'aurora', questionId: 'q-none' }, { agent, views: noViews })
  })

  it('gives back a question with no outcome to a page opened again, and follows it to its answer', async () => {
    const asking = pageOf(CARLA).ask('aurora', 'Quanto dura a lungo il collaudo?', null)
    // Another page of the same person, as after a reload: it knows nothing of the question.
    const reopened = pageOf(CARLA)
    const left = await waitingOf(reopened, 'running')
    expect(left).toMatchObject({
      question: 'Quanto dura a lungo il collaudo?',
      conversationId: null,
      progress: { kind: 'reading', target: STATE },
    })
    // What waits is of who asked: nobody else is told of it.
    expect(await pageOf(LUCIA).pendingQuestions?.('aurora')).toEqual({ ok: true, value: [] })

    const states: string[] = []
    reopened.onAskState?.((_projectId, state) => states.push(state.status))
    const followed = reopened.followQuestion?.('aurora', left.id)
    await until(() => states.includes('running'))
    // «Ferma» from the page opened again stops the run the worker holds.
    expect(await reopened.cancelAsk('aurora')).toEqual({ ok: true, value: null })

    const stopped = { ok: true, value: { id: left.id, answer: null, error: 'agent_cancelled' } }
    expect(await followed).toMatchObject(stopped)
    expect(await asking).toMatchObject(stopped)
    expect(await reopened.pendingQuestions?.('aurora')).toEqual({ ok: true, value: [] })
    // Handed to the model and stopped without saying what it used: counted, no longer set aside.
    const [usage] = await usageOf(left.id)
    expect(usage).toMatchObject({ reserved: false })
  })

  it('says a question is in line while no worker takes it, and stops it there for nothing', async () => {
    // Nobody works this question: it is put in line by hand, as when every worker is busy.
    const id = 'q-in-coda'
    const run = {
      id,
      personId: DARIO.id,
      projectId: 'aurora',
      purpose: 'ask' as const,
      at: new Date(),
    }
    expect(await createPgUsageRegister(database.db).reserve(run, BUDGET)).toBe(true)
    await createPgAskedQuestionsOf().queue({
      id,
      projectId: 'aurora',
      person: { id: DARIO.id, name: DARIO.name },
      role: 'owner',
      question: 'Chi firma il verbale?',
      conversationId: 'c-7',
      compute: false,
      askedAt: new Date().toISOString(),
    })
    const page = pageOf(DARIO)
    const states: string[] = []
    page.onAskState?.((projectId, state) => states.push(`${projectId} ${state.status}`))

    const followed = page.followQuestion?.('aurora', id)
    await until(() => states.length > 0)
    expect(states).toEqual(['aurora queued'])
    expect(await page.pendingQuestions?.('aurora')).toMatchObject({
      ok: true,
      value: [{ id, status: 'queued', conversationId: 'c-7' }],
    })

    expect(await page.cancelAsk('aurora')).toEqual({ ok: true, value: null })

    expect(await followed).toMatchObject({ ok: true, value: { id, error: 'agent_cancelled' } })
    // It never left the line: its whole share is back.
    expect(await usageOf(id)).toEqual([])
    // A worker that finds it later does not run it.
    await ask.run({ projectId: 'aurora', questionId: id }, { agent, views: noViews })
    expect((await ask.state('aurora', DARIO.id, id)).record?.error).toBe('agent_cancelled')
  })

  it('stops only the questions of who asks', async () => {
    const [mine] = (await ask.history('aurora', PAOLA.id)).slice(-1)
    const stop = await fetch(`${origin}/api/projects/aurora/questions/${mine?.id}/stop`, {
      method: 'POST',
      headers: { authorization: `Bearer ${entra.accessTokenOf(LUCIA.email)}` },
    })
    expect(stop.status).toBe(404)
    expect(await stop.json()).toEqual({ error: 'question_not_found' })
  })

  it('shows neither history nor sources once the role on the project is taken back', async () => {
    const page = pageOf(LUCIA)
    expect((await page.listQuestions('aurora')).ok).toBe(true)

    await database.db.deleteFrom('project_owner').where('email', '=', LUCIA.email).execute()

    expect(await page.listQuestions('aurora')).toEqual({ ok: false, code: 'access_denied' })
    expect(await page.sourceAt?.('aurora', STATE, 1)).toEqual({ ok: false, code: 'access_denied' })
    expect(await page.readEvidence('aurora', STATE)).toEqual({ ok: false, code: 'access_denied' })
    expect(await page.ask('aurora', 'Quando è la consegna?', null)).toEqual({
      ok: false,
      code: 'access_denied',
    })
  })

  const noViews = {
    open: async () => {
      throw new Error('no view is opened for a run that does nothing')
    },
  }
  /** Waits for something another process does: looked at often, given up after a while. */
  async function until(holds: () => boolean | Promise<boolean>): Promise<void> {
    for (let look = 0; look < 200; look += 1) {
      if (await holds()) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    throw new Error('what was waited for did not happen')
  }

  /** The one question a page finds waiting, once it is where it is expected to be. */
  async function waitingOf(page: ReturnType<typeof pageOf>, status: string) {
    const found = async () => {
      const pending = await page.pendingQuestions?.('aurora')
      return pending?.ok ? pending.value.find((question) => question.status === status) : undefined
    }
    await until(async () => (await found())?.progress != null)
    const left = await found()
    if (!left) throw new Error('nothing waits')
    return left
  }

  const usageOf = (runId: string) =>
    database.db.selectFrom('llm_usage').selectAll().where('run_id', '=', runId).execute()

  const createPgAskedQuestionsOf = () => createPgAskedQuestions(database.db)
})
