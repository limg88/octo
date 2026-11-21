import type { SessionView, SharedProjectView, TodayView } from '@octo/application'
import { DOMAIN_ERROR_CODES, type DomainErrorCode, type Project } from '@octo/domain'
import { type ErrorCode, type OctoApi, type Result, UNEXPECTED_ERROR } from './api.ts'
import type { WebSignIn } from './web-sign-in.ts'

/**
 * The operations the server answers for a shared project. Everything else of `OctoApi` is of the
 * desktop app, on the folders of the computer: asked of the server, it is `not_served`.
 */
export type ServerApi = Pick<
  OctoApi,
  'session' | 'signIn' | 'signOut' | 'cancelSignIn' | 'listProjects' | 'todayView' | 'nextReading'
>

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
  async function get<T>(path: string): Promise<Result<T>> {
    const token = deps.signIn.token()
    if (token === null) return { ok: false, code: 'not_signed_in' }
    let response: Response
    try {
      response = await deps.fetch(`${deps.origin}${path}`, {
        headers: { authorization: `Bearer ${token}` },
      })
    } catch {
      return { ok: false, code: UNEXPECTED_ERROR }
    }
    // A token the server no longer takes is a sign-in that ended.
    if (response.status === UNAUTHORIZED) deps.signIn.signOut()
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    if (response.ok) return { ok: true, value: body as T }
    const code: ErrorCode = isDomainCode(body?.error) ? body.error : UNEXPECTED_ERROR
    return { ok: false, code }
  }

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
    todayView: (projectId) =>
      get<TodayView>(`/api/projects/${encodeURIComponent(projectId)}/today`),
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
