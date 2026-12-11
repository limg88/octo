import {
  type AgentUsage,
  type Clock,
  createDashboardAdvice,
  createGlossary,
  type DashboardRange,
  type GlossaryAdvisor,
  type GlossaryStore,
  type IdGenerator,
  type MeetingReader,
  type ModelRequest,
  type ModelRequestState,
  type ModelRequests,
  type RunQueue,
  type RunViews,
  type SharedProjects,
  type TodayJudge,
  type TrackerAdvisor,
  type UsageRegister,
} from '@octo/application'
import {
  countedCost,
  DomainError,
  type DomainErrorCode,
  excludedFromRun,
  type Identity,
  mayHaveSpent,
  type RegisteredEvidence,
  type Role,
  type UsageBudget,
} from '@octo/domain'
import type { SectionsOnServer } from './today.ts'

/** What a person asks of Claude beside the dashboard of a shared project. */
export type AdviceAsk =
  | { kind: 'dashboard.comment'; input: DashboardRange }
  | { kind: 'dashboard.reminder'; input: { itemId: string } }
  /** The mail that waits weighed, and why what comes first matters: the page is read after. */
  | { kind: 'today.evaluate'; input: { all: boolean } }
  /** The risks the memory shows, left as candidates in the register of the project. */
  | { kind: 'risks.propose'; input: null }
  /** The recorded meetings not yet read, and what they did to the open points. */
  | { kind: 'today.close'; input: null }
  /** The pairs the transcripts heard badly, left proposed in the glossary of the project. */
  | { kind: 'glossary.propose'; input: null }

export type SharedAdviceDeps = {
  requests: ModelRequests
  usage: UsageRegister
  budget: UsageBudget
  queue: RunQueue
  projects: Pick<SharedProjects, 'byIds'>
  register: (projectId: string) => Promise<RegisteredEvidence[]>
  sections: SectionsOnServer
  /** The same sections with Claude as a run has it: only the worker asks through them. */
  sectionsWith: (judge: TodayJudge, reader?: Pick<MeetingReader, 'closing'>) => SectionsOnServer
  projectFolder: (projectId: string) => string
  clock: Clock
  ids: IdGenerator
  /** Where the glossary of a project is kept; absent: no pair is proposed here. */
  glossaryStore?: GlossaryStore
  /** Told a failure of a run that is not an outcome of the model: ours to look at. */
  report?: (error: unknown) => void
}

/** What only who runs the model has: the worker, never the server that takes the requests. */
export type AdviceRunDeps = {
  advisor: TrackerAdvisor
  judge: TodayJudge
  /** Who reads the recorded meetings; without, no day is closed. */
  reader?: Pick<MeetingReader, 'closing'>
  /** Who proposes the pairs of the glossary; without, none is proposed. */
  glossary?: GlossaryAdvisor
  views: RunViews
}

/**
 * What Claude is asked beside the pages of a shared project: the comment of a period and the
 * reminder for an item of the dashboard, the weighing of the mail of the page of the day.
 * As a question of «Chiedi»: the server sets aside the share of the person's budget and puts the
 * request in line; a worker runs it on a view of the folder and counts what it used. The numbers
 * stay the code's: the same checks of the desktop app throw away what Claude counted by itself.
 */
export type SharedAdvice = {
  /** Puts a request in line; `usage_cap_reached` when the month of the person has no room. */
  ask(projectId: string, person: Identity, role: Role, asked: AdviceAsk): Promise<{ id: string }>
  /** Where a request is; `question_not_found` for one of somebody else. */
  state(
    projectId: string,
    personId: string,
    id: string,
  ): Promise<Omit<ModelRequestState, 'request'>>
  /** Runs a request in line. It never throws for a run that failed: that is its outcome. */
  run(run: { projectId: string; questionId: string }, deps: AdviceRunDeps): Promise<void>
  /** Closes with a failure what a worker that stopped left without an outcome. */
  recover(): Promise<number>
}

const PURPOSE = 'advice'
const FAILED: DomainErrorCode = 'agent_failed'

