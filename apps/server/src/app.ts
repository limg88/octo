import {
  type AccessPolicy,
  type Caller,
  type SharedProjects,
  sharedProjectsOf,
} from '@octo/application'
import {
  type Action,
  DomainError,
  type DomainErrorCode,
  isDomainError,
  type Membership,
} from '@octo/domain'
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify'

declare module 'fastify' {
  interface FastifyContextConfig {
    /** What the operation asks to be allowed to do: the policy is asked before the handler runs. */
    action?: Action
  }
  interface FastifyRequest {
    /** What the policy granted to who calls, for the action of the operation; null before. */
    granted: readonly Membership[] | null
  }
}

export type AppDeps = {
  /** Who calls, from the token they sent; throws a `sign_in_*` DomainError for a token refused. */
  verify: (token: string) => Promise<Caller>
  policy: AccessPolicy
  projects: SharedProjects
  logger?: boolean
}

const API = '/api/'
const BEARER = /^Bearer (.+)$/
const UNAUTHORIZED = 401
const FORBIDDEN = 403
const BAD_REQUEST = 400
const SERVER_ERROR = 500
/** How a refusal is told to a client; every other expected failure is a bad request. */
const STATUS: Partial<Record<DomainErrorCode, number>> = {
  not_signed_in: UNAUTHORIZED,
  sign_in_failed: UNAUTHORIZED,
  sign_in_refused: FORBIDDEN,
  access_denied: FORBIDDEN,
}

function tokenOf(request: FastifyRequest): string {
  const token = BEARER.exec(request.headers.authorization ?? '')?.[1]
  if (!token) throw new DomainError('not_signed_in')
  return token
}

/**
 * The API of the server. Every operation under `/api/` names the action it needs; before its
 * handler runs, who calls is read from the token and the policy is asked, for the project the
 * address names or for all of them. A handler never decides who may do what.
 */
export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false })
  app.decorateRequest('granted', null)

  app.addHook('onRoute', (route) => {
    if (route.url.startsWith(API) && !route.config?.action) {
      throw new Error(`${route.method} ${route.url} names no action`)
    }
  })

  app.addHook('preHandler', async (request) => {
    const action = request.routeOptions.config.action
    if (!action) return
    const caller = await deps.verify(tokenOf(request))
    const { projectId } = request.params as { projectId?: string }
    request.granted =
      projectId === undefined
        ? await deps.policy.allowed(caller, action)
        : [{ projectId, role: await deps.policy.require(caller, action, projectId) }]
  })

  app.setErrorHandler((error, request, reply) => {
    if (isDomainError(error)) {
      return reply.status(STATUS[error.code] ?? BAD_REQUEST).send({ error: error.code })
    }
    const status = (error as { statusCode?: number }).statusCode ?? SERVER_ERROR
    if (status >= SERVER_ERROR) request.log.error(error)
    return reply.status(status).send({ error: status >= SERVER_ERROR ? 'internal' : 'bad_request' })
  })

  app.get('/health', async () => ({ status: 'ok' }))

  app.get(`${API}projects`, { config: { action: 'project.see' } }, (request) =>
    sharedProjectsOf(deps.projects, request.granted ?? []),
  )

  app.get(`${API}projects/:projectId`, { config: { action: 'project.see' } }, async (request) => {
    const [project] = await sharedProjectsOf(deps.projects, request.granted ?? [])
    // Granted, and gone in the meantime: told as a project the person has no role on.
    if (!project) throw new DomainError('access_denied')
    return project
  })

  return app
}
