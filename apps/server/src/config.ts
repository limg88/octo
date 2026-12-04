import { type UsageBudget, WAREHOUSE_TLS_MODES } from '@octo/domain'
import { z } from 'zod'

const DEFAULT_PORT = 8080
const MAX_PORT = 65_535

const DEFAULT_MONTHLY_CAP_USD = 50
const DEFAULT_RESERVATION_USD = 0.5
const DEFAULT_CONCURRENCY = 2
const MAX_CONCURRENCY = 16
const DEFAULT_READINGS_CRON = '*/15 * * * *'

/** The engines a server can run the model with, until the CLI leaves it (A14.9). */
export const ENGINES = ['cli', 'openai'] as const
export type Engine = (typeof ENGINES)[number]

const MAIN_KEY_BYTES = 32
/** Shorter than this a key could be guessed. */
const MIN_PUBLISHER_KEY_CHARS = 32
const isMainKey = (value: string): boolean => Buffer.from(value, 'base64').length === MAIN_KEY_BYTES

const DEFAULT_S3_BUCKET = 'octo-originals'
/** What SeaweedFS and most S3-compatible storages answer to when they have no regions. */
const DEFAULT_S3_REGION = 'us-east-1'

const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]']
/**
 * An address on this computer. A fake system stands in for a real one only here: an address
 * elsewhere would be sent the credentials people gave for the real one.
 */
const onThisComputer = z
  .url()
  .refine((address) => LOOPBACK_HOSTS.includes(new URL(address).hostname))

/** The S3-compatible storage of the originals; without its address and keys none is kept. */
const originalsSchema = z.object({
  OCTO_S3_URL: z.url().optional(),
  OCTO_S3_BUCKET: z.string().min(1).default(DEFAULT_S3_BUCKET),
  OCTO_S3_REGION: z.string().min(1).default(DEFAULT_S3_REGION),
  OCTO_S3_ACCESS_KEY: z.string().min(1).optional(),
  OCTO_S3_SECRET_KEY: z.string().min(1).optional(),
})

/** What the server and the worker both read: the database, the folders, the budget of a person. */
const commonSchema = z.object({
  /** The Postgres of the server, with its credential. */
  OCTO_DATABASE_URL: z.string().min(1),
  /** Where the server keeps the folders of the projects and what is of each person. */
  OCTO_DATA_FOLDER: z.string().min(1),
  /** What a person may spend on the model in a month, and what a run sets aside, in dollars. */
  OCTO_LLM_MONTHLY_CAP_USD: z.coerce.number().positive().default(DEFAULT_MONTHLY_CAP_USD),
  OCTO_LLM_RESERVATION_USD: z.coerce.number().positive().default(DEFAULT_RESERVATION_USD),
  ...originalsSchema.shape,
  /**
   * The main key the credentials of the sources are sealed with: 32 bytes in base64, from the
   * secret store of the host. Without it nobody can give a credential and no feed is read.
   */
  OCTO_MASTER_KEY: z.string().refine(isMainKey).optional(),
  /** Demos and tests only: fake systems on this computer in place of the real ones. */
  OCTO_DEV_JIRA_URL: onThisComputer.optional(),
  OCTO_DEV_ADO_URL: onThisComputer.optional(),
  OCTO_DEV_CONFLUENCE_URL: onThisComputer.optional(),
  /** The MCP endpoints of Brainy and Galley: of the server, never typed by a person. */
  OCTO_BRAINY_URL: z.url().optional(),
  OCTO_GALLEY_URL: z.url().optional(),
  /** The address of this server as a browser reaches it: where a sign-in to them comes back. */
  OCTO_PUBLIC_URL: z.url().optional(),
  /** How the model is run: the claude CLI on a folder, or an OpenAI-compatible API with tools. */
  OCTO_ENGINE: z.enum(ENGINES).default('cli'),
})

