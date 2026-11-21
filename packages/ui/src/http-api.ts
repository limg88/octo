import type { SessionView, SharedProjectView, TodayView } from '@octo/application'
import {
  DOMAIN_ERROR_CODES,
  type DomainErrorCode,
  type HistoryEntry,
  type OpenPoint,
  type Project,
} from '@octo/domain'
import {
  type ErrorCode,
  type OctoApi,
  type PointConflict,
  type Result,
  UNEXPECTED_ERROR,
} from './api.ts'
import type { WebSignIn } from './web-sign-in.ts'

/**
 * The operations the server answers for a shared project. Everything else of `OctoApi` is of the
 * desktop app, on the folders of the computer: asked of the server, it is `not_served`.
 */
export type ServerApi = Pick<
  OctoApi,
  | 'session'
  | 'signIn'
  | 'signOut'
  | 'cancelSignIn'
  | 'listProjects'
  | 'todayView'
  | 'nextReading'
  | 'addOpenPoint'
  | 'updateOpenPoint'
  | 'resolveOpenPoint'
  | 'openPointHistory'
>

/** The page of the day as the server sends it: with the version each open point is at. */
type ServedToday = TodayView & { pointVersions?: Record<string, number> }

export type HttpApiDeps = {
  /** Where the server is; empty: where the page itself comes from. */
  origin: string
  signIn: WebSignIn
  fetch: typeof fetch
}

const UNAUTHORIZED = 401
const NOBODY: SessionView = { identity: null, configured: true }
const isDomainCode = (code: unknown): code is DomainErrorCode =>
  DOMAIN_ERROR_CODES.includes(code as DomainErrorCode)

/** A shared project as the interface lists a project; its folder is the server's, not shown. */
const listed = (project: SharedProjectView): Project => ({
  id: project.id,
  name: project.name,
  folder: '',
  addedAt: '',
})

/**
 * `OctoApi` over HTTP, for the web app and for the shared projects of the desktop app. What the
 * server does not answer yet says so; what the app would be told while it runs is never told.
 */
export function createHttpApi(deps: HttpApiDeps): OctoApi {
  /** The version of each open point as the page last read it, by project: a change says it. */
  const versions = new Map<string, Record<string, number>>()

  async function call<T>(method: string, path: string, body?: object): Promise<Result<T>> {
    const token = deps.signIn.token()
    if (token === null) return { ok: false, code: 'not_signed_in' }
    let response: Response
    try {
      response = await deps.fetch(`${deps.origin}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
    } catch {
      return { ok: false, code: UNEXPECTED_ERROR }
    }
    // A token the server no longer takes is a sign-in that ended.
    if (response.status === UNAUTHORIZED) deps.signIn.signOut()
    const answer = (await response.json().catch(() => null)) as {
      error?: unknown
      conflict?: PointConflict
    } | null
    if (response.ok) return { ok: true, value: answer as T }
    const code: ErrorCode = isDomainCode(answer?.error) ? answer.error : UNEXPECTED_ERROR
    return { ok: false, code, ...(answer?.conflict ? { conflict: answer.conflict } : {}) }
  }
  const get = <T>(path: string): Promise<Result<T>> => call<T>('GET', path)
  const of = (projectId: string): string => `/api/projects/${encodeURIComponent(projectId)}`

  /** The page of the day of an answer, with the versions of its points kept for the next change. */
  async function page(projectId: string, asked: Promise<Result<ServedToday>>) {
    const result = await asked
    if (!result.ok) return result
    const { pointVersions = {}, ...view } = result.value
    versions.set(projectId, pointVersions)
    return { ok: true as const, value: view as TodayView }
  }
  const pointAt = (projectId: string, pointId: string): string =>
    `${of(projectId)}/open-points/${encodeURIComponent(pointId)}`

  const served: ServerApi = {
    async session() {
      if (deps.signIn.token() === null) return { ok: true, value: NOBODY }
      const session = await get<SessionView>('/api/session')
      // A sign-in that ended is nobody signed in, not a failure to explain.
      return session.ok || deps.signIn.token() !== null ? session : { ok: true, value: NOBODY }
    },
    async signIn() {
      await deps.signIn.start()
      // The page is leaving for the sign-in: nothing is answered here.
      return new Promise(() => undefined)
    },
    async signOut() {
      deps.signIn.signOut()
      return { ok: true, value: NOBODY }
    },
    cancelSignIn: async () => ({ ok: true, value: null }),
    async listProjects() {
      const projects = await get<SharedProjectView[]>('/api/projects')
      return projects.ok ? { ok: true, value: projects.value.map(listed) } : projects
    },
    todayView: (projectId) => page(projectId, get(`${of(projectId)}/today`)),
    addOpenPoint: (projectId, point) =>
      page(projectId, call('POST', `${of(projectId)}/open-points`, point)),
    updateOpenPoint: (projectId, pointId, change) =>
      page(
        projectId,
        call('PATCH', pointAt(projectId, pointId), {
          change,
          // A point the page never read is a point at no version: the server will say so.
          expected: versions.get(projectId)?.[pointId] ?? 0,
        }),
      ),
    resolveOpenPoint: (projectId, conflict, change, keep) =>
      page(
        projectId,
        keep === 'mine'
          ? call('PATCH', pointAt(projectId, conflict.id), {
              change,
              expected: conflict.theirs.version,
              resolving: true,
            })
          : call('POST', `${pointAt(projectId, conflict.id)}/kept`, {
              version: conflict.theirs.version,
            }),
      ),
    openPointHistory: (projectId, pointId) =>
      get<HistoryEntry<OpenPoint>[]>(`${pointAt(projectId, pointId)}/history`),
    // The server reads the sources by itself from its own increment: until then, never.
    nextReading: async () => ({ ok: true, value: null }),
  }

  const notServed = async (): Promise<Result<never>> => ({ ok: false, code: 'not_served' })
  const neverTold = () => () => undefined
  return new Proxy(served as OctoApi, {
    get(target, name: string) {
      if (name in target) return target[name as keyof OctoApi]
      return name.startsWith('on') ? neverTold : notServed
    },
  })
}
