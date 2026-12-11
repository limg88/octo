import {
  type Author,
  addOpenPoint,
  answerPointCheck,
  type Conflict,
  ConflictError,
  DomainError,
  type HistoryEntry,
  NO_OPEN_POINTS,
  OPEN_POINTS_FILE,
  type OpenPoint,
  type OpenPointChange,
  type OpenPointRegister,
  openPointsMarkdown,
  type PointCheck,
  romeDateString,
  updateOpenPoint,
  type Versioned,
} from '@octo/domain'
import type { OpenPointInput } from './open-points.ts'
import type { Clock, ProjectProjection, SharedRecords } from './ports.ts'

const KIND = 'open_point'
/** What the closing of the day knows of a project: one record, of everybody who works on it. */
const CLOSING = 'day_closing'
const CLOSING_ID = 'closing'
type ClosingState = Pick<
  OpenPointRegister,
  'readMeetings' | 'readMails' | 'closedDay' | 'closedAt' | 'closedBy'
>
const closingOf = (register: OpenPointRegister): ClosingState => ({
  readMeetings: register.readMeetings,
  readMails: register.readMails,
  closedDay: register.closedDay,
  closedAt: register.closedAt,
  closedBy: register.closedBy,
})
/**
 * A point as it is kept: a question about a meeting held and not recorded is worked out when the
 * points are read, and never written by itself.
 */
const kept = (point: OpenPoint): OpenPoint =>
  point.check?.why === 'not_recorded' ? { ...point, check: null } : point
const same = (one: unknown, other: unknown): boolean =>
  JSON.stringify(one) === JSON.stringify(other)

/** The open points of a shared project with the version each one is at. */
export type SharedPointsView = {
  register: OpenPointRegister
  versions: Record<string, number>
  /** The version the closing of the day is at; 0 while no day was ever closed. */
  closing: number
}

/**
 * The open points of a shared project, written by several people. Each point has its version: a
 * change says the version its author read and, when the point moved on meanwhile, nothing is
 * written and both versions are given back. Who is shown them chooses, and the history keeps who
 * chose what. After every writing the points are written again as a text of the project.
 */
export type SharedPoints = {
  view(projectId: string): Promise<SharedPointsView>
  add(projectId: string, author: Author, input: OpenPointInput): Promise<SharedPointsView>
  /**
   * Changes a point read at `expected`. `resolving`: the author was shown the version in the
   * store beside their own and keeps their own; the history says so. Throws a `ConflictError`
   * when the point is no longer at `expected`.
   */
  update(
    projectId: string,
    author: Author,
    pointId: string,
    change: OpenPointChange,
    expected: number,
    resolving?: boolean,
  ): Promise<SharedPointsView>
  /** The author was shown two versions and keeps the one in the store: only the history changes. */
  keepTheirs(projectId: string, author: Author, pointId: string, version: number): Promise<void>
  history(projectId: string, pointId: string): Promise<HistoryEntry<OpenPoint>[]>
  /**
   * The answer to what a point waits for: closed, or still open with the answer kept. `check` is
   * the question as the page showed it, for one that was worked out and never written.
   */
  confirm(
    projectId: string,
    author: Author,
    pointId: string,
    answer: { resolved: boolean; check: PointCheck | null },
    expected: number,
  ): Promise<SharedPointsView>
  /**
   * Keeps what a closing of the day worked out from the points as they were `read`: each point
   * that changed at the version it was read at, the new ones as new. A point somebody changed
   * meanwhile is left as they wrote it, and counted as untouched.
   */
  close(
    projectId: string,
    author: Author,
    read: SharedPointsView,
    next: OpenPointRegister,
  ): Promise<{ view: SharedPointsView; untouched: number }>
}

export type SharedPointsDeps = {
  records: SharedRecords
  projection: ProjectProjection
  clock: Clock
}

