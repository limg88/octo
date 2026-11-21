import type { UsageBudget } from '@octo/domain'
import { z } from 'zod'

const DEFAULT_PORT = 8080
const MAX_PORT = 65_535

const DEFAULT_MONTHLY_CAP_USD = 50
const DEFAULT_RESERVATION_USD = 0.5
const DEFAULT_CONCURRENCY = 2
const MAX_CONCURRENCY = 16

/** What the server and the worker both read: the database, the folders, the budget of a person. */
const commonSchema = z.object({
  /** The Postgres of the server, with its credential. */
  OCTO_DATABASE_URL: z.string().min(1),
  /** Where the server keeps the folders of the projects and what is of each person. */
  OCTO_DATA_FOLDER: z.string().min(1),
  /** What a person may spend on the model in a month, and what a run sets aside, in dollars. */
  OCTO_LLM_MONTHLY_CAP_USD: z.coerce.number().positive().default(DEFAULT_MONTHLY_CAP_USD),
  OCTO_LLM_RESERVATION_USD: z.coerce.number().positive().default(DEFAULT_RESERVATION_USD),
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
  OCTO_HOST: z.string().min(1).default('0.0.0.0'),
  OCTO_PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
  /** Demos and tests only: a sign-in on this computer, reached without TLS. */
  OCTO_ALLOW_LOOPBACK_AUTHORITY: z.enum(['true', 'false']).default('false'),
})

/** What a browser is told to sign in: none of it is a secret. */
export type WebSignInConfig = { authority: string; clientId: string; scope: string }

/** What only the worker reads: how the model is reached and paid, and how many runs at a time. */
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
})

export type WorkerConfig = {
  databaseUrl: string
  dataFolder: string
  budget: UsageBudget
  provider: { apiKey: string; baseUrl: string | null }
  concurrency: number
}

export type ServerConfig = {
  databaseUrl: string
  budget: UsageBudget
  access: { authority: string; tenantId: string; audience: string; scope: string }
  allowLoopbackAuthority: boolean
  dataFolder: string
  /** What the web app needs to sign in; null when the organization registered none. */
  web: WebSignInConfig | null
  webFolder: string | null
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
    databaseUrl: found.OCTO_DATABASE_URL,
    dataFolder: found.OCTO_DATA_FOLDER,
    budget: budgetOf(found),
    provider: { apiKey: found.OCTO_LLM_API_KEY, baseUrl: found.OCTO_LLM_BASE_URL ?? null },
    concurrency: found.OCTO_RUN_CONCURRENCY,
  }
}

export function serverConfigOf(env: Record<string, string | undefined>): ServerConfig {
  const found = read(environmentSchema, env, 'server')
  return {
    databaseUrl: found.OCTO_DATABASE_URL,
    budget: budgetOf(found),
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
    host: found.OCTO_HOST,
    port: found.OCTO_PORT,
  }
}
