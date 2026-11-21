import { z } from 'zod'

const DEFAULT_PORT = 8080
const MAX_PORT = 65_535

/** What the server reads from its environment; nothing here has a default that is a secret. */
const environmentSchema = z.object({
  /** The Postgres of the server, with its credential. */
  OCTO_DATABASE_URL: z.string().min(1),
  /** Where the organization signs in: `https://login.microsoftonline.com/<tenant>/v2.0`. */
  OCTO_ENTRA_AUTHORITY: z.url(),
  /** The only organization whose people may call. */
  OCTO_ENTRA_TENANT_ID: z.string().min(1),
  /** The id of the API of Octo in the organization: whom the tokens must be for. */
  OCTO_API_AUDIENCE: z.string().min(1),
  OCTO_API_SCOPE: z.string().min(1).default('octo.access'),
  OCTO_HOST: z.string().min(1).default('0.0.0.0'),
  OCTO_PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
  /** Demos and tests only: a sign-in on this computer, reached without TLS. */
  OCTO_ALLOW_LOOPBACK_AUTHORITY: z.enum(['true', 'false']).default('false'),
})

export type ServerConfig = {
  databaseUrl: string
  access: { authority: string; tenantId: string; audience: string; scope: string }
  allowLoopbackAuthority: boolean
  host: string
  port: number
}

/** The configuration of the server, or an error naming what is missing or wrong (never a value). */
export function serverConfigOf(env: Record<string, string | undefined>): ServerConfig {
  const read = environmentSchema.safeParse(env)
  if (!read.success) {
    const names = [...new Set(read.error.issues.map((issue) => issue.path.join('.')))]
    throw new Error(`The server is not configured: check ${names.join(', ')}`)
  }
  const found = read.data
  return {
    databaseUrl: found.OCTO_DATABASE_URL,
    access: {
      authority: found.OCTO_ENTRA_AUTHORITY,
      tenantId: found.OCTO_ENTRA_TENANT_ID,
      audience: found.OCTO_API_AUDIENCE,
      scope: found.OCTO_API_SCOPE,
    },
    allowLoopbackAuthority: found.OCTO_ALLOW_LOOPBACK_AUTHORITY === 'true',
    host: found.OCTO_HOST,
    port: found.OCTO_PORT,
  }
}