export function createSharedPoints(deps: SharedPointsDeps): SharedPoints {
  const { records } = deps
  const stored = (projectId: string) =>
    records.list(projectId, KIND) as Promise<Versioned<OpenPoint>[]>

  const listed = (
    points: readonly Versioned<OpenPoint>[],
    closing: Versioned<ClosingState> | undefined,
  ): SharedPointsView => ({
    register: { ...NO_OPEN_POINTS, ...closing?.value, points: points.map((point) => point.value) },
    versions: Object.fromEntries(points.map((point) => [point.id, point.version])),
    closing: closing?.version ?? 0,
  })
  const viewOf = (points: readonly Versioned<OpenPoint>[]): SharedPointsView =>
    listed(points, undefined)
  /** The points with what the closing of the day knows of them. */
  async function whole(projectId: string): Promise<SharedPointsView> {
    const [closing] = (await records.list(projectId, CLOSING)) as Versioned<ClosingState>[]
    return listed(await stored(projectId), closing)
  }

  /** The view after a writing, written also as the text the agent reads and cites. */
  async function published(projectId: string): Promise<SharedPointsView> {
    const view = await whole(projectId)
    await deps.projection.write(projectId, OPEN_POINTS_FILE, openPointsMarkdown(view.register))
    return view
  }

  async function found(projectId: string, pointId: string): Promise<Versioned<OpenPoint>> {
    const point = (await stored(projectId)).find((candidate) => candidate.id === pointId)
    if (!point) throw new DomainError('open_point_invalid', pointId)
    return point
  }

  return {
    view: whole,

    async add(projectId, author, input) {
      const now = deps.clock.now()
      const before = viewOf(await stored(projectId)).register
      const origin = input.signal ? 'signal' : 'pm'
      const after = addOpenPoint(before, { ...input, origin }, romeDateString(now))
      const added = after.points.find((point) => !before.points.includes(point))
      if (!added) throw new DomainError('open_point_invalid', 'title')
      const written = await records.write(
        projectId,
        KIND,
        { id: added.id, value: added, expected: 0 },
        { author, at: now, how: 'written', over: null },
      )
      // Somebody opened the very same point a moment before: it is there, and that is enough.
      if (written === null) return viewOf(await stored(projectId))
      return published(projectId)
    },

    async update(projectId, author, pointId, change, expected, resolving = false) {
      const now = deps.clock.now()
      const theirs = await found(projectId, pointId)
      const changed = updateOpenPoint(
        { ...NO_OPEN_POINTS, points: [theirs.value] },
        pointId,
        change,
        romeDateString(now),
      ).points[0]
      if (!changed) throw new DomainError('open_point_invalid', pointId)
      const conflict: Conflict<OpenPoint> = { id: pointId, theirs, mine: changed }
      if (theirs.version !== expected) throw new ConflictError(conflict)
      const written = await records.write(
        projectId,
        KIND,
        { id: pointId, value: changed, expected },
        {
          author,
          at: now,
          how: resolving ? 'chose_mine' : 'written',
          over: resolving ? theirs.author : null,
        },
      )
      // Written by somebody else between the reading above and this writing.
      if (written === null) {
        throw new ConflictError({ ...conflict, theirs: await found(projectId, pointId) })
      }
      return published(projectId)
    },

    async keepTheirs(projectId, author, pointId, version) {
      const theirs = await found(projectId, pointId)
      // The version shown is no longer the one in the store: the choice was about another one.
      if (theirs.version !== version) {
        throw new ConflictError({ id: pointId, theirs, mine: theirs.value })
      }
      await records.note(projectId, KIND, theirs, {
        author,
        at: deps.clock.now(),
        how: 'chose_theirs',
        over: theirs.author,
      })
    },

    history: (projectId, pointId) =>
      records.history(projectId, KIND, pointId) as Promise<HistoryEntry<OpenPoint>[]>,

    async confirm(projectId, author, pointId, answer, expected) {
      const now = deps.clock.now()
      const theirs = await found(projectId, pointId)
      const asked = { ...theirs.value, check: theirs.value.check ?? answer.check }
      const [answered] = answerPointCheck(
        { ...NO_OPEN_POINTS, points: [asked] },
        pointId,
        answer.resolved,
        romeDateString(now),
      ).points
      if (!answered || asked.check === null) throw new DomainError('open_point_invalid', pointId)
      const conflict: Conflict<OpenPoint> = { id: pointId, theirs, mine: answered }
      const written =
        theirs.version === expected
          ? await records.write(
              projectId,
              KIND,
              { id: pointId, value: answered, expected },
              { author, at: now, how: 'written', over: null },
            )
          : null
      if (written === null) throw new ConflictError(conflict)
      return published(projectId)
    },

    async close(projectId, author, read, next) {
      const by = { author, at: deps.clock.now(), how: 'written', over: null } as const
      const before = new Map(read.register.points.map((point) => [point.id, point]))
      let untouched = 0
      let changed = false
      for (const point of next.points.map(kept)) {
        const was = before.get(point.id)
        if (was !== undefined && same(was, point)) continue
        const expected = was === undefined ? 0 : (read.versions[point.id] ?? 0)
        const written = await records.write(
          projectId,
          KIND,
          { id: point.id, value: point, expected },
          by,
        )
        // Somebody changed it while the meetings were read: their word stays.
        if (written === null) untouched += 1
        else changed = true
      }
      if (!same(closingOf(read.register), closingOf(next))) {
        const record = { id: CLOSING_ID, value: closingOf(next), expected: read.closing }
        changed = (await records.write(projectId, CLOSING, record, by)) !== null || changed
      }
      return { view: changed ? await published(projectId) : await whole(projectId), untouched }
    },
  }
}
