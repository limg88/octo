import fastifyStatic from '@fastify/static'
import {
  type AccessPolicy,
  type Caller,
  type Ingestion,
  type SessionView,
  type SharedPoints,
  type SharedProjects,
  type SharedProjectView,
  sharedProjectsOf,
} from '@octo/application'
import {
  type Action,
  type Author,
  DomainError,
  type DomainErrorCode,
  IMPORT_SOURCE,
  isConflictError,
  isDomainError,
  type Membership,
  OPEN_POINT_STATES,
  TODAY_KINDS,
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
  points: SharedPoints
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
const pointSchema = z.object({
  title: z.string(),
  owner: z.string().optional(),
  due: z.string().nullish(),
  signal: z.object({ key: z.string(), kind: z.enum(TODAY_KINDS) }).optional(),
})
const pointChangeSchema = z.object({
  change: z.object({
    title: z.string().optional(),
    owner: z.string().optional(),
    due: z.string().nullish(),
    state: z.enum(OPEN_POINT_STATES).optional(),
  }),
  /** The version of the point the person read. */
  expected: z.number().int().min(0),
  /** True: the person was shown the version in the store beside their own, and keeps their own. */
  resolving: z.boolean().optional(),
})
const keptSchema = z.object({ version: z.number().int().min(1) })
const partSchema = z.object({ path: z.string(), sha256: z.string() })
const confirmationSchema = z.object({ parts: z.array(partSchema) })

/** What a client sent, as the operation expects it; anything else is refused by the code given. */
function sent<T>(
  schema: z.ZodType<T>,
  value: unknown,
  otherwise: DomainErrorCode = 'acquisition_invalid',
): T {
  const read = schema.safeParse(value)
  if (!read.success) throw new DomainError(otherwise)
  return read.data
}

/** The same object without what was not said: an absent field and one left out are the same. */
function clean<T extends object>(value: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  const said = Object.entries(value).filter(([, field]) => field !== undefined)
  return Object.fromEntries(said) as { [K in keyof T]: Exclude<T[K], undefined> }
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
  conflict: CONFLICT,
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
      // A conflict comes with the two versions the person has to choose between.
      const conflict = isConflictError(error) ? { conflict: error.conflict } : {}
      return reply
        .status(STATUS[error.code] ?? BAD_REQUEST)
        .send({ error: error.code, ...conflict })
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

  /** The page of the day with the version each open point is at: a change says which it read. */
  const todayOf = async (request: FastifyRequest) => {
    const project = await grantedProject(request)
    const [view, points] = await Promise.all([
      deps.today(callerOf(request).identity, project),
      deps.points.view(project.id),
    ])
    return { ...view, pointVersions: points.versions }
  }
  const authorOf = (request: FastifyRequest): Author => {
    const { id, name } = callerOf(request).identity
    return { id, name }
  }
  const pointOf = (request: FastifyRequest) =>
    request.params as { projectId: string; pointId: string }
  const POINTS = `${API}projects/:projectId/open-points`
  const INVALID_POINT = 'open_point_invalid'

  app.get(`${API}projects/:projectId/today`, { config: { action: 'project.work' } }, todayOf)

  app.post(POINTS, { config: { action: 'project.work' } }, async (request) => {
    const point = clean(sent(pointSchema, request.body, INVALID_POINT))
    await deps.points.add(pointOf(request).projectId, authorOf(request), point)
    return todayOf(request)
  })

  app.patch(`${POINTS}/:pointId`, { config: { action: 'project.work' } }, async (request) => {
    const { projectId, pointId } = pointOf(request)
    const asked = sent(pointChangeSchema, request.body, INVALID_POINT)
    await deps.points.update(
      projectId,
      authorOf(request),
      pointId,
      clean(asked.change),
      asked.expected,
      asked.resolving,
    )
    return todayOf(request)
  })

  app.post(`${POINTS}/:pointId/kept`, { config: { action: 'project.work' } }, async (request) => {
    const { projectId, pointId } = pointOf(request)
    const { version } = sent(keptSchema, request.body, INVALID_POINT)
    await deps.points.keepTheirs(projectId, authorOf(request), pointId, version)
    return todayOf(request)
  })

  app.get(`${POINTS}/:pointId/history`, { config: { action: 'project.work' } }, (request) => {
    const { projectId, pointId } = pointOf(request)
    return deps.points.history(projectId, pointId)
  })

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
