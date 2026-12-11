import { createHash, timingSafeEqual } from 'node:crypto'
import fastifyStatic from '@fastify/static'
import {
  type AccessPolicy,
  type AgentStatus,
  type AuditEvent,
  type Caller,
  type Company,
  createDocumentUpload,
  createMailUpload,
  createMeetingUpload,
  type EngineSettingsCase,
  failedOverviewOf,
  type ImportReport,
  type Ingestion,
  type KeptDocuments,
  type LinkedSources,
  MAX_PROJECT_RULES_CHARS,
  overviewOf,
  type PersonPreferences,
  type ProjectOrder,
  type ProjectOverview,
  type ProjectRules,
  type ReadingRequest,
  type RequestedReadings,
  type Risks,
  type ServerAdmins,
  type ServerReadings,
  type SessionView,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type SharedProjects,
  type SharedProjectView,
  sharedProjectsOf,
  type TextExtractor,
  type TicketChanges,
  type TicketLedger,
  type UploadKeeper,
} from '@octo/application'
import {
  type Action,
  type Author,
  cleanPreferences,
  cleanProjectMailRules,
  cleanProjectTiers,
  DomainError,
  type DomainErrorCode,
  EVIDENCE_CLASSES,
  type ExportMapping,
  type FeedConfig,
  IMPORT_SOURCE,
  IMPORTANCES,
  isConflictError,
  isDomainError,
  isServerFeed,
  MAIL_TURNS,
  type Membership,
  OPEN_POINT_STATES,
  type Project,
  RISK_STATES,
  type Role,
  type ServerFeed,
  TICKET_ORIGINS,
  TODAY_KINDS,
} from '@octo/domain'
import {
  parseDashboardSettings,
  parseEml,
  parseForecastSettings,
  parseGlossary,
  parseProjectTeam,
} from '@octo/infrastructure'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { AdviceAsk, SharedAdvice } from './advice.ts'
import type { WebSignInConfig } from './config.ts'
import { CONTENT_SECURITY_HEADER, contentSecurityPolicy } from './content-security.ts'
import { loggedRequest } from './logging.ts'
import type { ProjectPeople, TrackerNow } from './readings.ts'
import { returnPage } from './return-page.ts'
import { MAIL_RULES_AREA, PROJECT_TIERS_AREA } from './server-kept.ts'
import type { SectionsOnServer, TodayOnServer } from './today.ts'

type OwnToday = ReturnType<SectionsOnServer>['own']

declare module 'fastify' {
  interface FastifyContextConfig {
    /** What the operation asks to be allowed to do: the policy is asked before the handler runs. */
    action?: Action
    /** The operation is of the person, not of a project: it only asks who calls. */
    signedIn?: true
    /** The operation is of the remote reader of the company system: it asks its key. */
    publisher?: true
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
  projects: Pick<SharedProjects, 'byIds'> & Partial<Pick<SharedProjects, 'all' | 'archive'>>
  /** Brings the zip of a folder sent from a page into a project; absent: not served. */
  importArchive?: (projectId: string, archive: Uint8Array) => Promise<ImportReport>
  /** Keeps files sent from a page with the texts of a project; absent or null: not served. */
  uploads?: UploadKeeper | null
  /** Reads the text of a document sent from a page, apart from the server; absent: not served. */
  extractor?: Pick<TextExtractor, 'extract'> | null
  /** Who administers the server; absent: nobody, and what only they may do is refused. */
  admins?: ServerAdmins
  /** Whether the model of the server answers, and calculates; absent: not served. */
  agentStatus?: () => Promise<AgentStatus>
  /** What the server keeps of each project for itself (owner ''); absent: not served. */
  serverKept?: KeptDocuments
  /** The preferences of each person; absent: the browser keeps them. */
  preferences?: PersonPreferences
  today: TodayOnServer
  /** The other sections the server computes from the folder of a project; null: none yet. */
  sections?: SectionsOnServer
  ingestion: Ingestion
  points: SharedPoints
  ask: SharedAsk
  /** The readings of the sources; null: the server has no main key to keep credentials with. */
  readings: ServerReadings | null
  /** The changes of state of the tickets; null as the readings, for the same reason. */
  tickets: TicketChanges | null
  /** Brainy and Galley for the projects; null as the readings, for the same reason. */
  linked?: LinkedSources | null
  /** The people and the glossary of the projects; absent or null: not served. */
  people?: ProjectPeople | null
  /** The tracker and its hours read when asked; absent or null: not served. */
  trackerNow?: TrackerNow | null
  company: Company
  ledger: TicketLedger
  deliverables: SharedDeliverables
  /** What Claude is asked beside the dashboard; absent: the server asks it nothing there. */
  advice?: SharedAdvice
  /** The readings the pages ask for, put in line for a worker; absent: none is served. */
  requested?: RequestedReadings | null
  /** When the worker reads the sources next; absent or null: they are not read by a clock. */
  nextReading?: () => Date | null
  /** The model of the server engine, as the page «Modello» sets it; absent: no such page. */
  engine?: EngineSettingsCase
  /** The rules of the projects, read by the engine of the server; absent: not served. */
  rules?: ProjectRules
  /** Where what is not asked of the policy is written: who made a shared project. */
  audit?: (event: AuditEvent) => Promise<void>
  /**
   * What lets the remote reader publish: its key, and where what it does is written. Null: the
   * server takes nothing from a remote reader.
   */
  publisher: { key: string; record: (event: AuditEvent) => Promise<void> } | null
  /** How often a question that waits is looked at again for who follows it; for the tests. */
  pollMs?: number
  /** What the web app is told to sign in; null: the server has no web app. */
  web: WebSignInConfig | null
  /** The folder of the built web app, served to anyone; null: none. */
  webFolder: string | null
  /** True: the log goes to the output of the process; a sink: there, for the tests. */
  logger?: boolean | { write(line: string): void }
}

const API = '/api/'
/** The largest part of an acquisition the server takes in one piece. */
const MAX_PART_BYTES = 64 * 1024 * 1024
/** A project folder sent whole from a page, as a zip. */
const MAX_ARCHIVE_BYTES = 1024 * 1024 * 1024

/** The longest question taken: far more than a person writes, far less than a document. */
const MAX_QUESTION_CHARS = 20_000
const MAX_PATH_CHARS = 1024
/** More owners or codes than a project ever has. */
const MAX_OWNERS = 200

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
const pointAnswerSchema = z.object({ resolved: z.boolean(), expected: z.number().int().min(0) })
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
const questionSchema = z.object({
  question: z.string().max(MAX_QUESTION_CHARS),
  conversationId: z.string().min(1).nullish(),
  compute: z.boolean().optional(),
})
/** The longest credential taken: more than any token of the systems read. */
const MAX_SECRET_CHARS = 4096
const UUID_CHARS = 36
const id = z.string().length(UUID_CHARS)
const brainySchema = z
  .object({
    workspaceId: id,
    spaceId: id,
    collectionId: id,
    archiveCollectionId: id.nullable(),
    project: z.string().min(1).max(MAX_PATH_CHARS),
    since: z.string().max(MAX_PATH_CHARS).nullable(),
  })
  .nullable()
const galleySchema = z.object({ collectionId: id }).nullable()
const spaceSchema = z.object({
  workspaceId: id,
  title: z.string().min(1).max(MAX_PATH_CHARS),
  group: z.string().min(1).max(MAX_PATH_CHARS),
  archiveCollectionId: id,
  project: z.string().min(1).max(MAX_PATH_CHARS),
  since: z.string().max(MAX_PATH_CHARS).nullable(),
})
const sortSchema = z.object({ dryRun: z.boolean() })
const choiceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('workspaces') }),
  z.object({ kind: z.literal('spaces'), workspaceId: id }),
  z.object({ kind: z.literal('collections'), parentId: id }),
  z.object({ kind: z.literal('archives'), workspaceId: id }),
  z.object({ kind: z.literal('projects'), collectionId: id }),
  z.object({ kind: z.literal('galley') }),
])
const returnSchema = z.object({
  code: z.string().min(1).max(MAX_PATH_CHARS),
  state: z.string().min(1).max(MAX_PATH_CHARS),
})
/** Where the web app writes its places, and the page that opens them. */
const WEB_PLACES = '/progetti/'
const WEB_PAGE = 'index.html'
const PAGE_NOT_KEPT = 'no-store'

