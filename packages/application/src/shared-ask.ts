import {
  type Author,
  type CheckedAnswer,
  citedPath,
  cleanQuestion,
  countedCost,
  DomainError,
  excludedFromRun,
  isUncitablePath,
  mayHaveSpent,
  openablePath,
  type PassageOrigin,
  type QuestionRecord,
  type RegisteredEvidence,
  type Role,
  sourcePathOf,
  type UsageBudget,
} from '@octo/domain'
import { createAskQuestion } from './ask-question.ts'
import type {
  Acquisitions,
  AgentProgress,
  AgentRunner,
  AgentUsage,
  AskedQuestion,
  AskedQuestions,
  AskedState,
  AskRequest,
  Clock,
  EvidenceContents,
  EvidenceReader,
  IdGenerator,
  PendingQuestion,
  ProjectTexts,
  RunQueue,
  RunViews,
  UsageRegister,
  WorkFolders,
} from './ports.ts'
import { type ConsultingDeps, openConsultations } from './question-tools.ts'

export type SharedAskDeps = {
  asked: AskedQuestions
  usage: UsageRegister
  budget: UsageBudget
  queue: RunQueue
  acquisitions: Pick<Acquisitions, 'register' | 'revision'>
  contents: Pick<EvidenceContents, 'read'>
  evidence: EvidenceReader
  /** The texts the server keeps of a project; absent: only its files are read as sources. */
  texts?: Pick<ProjectTexts, 'ofFile'>
  /** Where the folder of a shared project is on the server. */
  projectFolder: (projectId: string) => string
  clock: Clock
  ids: IdGenerator
  /** Told a failure of a run that is not an outcome of the model: ours to look at. */
  report?: (error: unknown) => void
  /** How often a run looks whether who asked wants it stopped; for the tests. */
  stopPollMs?: number
}

/** A file of a project as it was brought in: its name and its bytes. */
export type SourceOriginal = { name: string; content: Uint8Array }

/** How often a run looks whether who asked wants it stopped. */
const STOP_POLL_MS = 1_000

/** What only who runs the model has: the worker, never the server that takes the questions. */
export type RunDeps = ConsultingDeps & {
  agent: AgentRunner
  views: RunViews
  /** Where a run with calculations writes; without, none is answered with calculations. */
  work?: WorkFolders
}

export type AskInput = { question: string; conversationId: string | null; compute: boolean }

/** A source as it is read from a shared project: at a revision when one is asked. */
export type SourcePassage = {
  /** Null when the file is not there, or is not a text to read. */
  text: string | null
  /** The revision the text is of, and the one the file is at now; null: read as it is now. */
  revision: number | null
  current: number | null
}

/**
 * «Chiedi» on a shared project. The server takes the question, sets aside its share of the
 * person's budget and puts it in line; a worker runs it on a view of the folder without what the
 * run may not reach, checks the citations, notes the revision each was checked at and counts what
 * the run used. A question and its sources are of who asked, at every reading.
 */
export type SharedAsk = {
  /** Puts a question in line; `usage_cap_reached` when the month of the person has no room. */
  ask(projectId: string, person: Author, role: Role, input: AskInput): Promise<{ id: string }>
  /** Where a question is; `question_not_found` for one of somebody else. */
  state(projectId: string, personId: string, id: string): Promise<AskedState>
  history(projectId: string, personId: string): Promise<QuestionRecord[]>
  /** The questions of the person that have no outcome yet: in line, being answered or stopped. */
  pending(projectId: string, personId: string): Promise<PendingQuestion[]>
  /**
   * Stops a question for who asked it. One still in line ends at once and its share of the
   * budget goes back; one being answered ends when its worker lets go, counted as a run is.
   */
  stop(projectId: string, personId: string, id: string): Promise<void>
  source(projectId: string, path: string, revision: number | null): Promise<SourcePassage>
  /**
   * The file of a source as the register holds it now, to keep a copy of: asked by its own path
   * or by that of the text read out of it. Null when the register holds no such file, and for
   * what is never a source.
   */
  original(projectId: string, path: string): Promise<SourceOriginal | null>
  /** Answers a question in line. It never throws for a run that failed: that is its outcome. */
  run(run: { projectId: string; questionId: string }, deps: RunDeps): Promise<void>
  /** Closes with a failure what a worker that stopped left without an outcome. */
  recover(): Promise<number>
}

const PURPOSE = 'ask'

/**
 * Each citation that holds with the evidence and the revision its quote was checked against. One
 * that does not hold gets none: a source kept out of the run is not offered to be opened.
 */
export function withRevisions(answer: CheckedAnswer, register: readonly RegisteredEvidence[]) {
  const known = new Map(register.map((evidence) => [evidence.path, evidence]))
  return {
    ...answer,
    citations: answer.citations.map((citation) => {
      // A document the run read from a file of the project opens on that file, at its revision.
      const path = openablePath(citation)
      const evidence = citation.status === 'verified' && path !== null ? known.get(path) : undefined
      return evidence
        ? { ...citation, evidence: { id: evidence.id, revision: evidence.revision } }
        : citation
    }),
  }
}