/** What the server reads from its environment; nothing here has a default that is a secret. */
const environmentSchema = commonSchema.extend({
  /** Where the organization signs in: `https://login.microsoftonline.com/<tenant>/v2.0`. */
  OCTO_ENTRA_AUTHORITY: z.url(),
  /** The only organization whose people may call. */
  OCTO_ENTRA_TENANT_ID: z.string().min(1),
  /** The id of the API of Octo in the organization: whom the tokens must be for. */
  OCTO_API_AUDIENCE: z.string().min(1),
  OCTO_API_SCOPE: z.string().min(1).default('octo.access'),
  /** The id the organization gave the web app, and the permission it asks for the API. */
  OCTO_WEB_CLIENT_ID: z.string().min(1).optional(),
  OCTO_WEB_API_SCOPE: z.string().min(1).optional(),
  /** The folder of the built web app; without it the server answers the API only. */
  OCTO_WEB_FOLDER: z.string().min(1).optional(),
  /**
   * The key of the remote reader of the company system: random, long, the same on its host.
   * Without it the server takes nothing from a remote reader.
   */
  OCTO_PUBLISHER_KEY: z.string().min(MIN_PUBLISHER_KEY_CHARS).optional(),
  OCTO_HOST: z.string().min(1).default('0.0.0.0'),
  OCTO_PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
  /** Demos and tests only: a sign-in on this computer, reached without TLS. */
  OCTO_ALLOW_LOOPBACK_AUTHORITY: z.enum(['true', 'false']).default('false'),
  /** The provider, asked here only for the models it serves: the page «Modello». */
  OCTO_LLM_API_KEY: z.string().min(1).optional(),
  OCTO_LLM_BASE_URL: z.url().optional(),
  /** Who may change the model of the server, by the object id the sign-in gives, separated by commas. */
  OCTO_ENGINE_ADMINS: z.string().optional(),
})

/** What a browser is told to sign in: none of it is a secret. */
export type WebSignInConfig = { authority: string; clientId: string; scope: string }

/** What only the worker reads: how the model is reached and paid, and how many runs at a time. */
/** Python in the root of the sandbox, as the official Python images put it. */
const DEFAULT_SANDBOX_PYTHON = '/usr/local/bin/python3'
const DEFAULT_CALC_FOLDER = '/var/lib/octo/calcoli'
/** Who a calculation runs as inside the sandbox: nobody, never root. */
const SANDBOX_USER = { uid: 65534, gid: 65534 }

const workerSchema = commonSchema.extend({
  /** The credential of the provider, paid by use: never the subscription of a person. */
  OCTO_LLM_API_KEY: z.string().min(1),
  OCTO_LLM_BASE_URL: z.url().optional(),
  OCTO_RUN_CONCURRENCY: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_CONCURRENCY)
    .default(DEFAULT_CONCURRENCY),
  /** When the feeds are read, as a cron line. Default: every quarter of an hour. */
  OCTO_READINGS_CRON: z.string().min(1).default(DEFAULT_READINGS_CRON),
  /**
   * The sandbox of the calculations: gVisor's runsc and a read-only root with Python. Without
   * both, every calculation is refused.
   */
  OCTO_RUNSC: z.string().min(1).optional(),
  OCTO_RUNSC_ROOTFS: z.string().min(1).optional(),
  OCTO_RUNSC_PYTHON: z.string().min(1).default(DEFAULT_SANDBOX_PYTHON),
  /** Where a work folder is made for each calculation; it never holds a project. */
  OCTO_CALC_FOLDER: z.string().min(1).default(DEFAULT_CALC_FOLDER),
})

/** Where the calculations of the server run; null: nowhere, and they are refused. */
export type SandboxAccess = {
  runsc: string
  rootfs: string
  python: string
  workRoot: string
  user: { uid: number; gid: number }
} | null

/** Where the originals are kept; null: nowhere but the folder. */
export type OriginalsAccess = {
  endpoint: string
  region: string
  bucket: string
  accessKey: string
  secretKey: string
} | null

export type WorkerConfig = {
  engine: Engine
  sandbox: SandboxAccess
  originals: OriginalsAccess
  databaseUrl: string
  dataFolder: string
  budget: UsageBudget
  provider: { apiKey: string; baseUrl: string | null }
  concurrency: number
  sources: SourcesAccess
  readingsCron: string
}

/** What reaching the sources asks: the main key of their credentials; null: none can be kept. */
export type SourcesAccess = {
  mainKey: Uint8Array | null
  devEndpoints: { jira?: string; ado?: string; confluence?: string }
  linked: { brainy?: string; galley?: string; publicUrl?: string }
}

/** How the server engine is chosen and reached. */
export type EngineAccess = {
  kind: Engine
  /** Null when the server has no address or no credential of a provider. */
  provider: { apiKey: string; baseUrl: string } | null
  admins: string[]
}

export type ServerConfig = {
  engine: EngineAccess
  originals: OriginalsAccess
  databaseUrl: string
  budget: UsageBudget
  sources: SourcesAccess
  access: { authority: string; tenantId: string; audience: string; scope: string }
  allowLoopbackAuthority: boolean
  dataFolder: string
  /** What the web app needs to sign in; null when the organization registered none. */
  web: WebSignInConfig | null
  webFolder: string | null
  /** The key of the remote reader; null: none publishes. */
  publisherKey: string | null
  host: string
  port: number
}