/** A closing of the day asks who reads the meetings, and nobody else. */
const refused = async (): Promise<never> => {
  throw new DomainError('not_served')
}
const NOBODY_JUDGES: TodayJudge = { mails: refused, risks: refused, summary: refused }
/** What is asked one at a time for a project: two would read the same meetings, or the same glossary, twice. */
const ONE_AT_A_TIME = ['today.close', 'glossary.propose']
/** A request that waited this long without an outcome was lost: it no longer holds the next back. */
const LOST_AFTER_MS = 30 * 60 * 1000

const summed = (one: AgentUsage, other: AgentUsage): AgentUsage => ({
  inputTokens: one.inputTokens + other.inputTokens,
  outputTokens: one.outputTokens + other.outputTokens,
  cacheWriteTokens: one.cacheWriteTokens + other.cacheWriteTokens,
  cacheReadTokens: one.cacheReadTokens + other.cacheReadTokens,
  costUsd:
    one.costUsd === null && other.costUsd === null
      ? null
      : (one.costUsd ?? 0) + (other.costUsd ?? 0),
})

export function createSharedAdvice(deps: SharedAdviceDeps): SharedAdvice {
  /** What a run did with the model, noted while it goes: what it is then counted for. */
  type Trace = { reached: boolean; used: AgentUsage | null; model: string | null }

  async function advise(request: ModelRequest, run: AdviceRunDeps, trace: Trace): Promise<unknown> {
    const { id, projectId, person, role } = request
    const [shared] = await deps.projects.byIds([projectId])
    if (!shared) throw new DomainError('project_not_found')
    const register = await deps.register(projectId)
    const classes = new Map(register.map((evidence) => [evidence.path, evidence.class]))
    const { dashboard, project } = deps.sections(person, shared)
    const view = await run.views.open(deps.projectFolder(projectId), id, (path) =>
      excludedFromRun(path, classes.get(path), { role, destination: 'interna' }),
    )
    // The numbers are computed on the folder; Claude reads its view, and says what it used.
    const onView = <Request extends { projectFolder: string }>(asked: Request) => {
      trace.reached = true
      return {
        ...asked,
        projectFolder: view.folder,
        // An engine that reads through the desk reads this project, as this person may.
        place: { projectId, reach: { role, destination: 'interna' as const } },
        // A request may ask Claude more than once: what it used is the sum.
        onUsage: (usage: AgentUsage) => {
          trace.used = trace.used === null ? usage : summed(trace.used, usage)
        },
        onModel: (model: string) => {
          trace.model = model
        },
      }
    }
    try {
      const advice = createDashboardAdvice({
        dashboard,
        advisor: {
          comment: (asked) => run.advisor.comment(onView(asked)),
          reminder: (asked) => run.advisor.reminder(onView(asked)),
        },
        clock: deps.clock,
        author: () => person.name || null,
      })
      const asked = request as ModelRequest & AdviceAsk
      if (asked.kind === 'glossary.propose') {
        const { glossary } = run
        const store = deps.glossaryStore
        if (!glossary || !store) throw new DomainError('not_served')
        const proposing = createGlossary({
          store,
          advisor: { propose: (told) => glossary.propose(onView(told)) },
        })
        await proposing.propose(project)
        return null
      }
      if (asked.kind === 'today.close') {
        const { reader } = run
        if (!reader) throw new DomainError('not_served')
        const closing = deps.sectionsWith(NOBODY_JUDGES, {
          closing: (told) => reader.closing(onView(told)),
        })(person, shared)
        await closing.own.closeDay(project)
        return { untouched: closing.untouched() }
      }
      if (asked.kind === 'today.evaluate' || asked.kind === 'risks.propose') {
        const judge: TodayJudge = {
          mails: (told) => run.judge.mails(onView(told)),
          risks: (told) => run.judge.risks(onView(told)),
          summary: (told) => run.judge.summary(onView(told)),
          // Whose the meetings in doubt are is asked first, where who runs Claude can tell.
          ...(run.judge.meetings
            ? { meetings: (told) => run.judge.meetings?.(onView(told)) ?? Promise.resolve([]) }
            : {}),
        }
        const asking = deps.sectionsWith(judge)(person, shared)
        if (asked.kind === 'risks.propose') await asking.risks.propose(project)
        else await asking.own.evaluate(project, asked.input)
        return null
      }
      return asked.kind === 'dashboard.comment'
        ? await advice.comment(project, asked.input)
        : await advice.reminder(project, asked.input.itemId)
    } finally {
      await view.close()
    }
  }

  /**
   * Counts a run for what it used. One that does not say is counted for what was set aside,
   * unless it never reached the model: a run that may have spent is never counted for nothing.
   */
  async function count(id: string, trace: Trace, error: DomainErrorCode | null): Promise<void> {
    if (trace.used === null && !(trace.reached && mayHaveSpent(error))) {
      return deps.usage.release(id)
    }
    await deps.usage.settle(id, {
      model: trace.model,
      inputTokens: trace.used?.inputTokens ?? 0,
      outputTokens: trace.used?.outputTokens ?? 0,
      cacheWriteTokens: trace.used?.cacheWriteTokens ?? 0,
      cacheReadTokens: trace.used?.cacheReadTokens ?? 0,
      costUsd: countedCost(trace.used?.costUsd, deps.budget),
    })
  }

  return {
    async ask(projectId, person, role, asked) {
      const lostBefore = new Date(deps.clock.now().getTime() - LOST_AFTER_MS)
      // What no worker ever took is closed: it holds back no request and no share of a month.
      for (const lost of await deps.requests.forget(lostBefore, FAILED)) {
        await deps.usage.release(lost.id)
      }
      if (
        ONE_AT_A_TIME.includes(asked.kind) &&
        (await deps.requests.waiting(projectId, asked.kind, lostBefore))
      ) {
        throw new DomainError('source_busy')
      }
      const id = deps.ids.next()
      const at = deps.clock.now()
      const run = { id, personId: person.id, projectId, purpose: PURPOSE, at } as const
      if (!(await deps.usage.reserve(run, deps.budget))) throw new DomainError('usage_cap_reached')
      await deps.requests.queue({
        id,
        projectId,
        person,
        role,
        kind: asked.kind,
        input: asked.input,
        askedAt: at.toISOString(),
      })
      try {
        await deps.queue.send({ projectId, questionId: id, kind: 'advice' })
      } catch (error) {
        // Never put in line: it is closed at once, so it holds back nothing and costs nothing.
        await deps.usage.release(id)
        await deps.requests.finish(projectId, id, { error: FAILED })
        throw error
      }
      return { id }
    },

    async state(projectId, personId, id) {
      const found = await deps.requests.find(projectId, id)
      if (found?.request.person.id !== personId) throw new DomainError('question_not_found')
      return { status: found.status, result: found.result, error: found.error }
    },

    async run({ projectId, questionId }, run) {
      const found = await deps.requests.find(projectId, questionId)
      // Only what is still in line is run: one closed as lost, or already taken, is left alone.
      if (!found || !(await deps.requests.running(projectId, questionId))) return
      const trace: Trace = { reached: false, used: null, model: null }
      try {
        const result = await advise(found.request, run, trace)
        await count(questionId, trace, null)
        await deps.requests.finish(projectId, questionId, { result })
      } catch (error) {
        // What the model or the page refuses is the outcome; anything else is ours to see.
        const code = error instanceof DomainError ? error.code : FAILED
        if (!(error instanceof DomainError)) deps.report?.(error)
        await count(questionId, trace, code)
        await deps.requests.finish(projectId, questionId, { error: code })
      }
    },

    async recover() {
      const left = await deps.requests.interrupted()
      for (const request of left) {
        // Nobody knows how far the run went: it is counted as one that reached the model.
        await count(request.id, { reached: true, used: null, model: null }, FAILED)
        await deps.requests.finish(request.projectId, request.id, { error: FAILED })
      }
      return left.length
    },
  }
}
