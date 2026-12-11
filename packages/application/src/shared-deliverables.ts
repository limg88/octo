import {
  type Author,
  type CheckedAnswer,
  type ClassifiedFile,
  type Conflict,
  ConflictError,
  checkAnswer,
  citedPath,
  cleanInputs,
  countedCost,
  type Deliverable,
  type DeliverableDraft,
  type DeliverableKind,
  DomainError,
  type DomainErrorCode,
  EVIDENCE_CLASSES,
  type Evidence,
  type EvidenceClass,
  excludedFromRun,
  isDomainError,
  mayHaveSpent,
  neverForClient,
  type Role,
  type UsageBudget,
  type Versioned,
  withoutMarkers,
} from '@octo/domain'
import type {
  Acquisitions,
  Clock,
  DeliverableWriter,
  DocumentRenderer,
  EvidenceReader,
  IdGenerator,
  ProjectTexts,
  RunQueue,
  RunViews,
  SharedRecords,
  ShippedCatalog,
  UsageRegister,
} from './ports.ts'
import { type ConsultingDeps, openConsultations } from './question-tools.ts'
import { withOrigins, withRevisions } from './shared-ask.ts'

/** A deliverable of a shared project: what is written, for whom, and who asked the last writing. */
export type SharedDeliverable = {
  deliverable: Deliverable
  /** Who it is for: one for the client is written from the evidence for the client only. */
  destination: EvidenceClass
  /** Who asked the writing that runs or ran last, with the role that let them. */
  asked: { by: Author; role: Role; request: string | null; runId: string }
  approvedBy: Author | null
}

export type SharedDeliverablesDeps = {
  shipped: ShippedCatalog
  records: SharedRecords
  usage: UsageRegister
  budget: UsageBudget
  queue: RunQueue
  acquisitions: Pick<Acquisitions, 'register' | 'classify'>
  /** The texts kept beside the register: one brought from a folder is known only here. */
  texts: Pick<ProjectTexts, 'files'>
  evidence: EvidenceReader
  renderer: Pick<DocumentRenderer, 'word'>
  projectFolder: (projectId: string) => string
  clock: Clock
  ids: IdGenerator
  /** Told a failure of a run that is not an outcome of the model: ours to look at. */
  report?: (error: unknown) => void
}

/**
 * What only who runs the model has: the worker. With its desk a draft may ask Brainy and Galley
 * as who asked the writing; the reading that attacks it reads the same view and asks nothing.
 */
export type WritingDeps = ConsultingDeps & { writer: DeliverableWriter; views: RunViews }

/**
 * The deliverables of a shared project. A writing is put in line as a question is; a worker
 * writes the draft on a view of the folder for its destination (a draft for the client never
 * sees internal evidence), checks its citations and has it read again by the red team. The
 * deliverable has a version: who approves, or asks a change, says the version they read, and is
 * shown the other when somebody moved first. An approved one becomes a Word file on request.
 */