/** The configuration of the server, or an error naming what is missing or wrong (never a value). */
function read<Schema extends z.ZodType>(
  schema: Schema,
  env: Record<string, string | undefined>,
  who: string,
): z.infer<Schema> {
  // A variable set to nothing is a variable not set: a compose file passes those it does not have.
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''))
  const found = schema.safeParse(set)
  if (!found.success) {
    const names = [...new Set(found.error.issues.map((issue) => issue.path.join('.')))]
    throw new Error(`The ${who} is not configured: check ${names.join(', ')}`)
  }
  return found.data
}

const sourcesOf = (found: z.infer<typeof commonSchema>): SourcesAccess => ({
  mainKey: found.OCTO_MASTER_KEY ? Buffer.from(found.OCTO_MASTER_KEY, 'base64') : null,
  devEndpoints: {
    ...(found.OCTO_DEV_JIRA_URL ? { jira: found.OCTO_DEV_JIRA_URL } : {}),
    ...(found.OCTO_DEV_ADO_URL ? { ado: found.OCTO_DEV_ADO_URL } : {}),
    ...(found.OCTO_DEV_CONFLUENCE_URL ? { confluence: found.OCTO_DEV_CONFLUENCE_URL } : {}),
  },
  linked: {
    ...(found.OCTO_BRAINY_URL ? { brainy: found.OCTO_BRAINY_URL } : {}),
    ...(found.OCTO_GALLEY_URL ? { galley: found.OCTO_GALLEY_URL } : {}),
    ...(found.OCTO_PUBLIC_URL ? { publicUrl: found.OCTO_PUBLIC_URL.replace(/\/$/, '') } : {}),
  },
})

const originalsOf = (found: z.infer<typeof originalsSchema>): OriginalsAccess =>
  found.OCTO_S3_URL && found.OCTO_S3_ACCESS_KEY && found.OCTO_S3_SECRET_KEY
    ? {
        endpoint: found.OCTO_S3_URL,
        region: found.OCTO_S3_REGION,
        bucket: found.OCTO_S3_BUCKET,
        accessKey: found.OCTO_S3_ACCESS_KEY,
        secretKey: found.OCTO_S3_SECRET_KEY,
      }
    : null

/** The storage of the originals alone, for the commands that need only that. */
export const originalsConfigOf = (env: Record<string, string | undefined>): OriginalsAccess =>
  originalsOf(read(originalsSchema, env, 'storage of the originals'))

const budgetOf = (found: z.infer<typeof commonSchema>): UsageBudget => ({
  monthlyCapUsd: found.OCTO_LLM_MONTHLY_CAP_USD,
  reservationUsd: found.OCTO_LLM_RESERVATION_USD,
})

/** What a run of the model is started with, of all the worker has in its environment. */
const RUN_VARIABLES = ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR'] as const

/**
 * The environment a run of the model is given: where its programs are and how it speaks, and
 * nothing else. The address of the database and every other secret of the worker stay with it.
 */
export function runEnvironmentOf(env: Record<string, string | undefined>): Record<string, string> {
  const kept: Record<string, string> = {}
  for (const name of RUN_VARIABLES) {
    const value = env[name]
    if (value) kept[name] = value
  }
  return kept
}

/** The configuration of the worker, or an error naming what is missing or wrong (never a value). */
export function workerConfigOf(env: Record<string, string | undefined>): WorkerConfig {
  const found = read(workerSchema, env, 'worker')
  return {
    engine: found.OCTO_ENGINE,
    originals: originalsOf(found),
    databaseUrl: found.OCTO_DATABASE_URL,
    dataFolder: found.OCTO_DATA_FOLDER,
    budget: budgetOf(found),
    provider: { apiKey: found.OCTO_LLM_API_KEY, baseUrl: found.OCTO_LLM_BASE_URL ?? null },
    concurrency: found.OCTO_RUN_CONCURRENCY,
    sources: sourcesOf(found),
    readingsCron: found.OCTO_READINGS_CRON,
    sandbox:
      found.OCTO_RUNSC && found.OCTO_RUNSC_ROOTFS
        ? {
            runsc: found.OCTO_RUNSC,
            rootfs: found.OCTO_RUNSC_ROOTFS,
            python: found.OCTO_RUNSC_PYTHON,
            workRoot: found.OCTO_CALC_FOLDER,
            user: SANDBOX_USER,
          }
        : null,
  }
}

