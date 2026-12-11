import { createPublicKey, verify } from 'node:crypto'
import { DomainError, type Identity, type IdentityClaims, identityOf } from '@octo/domain'
import { z } from 'zod'
import {
  type AuthorityAccess,
  checkedAddress,
  discover,
  getJson,
  signInFailed,
} from './authority.ts'

/** How far the clock of this computer may be from the one that signed the token. */
const CLOCK_SKEW_MS = 5 * 60 * 1000
const SIGNED_WITH = 'RS256'

const keysSchema = z.object({
  keys: z.array(z.object({ kid: z.string(), kty: z.string() }).loose()),
})
const tokenHeaderSchema = z.object({ alg: z.string(), kid: z.string() })

type PublishedKey = z.infer<typeof keysSchema>['keys'][number]

/** What a token must be to be believed: who issued it, for whom, and with which published keys. */
export type TokenCheck = {
  issuer: string
  audience: string
  /** The keys the issuer publishes, read from where it says they are, for the key a token names. */
  keys: (keyId: string) => Promise<unknown>
  now: () => Date
}

/** The claims of a token, once its signature, its issuer, its audience and its time hold. */
export async function verifiedClaims(token: string, check: TokenCheck): Promise<IdentityClaims> {
  const [rawHeader, rawClaims, rawSignature] = token.split('.')
  if (!rawHeader || !rawClaims || !rawSignature) throw signInFailed('token')
  let header: z.infer<typeof tokenHeaderSchema>
  let claims: Record<string, unknown>
  try {
    header = tokenHeaderSchema.parse(JSON.parse(Buffer.from(rawHeader, 'base64url').toString()))
    claims = z
      .record(z.string(), z.unknown())
      .parse(JSON.parse(Buffer.from(rawClaims, 'base64url').toString()))
  } catch {
    throw signInFailed('token')
  }
  if (header.alg !== SIGNED_WITH) throw signInFailed('token algorithm')
  const keys = keysSchema.safeParse(await check.keys(header.kid))
  const key = keys.success ? keys.data.keys.find((entry) => entry.kid === header.kid) : undefined
  if (!key) throw signInFailed('token key')
  if (!signedBy(key, `${rawHeader}.${rawClaims}`, rawSignature)) {
    throw signInFailed('token signature')
  }
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  const expires = typeof claims.exp === 'number' ? claims.exp * 1000 : 0
  if (claims.iss !== check.issuer) throw signInFailed('token issuer')
  if (!audience.includes(check.audience)) throw signInFailed('token audience')
  if (expires + CLOCK_SKEW_MS < check.now().getTime()) throw signInFailed('token expired')
  return claims
}

function signedBy(key: PublishedKey, signed: string, signature: string): boolean {
  try {
    return verify(
      'RSA-SHA256',
      Buffer.from(signed),
      createPublicKey({ key, format: 'jwk' }),
      Buffer.from(signature, 'base64url'),
    )
  } catch {
    return false
  }
}

/** What the API of Octo is told to accept: tokens of one organization, issued for the API. */
export type ApiAccessConfig = {
  /** Where the sign-in lives: `https://login.microsoftonline.com/<tenant>/v2.0`. */
  authority: string
  /** The only organization whose people may call. */
  tenantId: string
  /** Whom the token must be for: the id of the API of Octo in the organization. */
  audience: string
  /** The permission the token must carry, as the organization names it. */
  scope: string
}

/** Who calls the API, as a verified access token says, with the roles the organization gave. */
export type ApiCaller = { identity: Identity; roles: readonly string[] }

export type AccessTokenVerifierOptions = {
  config: ApiAccessConfig
  now?: () => Date
  /** Demos and tests only: a sign-in on this computer, reached without TLS. */
  allowLoopbackAuthority?: boolean
}

const rolesOf = (claims: IdentityClaims): string[] =>
  Array.isArray(claims.roles) ? claims.roles.filter((role) => typeof role === 'string') : []

/** How the organization marks, in the `acct` claim, its own people and the guests it invited. */
const MEMBER_ACCOUNT = 0
const GUEST_ACCOUNT = 1

const scopesOf = (claims: IdentityClaims): string[] =>
  typeof claims.scp === 'string' ? claims.scp.split(' ') : []

/**
 * Checks the access token a client sends to the API of Octo: signed by the organization's
 * sign-in, issued for the API, in time, with the permission asked, and of the one organization
 * let in. A token that fails is `sign_in_failed`; a person of another organization, a guest
 * included, is `sign_in_refused`. The published keys are read once and again only for a key not seen yet.
 */
export function createAccessTokenVerifier(
  options: AccessTokenVerifierOptions,
): (token: string) => Promise<ApiCaller> {
  const { config } = options
  const access: AuthorityAccess = { allowLoopback: options.allowLoopbackAuthority === true }
  const now = options.now ?? (() => new Date())
  let published: Promise<{ issuer: string; keysAt: URL }> | null = null
  let keys: unknown = null

  const place = () => {
    published ??= discover(config.authority, access).then(({ authority, found }) => ({
      issuer: found.issuer,
      keysAt: checkedAddress(found.jwks_uri, authority, access),
    }))
    // A sign-in that did not answer is asked again by the next call.
    published.catch(() => {
      published = null
    })
    return published
  }

  const names = (keyId: string): boolean => {
    const known = keysSchema.safeParse(keys)
    return known.success && known.data.keys.some((key) => key.kid === keyId)
  }

  return async (token) => {
    const { issuer, keysAt } = await place()
    const claims = await verifiedClaims(token, {
      issuer,
      audience: config.audience,
      now,
      // The organization changes its keys now and then: a key not seen yet is read again.
      keys: async (keyId) => {
        if (!names(keyId)) keys = await getJson(keysAt)
        return keys
      },
    })
    if (!scopesOf(claims).includes(config.scope)) throw signInFailed('token scope')
    // A guest signs in to the organization with an address of another one: not one of its people.
    if (claims.acct === GUEST_ACCOUNT) throw new DomainError('sign_in_refused')
    // A token that does not say which of the two the person is: nobody is believed a member.
    if (claims.acct !== MEMBER_ACCOUNT) throw signInFailed('token account')
    const identity = identityOf(claims, config.tenantId)
    if (identity === null) throw new DomainError('sign_in_refused')
    return { identity, roles: rolesOf(claims) }
  }
}