export type SharedDeliverables = {
  /** The kinds the server writes: those of Octo that need no calculation. */
  catalog(): Promise<DeliverableKind[]>
  list(projectId: string): Promise<Versioned<SharedDeliverable>[]>
  get(projectId: string, id: string): Promise<Versioned<SharedDeliverable>>
  start(
    projectId: string,
    person: Author,
    role: Role,
    input: { kindId: string; inputs: Readonly<Record<string, string>> },
  ): Promise<Versioned<SharedDeliverable>>
  /** Asks the draft again with a change in words; only a draft under review, at `expected`. */
  revise(
    projectId: string,
    person: Author,
    role: Role,
    id: string,
    request: string,
    expected: number,
  ): Promise<Versioned<SharedDeliverable>>
  /** Approves the draft read at `expected`; `ConflictError` when it is no longer there. */
  approve(
    projectId: string,
    person: Author,
    id: string,
    expected: number,
  ): Promise<Versioned<SharedDeliverable>>
  /**
   * Puts in line again a deliverable whose writing failed, read at `expected`, with what it was
   * asked the first time. `deliverable_not_ready` for one that did not fail.
   */
  retry(
    projectId: string,
    person: Author,
    role: Role,
    id: string,
    expected: number,
  ): Promise<Versioned<SharedDeliverable>>
  /**
   * Takes away, as who asks and at the version they read, a deliverable that has no draft to
   * keep: one that failed with none, or a first writing with no outcome yet (its run is counted
   * as recover counts it). `deliverable_not_ready` for any other: a draft is never lost this way.
   */
  remove(projectId: string, person: Author, id: string, expected: number): Promise<void>
  /** The approved text as a Word file. `deliverable_not_ready` before the approval. */
  word(projectId: string, id: string): Promise<{ name: string; bytes: Uint8Array }>
  /** Who each file of the project may be shown to: the evidence of the register and the texts. */
  classes(projectId: string): Promise<ClassifiedFile[]>
  /** Says who a file of the project may be shown to. `evidence_not_found` for no such file. */
  classify(projectId: string, path: string, evidenceClass: string): Promise<void>
  /** Writes a deliverable in line. It never throws for a writing that failed: that is its outcome. */
  run(run: { projectId: string; questionId: string }, deps: WritingDeps): Promise<void>
  /**
   * Closes the writings a worker took and left without an outcome, in the projects given: a
   * first draft failed, a change leaves the draft that was being reviewed. One still in line is
   * left there: the line gives it to a worker. Says how many it closed.
   */
  recover(projectIds: readonly string[]): Promise<number>
}

const KIND = 'deliverable'
const PURPOSE = 'deliverable'
const TITLE_FIELDS = ['tema', 'periodo', 'riunione'] as const
const NOT_REVIEWABLE: DomainErrorCode = 'deliverable_not_ready'
/** What a writing ends with when the worker writing it stopped: as a question left the same way. */
const INTERRUPTED: DomainErrorCode = 'agent_failed'

/** A writing with its outcome is in no line any more. */
const withoutLine = ({ line: _line, ...deliverable }: Deliverable): Deliverable => deliverable