export function serverConfigOf(env: Record<string, string | undefined>): ServerConfig {
  const found = read(environmentSchema, env, 'server')
  return {
    engine: {
      kind: found.OCTO_ENGINE,
      provider:
        found.OCTO_LLM_API_KEY && found.OCTO_LLM_BASE_URL
          ? { apiKey: found.OCTO_LLM_API_KEY, baseUrl: found.OCTO_LLM_BASE_URL }
          : null,
      admins: (found.OCTO_ENGINE_ADMINS ?? '')
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id !== ''),
    },
    originals: originalsOf(found),
    databaseUrl: found.OCTO_DATABASE_URL,
    budget: budgetOf(found),
    sources: sourcesOf(found),
    access: {
      authority: found.OCTO_ENTRA_AUTHORITY,
      tenantId: found.OCTO_ENTRA_TENANT_ID,
      audience: found.OCTO_API_AUDIENCE,
      scope: found.OCTO_API_SCOPE,
    },
    allowLoopbackAuthority: found.OCTO_ALLOW_LOOPBACK_AUTHORITY === 'true',
    dataFolder: found.OCTO_DATA_FOLDER,
    web:
      found.OCTO_WEB_CLIENT_ID && found.OCTO_WEB_API_SCOPE
        ? {
            authority: found.OCTO_ENTRA_AUTHORITY,
            clientId: found.OCTO_WEB_CLIENT_ID,
            scope: found.OCTO_WEB_API_SCOPE,
          }
        : null,
    webFolder: found.OCTO_WEB_FOLDER ?? null,
    publisherKey: found.OCTO_PUBLISHER_KEY ?? null,
    host: found.OCTO_HOST,
    port: found.OCTO_PORT,
  }
}

const DEFAULT_WAREHOUSE_PORT = 5432
const DEFAULT_WAREHOUSE_FOLDER = '_octo/fonti/NetSuite'
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** What the remote reader reads from its environment, on the host of the warehouse. */
const remoteSchema = z.object({
  /** Where the server of Octo is: reached outbound only. */
  OCTO_SERVER_URL: z.url(),
  OCTO_PUBLISHER_KEY: z.string().min(MIN_PUBLISHER_KEY_CHARS),
  OCTO_DWSI_HOST: z.string().min(1),
  OCTO_DWSI_PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_WAREHOUSE_PORT),
  OCTO_DWSI_DATABASE: z.string().min(1),
  /** The read-only account of this host: never a person's, never sent to the server. */
  OCTO_DWSI_USER: z.string().min(1),
  OCTO_DWSI_PASSWORD: z.string().min(1),
  OCTO_DWSI_TLS: z.enum(WAREHOUSE_TLS_MODES).default('verify_full'),
  /** The first day read, `YYYY-MM-DD`. */
  OCTO_DWSI_SINCE: z.string().regex(DAY),
  OCTO_DWSI_FOLDER: z.string().min(1).default(DEFAULT_WAREHOUSE_FOLDER),
  /** Demos and tests only: a warehouse on this computer. */
  OCTO_DWSI_ALLOW_LOOPBACK: z.enum(['true', 'false']).default('false'),
})

export type RemoteConfig = {
  serverUrl: string
  publisherKey: string
  warehouse: {
    host: string
    port: number
    database: string
    user: string
    secret: string
    tls: (typeof WAREHOUSE_TLS_MODES)[number]
    since: string
    targetFolder: string
  }
  allowLoopback: boolean
}

/** The configuration of the remote reader, or an error naming what is missing (never a value). */
export function remoteConfigOf(env: Record<string, string | undefined>): RemoteConfig {
  const found = read(remoteSchema, env, 'remote reader')
  return {
    serverUrl: found.OCTO_SERVER_URL.replace(/\/$/, ''),
    publisherKey: found.OCTO_PUBLISHER_KEY,
    warehouse: {
      host: found.OCTO_DWSI_HOST,
      port: found.OCTO_DWSI_PORT,
      database: found.OCTO_DWSI_DATABASE,
      user: found.OCTO_DWSI_USER,
      secret: found.OCTO_DWSI_PASSWORD,
      tls: found.OCTO_DWSI_TLS,
      since: found.OCTO_DWSI_SINCE,
      targetFolder: found.OCTO_DWSI_FOLDER,
    },
    allowLoopback: found.OCTO_DWSI_ALLOW_LOOPBACK === 'true',
  }
}
