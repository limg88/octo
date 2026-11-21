import fastifyStatic from '@fastify/static'
import {
  type AccessPolicy,
  type Caller,
  type Ingestion,
  type SessionView,
  type SharedProjects,
  type SharedProjectView,
  sharedProjectsOf,
} from '@octo/application'
import {
  type Action,
  DomainError,
  type DomainErrorCode,
  IMPORT_SOURCE,
  isDomainError,
  type Membership,
} from '@octo/domain'
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { WebSignInConfig } from './config.ts'
import type { TodayOnServer } from './today.ts'

declare module 'fastify' {
  interface FastifyContextConfig {
    /** What the operation asks to be allowed to do: the policy is asked before the handler runs. */
    action?: Action
    /** The operation is of the person, not of a project: it only asks who calls. */
    signedIn?: true
  }
  interface FastifyRequest {
    /** What the policy granted to who calls, for the action of the operation; null before. */
    granted: readonly Membership[] | null
    /** Who calls, once the token said it; null before, and for what anyone may ask. */
    caller: Caller | null
  }
}

export type AppDeps = {
  /** Who calls, from the token they sent; throws a `sign_in_*` DomainError for a token refused. */
  verify: (token: string) => Promise<Caller>
  policy: AccessPolicy
  projects: SharedProjects
  today: TodayOnServer
  ingestion: Ingestion
  /** What the web app is told to sign in; null: the server has no web app. */
  web: WebSignInConfig | null
  /** The folder of the built web app, served to anyone; null: none. */
  webFolder: string | null
  logger?: boolean
}

const API = '/api/'
/** The largest part of an acquisition the server takes in one piece. */
const MAX_PART_BYTES = 64 * 1024 * 1024

const openingSchema = z.object({
  source: z.string(),
  mode: z.string(),
  period: z.string().nullish(),
})
const partSchema = z.object({ path: z.string(), sha256: z.string() })
const confirmationSchema = z.object({ parts: z.array(partSchema) })

/** What a client sent, as the operation expects it; anything else is an acquisition not valid. */
function sent<T>(schema: z.ZodType<T>, value: unknown): T {
  const read = schema.safeParse(value)
  if (!read.success) throw new DomainError('acquisition_invalid')
  return read.data
}
const BEARER = /^Bearer (.+)$/
const UNAUTHORIZED = 401
const FORBIDDEN = 403
const BAD_REQUEST = 400
const NOT_FOUND = 404
const CONFLICT = 409
const SERVER_ERROR = 500
/** How a refusal is told to a client; every other expected failure is a bad request. */
const STATUS: Partial<Record<DomainErrorCode, number>> = {
  not_signed_in: UNAUTHORIZED,
  sign_in_failed: UNAUTHORIZED,
  sign_in_refused: FORBIDDEN,
  access_denied: FORBIDDEN,
  acquisition_not_found: NOT_FOUND,
  acquisition_incomplete: CONFLICT,
}

function tokenOf(request: FastifyRequest): string {
  const token = BEARER.exec(request.headers.authorization ?? '')?.[1]
  if (!token) throw new DomainError('not_signed_in')
  return token
}

/**
 * The API of the server. Every operation under `/api/` names the action it needs, or says it is
 * of the person alone; before its handler runs, who calls is read from the token and, for an
 * action, the policy is asked, for the project the address names or for all of them. A handler
 * never decides who may do what.
 */
export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false })
  app.decorateRequest('granted', null)
  app.decorateRequest('caller', null)

  app.addHook('onRoute', (route) => {
    if (route.url.startsWith(API) && !route.config?.action && !route.config?.signedIn) {
      throw new Error(`${route.method} ${route.url} names no action`)
    }
  })

  app.addHook('preHandler', async (request) => {
    const { action, signedIn } = request.routeOptions.config
    if (!action && !signedIn) return
    const caller = await deps.verify(tokenOf(request))
    request.caller = caller
    if (!action) return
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

  /** The one project the address names, as the policy granted it; gone in the meantime: denied. */
  const grantedProject = async (request: FastifyRequest): Promise<SharedProjectView> => {
    const [project] = await sharedProjectsOf(deps.projects, request.granted ?? [])
    if (!project) throw new DomainError('access_denied')
    return project
  }
  const callerOf = (request: FastifyRequest): Caller => {
    if (!request.caller) throw new DomainError('not_signed_in')
    return request.caller
  }

  /** What a browser needs to sign in, told to anyone: none of it is a secret. */
  app.get('/web-config', async () => deps.web ?? {})

  app.get(
    `${API}session`,
    { config: { signedIn: true } },
    (request): SessionView => ({
      identity: callerOf(request).identity,
      configured: true,
    }),
  )

  app.get(`${API}projects`, { config: { action: 'project.see' } }, (request) =>
    sharedProjectsOf(deps.projects, request.granted ?? []),
  )

  app.get(`${API}projects/:projectId`, { config: { action: 'project.see' } }, grantedProject)

  app.get(
    `${API}projects/:projectId/today`,
    { config: { action: 'project.work' } },
    async (request) => deps.today(callerOf(request).identity, await grantedProject(request)),
  )

  // The contract of ingestion: open an acquisition, send its parts, confirm. For who works on
  // the project: the desktop app of a PM, and later the readers that publish for them.
  const ACQUISITION = `${API}projects/:projectId/acquisitions/:acquisitionId`
  const acquisitionOf = (request: FastifyRequest) =>
    request.params as { projectId: string; acquisitionId: string }
  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer', bodyLimit: MAX_PART_BYTES },
    (_request, body, done) => done(null, body),
  )

  app.put(ACQUISITION, { config: { action: 'project.work' } }, (request) => {
    const { projectId, acquisitionId } = acquisitionOf(request)
    return deps.ingestion.open(projectId, acquisitionId, sent(openingSchema, request.body))
  })

  // An import brings a whole project, Octo's own settings included: for who may configure it.
  app.put(
    `${API}projects/:projectId/imports/:acquisitionId`,
    { config: { action: 'project.configure' } },
    (request) => {
      const { projectId, acquisitionId } = acquisitionOf(request)
      const { mode } = sent(openingSchema.pick({ mode: true }), request.body)
      return deps.ingestion.open(projectId, acquisitionId, { source: IMPORT_SOURCE, mode }, true)
    },
  )

  app.put(`${ACQUISITION}/parts`, { config: { action: 'project.work' } }, (request) => {
    const { projectId, acquisitionId } = acquisitionOf(request)
    if (!Buffer.isBuffer(request.body)) throw new DomainError('acquisition_invalid')
    return deps.ingestion.upload(
      projectId,
      acquisitionId,
      sent(partSchema, request.query),
      request.body,
    )
  })

  app.post(`${ACQUISITION}/confirm`, { config: { action: 'project.work' } }, (request) => {
    const { projectId, acquisitionId } = acquisitionOf(request)
    const { parts } = sent(confirmationSchema, request.body)
    return deps.ingestion.confirm(projectId, acquisitionId, parts)
  })

  app.get(`${API}projects/:projectId/evidence`, { config: { action: 'project.work' } }, (request) =>
    deps.ingestion.register((request.params as { projectId: string }).projectId),
  )

  if (deps.webFolder !== null) void app.register(fastifyStatic, { root: deps.webFolder })

  return app
}