export function createSharedDeliverables(deps: SharedDeliverablesDeps): SharedDeliverables {
  const now = (): Date => deps.clock.now()

  async function catalog(): Promise<DeliverableKind[]> {
    // No calculation runs on the server: a kind that needs one is written on a computer.
    return (await deps.shipped.kinds()).filter((kind) => kind.calculation === undefined)
  }
  async function kindOf(id: string): Promise<DeliverableKind> {
    const kind = (await catalog()).find((candidate) => candidate.id === id)
    if (!kind) throw new DomainError('deliverable_kind_unknown')
    return kind
  }
  const all = (projectId: string) =>
    deps.records.list(projectId, KIND) as Promise<Versioned<SharedDeliverable>[]>

  async function get(projectId: string, id: string): Promise<Versioned<SharedDeliverable>> {
    const found = (await all(projectId)).find((one) => one.id === id)
    if (!found) throw new DomainError('deliverable_not_found')
    return found
  }

  /** Writes the next version of a deliverable read at `expected`, or shows who moved first. */
  async function write(
    projectId: string,
    author: Author,
    read: Versioned<SharedDeliverable>,
    value: SharedDeliverable,
    expected: number,
  ): Promise<Versioned<SharedDeliverable>> {
    const conflict: Conflict<SharedDeliverable> = { id: read.id, theirs: read, mine: value }
    if (read.version !== expected) throw new ConflictError(conflict)
    const written = await deps.records.write(
      projectId,
      KIND,
      { id: read.id, value, expected },
      { author, at: now(), how: 'written', over: null },
    )
    if (written === null) {
      throw new ConflictError({ ...conflict, theirs: await get(projectId, read.id) })
    }
    return written as Versioned<SharedDeliverable>
  }

  /** Sets aside the share of a writing for who asks it; gives the name it is counted under. */
  async function reserve(projectId: string, person: Author, id: string): Promise<string> {
    const runId = `${id}/${deps.ids.next()}`
    const run = { id: runId, personId: person.id, projectId, purpose: PURPOSE, at: now() } as const
    if (!(await deps.usage.reserve(run, deps.budget))) throw new DomainError('usage_cap_reached')
    return runId
  }
  const inLine = (projectId: string, id: string): Promise<void> =>
    deps.queue.send({ projectId, questionId: id, kind: KIND })
  /** A run nobody knows the end of: it is counted as one that reached the model. */
  const countWhole = (runId: string): Promise<void> =>
    deps.usage.settle(runId, {
      model: null,
      inputTokens: 0,
      outputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      costUsd: countedCost(null, deps.budget),
    })

  /** The sources a draft cites, read from the view of its run: what is not there is not found. */
  async function check(folder: string, draft: DeliverableDraft): Promise<CheckedAnswer> {
    const paths = [...new Set(draft.citations.flatMap((citation) => citedPath(citation) ?? []))]
    const read = await Promise.all(
      paths.map(
        async (path): Promise<[string, Evidence]> => [path, await deps.evidence.read(folder, path)],
      ),
    )
    return checkAnswer(draft, new Map(read), [], draft.read ?? [])
  }

  async function written(shared: SharedDeliverable, projectId: string, run: WritingDeps) {
    const { deliverable, destination, asked } = shared
    const startedAt = now()
    const round = (error: DomainErrorCode | null) => ({
      at: startedAt.toISOString(),
      request: asked.request,
      durationMs: now().getTime() - startedAt.getTime(),
      error,
    })
    const previous = deliverable.written
    const register = await deps.acquisitions.register(projectId)
    const classes = new Map(register.map((evidence) => [evidence.path, evidence.class]))
    const view = await run.views.open(deps.projectFolder(projectId), deliverable.id, (path) =>
      excludedFromRun(path, classes.get(path), { role: asked.role, destination }),
    )
    // What the tools find for a draft for the client is what is marked for the client alone.
    const desk = await openConsultations(
      run,
      { projectId, personId: asked.by.id },
      {
        folder: view.folder,
        project: deps.projectFolder(projectId),
        forClient: destination === 'cliente',
      },
      deps.report,
    )
    try {
      const kind = await kindOf(deliverable.kindId)
      const models: NonNullable<Deliverable['models']> = { write: null, review: null }
      const place = { projectId, reach: { role: asked.role, destination } }
      const draft = await run.writer.draft({
        projectFolder: view.folder,
        place,
        kind,
        projectInstructions: null,
        inputs: deliverable.inputs,
        revision: previous && asked.request ? { draft: previous, request: asked.request } : null,
        onModel: (used) => {
          models.write = used
        },
        ...(desk.access ? { desk: desk.access } : {}),
      })
      // Nothing more is asked: the reading that follows has the files of the view alone.
      desk.close()
      const checked = withOrigins(
        withRevisions(await check(view.folder, draft), register),
        desk.outside,
      )
      const { consultations: _asked, unlinked: _unlinked, ...kept } = deliverable
      const redTeam = await run.writer.redTeam({
        projectFolder: view.folder,
        place,
        kind,
        text: withoutMarkers(checked.text),
        onModel: (used) => {
          models.review = used
        },
      })
      return {
        ...kept,
        ...desk.noted(),
        status: 'review' as const,
        draft: checked,
        written: draft,
        redTeam,
        models,
        readyAt: now().toISOString(),
        rounds: [...deliverable.rounds, round(null)],
      }
    } catch (error) {
      if (!isDomainError(error)) throw error
      // A change that failed leaves the draft that was being reviewed as it was.
      return {
        ...deliverable,
        status: previous ? ('review' as const) : ('failed' as const),
        rounds: [...deliverable.rounds, round(error.code)],
      }
    } finally {
      desk.close()
      await view.close()
    }
  }

  return {
    catalog,
    list: all,
    get,

    async start(projectId, person, role, input) {
      const kind = await kindOf(input.kindId)
      const inputs = cleanInputs(kind, input.inputs)
      const id = deps.ids.next()
      const deliverable: Deliverable = {
        id,
        projectId,
        kindId: kind.id,
        title: TITLE_FIELDS.map((key) => inputs[key]).find(Boolean) ?? kind.title,
        inputs,
        status: 'writing',
        line: 'queued',
        createdAt: now().toISOString(),
        rounds: [],
        draft: null,
        written: null,
        redTeam: null,
        readyAt: null,
        reviewMs: 0,
        approvedAt: null,
        files: [],
      }
      const value: SharedDeliverable = {
        deliverable,
        destination: kind.audience === 'client' ? 'cliente' : 'interna',
        asked: { by: person, role, request: null, runId: await reserve(projectId, person, id) },
        approvedBy: null,
      }
      const first = await deps.records.write(
        projectId,
        KIND,
        { id, value, expected: 0 },
        { author: person, at: now(), how: 'written', over: null },
      )
      await inLine(projectId, id)
      return first as Versioned<SharedDeliverable>
    },

    async revise(projectId, person, role, id, request, expected) {
      const read = await get(projectId, id)
      const words = request.trim()
      if (read.value.deliverable.status !== 'review' || words === '') {
        throw new DomainError(NOT_REVIEWABLE)
      }
      if (read.version !== expected) {
        throw new ConflictError({ id, theirs: read, mine: read.value })
      }
      const runId = await reserve(projectId, person, id)
      const value: SharedDeliverable = {
        ...read.value,
        deliverable: { ...read.value.deliverable, status: 'writing', line: 'queued' },
        asked: { by: person, role, request: words, runId },
      }
      try {
        const next = await write(projectId, person, read, value, expected)
        await inLine(projectId, id)
        return next
      } catch (error) {
        // Somebody moved first: nothing runs, and what was set aside goes back.
        await deps.usage.release(runId)
        throw error
      }
    },

    async retry(projectId, person, role, id, expected) {
      const read = await get(projectId, id)
      if (read.value.deliverable.status !== 'failed') throw new DomainError(NOT_REVIEWABLE)
      if (read.version !== expected) {
        throw new ConflictError({ id, theirs: read, mine: read.value })
      }
      const runId = await reserve(projectId, person, id)
      const value: SharedDeliverable = {
        ...read.value,
        deliverable: { ...read.value.deliverable, status: 'writing', line: 'queued' },
        asked: { by: person, role, request: null, runId },
      }
      try {
        const next = await write(projectId, person, read, value, expected)
        await inLine(projectId, id)
        return next
      } catch (error) {
        await deps.usage.release(runId)
        throw error
      }
    },

    async remove(projectId, person, id, expected) {
      const read = await get(projectId, id)
      const { status, line, written: drafted } = read.value.deliverable
      // A change being written still has the draft it started from: that one is not taken away.
      const draftless = (status === 'failed' || status === 'writing') && drafted === null
      if (!draftless) throw new DomainError(NOT_REVIEWABLE)
      const conflict: Conflict<SharedDeliverable> = { id, theirs: read, mine: read.value }
      if (read.version !== expected) throw new ConflictError(conflict)
      const gone = await deps.records.remove(
        projectId,
        KIND,
        { id, expected },
        { author: person, at: now() },
      )
      if (!gone) throw new ConflictError({ ...conflict, theirs: await get(projectId, id) })
      if (status !== 'writing') return
      // Never taken: nothing was spent. Taken: nobody knows how far the run went.
      if (line === 'queued') await deps.usage.release(read.value.asked.runId)
      else await countWhole(read.value.asked.runId)
    },

    async approve(projectId, person, id, expected) {
      const read = await get(projectId, id)
      if (read.value.deliverable.status !== 'review') throw new DomainError(NOT_REVIEWABLE)
      const value: SharedDeliverable = {
        ...read.value,
        deliverable: {
          ...read.value.deliverable,
          status: 'approved',
          approvedAt: now().toISOString(),
        },
        approvedBy: person,
      }
      return write(projectId, person, read, value, expected)
    },

    async word(projectId, id) {
      const { deliverable } = (await get(projectId, id)).value
      if (deliverable.status !== 'approved' || deliverable.draft === null) {
        throw new DomainError(NOT_REVIEWABLE)
      }
      const text = withoutMarkers(deliverable.draft.text)
      return {
        name: `${deliverable.title}.docx`,
        bytes: await deps.renderer.word(deliverable.title, text),
      }
    },

    async classes(projectId) {
      const [register, texts] = await Promise.all([
        deps.acquisitions.register(projectId),
        deps.texts.files(projectId),
      ])
      // The register says it for a file it holds; a text with no evidence says its own.
      const classes = new Map<string, string | undefined>(
        texts.map((file) => [file.path, file.class]),
      )
      for (const evidence of register) classes.set(evidence.path, evidence.class)
      const sources = new Map(register.map((evidence) => [evidence.path, evidence.source]))
      const titles = new Map(texts.map((file) => [file.path, file.title]))
      return [...classes]
        .filter(([path]) => !neverForClient({ path, source: sources.get(path) }))
        .map(([path, as]) => {
          const title = titles.get(path)
          return { path, class: as, ...(title === undefined ? {} : { title }) }
        })
        .sort((one, other) => one.path.localeCompare(other.path))
    },

    async classify(projectId, path, evidenceClass) {
      if (!EVIDENCE_CLASSES.includes(evidenceClass as EvidenceClass)) {
        throw new DomainError('evidence_not_found')
      }
      // What is never for the client is not in the list either: for who asks it is not there.
      const register = await deps.acquisitions.register(projectId)
      const source = register.find((evidence) => evidence.path === path)?.source
      if (neverForClient({ path, source })) throw new DomainError('evidence_not_found')
      if (!(await deps.acquisitions.classify(projectId, path, evidenceClass))) {
        throw new DomainError('evidence_not_found')
      }
    },

    async run({ projectId, questionId }, run) {
      const queued = (await all(projectId)).find((one) => one.id === questionId)
      if (!queued || queued.value.deliverable.status !== 'writing') return
      const by = { author: queued.value.asked.by, at: now(), how: 'written', over: null } as const
      // Taken: from here on the writing is of this worker, and a start of one closes it.
      const taking = {
        ...queued.value,
        deliverable: { ...queued.value.deliverable, line: 'running' as const },
      }
      const read = (await deps.records.write(
        projectId,
        KIND,
        { id: queued.id, value: taking, expected: queued.version },
        by,
      )) as Versioned<SharedDeliverable> | null
      // Somebody moved it meanwhile: it is no longer this writing.
      if (read === null) return
      let deliverable: Deliverable
      try {
        deliverable = withoutLine(await written(read.value, projectId, run))
      } catch (error) {
        deps.report?.(error)
        deliverable = withoutLine({ ...read.value.deliverable, status: 'failed' })
      }
      // The writer does not say what it used: a writing that reached the model is counted for
      // what was set aside, and one that never did gives it back.
      const failure = deliverable.rounds.at(-1)?.error ?? null
      if (
        deliverable.rounds.length > read.value.deliverable.rounds.length &&
        !mayHaveSpent(failure)
      ) {
        await deps.usage.release(read.value.asked.runId)
      } else {
        await deps.usage.settle(read.value.asked.runId, {
          model: deliverable.models?.write ?? null,
          inputTokens: 0,
          outputTokens: 0,
          cacheWriteTokens: 0,
          cacheReadTokens: 0,
          costUsd: countedCost(null, deps.budget),
        })
      }
      // The writing is of who asked it; a deliverable somebody else moved meanwhile is left.
      await deps.records
        .write(
          projectId,
          KIND,
          { id: read.id, value: { ...read.value, deliverable }, expected: read.version },
          { author: read.value.asked.by, at: now(), how: 'written', over: null },
        )
        .catch((error: unknown) => deps.report?.(error))
    },

    async recover(projectIds) {
      let closed = 0
      for (const projectId of projectIds) {
        // One written before the line was said is taken for one a worker held.
        const left = (await all(projectId)).filter(
          ({ value }) =>
            value.deliverable.status === 'writing' && value.deliverable.line !== 'queued',
        )
        for (const read of left) {
          const { deliverable, asked } = read.value
          const interrupted = {
            at: now().toISOString(),
            request: asked.request,
            durationMs: 0,
            error: INTERRUPTED,
          }
          await countWhole(asked.runId)
          const value = {
            ...read.value,
            deliverable: withoutLine({
              ...deliverable,
              status: deliverable.written ? ('review' as const) : ('failed' as const),
              rounds: [...deliverable.rounds, interrupted],
            }),
          }
          const written = await deps.records.write(
            projectId,
            KIND,
            { id: read.id, value, expected: read.version },
            { author: asked.by, at: now(), how: 'written', over: null },
          )
          if (written) closed += 1
        }
      }
      return closed
    },
  }
}
