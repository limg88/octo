import {
  type Author,
  addOpenPoint,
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
  romeDateString,
  updateOpenPoint,
  type Versioned,
} from '@octo/domain'
import type { OpenPointInput } from './open-points.ts'
import type { Clock, ProjectProjection, SharedRecords } from './ports.ts'

const KIND = 'open_point'

/** The open points of a shared project with the version each one is at. */
export type SharedPointsView = { register: OpenPointRegister; versions: Record<string, number> }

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

  const viewOf = (points: readonly Versioned<OpenPoint>[]): SharedPointsView => ({
    register: { ...NO_OPEN_POINTS, points: points.map((point) => point.value) },
    versions: Object.fromEntries(points.map((point) => [point.id, point.version])),
  })

  /** The view after a writing, written also as the text the agent reads and cites. */
  async function published(projectId: string): Promise<SharedPointsView> {
    const view = viewOf(await stored(projectId))
    await deps.projection.write(projectId, OPEN_POINTS_FILE, openPointsMarkdown(view.register))
    return view
  }

  async function found(projectId: string, pointId: string): Promise<Versioned<OpenPoint>> {
    const point = (await stored(projectId)).find((candidate) => candidate.id === pointId)
    if (!point) throw new DomainError('open_point_invalid', pointId)
    return point
  }

  return {
    view: async (projectId) => viewOf(await stored(projectId)),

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
  }
}
