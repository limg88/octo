import {
  DomainError,
  type DomainErrorCode,
  type HoursPeriod,
  type Identity,
  type Role,
} from '@octo/domain'
import type { Clock, IdGenerator, ModelRequest, ModelRequests, RunQueue } from './ports.ts'

/** What a page of a shared project asks to read now. */
export type ReadingRequest =
  /** One feed of the project. */
  | { kind: 'feed'; feed: string }
  /** «Leggi ora»: everything the project names. */
  | { kind: 'feeding' }
  /** Brainy and Galley only, from the section of the links. */
  | { kind: 'linked' }
  /** The tracker as it is now, for the dashboard. */
  | { kind: 'snapshot' }
  /** The same, only if what the dashboard shows is old. */
  | { kind: 'refresh' }
  /** The hours logged on the tracker over a period. */
  | { kind: 'hours'; period: HoursPeriod }

/** Where a reading is: what it read when it went well, the code of why not when it did not. */
export type RequestedReadingState = {
  status: 'queued' | 'running' | 'done'
  result: unknown | null
  error: DomainErrorCode | null
  /** Who asked for it first: whoever asks the same meanwhile waits for this one. */
  by: string
}

/**
 * The readings the pages ask for, made by a worker and never inside the request that asks: a
 * reading waits in line until a worker takes it, and who asked finds its outcome when it is over.
 */
export type RequestedReadings = {
  /** Puts a reading in line; who asks one that already waits or runs is given that one. */
  ask(
    projectId: string,
    person: Identity,
    role: Role,
    asked: ReadingRequest,
  ): Promise<{ id: string }>
  /** Of anybody who works on the project: a reading is for everyone, whoever asked. */
  state(projectId: string, id: string): Promise<RequestedReadingState>
  /** Whose reading of one of some kinds waits or runs for a project; null when none does. */
  reading(
    projectId: string,
    kinds: ReadonlyArray<ReadingRequest['kind']>,
  ): Promise<{ by: string } | null>
  /** Makes a reading in line, as who asked. It never throws: a reading that failed is its outcome. */
  run(
    job: { projectId: string; questionId: string },
    read: (request: ModelRequest, asked: ReadingRequest) => Promise<unknown>,
  ): Promise<void>
  /** Closes with a failure what a worker that stopped left running; how many. */
  recover(): Promise<number>
}

export type RequestedReadingsDeps = {
  /** The requests kept with their outcome: those of the readings only. */
  requests: ModelRequests
  queue: RunQueue
  clock: Clock
  ids: IdGenerator
  /** Told a failure of a reading that is not an outcome of its source: ours to look at. */
  report?: (error: unknown) => void
}

/** What tells the readings from the requests to the model kept beside them. */
export const READING_KIND_PREFIX = 'reading.'
const FAILED: DomainErrorCode = 'feed_failed'

/** What two requests share when they are the same reading: the kind, the feed, the period. */
function kindOf(asked: ReadingRequest): string {
  const base = `${READING_KIND_PREFIX}${asked.kind}`
  if (asked.kind === 'feed') return `${base}:${asked.feed}`
  return asked.kind === 'hours' ? `${base}:${asked.period.from}..${asked.period.to}` : base
}

export function createRequestedReadings(deps: RequestedReadingsDeps): RequestedReadings {
  return {
    async ask(projectId, person, role, asked) {
      const kind = kindOf(asked)
      const pending = await deps.requests.pending(projectId, kind)
      if (pending) return { id: pending.id }
      const id = deps.ids.next()
      await deps.requests.queue({
        id,
        projectId,
        person,
        role,
        kind,
        input: asked,
        askedAt: deps.clock.now().toISOString(),
      })
      try {
        await deps.queue.send({ projectId, questionId: id, kind: 'reading' })
      } catch (error) {
        // Never put in line: closed at once, so that nobody waits for it.
        await deps.requests.finish(projectId, id, { error: FAILED })
        throw error
      }
      return { id }
    },

    async state(projectId, id) {
      const found = await deps.requests.find(projectId, id)
      if (!found?.request.kind.startsWith(READING_KIND_PREFIX)) {
        throw new DomainError('question_not_found')
      }
      return {
        status: found.status,
        result: found.result,
        error: found.error,
        by: found.request.person.name,
      }
    },

    async reading(projectId, kinds) {
      for (const kind of kinds) {
        const pending = await deps.requests.pending(projectId, `${READING_KIND_PREFIX}${kind}`)
        if (pending) return { by: pending.person.name }
      }
      return null
    },

    async run({ projectId, questionId }, read) {
      const found = await deps.requests.find(projectId, questionId)
      // Only what is still in line is read: one already taken, or closed, is left alone.
      if (!found || !(await deps.requests.running(projectId, questionId))) return
      try {
        const result = await read(found.request, found.request.input as ReadingRequest)
        await deps.requests.finish(projectId, questionId, { result: result ?? null })
      } catch (error) {
        // What the source refuses is the outcome; anything else is ours to see.
        if (!(error instanceof DomainError)) deps.report?.(error)
        const code = error instanceof DomainError ? error.code : FAILED
        await deps.requests.finish(projectId, questionId, { error: code })
      }
    },

    async recover() {
      const left = await deps.requests.interrupted()
      for (const request of left) {
        await deps.requests.finish(request.projectId, request.id, { error: FAILED })
      }
      return left.length
    },
  }
}