const credentialSchema = z.object({
  secret: z.string().min(1).max(MAX_SECRET_CHARS),
  account: z.string().max(MAX_PATH_CHARS).nullish(),
})
const MAX_STATE_CHARS = 200
const state = z.string().min(1).max(MAX_STATE_CHARS)
const feedText = z.string().max(MAX_PATH_CHARS)
const feedNames = z.array(feedText).max(MAX_OWNERS)
const feedBase = { since: z.string().max(MAX_STATE_CHARS), targetFolder: feedText }
/** What each feed of the server reads, as the web sends it: checked again where it is saved. */
const FEED_CONFIG_SCHEMAS = {
  ado: z.object({ ...feedBase, organization: feedText, project: feedText, areas: feedNames }),
  jira: z.object({ ...feedBase, site: feedText, email: feedText, projects: feedNames }),
  confluence: z.object({ ...feedBase, site: feedText, email: feedText, spaces: feedNames }),
} satisfies Record<ServerFeed, z.ZodType<FeedConfig>>
const feedSecret = z.string().max(MAX_SECRET_CHARS).nullable()
const stateAskedSchema = z.object({ to: state })
const stateConfirmedSchema = z.object({ from: state, to: state })
const projectCodesSchema = z.array(z.string().max(MAX_STATE_CHARS)).max(MAX_OWNERS)
const newProjectSchema = z.object({
  name: z.string().max(MAX_PATH_CHARS),
  codes: projectCodesSchema,
})
const codesSchema = z.object({ codes: projectCodesSchema })
const documentNameSchema = z.object({ name: z.string().min(1).max(MAX_PATH_CHARS) })
const meetingSchema = z.object({
  title: z.string().max(MAX_PATH_CHARS),
  day: z.string().max(MAX_STATE_CHARS),
  kind: z.enum(['report', 'transcript']),
  text: z.string(),
})
const origins = z.array(z.enum(TICKET_ORIGINS)).length(TICKET_ORIGINS.length)
const precedenceSchema = z.object({
  title: origins,
  state: origins,
  assignee: origins,
  priority: origins,
  due: origins,
})
const column = z.string().min(1).max(MAX_STATE_CHARS)
const mappingSchema = z.object({
  key: column,
  at: column.nullable(),
  fields: z.object({
    title: column.optional(),
    state: column.optional(),
    assignee: column.optional(),
    priority: column.optional(),
    due: column.optional(),
  }),
})
/** The largest export taken: a tracker of years, not a database. */
const MAX_EXPORT_CHARS = 8 * 1024 * 1024
const exportText = z.string().min(1).max(MAX_EXPORT_CHARS)
const exportPreviewSchema = z.object({ text: exportText, mapping: mappingSchema.nullish() })
const exportSchema = z.object({ text: exportText, mapping: mappingSchema })
const notifiersSchema = z.object({ notifiers: z.array(column).max(MAX_OWNERS) })
const notificationSchema = z.object({ path: z.string().min(1).max(MAX_PATH_CHARS) })
const MAX_INPUT_CHARS = 20_000
const deliverableSchema = z.object({
  kindId: z.string().min(1).max(MAX_STATE_CHARS),
  inputs: z.record(z.string().max(MAX_STATE_CHARS), z.string().max(MAX_INPUT_CHARS)),
})
const version = z.number().int().min(1)
const revisionSchema = z.object({
  request: z.string().min(1).max(MAX_INPUT_CHARS),
  expected: version,
})
const approvalSchema = z.object({ expected: version })
const classSchema = z.object({
  path: z.string().min(1).max(MAX_PATH_CHARS),
  class: z.enum(EVIDENCE_CLASSES),
})
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
/** The end of a period: a day, or the instant its last day ends at, as the pages ask it. */
const dayOrInstant = z.union([day, z.iso.datetime()])
const dashboardSchema = z.object({
  from: day,
  to: dayOrInstant,
  granularity: z.enum(['week', 'month']),
  sprint: z.string().max(MAX_STATE_CHARS).optional(),
})
const reminderSchema = z.object({ itemId: z.string().min(1).max(MAX_STATE_CHARS) })
const forecastMonthSchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) })
const hoursPeriodSchema = z.object({ from: day, to: day })
const names = z.array(z.string().max(MAX_STATE_CHARS)).max(MAX_OWNERS)
const hoursSettingsSchema = z.object({
  projects: names,
  thresholdPct: z.number().min(0).max(100),
  cutoff: z.union([day, z.literal('')]),
  noWorklogExpected: names,
  noTimesheetExpected: names,
  aliases: z
    .array(
      z.object({
        worklog: z.string().max(MAX_STATE_CHARS),
        timesheet: z.string().max(MAX_STATE_CHARS),
      }),
    )
    .max(MAX_OWNERS),
})
const riskTitleSchema = z.object({ title: z.string().trim().min(1).max(MAX_STATE_CHARS) })
const riskChangeSchema = z.object({
  state: z.enum(RISK_STATES).optional(),
  note: z.string().max(MAX_QUESTION_CHARS).optional(),
  due: day.nullable().optional(),
  severity: z.enum(IMPORTANCES).nullable().optional(),
})
const meetingPlaceSchema = z.object({ place: z.enum(['project', 'other']) })
const evaluationSchema = z.object({ all: z.boolean().optional() })
const INVALID_ADVICE = 'dashboard_range_invalid'
const decisionSchema = z.object({
  key: z.string().min(1).max(MAX_PATH_CHARS),
  state: z.enum(['done', 'later', 'muted', 'open']),
  until: day.nullish(),
})
const mutedSchema = z.object({ kind: z.enum(TODAY_KINDS), muted: z.boolean() })
const mailTurnSchema = z.object({
  key: z.string().min(1).max(MAX_PATH_CHARS),
  turn: z.enum(MAIL_TURNS).nullable(),
})
const addressesSchema = z.object({
  addresses: z.array(z.string().max(MAX_STATE_CHARS)).max(MAX_OWNERS),
})
const notifySchema = z.object({ notify: z.boolean() })
const unitSchema = z.object({ unit: z.string().max(MAX_STATE_CHARS) })
const rulesSchema = z.object({ rules: z.string().max(MAX_PROJECT_RULES_CHARS) })
const delegationSchema = z.object({ delegate: z.string().min(1).max(MAX_PATH_CHARS) })
const ownersSchema = z.object({ owners: z.array(z.string().max(MAX_PATH_CHARS)).max(MAX_OWNERS) })
const amount = z.number().finite().nullable()
const economicsSchema = z.object({
  codes: z
    .array(
      z.object({
        code: z.string().min(1).max(MAX_STATE_CHARS),
        name: z.string().max(MAX_PATH_CHARS),
        ordered: amount,
        invoiced: amount,
        recognized: amount,
      }),
    )
    .max(MAX_OWNERS),
})
const MAX_ROWS = 200_000
const ordersSchema = z.object({
  orders: z
    .array(z.object({ code: z.string().min(1).max(MAX_STATE_CHARS) }).loose())
    .max(MAX_OWNERS),
})
const timesheetsSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).max(MAX_ROWS),
  whole: z.boolean(),
})
const sourceSchema = z.object({
  path: z.string().min(1),
  revision: z.coerce.number().int().min(1).optional(),
})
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
/** Who the audit log names for what the remote reader does. */
const REMOTE_READER = 'remote-reader'
const UNAUTHORIZED = 401
const FORBIDDEN = 403
const BAD_REQUEST = 400
const NOT_FOUND = 404
const CONFLICT = 409
const ACCEPTED = 202
const CREATED = 201
const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const TOO_MANY = 429
const OK = 200
/** How often a question that waits is looked at again for who follows it. */
const POLL_MS = 400
const SERVER_ERROR = 500
/** How a refusal is told to a client; every other expected failure is a bad request. */
const STATUS: Partial<Record<DomainErrorCode, number>> = {
  not_signed_in: UNAUTHORIZED,
  sign_in_failed: UNAUTHORIZED,
  sign_in_refused: FORBIDDEN,
  access_denied: FORBIDDEN,
  project_not_found: NOT_FOUND,
  acquisition_not_found: NOT_FOUND,
  acquisition_incomplete: CONFLICT,
  conflict: CONFLICT,
  usage_cap_reached: TOO_MANY,
  notification_sender_unknown: FORBIDDEN,
  project_code_taken: CONFLICT,
  upload_exists: CONFLICT,
  question_not_found: NOT_FOUND,
  deliverable_not_found: NOT_FOUND,
  evidence_not_found: NOT_FOUND,
}

/** The refusals of a sign-in whose reason the log keeps. */
const SIGN_IN_REFUSALS: ReadonlySet<string> = new Set(['sign_in_failed', 'sign_in_refused'])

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
/** A project of the server as a list of projects shows it: it has no folder on this computer. */
const listedOf = ({ id, name, role }: SharedProjectView) => ({
  id,
  name,
  folder: '',
  addedAt: '',
  role,
})

