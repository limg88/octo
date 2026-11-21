import {
  type Author,
  type CheckedAnswer,
  cleanQuestion,
  countedCost,
  DomainError,
  excludedFromRun,
  isDomainError,
  type QuestionRecord,
  type RegisteredEvidence,
  type Role,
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
  Clock,
  EvidenceContents,
  EvidenceReader,
  IdGenerator,
  RunQueue,
  RunViews,
  UsageRegister,
  WorkFolders,
} from './ports.ts'

export type SharedAskDeps = {
  asked: AskedQuestions
  usage: UsageRegister
  budget: UsageBudget
  queue: RunQueue
  acquisitions: Pick<Acquisitions, 'register' | 'revision'>
  contents: Pick<EvidenceContents, 'read'>
  evidence: EvidenceReader
  /** Where the folder of a shared project is on the server. */
  projectFolder: (projectId: string) => string
  clock: Clock
  ids: IdGenerator
  /** Told a failure of a run that is not an outcome of the model: ours to look at. */
  report?: (error: unknown) => void
}

/** What only who runs the model has: the worker, never the server that takes the questions. */
export type RunDeps = {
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
  source(projectId: string, path: string, revision: number | null): Promise<SourcePassage>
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
function withRevisions(answer: CheckedAnswer, register: readonly RegisteredEvidence[]) {
  const known = new Map(register.map((evidence) => [evidence.path, evidence]))
  return {
    ...answer,
    citations: answer.citations.map((citation) => {
      const evidence = citation.status === 'verified' ? known.get(citation.path) : undefined
      return evidence
        ? { ...citation, evidence: { id: evidence.id, revision: evidence.revision } }
        : citation
    }),
  }
}

export function createSharedAsk(deps: SharedAskDeps): SharedAsk {
  const failed = (asked: AskedQuestion): QuestionRecord => ({
    id: asked.id,
    projectId: asked.projectId,
    question: asked.question,
    askedAt: asked.askedAt,
    durationMs: deps.clock.now().getTime() - new Date(asked.askedAt).getTime(),
    answer: null,
    error: 'agent_failed',
    ...(asked.conversationId === null ? {} : { conversationId: asked.conversationId }),
  })

  async function answer(asked: AskedQuestion, run: RunDeps): Promise<QuestionRecord> {
    const { id, projectId, person, role } = asked
    const register = await deps.acquisitions.register(projectId)
    const classes = new Map(register.map((evidence) => [evidence.path, evidence.class]))
    const view = await run.views.open(deps.projectFolder(projectId), id, (path) =>
      excludedFromRun(path, classes.get(path), { role, destination: 'interna' }),
    )
    let record: QuestionRecord | null = null
    let used: AgentUsage | null = null
    try {
      const askQuestion = createAskQuestion({
        agent: run.agent,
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
        onUsage: (usage) => {
          used = usage
        },
        onProgress: (progress: AgentProgress) => void deps.asked.running(projectId, id, progress),
      })
    } finally {
      await view.close()
    }
    const written = record as QuestionRecord | null
    if (written === null) throw new Error('the question was asked and left no outcome')
    const usage = used as AgentUsage | null
    // A run that never reached the model used nothing: its share goes back to the person.
    if (usage === null && written.answer === null) await deps.usage.release(id)
    else {
      await deps.usage.settle(id, {
        model: written.model ?? null,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        cacheWriteTokens: usage?.cacheWriteTokens ?? 0,
        cacheReadTokens: usage?.cacheReadTokens ?? 0,
        costUsd: countedCost(usage?.costUsd, deps.budget),
      })
    }
    return written.answer
      ? { ...written, answer: withRevisions(written.answer, register) }
      : written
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

    async state(projectId, personId, id) {
      const found = await deps.asked.find(projectId, id)
      if (found?.asked.person.id !== personId) throw new DomainError('question_not_found')
      return found
    },

    history: (projectId, personId) => deps.asked.answered(projectId, personId),

    async source(projectId, path, revision) {
      if (revision === null) {
        const read = await deps.evidence.read(deps.projectFolder(projectId), path)
        return { text: read.kind === 'found' ? read.text : null, revision: null, current: null }
      }
      const at = await deps.acquisitions.revision(projectId, path, revision)
      const content = at === null ? null : await deps.contents.read(projectId, at.sha256)
      return {
        text: content === null ? null : new TextDecoder().decode(content),
        revision,
        current: at?.current ?? null,
      }
    },

    async run({ projectId, questionId }, run) {
      const found = await deps.asked.find(projectId, questionId)
      if (!found || found.status === 'done') return
      await deps.asked.running(projectId, questionId, null)
      try {
        await deps.asked.finish(projectId, questionId, await answer(found.asked, run))
      } catch (error) {
        // What the model refuses is an outcome of the question; anything else is ours to see.
        if (!isDomainError(error)) deps.report?.(error)
        await deps.usage.release(questionId)
        await deps.asked.finish(projectId, questionId, failed(found.asked))
      }
    },

    async recover() {
      const left = await deps.asked.interrupted()
      for (const asked of left) {
        await deps.usage.release(asked.id)
        await deps.asked.finish(asked.projectId, asked.id, failed(asked))
      }
      return left.length
    },
  }
}
