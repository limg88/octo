import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type Company,
  createAccessPolicy,
  createIngestion,
  type DeliverableWriter,
  type Ingestion,
  type ServerReadings,
  type SharedAsk,
  type SharedDeliverable,
  type SharedDeliverables,
  type SharedPoints,
  type TicketChanges,
  type TicketLedger,
  type TodayView,
} from '@octo/application'
import type { Versioned } from '@octo/domain'
import {
  createAccessTokenVerifier,
  createFsEvidenceContents,
  createFsRunViews,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAuditLog,
  createPgMemberships,
  createPgSharedProjects,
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
import { buildApp } from '../src/app.ts'
import { sharedDeliverablesOf, viewsFolderOf } from '../src/asking.ts'
import { contentsFolderOf, projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
const MARCO = { id: 'u-marco', name: 'Marco Neri', email: 'marco@example.test' }
const STATE = 'wiki/stato.md'
const COSTS = 'wiki/costi.md'
const DELIVERY = 'La consegna del modulo ordini è fissata al 12 dicembre 2026.'
const MARGIN = 'Il margine atteso della commessa è del 31 per cento.'
type Shared = Versioned<SharedDeliverable>

describe('the deliverables of a shared project, written by the worker and approved by a person', () => {
  let entra: FakeEntra
  let database: TestDatabase
  let app: FastifyInstance
  let queue: PgRunQueue
  let deliverables: SharedDeliverables
  let ingestion: Ingestion
  let dataFolder: string
  let origin: string
  /** What each writing saw of the project, in the order they ran. */
  const seen: Array<{ state: boolean; costs: boolean; request: string | null }> = []

  /** Stands in for the model: quotes the state of the project and its costs, whatever it sees. */
  const writer: DeliverableWriter = {
    async draft(request) {
      seen.push({
        state: existsSync(join(request.projectFolder, STATE)),
        costs: existsSync(join(request.projectFolder, COSTS)),
        request: request.revision?.request ?? null,
      })
      if (request.inputs.periodo === 'fallisci') throw new Error('the writing broke')
      request.onModel?.('claude-test')
      return {
        text: `# Stato di avanzamento\n\nLa consegna è confermata [1]. Il margine è buono [2].`,
        citations: [
          { n: 1, path: STATE, quote: DELIVERY },
          { n: 2, path: COSTS, quote: MARGIN },
        ],
        missing: [],
      }
    },
    redTeam: async () => ({ verdict: 'deliverable', findings: [], holds: 'Le date tornano.' }),
    correctKind: async () => {
      throw new Error('not asked here')
    },
  }

  const call = async (person: { email: string }, method: string, path: string, body?: object) => {
    const response = await fetch(`${origin}/api/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${entra.accessTokenOf(person.email)}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const word = response.headers.get('content-type')?.includes('wordprocessingml') ?? false
    return {
      status: response.status,
      // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the test expects it.
      body: (word ? new Uint8Array(await response.arrayBuffer()) : await response.json()) as any,
    }
  }
  /** Waits for a writing to end, as the page does. */
  async function written(id: string): Promise<Shared> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { body } = await call(PAOLA, 'GET', `projects/aurora/deliverables/${id}`)
      if (body.value.deliverable.status !== 'writing') return body
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error('the writing did not end in time')
  }
  async function publish(id: string, files: Record<string, string>) {
    const contents = createFsEvidenceContents({
      projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
      contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
    })
    await ingestion.open('aurora', id, { source: 'import', mode: 'partial' }, true)
    const parts = []
    for (const [path, text] of Object.entries(files)) {
      const content = new TextEncoder().encode(text)
      const part = { path, sha256: (await contents.keep('aurora', content)).sha256 }
      await ingestion.upload('aurora', id, part, content)
      parts.push(part)
    }
    await ingestion.confirm('aurora', id, parts)
  }

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-deliverable-'))
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [LUCIA, MARCO],
      api: API,
    })
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'aurora',
      name: 'Aurora',
      codes: [],
      owners: [PAOLA.email, LUCIA.email],
    })
    queue = await openRunQueue(database.url)
    deliverables = sharedDeliverablesOf(
      database.db,
      dataFolder,
      { monthlyCapUsd: 2, reservationUsd: 0.4 },
      queue,
    )
    ingestion = createIngestion({
      acquisitions: createPgAcquisitions(database.db),
      contents: createFsEvidenceContents({
        projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
        contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
      }),
      ids: { next: () => randomUUID() },
      clock: { now: () => new Date() },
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
        memberships: createPgMemberships(database.db),
        audit: createPgAuditLog(database.db),
        now: () => new Date(),
      }),
      projects: createPgSharedProjects(database.db),
      today: async () => ({ day: '2026-11-21' }) as TodayView,
      points: {} as SharedPoints,
      ingestion,
      ask: {} as SharedAsk,
      deliverables,
      readings: null as ServerReadings | null,
      tickets: null as TicketChanges | null,
      company: {} as Company,
      ledger: {} as TicketLedger,
      publisher: null,
      web: null,
      webFolder: null,
    })
    await app.listen({ host: '127.0.0.1', port: 0 })
    origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
    await publish('a-1', {
      [STATE]: `# Stato del progetto Aurora\n\n${DELIVERY}\n`,
      [COSTS]: `# Costi\n\n${MARGIN}\n`,
    })
    await queue.work(2, (run) =>
      deliverables.run(run, { writer, views: createFsRunViews(viewsFolderOf(dataFolder)) }),
    )
  })

  afterAll(async () => {
    await app.close()
    await queue.stop()
    await database.drop()
    await entra.close()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('offers the kinds of Octo that need no calculation', async () => {
    const { body } = await call(PAOLA, 'GET', 'deliverable-kinds')
    const ids = body.map((kind: { id: string }) => kind.id)

    expect(ids).toContain('stato-avanzamento')
    expect(ids).not.toContain('stima')
    expect(body.find((kind: { id: string }) => kind.id === 'stato-avanzamento').audience).toBe(
      'client',
    )
  })

  it('writes a report for the client from the evidence for the client only: at first, none', async () => {
    const queued = await call(PAOLA, 'POST', 'projects/aurora/deliverables', {
      kindId: 'stato-avanzamento',
      inputs: { periodo: 'novembre 2026' },
    })
    expect(queued.status).toBe(202)
    expect(queued.body).toMatchObject({
      version: 1,
      value: { destination: 'cliente', deliverable: { status: 'writing', title: 'novembre 2026' } },
    })

    const draft = await written(queued.body.id)

    // Nothing of the project is classed for the client yet: the writing saw none of it.
    expect(seen[0]).toEqual({ state: false, costs: false, request: null })
    // Put in line, taken by the worker, written: three versions.
    expect(draft.version).toBe(3)
    expect(draft.value.deliverable).toMatchObject({
      status: 'review',
      models: { write: 'claude-test' },
    })
    expect(draft.value.deliverable.draft?.citations.map((citation) => citation.status)).toEqual([
      'file_not_found',
      'file_not_found',
    ])
    expect(draft.value.deliverable.redTeam?.holds).toBe('Le date tornano.')
  })

  it('sees a file once who may configure the project says it is for the client', async () => {
    expect(
      (
        await call(PAOLA, 'PUT', 'projects/aurora/evidence/class', {
          path: STATE,
          class: 'cliente',
        })
      ).status,
    ).toBe(200)
    const classes = (await call(PAOLA, 'GET', 'projects/aurora/evidence/classes')).body
    expect(classes).toContainEqual({ path: STATE, class: 'cliente' })
    const missing = { path: 'wiki/non-esiste.md', class: 'cliente' }
    expect((await call(PAOLA, 'PUT', 'projects/aurora/evidence/class', missing)).body).toEqual({
      error: 'evidence_not_found',
    })
    const wrong = { path: STATE, class: 'pubblica' }
    expect((await call(PAOLA, 'PUT', 'projects/aurora/evidence/class', wrong)).status).toBe(404)

    const [first] = (await call(PAOLA, 'GET', 'projects/aurora/deliverables')).body as Shared[]
    const asked = await call(PAOLA, 'POST', `projects/aurora/deliverables/${first?.id}/revisions`, {
      request: 'Rileggi lo stato del progetto.',
      expected: first?.version,
    })
    expect(asked.status).toBe(202)
    const draft = await written(first?.id ?? '')

    expect(seen[1]).toEqual({
      state: true,
      costs: false,
      request: 'Rileggi lo stato del progetto.',
    })
    const [state, costs] = draft.value.deliverable.draft?.citations ?? []
    expect(state).toMatchObject({ status: 'verified', evidence: { revision: 1 } })
    // The internal file was not there to quote: its citation does not hold, and opens nothing.
    expect(costs).toMatchObject({ status: 'file_not_found' })
    expect(costs?.evidence).toBeUndefined()
    expect(draft.value.deliverable.rounds).toHaveLength(2)
  })

  it('approves the draft a person read, and shows the other version to who read an older one', async () => {
    const [draft] = (await call(PAOLA, 'GET', 'projects/aurora/deliverables')).body as Shared[]
    const path = `projects/aurora/deliverables/${draft?.id}`
    expect((await call(PAOLA, 'GET', `${path}/word`)).body).toEqual({
      error: 'deliverable_not_ready',
    })

    const stale = await call(LUCIA, 'POST', `${path}/approval`, { expected: 1 })
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({
      error: 'conflict',
      conflict: { theirs: { version: draft?.version } },
    })

    const approved = await call(LUCIA, 'POST', `${path}/approval`, { expected: draft?.version })

    expect(approved.body).toMatchObject({
      version: (draft?.version ?? 0) + 1,
      value: { deliverable: { status: 'approved' }, approvedBy: { name: 'Lucia Bruno' } },
    })
    // Approved once: a second approval, and a change, find it no longer under review.
    const again = { expected: approved.body.version }
    expect((await call(PAOLA, 'POST', `${path}/approval`, again)).body).toEqual({
      error: 'deliverable_not_ready',
    })
    const change = { request: 'Ancora una modifica', expected: approved.body.version }
    expect((await call(PAOLA, 'POST', `${path}/revisions`, change)).body).toEqual({
      error: 'deliverable_not_ready',
    })
  })

  it('gives the approved text as a Word file, without the marks of its sources', async () => {
    const [approved] = (await call(PAOLA, 'GET', 'projects/aurora/deliverables')).body as Shared[]

    const word = await call(PAOLA, 'GET', `projects/aurora/deliverables/${approved?.id}/word`)

    expect(word.status).toBe(200)
    // A Word file is a zip: it starts with the two letters of one.
    expect(String.fromCharCode(...word.body.slice(0, 2))).toBe('PK')
  })

  it('writes a deliverable for the company from everything the project holds', async () => {
    const queued = await call(PAOLA, 'POST', 'projects/aurora/deliverables', {
      kindId: 'memoria-fatti-correnti',
      inputs: { periodo: 'novembre 2026' },
    })
    expect(queued.status).toBe(202)

    const draft = await written(queued.body.id)

    expect(draft.value.destination).toBe('interna')
    expect(seen.at(-1)).toMatchObject({ state: true, costs: true })
    expect(draft.value.deliverable.draft?.citations.map((citation) => citation.status)).toEqual([
      'verified',
      'verified',
    ])
  })

  it('keeps a writing that broke as failed, and refuses what is not a deliverable', async () => {
    const queued = await call(PAOLA, 'POST', 'projects/aurora/deliverables', {
      kindId: 'stato-avanzamento',
      inputs: { periodo: 'fallisci' },
    })
    expect((await written(queued.body.id)).value.deliverable.status).toBe('failed')

    const unknown = { kindId: 'non-esiste', inputs: {} }
    expect((await call(PAOLA, 'POST', 'projects/aurora/deliverables', unknown)).body).toEqual({
      error: 'deliverable_kind_unknown',
    })
    expect((await call(PAOLA, 'POST', 'projects/aurora/deliverables', {})).status).toBe(400)
    expect((await call(PAOLA, 'GET', 'projects/aurora/deliverables/non-esiste')).status).toBe(404)
    // A run for a deliverable that is not being written does nothing.
    await deliverables.run(
      { projectId: 'aurora', questionId: 'non-esiste' },
      { writer, views: noViews },
    )
  })

  it('writes again a writing that failed, and takes away one with no draft to keep', async () => {
    const all = (await call(PAOLA, 'GET', 'projects/aurora/deliverables')).body as Shared[]
    const failed = all.find((one) => one.value.deliverable.status === 'failed') as Shared
    const path = `projects/aurora/deliverables/${failed.id}`
    expect(failed.value.deliverable.line).toBeUndefined()

    const again = await call(PAOLA, 'POST', `${path}/retry`, { expected: failed.version })
    expect(again.status).toBe(202)
    expect(again.body.value.deliverable).toMatchObject({ status: 'writing', line: 'queued' })
    const failedAgain = await written(failed.id)
    // Asked again, taken by the worker, broken again: three versions on.
    expect(failedAgain.value.deliverable.status).toBe('failed')
    expect(failedAgain.version).toBe(failed.version + 3)

    const read = { expected: failedAgain.version }
    expect((await call(MARCO, 'DELETE', path, read)).status).toBe(403)
    // Who read an older version is shown the one there is, and nothing is taken away.
    expect((await call(LUCIA, 'DELETE', path, { expected: failed.version })).status).toBe(409)
    const left = await call(LUCIA, 'DELETE', path, read)
    expect(left.status).toBe(200)
    expect((left.body as Shared[]).map((one) => one.id)).not.toContain(failed.id)
    expect((await call(PAOLA, 'GET', path)).status).toBe(404)
    // The record is gone; who took it away stays in its history.
    const last = await database.db
      .selectFrom('shared_record_history')
      .select(['how', 'author_name', 'version'])
      .where('id', '=', failed.id)
      .orderBy('entry', 'desc')
      .executeTakeFirstOrThrow()
    expect(last).toEqual({ how: 'removed', author_name: LUCIA.name, version: failedAgain.version })
    // One with a draft is neither written again from nothing nor taken away.
    const reviewed = all.find((one) => one.value.deliverable.status !== 'failed') as Shared
    const kept = `projects/aurora/deliverables/${reviewed.id}`
    const at = { expected: reviewed.version }
    expect((await call(PAOLA, 'DELETE', kept, at)).body).toEqual({ error: 'deliverable_not_ready' })
    expect((await call(PAOLA, 'POST', `${kept}/retry`, at)).body).toEqual({
      error: 'deliverable_not_ready',
    })
  })

  it('counts every writing in the register of use, for who asked it', async () => {
    const usage = await database.db.selectFrom('llm_usage').selectAll().execute()
    expect(usage).toHaveLength(5)
    expect(usage.every((row) => row.purpose === 'deliverable' && row.person_id === PAOLA.id)).toBe(
      true,
    )
    // None is left set aside: each was counted when its writing ended.
    expect(usage.every((row) => !row.reserved)).toBe(true)
  })

  it('refuses a writing over the cap of the month, and anything to who has no role', async () => {
    // Five writings were counted at 0.4 each: under a cap of 2 the next does not fit.
    const one = { kindId: 'stato-avanzamento', inputs: { periodo: 'dicembre 2026' } }
    expect(await call(PAOLA, 'POST', 'projects/aurora/deliverables', one)).toEqual({
      status: 429,
      body: { error: 'usage_cap_reached' },
    })
    expect((await call(MARCO, 'GET', 'projects/aurora/deliverables')).status).toBe(403)
    expect((await call(MARCO, 'POST', 'projects/aurora/deliverables', one)).status).toBe(403)
    const forClient = { path: COSTS, class: 'cliente' }
    expect((await call(MARCO, 'PUT', 'projects/aurora/evidence/class', forClient)).status).toBe(403)
  })

  const noViews = {
    open: async () => {
      throw new Error('no view is opened for a run that does nothing')
    },
  }
})