/** The projects as their owners archive them; a server built without them does not archive. */
const archivesOf = (
  projects: Partial<Pick<SharedProjects, 'archive'>>,
): Pick<SharedProjects, 'archive'> => {
  if (!projects.archive) throw new DomainError('not_served')
  return { archive: projects.archive }
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({
    logger: deps.logger
      ? {
          ...(deps.logger === true ? {} : { stream: deps.logger }),
          serializers: { req: loggedRequest },
        }
      : false,
  })
  app.decorateRequest('granted', null)
  app.decorateRequest('caller', null)

  app.addHook('onRoute', (route) => {
    if (route.url.startsWith(API) && !route.config?.action && !route.config?.signedIn) {
      throw new Error(`${route.method} ${route.url} names no action`)
    }
  })

  const digest = (text: string): Buffer => createHash('sha256').update(text).digest()
  /** Lets the remote reader in by its key, and writes what it was let do. */
  async function publishing(request: FastifyRequest): Promise<void> {
    const { publisher } = deps
    const sent = BEARER.exec(request.headers.authorization ?? '')?.[1] ?? ''
    if (publisher === null || !timingSafeEqual(digest(sent), digest(publisher.key))) {
      throw new DomainError('access_denied')
    }
    await publisher.record({
      at: new Date(),
      personId: REMOTE_READER,
      personName: REMOTE_READER,
      action: 'project.publish',
      projectId: (request.params as { projectId?: string }).projectId ?? null,
      outcome: 'allowed',
    })
  }

  // Who calls, and what they may do, is asked before anything they send is read: a body is
  // never held in memory for someone who may not send it.
  app.addHook('onRequest', async (request) => {
    const { action, signedIn, publisher } = request.routeOptions.config
    if (publisher) return publishing(request)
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
      // Why a sign-in was refused, for whoever runs the server: the check, never the token.
      if (SIGN_IN_REFUSALS.has(error.code))
        request.log.warn({ reason: error.message }, 'sign-in refused')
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

  // Asked every few seconds by the host: never written in the log.
  app.get('/health', { logLevel: 'silent' }, async () => ({ status: 'ok' }))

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

  // Every page this server sends says what the browser may load and run with it.
  const pagePolicy = contentSecurityPolicy(deps.web?.authority ?? null)
  app.addHook('onSend', async (_request, reply) => {
    if (String(reply.getHeader('content-type') ?? '').startsWith('text/html')) {
      void reply.header(CONTENT_SECURITY_HEADER, pagePolicy)
    }
  })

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

  // When the sources are read next, for the page of the day: the same for everyone signed in.
  app.get(`${API}readings/next`, { config: { signedIn: true } }, () => ({
    at: deps.nextReading?.()?.toISOString() ?? null,
  }))

  // The model of the server engine: one for the whole server. Anyone signed in sees it; only
  // who the configuration names may change it.
  const ENGINE = `${API}engine`
  const engineOf = (): EngineSettingsCase => {
    if (!deps.engine) throw new DomainError('not_served')
    return deps.engine
  }
  app.get(ENGINE, { config: { signedIn: true } }, (request) =>
    engineOf().view(callerOf(request).identity),
  )
  app.put(ENGINE, { config: { signedIn: true } }, (request) =>
    engineOf().save(callerOf(request).identity, request.body),
  )

  // Whether the model of the server answers: what the pages offer, «Calcola» included, hangs on it.
  app.get(`${API}agent`, { config: { signedIn: true } }, () => {
    if (!deps.agentStatus) throw new DomainError('not_served')
    return deps.agentStatus()
  })

  // The preferences of a person: the same in every browser they sign in from.
  const PREFERENCES = `${API}preferences`
  const preferencesOf = (): PersonPreferences => {
    if (!deps.preferences) throw new DomainError('not_served')
    return deps.preferences
  }
  app.get(PREFERENCES, { config: { signedIn: true } }, async (request) => {
    const kept = await preferencesOf().read(callerOf(request).identity.id)
    return kept === null ? null : cleanPreferences(kept)
  })
  app.put(PREFERENCES, { config: { signedIn: true } }, async (request) => {
    const preferences = cleanPreferences(request.body)
    await preferencesOf().write(callerOf(request).identity.id, preferences)
    return preferences
  })

  app.get(`${API}projects`, { config: { action: 'project.see' } }, (request) =>
    sharedProjectsOf(deps.projects, request.granted ?? []),
  )

  /** Any person of the organization may share a project: the company system then says whose it is. */
  app.post(`${API}projects`, { config: { signedIn: true } }, async (request, reply) => {
    const { name, codes } = sent(newProjectSchema, request.body, 'shared_project_invalid')
    const { identity } = callerOf(request)
    const made = await deps.company.createProject(identity, name, codes)
    // Nobody is asked whether they may: who made which project, under which codes, is written.
    await deps.audit?.({
      at: new Date(),
      personId: identity.id,
      personName: identity.name,
      action: 'project.configure',
      projectId: made.id,
      outcome: 'allowed',
    })
    return reply.status(CREATED).send(made)
  })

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

  // «Tutti i progetti»: the page of the day of every project the person works on, none archived.
  app.get(`${API}today/overview`, { config: { action: 'project.work' } }, async (request) => {
    const { identity } = callerOf(request)
    const working = await sharedProjectsOf(deps.projects, request.granted ?? [])
    const rows: ProjectOverview[] = []
    for (const shared of working.filter((project) => !project.archived)) {
      const project = { ...listedOf(shared), shared: true }
      try {
        rows.push(overviewOf(project, await deps.today(identity, shared)))
      } catch (error) {
        if (!isDomainError(error)) throw error
        rows.push(failedOverviewOf(project))
      }
    }
    return rows
  })

  // What a person says of their own page of the day: put away, for later, silenced. It is
  // theirs alone, kept for them on the server and the same from the phone and the computer.
  const TODAY = `${API}projects/:projectId/today`
  const INVALID_DECISION = 'today_decision_invalid'
  const said = async (
    request: FastifyRequest,
    say: (own: OwnToday, project: Project) => unknown,
  ) => {
    const { own, project } = await sectionsOf(request)
    await say(own, project)
    return todayOf(request)
  }

  app.post(`${TODAY}/decisions`, { config: { action: 'project.work' } }, (request) => {
    const input = clean(sent(decisionSchema, request.body, INVALID_DECISION))
    return said(request, (own, project) => own.decide(project, input))
  })

  app.put(`${TODAY}/muted`, { config: { action: 'project.work' } }, (request) => {
    const { kind, muted } = sent(mutedSchema, request.body, INVALID_DECISION)
    return said(request, (own, project) => own.muteKind(project, kind, muted))
  })

  app.put(`${TODAY}/mail-turns`, { config: { action: 'project.work' } }, (request) => {
    const { key, turn } = sent(mailTurnSchema, request.body, INVALID_DECISION)
    return said(request, (own, project) => own.mailTurn(project, key, turn))
  })

  app.put(`${TODAY}/addresses`, { config: { action: 'project.work' } }, (request) => {
    const { addresses } = sent(addressesSchema, request.body, INVALID_DECISION)
    return said(request, (own, project) => own.saveAddresses(project, addresses))
  })

  app.put(`${TODAY}/notify`, { config: { action: 'project.work' } }, (request) => {
    const { notify } = sent(notifySchema, request.body, INVALID_DECISION)
    return said(request, (own, project) => own.setNotify(project, notify))
  })

  app.post(`${TODAY}/seen`, { config: { action: 'project.work' } }, async (request) => {
    const { own, project } = await sectionsOf(request)
    await own.visited(project)
    return null
  })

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

  // The answer to what a point waits for. A question about a meeting held and not recorded was
  // never written: it is the one the page of who answers shows now.
  app.post(
    `${POINTS}/:pointId/confirmation`,
    { config: { action: 'project.work' } },
    async (request) => {
      const { projectId, pointId } = pointOf(request)
      const { resolved, expected } = sent(pointAnswerSchema, request.body, INVALID_POINT)
      const shown = (await todayOf(request)).points.toConfirm.find((one) => one.id === pointId)
      await deps.points.confirm(
        projectId,
        authorOf(request),
        pointId,
        { resolved, check: shown?.check ?? null },
        expected,
      )
      return todayOf(request)
    },
  )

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

  // A folder sent from a page, as a zip: brought into the project for who may configure it.
  // A zip is as big as the server takes a body, but on the route of the import.
  app.addContentTypeParser('application/zip', { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  )
  app.post(
    `${API}projects/:projectId/import`,
    { config: { action: 'project.configure' }, bodyLimit: MAX_ARCHIVE_BYTES },
    async (request) => {
      if (!deps.importArchive) throw new DomainError('not_served')
      if (!Buffer.isBuffer(request.body)) throw new DomainError('archive_invalid')
      const { id } = await grantedProject(request)
      return deps.importArchive(id, new Uint8Array(request.body))
    },
  )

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

  // Who each file may be shown to: the register and the texts kept beside it, for who says it.
  app.get(
    `${API}projects/:projectId/evidence/classes`,
    { config: { action: 'project.work' } },
    (request) => deps.deliverables.classes((request.params as { projectId: string }).projectId),
  )

  // «Chiedi»: a question is put in line and followed while a worker answers it. The questions
  // and their sources are of who asked: every reading passes the policy again.
  const QUESTIONS = `${API}projects/:projectId/questions`
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  app.get(QUESTIONS, { config: { action: 'project.work' } }, (request) =>
    deps.ask.history(pointOf(request).projectId, callerOf(request).identity.id),
  )

  app.post(QUESTIONS, { config: { action: 'project.work' } }, async (request, reply) => {
    const { projectId } = pointOf(request)
    const asked = sent(questionSchema, request.body, 'empty_question')
    const [granted] = request.granted ?? []
    if (!granted) throw new DomainError('access_denied')
    const queued = await deps.ask.ask(projectId, authorOf(request), granted.role, {
      question: asked.question,
      conversationId: asked.conversationId ?? null,
      compute: asked.compute ?? false,
    })
    return reply.status(ACCEPTED).send(queued)
  })

  // What the person asked and has no outcome yet: a page opened again takes it up from here.
  app.get(`${QUESTIONS}/pending`, { config: { action: 'project.work' } }, (request) =>
    deps.ask.pending(pointOf(request).projectId, callerOf(request).identity.id),
  )

  app.post(
    `${QUESTIONS}/:questionId/stop`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      const { projectId, questionId } = request.params as { projectId: string; questionId: string }
      await deps.ask.stop(projectId, callerOf(request).identity.id, questionId)
      return reply.status(ACCEPTED).send({ id: questionId })
    },
  )

  app.get(
    `${QUESTIONS}/:questionId/events`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      const { projectId, questionId } = request.params as { projectId: string; questionId: string }
      const caller = callerOf(request)
      const stateNow = () => deps.ask.state(projectId, caller.identity.id, questionId)
      let state = await stateNow()
      reply.hijack()
      reply.raw.writeHead(OK, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      const tell = (event: string, data: unknown) =>
        reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      let gone = false
      request.raw.on('close', () => {
        gone = true
      })
      let told = ''
      let standing = ''
      try {
        while (state.status !== 'done' && !gone) {
          // Where the question is: in line, taken by a worker, or being stopped.
          if (state.status !== standing) {
            tell('state', { status: state.status, askedAt: state.asked.askedAt })
          }
          standing = state.status
          const step = JSON.stringify(state.progress)
          if (state.progress !== null && step !== told) tell('progress', state.progress)
          told = step
          await pause(deps.pollMs ?? POLL_MS)
          state = await stateNow()
        }
        if (state.status === 'done') {
          // The answer was written while the person waited: they must still be allowed to read it.
          await deps.policy.require(caller, 'project.work', projectId)
          tell('done', state.record)
        }
      } catch (error) {
        tell('failed', { error: isDomainError(error) ? error.code : 'internal' })
      }
      reply.raw.end()
    },
  )

  app.get(
    `${API}projects/:projectId/sources`,
    { config: { action: 'project.work' } },
    (request) => {
      const { path, revision } = sent(sourceSchema, request.query, 'path_outside_project')
      return deps.ask.source(pointOf(request).projectId, path, revision ?? null)
    },
  )

  // The file of a source as it was brought in, to keep a copy of: who works on the project may.
  app.get(
    `${API}projects/:projectId/sources/original`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      const { path } = sent(sourceSchema, request.query, 'path_outside_project')
      const found = await deps.ask.original(pointOf(request).projectId, path)
      if (found === null) throw new DomainError('evidence_not_found')
      return reply
        .header('content-type', 'application/octet-stream')
        .header(
          'content-disposition',
          `attachment; filename*=UTF-8''${encodeURIComponent(found.name)}`,
        )
        .send(Buffer.from(found.content))
    },
  )

  // The feeds the server reads by itself. Each person gives their own credential: it is checked
  // against the system, kept sealed, and never sent back.
  const FEEDS = `${API}projects/:projectId/feeds`
  const readings = (): ServerReadings => {
    if (deps.readings === null) throw new DomainError('secret_store_unavailable')
    return deps.readings
  }
  const feedOf = (request: FastifyRequest) => (request.params as { feed: string }).feed

  app.get(FEEDS, { config: { action: 'project.work' } }, async (request) =>
    readings().view(await grantedProject(request), callerOf(request).identity.id),
  )

  app.put(`${FEEDS}/:feed/credential`, { config: { action: 'project.work' } }, async (request) => {
    const project = await grantedProject(request)
    const { identity } = callerOf(request)
    const given = sent(credentialSchema, request.body, 'secret_value_invalid')
    await readings().keepCredential(project, identity, feedOf(request), given.secret, given.account)
    return readings().view(project, identity.id)
  })

  /** The feed the address names, when the server reads it; with what was sent to set it. */
  const serverFeedOf = (request: FastifyRequest): ServerFeed => {
    const feed = feedOf(request)
    if (!isServerFeed(feed)) throw new DomainError('source_not_configured', feed)
    return feed
  }
  const INVALID_FEED = 'source_config_invalid'

  // The people, the calendar and the glossary of a project: of everyone who works on it, set by
  // who may configure it, as in the settings of the desktop.
  const people = (): ProjectPeople => {
    if (!deps.people) throw new DomainError('not_served')
    return deps.people
  }
  // «Leggi il tracker» of the dashboard and of «Ore»: read now, as who asks, with the credential
  // that person gave for the feed.
  const trackerNow = (): TrackerNow => {
    if (!deps.trackerNow) throw new DomainError('not_served')
    return deps.trackerNow
  }
  const TRACKER_NOW = `${API}projects/:projectId`
  // A reading asked from a page is never made inside the request: it is put in line for a worker
  // and the page asks where it is, until its outcome. Who asks one already waiting is given it.
  const asksReading = async (
    request: FastifyRequest,
    reply: FastifyReply,
    asked: ReadingRequest,
  ): Promise<{ reading: string }> => {
    if (!deps.requested) throw new DomainError('not_served')
    const project = await grantedProject(request)
    const { id } = await deps.requested.ask(
      project.id,
      callerOf(request).identity,
      project.role,
      asked,
    )
    void reply.code(ACCEPTED)
    return { reading: id }
  }
  app.get(
    `${TRACKER_NOW}/readings/:readingId`,
    { config: { action: 'project.work' } },
    async (request) => {
      if (!deps.requested) throw new DomainError('not_served')
      // The project is the one the policy granted, as for the readings asked beside this.
      const { id } = await grantedProject(request)
      const { readingId } = request.params as { readingId: string }
      return deps.requested.state(id, readingId)
    },
  )
  app.post(
    `${TRACKER_NOW}/dashboard/readings`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      trackerNow()
      return asksReading(request, reply, { kind: 'snapshot' })
    },
  )
  // Who waits for a reading of the tracker is told whose it is.
  app.get(
    `${TRACKER_NOW}/dashboard/readings`,
    { config: { action: 'project.work' } },
    async (request) => {
      trackerNow()
      const { id } = await grantedProject(request)
      return { reading: (await deps.requested?.reading(id, ['snapshot', 'refresh'])) ?? null }
    },
  )
  app.post(
    `${TRACKER_NOW}/dashboard/refresh`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      trackerNow()
      return asksReading(request, reply, { kind: 'refresh' })
    },
  )
  app.post(
    `${TRACKER_NOW}/hours/readings`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      trackerNow()
      const period = sent(hoursPeriodSchema, request.body, 'hours_period_invalid')
      return asksReading(request, reply, { kind: 'hours', period })
    },
  )

  const TEAM = `${API}projects/:projectId/team`
  const GLOSSARY = `${API}projects/:projectId/glossary`
  app.get(TEAM, { config: { action: 'project.work' } }, async (request) =>
    people().team(await grantedProject(request)),
  )
  app.put(TEAM, { config: { action: 'project.configure' } }, async (request) => {
    const team = parseProjectTeam(request.body)
    if (team === null) throw new DomainError('team_invalid')
    return people().saveTeam(await grantedProject(request), team)
  })
  app.get(GLOSSARY, { config: { action: 'project.work' } }, async (request) =>
    people().glossary(await grantedProject(request)),
  )
  // The pairs the model proposes wait in line; nothing is applied until somebody approves them.
  app.post(`${GLOSSARY}/proposals`, { config: { action: 'project.work' } }, (request, reply) =>
    adviseOn(request, reply, { kind: 'glossary.propose', input: null }),
  )
  app.put(GLOSSARY, { config: { action: 'project.configure' } }, async (request) => {
    const glossary = parseGlossary(request.body)
    if (glossary === null) throw new DomainError('glossary_invalid')
    return people().saveGlossary(await grantedProject(request), glossary)
  })

  // What a feed reads is set here, from the web: checked against its system, kept for the project.
  app.get(`${FEEDS}/:feed`, { config: { action: 'project.work' } }, async (request) =>
    readings().feed(await grantedProject(request), callerOf(request).identity, feedOf(request)),
  )

  app.put(`${FEEDS}/:feed`, { config: { action: 'project.configure' } }, async (request) => {
    const feed = serverFeedOf(request)
    const schema = z.object({ config: FEED_CONFIG_SCHEMAS[feed].nullable(), secret: feedSecret })
    const { config, secret } = sent(schema, request.body, INVALID_FEED)
    const project = await grantedProject(request)
    return readings().saveFeed(project, callerOf(request).identity, feed, config, secret)
  })

  app.post(`${FEEDS}/:feed/choices`, { config: { action: 'project.work' } }, async (request) => {
    const feed = serverFeedOf(request)
    const schema = z.object({ config: FEED_CONFIG_SCHEMAS[feed], secret: feedSecret })
    const { config, secret } = sent(schema, request.body, INVALID_FEED)
    const project = await grantedProject(request)
    return readings().choices(project, callerOf(request).identity, feed, config, secret)
  })

  app.post(
    `${FEEDS}/:feed/readings`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      readings()
      return asksReading(request, reply, { kind: 'feed', feed: feedOf(request) })
    },
  )

  // «Leggi ora»: everything the project names is read now, the feeds and then Brainy and Galley,
  // as the schedule would. What is set up is told first, so that the page knows what to offer.
  const FEEDING = `${API}projects/:projectId/feeding`
  app.get(FEEDING, { config: { action: 'project.work' } }, async (request) => {
    const project = await grantedProject(request)
    const { id } = callerOf(request).identity
    const feeds = await readings().view(project, id)
    return {
      // The mail is read by the computers of who works on the project, not by the server.
      mail: false,
      meetings: deps.linked ? (await deps.linked.view(project, id)).brainy !== null : false,
      feeds: feeds.filter((feed) => feed.configured).map((feed) => feed.feed),
    }
  })

  app.post(FEEDING, { config: { action: 'project.work' } }, async (request, reply) => {
    readings()
    return asksReading(request, reply, { kind: 'feeding' })
  })

  app.delete(
    `${FEEDS}/:feed/credential`,
    { config: { action: 'project.work' } },
    async (request) => {
      const project = await grantedProject(request)
      const { id } = callerOf(request).identity
      await readings().forgetCredential(project, id, feedOf(request))
      return readings().view(project, id)
    },
  )

  // Brainy and Galley: each person signs in once, for every project; a project names what it
  // reads from them. Nothing is chosen by typing an id: every choice comes from a list.
  const LINKED = `${API}projects/:projectId/linked`
  const INVALID_SOURCE = 'source_config_invalid'
  const linked = (): LinkedSources => {
    if (!deps.linked) throw new DomainError('secret_store_unavailable')
    return deps.linked
  }
  const serviceOf = (request: FastifyRequest) => (request.params as { service: string }).service
  const linkedView = async (request: FastifyRequest) =>
    linked().view(await grantedProject(request), callerOf(request).identity.id)

  app.get(LINKED, { config: { action: 'project.work' } }, linkedView)

  // A sign-in ends only in the browser that started it: the state it was given is kept there in
  // a cookie no page can read, and a return that does not carry the same one is refused. An
  // address of sign-in handed to somebody else links nothing of theirs to who made it.
  const LINK_COOKIE = 'octo-link'
  const LINK_COOKIE_SECONDS = 600
  /** Between the state and the project in the cookie: a character neither can hold. */
  const LINK_FROM = '|'
  const cookieOf = (request: FastifyRequest, name: string): string | null => {
    for (const part of (request.headers.cookie ?? '').split(';')) {
      const [key, ...value] = part.trim().split('=')
      if (key === name) return value.join('=')
    }
    return null
  }

  app.post(
    `${LINKED}/:service/link`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      const service = serviceOf(request)
      const url = await linked().begin(service, callerOf(request).identity)
      const state = new URL(url).searchParams.get('state') ?? ''
      // Behind the proxy that ends TLS the request arrives in clear: the proxy says how it came.
      const overTls =
        request.protocol === 'https' || request.headers['x-forwarded-proto'] === 'https'
      const secure = overTls ? '; Secure' : ''
      void reply.header(
        'set-cookie',
        // With the state, the project it started from: the way back leads there.
        `${LINK_COOKIE}-${service}=${encodeURIComponent(`${state}${LINK_FROM}${(await grantedProject(request)).id}`)}; Max-Age=${LINK_COOKIE_SECONDS}; Path=/links; HttpOnly; SameSite=Lax${secure}`,
      )
      return { url }
    },
  )

  app.delete(`${LINKED}/:service/link`, { config: { action: 'project.work' } }, async (request) => {
    await linked().forget(serviceOf(request), callerOf(request).identity.id)
    return linkedView(request)
  })

  app.get(`${LINKED}/choices`, { config: { action: 'project.work' } }, (request) =>
    linked().choices(callerOf(request).identity, sent(choiceSchema, request.query, INVALID_SOURCE)),
  )

  app.put(`${LINKED}/brainy`, { config: { action: 'project.work' } }, async (request) => {
    const { config } = sent(z.object({ config: brainySchema }), request.body, INVALID_SOURCE)
    await linked().saveBrainy(await grantedProject(request), callerOf(request).identity, config)
    return linkedView(request)
  })

  app.put(`${LINKED}/galley`, { config: { action: 'project.work' } }, async (request) => {
    const { config } = sent(z.object({ config: galleySchema }), request.body, INVALID_SOURCE)
    await linked().saveGalley(await grantedProject(request), callerOf(request).identity, config)
    return linkedView(request)
  })

  app.post(`${LINKED}/brainy/space`, { config: { action: 'project.work' } }, async (request) => {
    const space = sent(spaceSchema, request.body, INVALID_SOURCE)
    await linked().createSpace(await grantedProject(request), callerOf(request).identity, space)
    return linkedView(request)
  })

  app.post(`${LINKED}/brainy/sort`, { config: { action: 'project.work' } }, async (request) =>
    linked().sort(
      await grantedProject(request),
      callerOf(request).identity,
      sent(sortSchema, request.body, INVALID_SOURCE),
    ),
  )

  // Put in line for a worker, as every reading asked from a page.
  app.post(`${LINKED}/read`, { config: { action: 'project.work' } }, async (request, reply) => {
    linked()
    return asksReading(request, reply, { kind: 'linked' })
  })

  // Where a service sends a person back after the sign-in. The browser comes here with no token
  // of Octo: whose sign-in it is, is told by the state the server gave when it started.
  app.get('/links/:service/callback', async (request, reply) => {
    const back = returnSchema.safeParse(request.query)
    const service = serviceOf(request)
    const kept = cookieOf(request, `${LINK_COOKIE}-${service}`)
    const [started = null, projectId = null] =
      kept === null ? [] : decodeURIComponent(kept).split(LINK_FROM)
    const here = back.success && started !== null && started === back.data.state
    void reply.header('set-cookie', `${LINK_COOKIE}-${service}=; Max-Age=0; Path=/links; HttpOnly`)
    const done =
      back.success && here
        ? await linked()
            .finish(serviceOf(request), back.data.state, back.data.code)
            .then(() => true)
            .catch((error: unknown) => {
              request.log.warn(error)
              return false
            })
        : false
    return reply
      .status(done ? OK : BAD_REQUEST)
      .type('text/html; charset=utf-8')
      .send(returnPage({ done, web: deps.webFolder !== null, projectId }))
  })

  // The one thing Octo changes in a tracker beside creating tickets: the state of a ticket of the
  // internal Jira. Proposed first, changed only when who asks confirms what they were shown.
  const TICKET = `${API}projects/:projectId/tickets/:key/state`
  const INVALID_CHANGE = 'ticket_change_invalid'
  const tickets = (): TicketChanges => {
    if (deps.tickets === null) throw new DomainError('secret_store_unavailable')
    return deps.tickets
  }
  const ticketOf = (request: FastifyRequest) => request.params as { projectId: string; key: string }

  app.post(`${TICKET}/proposal`, { config: { action: 'project.work' } }, (request) => {
    const { projectId, key } = ticketOf(request)
    const { to } = sent(stateAskedSchema, request.body, INVALID_CHANGE)
    return tickets().propose(projectId, callerOf(request).identity, key, to)
  })

  app.post(TICKET, { config: { action: 'project.work' } }, (request) => {
    const { projectId, key } = ticketOf(request)
    const confirmed = sent(stateConfirmedSchema, request.body, INVALID_CHANGE)
    return tickets().confirm(projectId, callerOf(request).identity, { key, ...confirmed })
  })

  app.get(
    `${API}projects/:projectId/ticket-changes`,
    { config: { action: 'project.work' } },
    (request) => tickets().history(pointOf(request).projectId),
  )

  // The dashboard of a project: every number computed by the code from what the tracker said,
  // as the folder of the project holds it. Read here; set and commented on a computer, for now.
  const sectionsOf = async (request: FastifyRequest) => {
    if (!deps.sections) throw new DomainError('not_served')
    return deps.sections(callerOf(request).identity, await grantedProject(request))
  }
  const DASHBOARD = `${API}projects/:projectId/dashboard`

  app.get(DASHBOARD, { config: { action: 'project.work' } }, async (request) => {
    const { sprint, ...range } = sent(dashboardSchema, request.query, 'tracker_export_not_set')
    const { dashboard, project } = await sectionsOf(request)
    return dashboard.view(project, range, sprint ?? null)
  })

  // What Claude is asked beside the dashboard waits in line as a question does: the request is
  // taken, and who made it reads where it is until its outcome.
  const adviseOn = async (request: FastifyRequest, reply: FastifyReply, asked: AdviceAsk) => {
    if (!deps.advice) throw new DomainError('not_served')
    const [granted] = request.granted ?? []
    if (!granted) throw new DomainError('access_denied')
    const { projectId } = pointOf(request)
    const queued = await deps.advice.ask(projectId, callerOf(request).identity, granted.role, asked)
    return reply.status(ACCEPTED).send(queued)
  }

  app.post(`${DASHBOARD}/comments`, { config: { action: 'project.work' } }, (request, reply) => {
    const { sprint: _sprint, ...input } = sent(dashboardSchema, request.body, INVALID_ADVICE)
    return adviseOn(request, reply, { kind: 'dashboard.comment', input })
  })

  app.post(`${DASHBOARD}/reminders`, { config: { action: 'project.work' } }, (request, reply) => {
    const input = sent(reminderSchema, request.body, INVALID_ADVICE)
    return adviseOn(request, reply, { kind: 'dashboard.reminder', input })
  })

  // Whose a meeting of the calendar left in doubt is: the word of the person, kept for them.
  app.put(`${TODAY}/meetings/:meetingId`, { config: { action: 'project.work' } }, (request) => {
    const { place } = sent(meetingPlaceSchema, request.body, 'today_decision_invalid')
    const { meetingId } = request.params as { meetingId: string }
    return said(request, (own, project) => own.placeMeeting(project, meetingId, place))
  })

  app.post(`${TODAY}/closings`, { config: { action: 'project.work' } }, (request, reply) =>
    adviseOn(request, reply, { kind: 'today.close', input: null }),
  )

  app.post(`${TODAY}/evaluations`, { config: { action: 'project.work' } }, (request, reply) => {
    const input = sent(evaluationSchema, request.body, 'today_decision_invalid')
    return adviseOn(request, reply, { kind: 'today.evaluate', input: { all: input.all ?? false } })
  })

  // «Ore»: the timesheets the company system published against the hours the server read from
  // the tracker. Where the hours are is the server's to know: what a person sets is the rest.
  const HOURS = `${API}projects/:projectId/hours`
  app.get(HOURS, { config: { action: 'project.work' } }, async (request) => {
    const period = sent(hoursPeriodSchema, request.query, 'hours_period_invalid')
    const { hours, project } = await sectionsOf(request)
    return hours.view(project, period)
  })
  app.get(`${HOURS}/settings`, { config: { action: 'project.work' } }, async (request) => {
    const { hours, project } = await sectionsOf(request)
    return hours.settings(project)
  })
  app.put(`${HOURS}/settings`, { config: { action: 'project.work' } }, async (request) => {
    const asked = sent(hoursSettingsSchema, request.body, 'hours_settings_invalid')
    const { hours, project } = await sectionsOf(request)
    const { timesheetPath, worklogPath } = await hours.settings(project)
    return hours.saveSettings(project, { ...asked, timesheetPath, worklogPath })
  })

  // «Previsionale» and the budget: the month computed from what the company system published,
  // and what who works on the project keeps for it. The spreadsheet of the administration is
  // filled from a computer: here no model is ever pointed at.
  const FORECAST = `${API}projects/:projectId/forecast`
  app.get(FORECAST, { config: { action: 'project.work' } }, async (request) => {
    const { month } = sent(forecastMonthSchema, request.query, 'forecast_month_invalid')
    const { forecasts, project } = await sectionsOf(request)
    return forecasts.view(project, month)
  })
  app.get(`${FORECAST}/settings`, { config: { action: 'project.work' } }, async (request) => {
    const { forecasts, project } = await sectionsOf(request)
    return forecasts.settings(project)
  })
  app.put(`${FORECAST}/settings`, { config: { action: 'project.work' } }, async (request) => {
    const asked = parseForecastSettings(request.body)
    if (asked === null) throw new DomainError('forecast_settings_invalid')
    const { forecasts, project } = await sectionsOf(request)
    return forecasts.saveSettings(project, { ...asked, modelPath: '' })
  })
  app.post(`${FORECAST}/orders`, { config: { action: 'project.work' } }, async (request) => {
    const { forecasts, project } = await sectionsOf(request)
    return forecasts.readOrders(project)
  })

  // The register of the risks is of the project: who works on it reads and changes the same one,
  // a change at a time. What Claude proposes waits in line, and is left there as candidates.
  const RISKS = `${API}projects/:projectId/risks`
  const INVALID_RISK = 'today_decision_invalid'
  const changing = new Map<string, Promise<unknown>>()
  const onRisks = async <T>(
    request: FastifyRequest,
    change: (risks: Risks, project: Project) => Promise<T>,
  ): Promise<T> => {
    const { risks, project } = await sectionsOf(request)
    const turn = (changing.get(project.id) ?? Promise.resolve()).then(
      () => change(risks, project),
      () => change(risks, project),
    )
    changing.set(
      project.id,
      turn.catch(() => undefined),
    )
    return turn
  }
  const riskOf = (request: FastifyRequest) => (request.params as { riskId: string }).riskId

  app.get(RISKS, { config: { action: 'project.work' } }, (request) =>
    onRisks(request, (risks, project) => risks.register(project)),
  )
  app.post(RISKS, { config: { action: 'project.work' } }, (request) => {
    const { title } = clean(sent(riskTitleSchema, request.body, INVALID_RISK))
    return onRisks(request, (risks, project) => risks.add(project, title))
  })
  app.patch(`${RISKS}/:riskId`, { config: { action: 'project.work' } }, (request) => {
    const change = clean(sent(riskChangeSchema, request.body, INVALID_RISK))
    return onRisks(request, (risks, project) => risks.update(project, riskOf(request), change))
  })
  app.post(`${RISKS}/candidates/:riskId`, { config: { action: 'project.work' } }, (request) => {
    const { title } = clean(sent(riskTitleSchema, request.body, INVALID_RISK))
    return onRisks(request, (risks, project) => risks.accept(project, riskOf(request), title))
  })
  app.delete(`${RISKS}/candidates/:riskId`, { config: { action: 'project.work' } }, (request) =>
    onRisks(request, (risks, project) => risks.dismiss(project, riskOf(request))),
  )
  app.post(`${RISKS}/proposals`, { config: { action: 'project.work' } }, (request, reply) =>
    adviseOn(request, reply, { kind: 'risks.propose', input: null }),
  )

  app.get(
    `${API}projects/:projectId/advice/:adviceId`,
    { config: { action: 'project.work' } },
    async (request) => {
      if (!deps.advice) throw new DomainError('not_served')
      const { projectId, adviceId } = request.params as { projectId: string; adviceId: string }
      return deps.advice.state(projectId, callerOf(request).identity.id, adviceId)
    },
  )

  // «Commessa»: every project code over its life, with hours, costs and margins, computed here
  // from what the company system published. For who works on the project: never for who is
  // only responsible for its unit, who sees the figures without the costs of the people.
  app.get(
    `${API}projects/:projectId/sheets`,
    { config: { action: 'project.work' } },
    async (request) => {
      const { sheets, project } = await sectionsOf(request)
      return sheets.list(project)
    },
  )

  app.get(`${DASHBOARD}/settings`, { config: { action: 'project.work' } }, async (request) => {
    const { dashboard, project } = await sectionsOf(request)
    return dashboard.settings(project)
  })

  // What who works on the project sets of its dashboard: perimeter, phases, what to leave out.
  // Where the picture of the tracker is stays the server's to say.
  app.put(`${DASHBOARD}/settings`, { config: { action: 'project.work' } }, async (request) => {
    const asked = parseDashboardSettings(request.body)
    if (asked === null) throw new DomainError('dashboard_settings_invalid')
    const { dashboard, project } = await sectionsOf(request)
    const { exportPath, historyPath } = await dashboard.settings(project)
    return dashboard.saveSettings(project, { ...asked, exportPath, historyPath })
  })

  app.get(`${DASHBOARD}/items/:itemId`, { config: { action: 'project.work' } }, async (request) => {
    const { dashboard, project } = await sectionsOf(request)
    const { itemId } = request.params as { itemId: string }
    return { url: await dashboard.itemUrl(project, itemId) }
  })

  // The deliverables of a project: a writing is put in line, the draft is read with its sources
  // checked and what the red team found, and approved by who says the version they read.
  const DELIVERABLES = `${API}projects/:projectId/deliverables`
  const INVALID_DELIVERABLE = 'deliverable_input_missing'
  const deliverableOf = (request: FastifyRequest) =>
    request.params as { projectId: string; deliverableId: string }
  const roleOf = (request: FastifyRequest): Role => {
    const [granted] = request.granted ?? []
    if (!granted) throw new DomainError('access_denied')
    return granted.role
  }

  app.get(`${API}deliverable-kinds`, { config: { signedIn: true } }, () =>
    deps.deliverables.catalog(),
  )

  app.get(DELIVERABLES, { config: { action: 'project.work' } }, (request) =>
    deps.deliverables.list(pointOf(request).projectId),
  )

  app.post(DELIVERABLES, { config: { action: 'project.work' } }, async (request, reply) => {
    const input = sent(deliverableSchema, request.body, INVALID_DELIVERABLE)
    const { projectId } = pointOf(request)
    const queued = await deps.deliverables.start(
      projectId,
      authorOf(request),
      roleOf(request),
      input,
    )
    return reply.status(ACCEPTED).send(queued)
  })

  app.get(`${DELIVERABLES}/:deliverableId`, { config: { action: 'project.work' } }, (request) => {
    const { projectId, deliverableId } = deliverableOf(request)
    return deps.deliverables.get(projectId, deliverableId)
  })

  app.post(
    `${DELIVERABLES}/:deliverableId/revisions`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      const { projectId, deliverableId } = deliverableOf(request)
      const { request: words, expected } = sent(revisionSchema, request.body, INVALID_DELIVERABLE)
      const queued = await deps.deliverables.revise(
        projectId,
        authorOf(request),
        roleOf(request),
        deliverableId,
        words,
        expected,
      )
      return reply.status(ACCEPTED).send(queued)
    },
  )

  app.post(
    `${DELIVERABLES}/:deliverableId/approval`,
    { config: { action: 'project.work' } },
    (request) => {
      const { projectId, deliverableId } = deliverableOf(request)
      const { expected } = sent(approvalSchema, request.body, INVALID_DELIVERABLE)
      return deps.deliverables.approve(projectId, authorOf(request), deliverableId, expected)
    },
  )

  // A writing that failed is asked again as it was; one with no draft to keep can be taken away.
  app.post(
    `${DELIVERABLES}/:deliverableId/retry`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      const { projectId, deliverableId } = deliverableOf(request)
      const { expected } = sent(approvalSchema, request.body, INVALID_DELIVERABLE)
      const queued = await deps.deliverables.retry(
        projectId,
        authorOf(request),
        roleOf(request),
        deliverableId,
        expected,
      )
      return reply.status(ACCEPTED).send(queued)
    },
  )

  app.delete(
    `${DELIVERABLES}/:deliverableId`,
    { config: { action: 'project.work' } },
    async (request) => {
      const { projectId, deliverableId } = deliverableOf(request)
      const { expected } = sent(approvalSchema, request.body, INVALID_DELIVERABLE)
      await deps.deliverables.remove(projectId, authorOf(request), deliverableId, expected)
      return deps.deliverables.list(projectId)
    },
  )

  app.get(
    `${DELIVERABLES}/:deliverableId/word`,
    { config: { action: 'project.work' } },
    async (request, reply) => {
      const { projectId, deliverableId } = deliverableOf(request)
      const file = await deps.deliverables.word(projectId, deliverableId)
      return reply
        .header('content-type', WORD_TYPE)
        .header(
          'content-disposition',
          `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        )
        .send(Buffer.from(file.bytes))
    },
  )

  // Who a file of the project may be shown to: said by who may configure the project.
  app.put(
    `${API}projects/:projectId/evidence/class`,
    { config: { action: 'project.configure' } },
    async (request) => {
      const said = sent(classSchema, request.body, 'evidence_not_found')
      await deps.deliverables.classify(pointOf(request).projectId, said.path, said.class)
      return said
    },
  )

  // The tickets of a project, from what the tracker, the exports and its notifications say. An
  // export is shown before it is kept: the person says which column is what.
  const EXPORTS = `${API}projects/:projectId/ticket-exports`
  const INVALID_EXPORT = 'ticket_export_invalid'
  const working = { config: { action: 'project.work' as const }, bodyLimit: MAX_PART_BYTES }
  const mappingOf = (mapping: z.infer<typeof mappingSchema>): ExportMapping => ({
    ...mapping,
    fields: clean(mapping.fields),
  })

  app.post(`${EXPORTS}/preview`, working, (request) => {
    const { text, mapping } = sent(exportPreviewSchema, request.body, INVALID_EXPORT)
    return deps.ledger.previewExport(text, mapping ? mappingOf(mapping) : null)
  })

  app.post(EXPORTS, working, (request) => {
    const { text, mapping } = sent(exportSchema, request.body, INVALID_EXPORT)
    return deps.ledger.takeExport(pointOf(request).projectId, text, mappingOf(mapping))
  })

  app.post(`${API}projects/:projectId/ticket-notifications`, working, (request) => {
    const { path } = sent(notificationSchema, request.body, 'path_outside_project')
    return deps.ledger.takeNotification(pointOf(request).projectId, path)
  })

  app.post(`${API}projects/:projectId/ticket-records`, working, (request) =>
    deps.ledger.takeRecords(pointOf(request).projectId),
  )

  app.get(`${API}projects/:projectId/tickets`, working, (request) =>
    deps.ledger.tickets(pointOf(request).projectId),
  )

  app.get(`${API}projects/:projectId/tickets/:key/history`, working, (request) => {
    const { projectId, key } = ticketOf(request)
    return deps.ledger.history(projectId, key)
  })

  app.get(`${API}projects/:projectId/ticket-precedence`, working, (request) =>
    deps.ledger.precedence(pointOf(request).projectId),
  )

  app.get(`${API}projects/:projectId/ticket-notifiers`, working, (request) =>
    deps.ledger.notifiers(pointOf(request).projectId),
  )

  app.put(
    `${API}projects/:projectId/ticket-notifiers`,
    { config: { action: 'project.configure' } },
    (request) => {
      const { notifiers } = sent(notifiersSchema, request.body, INVALID_EXPORT)
      return deps.ledger.setNotifiers(pointOf(request).projectId, notifiers)
    },
  )

  app.put(
    `${API}projects/:projectId/ticket-precedence`,
    { config: { action: 'project.configure' } },
    (request) =>
      deps.ledger.setPrecedence(
        pointOf(request).projectId,
        sent(precedenceSchema, request.body, INVALID_EXPORT),
      ),
  )

  // What only the owner and the company say of a project: its indicators, its unit, who else
  // may work on it. The indicators are for who may only see the project too.
  const PROJECT = `${API}projects/:projectId`
  app.get(`${PROJECT}/indicators`, { config: { action: 'project.see' } }, (request) =>
    deps.company.indicators(pointOf(request).projectId),
  )

  // The rules of a project, in the prompt of every run of the engine of the server.
  app.get(`${PROJECT}/rules`, working, async (request) => {
    if (!deps.rules) throw new DomainError('not_served')
    return { rules: await deps.rules.load(pointOf(request).projectId) }
  })
  app.put(`${PROJECT}/rules`, { config: { action: 'project.configure' } }, async (request) => {
    if (!deps.rules) throw new DomainError('not_served')
    const { rules } = sent(rulesSchema, request.body, 'project_rules_invalid')
    await deps.rules.save(pointOf(request).projectId, rules)
    return { rules }
  })

  // The unit decides who else sees the figures of a project: the administrator of the server says
  // it, of any project, without a role in it. Decision D6 of the end-to-end trial.
  // Nobody passes the policy here: what the administrator did, or was refused, is written anyway.
  const administering = async (
    request: FastifyRequest,
    action: Action,
    projectId: string | null,
  ): Promise<void> => {
    const { identity } = callerOf(request)
    const allowed = deps.admins?.isAdmin(identity) === true
    await deps.audit?.({
      at: new Date(),
      personId: identity.id,
      personName: identity.name,
      action,
      projectId,
      outcome: allowed ? 'allowed' : 'denied',
    })
    if (!allowed) throw new DomainError('access_denied')
  }
  app.get(`${API}units`, { config: { signedIn: true } }, async (request) => {
    await administering(request, 'project.see', null)
    if (!deps.projects.all) throw new DomainError('not_served')
    const projects = await deps.projects.all()
    return projects.map(({ id, name, bu }) => ({ id, name, unit: bu ?? '' }))
  })
  app.put(`${PROJECT}/unit`, { config: { signedIn: true } }, async (request) => {
    const { projectId } = request.params as { projectId: string }
    await administering(request, 'project.configure', projectId)
    const [project] = await deps.projects.byIds([projectId])
    if (!project) throw new DomainError('project_not_found')
    const { id } = project
    const { unit } = sent(unitSchema, request.body, 'publication_invalid')
    await deps.company.nameUnit(id, unit)
    return { unit: unit.trim() }
  })

  app.get(`${PROJECT}/delegations`, { config: { action: 'project.work' } }, (request) =>
    deps.company.delegations(pointOf(request).projectId),
  )

  // The codes of a project, and when the remote reader last published what it reads by them.
  app.get(`${PROJECT}/company`, { config: { action: 'project.work' } }, async (request) => {
    const project = await grantedProject(request)
    return {
      codes: project.codes,
      published: await deps.company.publications(project.id),
    }
  })
  // The codes say whose the project is: the remote reader makes owners of who manages them.
  app.put(`${PROJECT}/codes`, { config: { action: 'project.codes' } }, async (request) => {
    const { codes } = sent(codesSchema, request.body, 'shared_project_invalid')
    const project = await grantedProject(request)
    return { codes: await deps.company.setCodes(project.id, codes) }
  })

  // The tier of the model each task of a project runs on: chosen by who configures it, the
  // server's own where it chose none.
  const MODEL = `${PROJECT}/model`
  const serverKeptOf = (): KeptDocuments => {
    if (!deps.serverKept) throw new DomainError('not_served')
    return deps.serverKept
  }
  app.get(MODEL, { config: { action: 'project.work' } }, async (request) =>
    cleanProjectTiers(await serverKeptOf().read(pointOf(request).projectId, PROJECT_TIERS_AREA)),
  )
  app.put(MODEL, { config: { action: 'project.configure' } }, async (request) => {
    const tiers = cleanProjectTiers(request.body)
    await serverKeptOf().write(pointOf(request).projectId, PROJECT_TIERS_AREA, tiers)
    return tiers
  })

  // The mail of a project sent from a page: who works on it sends a mail as a mail program saves
  // it; the rules of the project, set by who configures it, say whether it is taken.
  const MAIL = `${PROJECT}/mail`
  const mailRulesOf = async (projectId: string) =>
    cleanProjectMailRules(await serverKeptOf().read(projectId, MAIL_RULES_AREA))
  app.get(`${MAIL}/rules`, { config: { action: 'project.work' } }, (request) =>
    mailRulesOf(pointOf(request).projectId),
  )
  app.put(`${MAIL}/rules`, { config: { action: 'project.configure' } }, async (request) => {
    const rules = cleanProjectMailRules(request.body)
    await serverKeptOf().write(pointOf(request).projectId, MAIL_RULES_AREA, rules)
    return rules
  })
  app.addContentTypeParser('message/rfc822', { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  )
  app.post(
    MAIL,
    { config: { action: 'project.work' }, bodyLimit: MAX_PART_BYTES },
    async (request) => {
      const keep = deps.uploads
      if (!keep) throw new DomainError('not_served')
      if (!Buffer.isBuffer(request.body)) throw new DomainError('mail_invalid')
      const { id } = await grantedProject(request)
      const upload = createMailUpload({
        rules: mailRulesOf,
        parse: async (bytes) => {
          try {
            return await parseEml(bytes)
          } catch {
            throw new DomainError('mail_invalid')
          }
        },
        keep,
      })
      return upload(id, new Uint8Array(request.body))
    },
  )

  // Documents and meetings of a project sent from a page, for who works on it: the server has no
  // folder of a computer to read them from. They are kept with the texts, as the import does.
  const keepOf = (): UploadKeeper => {
    if (!deps.uploads) throw new DomainError('not_served')
    return deps.uploads
  }
  app.post(
    `${PROJECT}/documents`,
    { config: { action: 'project.work' }, bodyLimit: MAX_PART_BYTES },
    async (request) => {
      const { name } = sent(documentNameSchema, request.query, 'document_invalid')
      if (!Buffer.isBuffer(request.body)) throw new DomainError('document_invalid')
      const { id } = await grantedProject(request)
      const extractor = deps.extractor
      if (!extractor) throw new DomainError('not_served')
      const upload = createDocumentUpload({
        extract: (bytes, fileName) => extractor.extract(bytes, fileName),
        keep: keepOf(),
        clock: { now: () => new Date() },
      })
      return upload(id, name, new Uint8Array(request.body))
    },
  )
  app.post(
    `${PROJECT}/meetings`,
    { config: { action: 'project.work' }, bodyLimit: MAX_PART_BYTES },
    async (request) => {
      const meeting = sent(meetingSchema, request.body, 'meeting_invalid')
      const { id } = await grantedProject(request)
      return createMeetingUpload({ keep: keepOf() })(id, meeting)
    },
  )

  // Its owner takes a project off every list, and brings it back: nothing of it is deleted.
  for (const [path, archived] of [
    ['archive', true],
    ['restore', false],
  ] as const) {
    app.post(`${PROJECT}/${path}`, { config: { action: 'project.archive' } }, async (request) => {
      await archivesOf(deps.projects).archive(pointOf(request).projectId, archived)
      return grantedProject(request)
    })
  }

  app.post(`${PROJECT}/delegations`, { config: { action: 'project.delegate' } }, (request) => {
    const { delegate } = sent(delegationSchema, request.body, 'delegation_invalid')
    return deps.company.delegate(pointOf(request).projectId, callerOf(request).identity, delegate)
  })

  app.delete(
    `${PROJECT}/delegations/:delegate`,
    { config: { action: 'project.delegate' } },
    (request) => {
      const { projectId, delegate } = request.params as { projectId: string; delegate: string }
      return deps.company.takeBack(projectId, delegate)
    },
  )

  // What the remote reader of the company system publishes, with its own key: who owns what,
  // the economics of a period, and the files of the period through the contract of ingestion.
  const PUBLISHED = '/publisher/projects'
  const published = { config: { publisher: true as const } }
  const INVALID_PUBLICATION = 'publication_invalid'

  app.get(PUBLISHED, published, () => deps.company.toPublish())

  app.put(`${PUBLISHED}/:projectId/owners`, published, async (request) => {
    const { owners } = sent(ownersSchema, request.body, INVALID_PUBLICATION)
    await deps.company.publishOwners(pointOf(request).projectId, owners)
    return { owners: owners.length }
  })

  app.put(`${PUBLISHED}/:projectId/economics/:period`, published, async (request) => {
    const { projectId, period } = request.params as { projectId: string; period: string }
    const { codes } = sent(economicsSchema, request.body, INVALID_PUBLICATION)
    await deps.company.publishEconomics(projectId, period, codes)
    return { codes: codes.length }
  })

  const large = { ...published, bodyLimit: MAX_PART_BYTES }
  app.put(`${PUBLISHED}/:projectId/orders`, large, async (request) => {
    const { orders } = sent(ordersSchema, request.body, INVALID_PUBLICATION)
    await deps.company.publishOrders(pointOf(request).projectId, orders as ProjectOrder[])
    return { orders: orders.length }
  })

  app.put(`${PUBLISHED}/:projectId/timesheets/:month`, large, async (request) => {
    const { projectId, month } = request.params as { projectId: string; month: string }
    const { rows, whole } = sent(timesheetsSchema, request.body, INVALID_PUBLICATION)
    await deps.company.publishTimesheets(projectId, month, rows, whole)
    return { rows: rows.length }
  })

  const PUBLISHED_ACQUISITION = `${PUBLISHED}/:projectId/acquisitions/:acquisitionId`
  app.put(PUBLISHED_ACQUISITION, published, (request) => {
    const { projectId, acquisitionId } = acquisitionOf(request)
    return deps.ingestion.open(projectId, acquisitionId, sent(openingSchema, request.body))
  })

  app.put(`${PUBLISHED_ACQUISITION}/parts`, published, (request) => {
    const { projectId, acquisitionId } = acquisitionOf(request)
    if (!Buffer.isBuffer(request.body)) throw new DomainError('acquisition_invalid')
    return deps.ingestion.upload(
      projectId,
      acquisitionId,
      sent(partSchema, request.query),
      request.body,
    )
  })

  app.post(`${PUBLISHED_ACQUISITION}/confirm`, published, (request) => {
    const { projectId, acquisitionId } = acquisitionOf(request)
    const { parts } = sent(confirmationSchema, request.body)
    return deps.ingestion.confirm(projectId, acquisitionId, parts)
  })

  if (deps.webFolder !== null) {
    // The page is never kept by a browser: what it may load (the sign-in of the organization,
    // the services) is said with it and changes with the configuration, not with the file.
    const page = (request: FastifyRequest, reply: FastifyReply) => {
      // A browser that kept it before asks whether it changed: the answer is always the page.
      delete request.raw.headers['if-none-match']
      delete request.raw.headers['if-modified-since']
      return reply
        .header('cache-control', PAGE_NOT_KEPT)
        .sendFile(WEB_PAGE, { cacheControl: false, etag: false, lastModified: false })
    }
    void app.register(fastifyStatic, { root: deps.webFolder, index: false })
    app.get('/', page)
    // A place of the web app (a project, a section, what is open in it) is an address of its
    // own: the page answers it and opens there, so that a reload and a link lead to it.
    app.get(`${WEB_PLACES}*`, page)
  }

  return app
}