/**
 * Each citation that holds on a file read outside the project for this answer, with where that
 * passage is: its file went with the view, so it has no revision to open.
 */
export function withOrigins(answer: CheckedAnswer, outside: ReadonlyMap<string, PassageOrigin>) {
  return {
    ...answer,
    citations: answer.citations.map((citation) => {
      const path = citedPath(citation)
      const origin = citation.status === 'verified' && path !== null ? outside.get(path) : undefined
      return origin ? { ...citation, origin } : citation
    }),
  }
}

export function createSharedAsk(deps: SharedAskDeps): SharedAsk {
  const failed = (
    asked: AskedQuestion,
    error: 'agent_failed' | 'agent_cancelled' = 'agent_failed',
  ): QuestionRecord => ({
    id: asked.id,
    projectId: asked.projectId,
    question: asked.question,
    askedAt: asked.askedAt,
    durationMs: deps.clock.now().getTime() - new Date(asked.askedAt).getTime(),
    answer: null,
    error,
    ...(asked.conversationId === null ? {} : { conversationId: asked.conversationId }),
  })

  /** What a run did with the model, noted while it goes: what it is then counted for. */
  type Trace = { reached: boolean; used: AgentUsage | null }

  async function answer(asked: AskedQuestion, run: RunDeps, trace: Trace) {
    const { id, projectId, person, role } = asked
    const register = await deps.acquisitions.register(projectId)
    const classes = new Map(register.map((evidence) => [evidence.path, evidence.class]))
    const view = await run.views.open(deps.projectFolder(projectId), id, (path) =>
      excludedFromRun(path, classes.get(path), { role, destination: 'interna' }),
    )
    // The tools are of who asked: what they find is written in this view, and noted with where
    // it came from, since the view goes when the run ends.
    const desk = await openConsultations(
      run,
      { projectId, personId: person.id },
      { folder: view.folder, project: deps.projectFolder(projectId), forClient: false },
      deps.report,
    )
    const reached = <Request, Answer>(asking: (request: Request) => Promise<Answer>) => {
      return (request: Request) => {
        trace.reached = true
        return asking(request)
      }
    }
    let record: QuestionRecord | null = null
    // Who asked may want the run stopped while it goes: the worker looks, and lets go.
    const stopping = new AbortController()
    const watch = setInterval(() => {
      void deps.asked
        .find(projectId, id)
        .then((now) => {
          if (now?.status === 'stopping') stopping.abort()
        })
        .catch((error: unknown) => deps.report?.(error))
    }, deps.stopPollMs ?? STOP_POLL_MS)
    try {
      const askQuestion = createAskQuestion({
        agent: {
          status: () => run.agent.status(),
          ask: reached((request: AskRequest) =>
            run.agent.ask({
              ...request,
              ...(desk.access ? { desk: desk.access } : {}),
              place: { projectId, reach: { role, destination: 'interna' } },
            }),
          ),
          compute: reached((request: AskRequest & { workFolder: string }) =>
            run.agent.compute(request),
          ),
        },
        evidence: deps.evidence,
        // The history and the outcome are of the person: nothing is read from or left in the view.
        questions: {
          list: () => deps.asked.answered(projectId, person.id),
          append: async (_folder, written) => {
            record = written
          },
        },
        clock: deps.clock,
        ids: deps.ids,
        ...(run.work ? { work: run.work } : {}),
      })
      await askQuestion({
        project: { id: projectId, name: '', folder: view.folder, addedAt: asked.askedAt },
        id,
        question: asked.question,
        conversationId: asked.conversationId,
        compute: asked.compute,
        signal: stopping.signal,
        onUsage: (usage) => {
          trace.used = usage
        },
        onProgress: (progress: AgentProgress) => void deps.asked.running(projectId, id, progress),
      })
    } finally {
      clearInterval(watch)
      desk.close()
      await view.close()
    }
    const written = record as QuestionRecord | null
    if (written === null) throw new Error('the question was asked and left no outcome')
    const consulted = desk.noted()
    return written.answer
      ? {
          ...written,
          ...consulted,
          answer: withOrigins(withRevisions(written.answer, register), desk.outside),
        }
      : { ...written, ...consulted }
  }

  /**
   * Counts a run for what it used. One that does not say is counted for what was set aside,
   * unless it never reached the model: a run that may have spent is never counted for nothing.
   */
  async function count(id: string, trace: Trace, record: QuestionRecord): Promise<void> {
    if (trace.used === null && !(trace.reached && mayHaveSpent(record.error))) {
      return deps.usage.release(id)
    }
    await deps.usage.settle(id, {
      model: record.model ?? null,
      inputTokens: trace.used?.inputTokens ?? 0,
      outputTokens: trace.used?.outputTokens ?? 0,
      cacheWriteTokens: trace.used?.cacheWriteTokens ?? 0,
      cacheReadTokens: trace.used?.cacheReadTokens ?? 0,
      costUsd: countedCost(trace.used?.costUsd, deps.budget),
    })
  }

  /**
   * Closes a question nobody is answering any more. Nobody knows how far its run went: it is
   * counted as one that reached the model.
   */
  async function close(asked: AskedQuestion, error: 'agent_failed' | 'agent_cancelled') {
    const record = failed(asked, error)
    await count(asked.id, { reached: true, used: null }, record)
    await deps.asked.finish(asked.projectId, asked.id, record)
  }

  const state = async (projectId: string, personId: string, id: string): Promise<AskedState> => {
    const found = await deps.asked.find(projectId, id)
    if (found?.asked.person.id !== personId) throw new DomainError('question_not_found')
    return found
  }

  /**
   * A text the server keeps with no file beside it (read from a service, or brought as a text):
   * what was kept of it, laid out to be read. Null when there is none, or it is never a source.
   */
  async function keptText(projectId: string, path: string): Promise<string | null> {
    if (isUncitablePath(path) || !deps.texts) return null
    const kept = await deps.texts.ofFile(projectId, path)
    if (kept.length === 0) return null
    return kept
      .map(({ text, passages }) => {
        const parts = passages.map((passage) => passage.text.trim())
        // A text that opens with its own heading is not given a second one.
        return (parts[0]?.startsWith('#') ? parts : [`# ${text.title}`, ...parts]).join('\n\n')
      })
      .join('\n\n')
      .concat('\n')
  }
  return {
    async ask(projectId, person, role, input) {
      const question = cleanQuestion(input.question)
      const id = deps.ids.next()
      const at = deps.clock.now()
      const run = { id, personId: person.id, projectId, purpose: PURPOSE, at } as const
      if (!(await deps.usage.reserve(run, deps.budget))) throw new DomainError('usage_cap_reached')
      await deps.asked.queue({
        id,
        projectId,
        person,
        role,
        question,
        conversationId: input.conversationId,
        compute: input.compute,
        askedAt: at.toISOString(),
      })
      await deps.queue.send({ projectId, questionId: id })
      return { id }
    },

    state,

    history: (projectId, personId) => deps.asked.answered(projectId, personId),

    async pending(projectId, personId) {
      const waiting = await deps.asked.pending(projectId, personId)
      return waiting.flatMap(({ asked, status, progress }) =>
        status === 'done'
          ? []
          : [
              {
                id: asked.id,
                question: asked.question,
                conversationId: asked.conversationId,
                askedAt: asked.askedAt,
                status,
                progress,
              },
            ],
      )
    },

    async stop(projectId, personId, id) {
      const found = await state(projectId, personId, id)
      const stopped = await deps.asked.stop(projectId, id, failed(found.asked, 'agent_cancelled'))
      // It never left the line: nothing was spent, and the whole share goes back.
      if (stopped === 'closed') await deps.usage.release(id)
    },

    async source(projectId, path, revision) {
      if (revision === null) {
        const read = await deps.evidence.read(deps.projectFolder(projectId), path)
        const text = read.kind === 'found' ? read.text : await keptText(projectId, path)
        return { text, revision: null, current: null }
      }
      // The same rule as for the file as it is now: what is never a source has no revision to
      // open either, whoever asks.
      const at = isUncitablePath(path)
        ? null
        : await deps.acquisitions.revision(projectId, path, revision)
      const content = at === null ? null : await deps.contents.read(projectId, at.sha256)
      return {
        text: content === null ? null : new TextDecoder().decode(content),
        revision,
        current: at?.current ?? null,
      }
    },

    async original(projectId, path) {
      // A text read out of a document stands for it: who asks for it wants the document.
      const wanted = [sourcePathOf(path), path].filter(
        (one): one is string => one !== null && !isUncitablePath(one),
      )
      const register = await deps.acquisitions.register(projectId)
      const held = wanted
        .map((one) => register.find((evidence) => evidence.path === one))
        .find((evidence) => evidence !== undefined)
      if (!held) return null
      const content = await deps.contents.read(projectId, held.sha256)
      const name = held.path.slice(held.path.lastIndexOf('/') + 1)
      return content === null ? null : { name, content }
    },

    async run({ projectId, questionId }, run) {
      const found = await deps.asked.find(projectId, questionId)
      if (!found || found.status === 'done') return
      // Asked to stop while a worker that is gone was answering it: there is nothing to let go.
      if (found.status === 'stopping') return close(found.asked, 'agent_cancelled')
      // Stopped while it waited in line: it has its outcome, and is not run.
      if (!(await deps.asked.running(projectId, questionId, null))) return
      const trace: Trace = { reached: false, used: null }
      let record: QuestionRecord
      try {
        record = await answer(found.asked, run, trace)
      } catch (error) {
        // What the model refuses is an outcome of the question; anything else is ours to see.
        deps.report?.(error)
        record = failed(found.asked)
      }
      await count(questionId, trace, record)
      await deps.asked.finish(projectId, questionId, record)
    },

    async recover() {
      const left = await deps.asked.interrupted()
      for (const asked of left) await close(asked, 'agent_failed')
      return left.length
    },
  }
}
