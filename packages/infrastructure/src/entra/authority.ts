import { DomainError } from '@octo/domain'
import { z } from 'zod'

const REQUEST_TIMEOUT_MS = 30 * 1000
const LOOPBACK = '127.0.0.1'
const DISCOVERY_PATH = '/.well-known/openid-configuration'
const MAX_BODY_CHARS = 1024 * 1024

const discoverySchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string(),
  token_endpoint: z.string(),
  jwks_uri: z.string(),
})

export type Discovery = z.infer<typeof discoverySchema>

/** How the place of a sign-in is reached: over TLS, but for a demo or a test on this computer. */
export type AuthorityAccess = { allowLoopback: boolean }

export const signInFailed = (detail: string): DomainError =>
  new DomainError('sign_in_failed', detail)

const isLoopback = (url: URL): boolean => url.hostname === LOOPBACK || url.hostname === 'localhost'

/** An address of the sign-in: of the same site as the authority, and over TLS. */
export function checkedAddress(address: string, authority: URL, access: AuthorityAccess): URL {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    throw signInFailed('address')
  }
  const local = access.allowLoopback && isLoopback(url)
  if (url.origin !== authority.origin || (url.protocol !== 'https:' && !local)) {
    throw signInFailed('address')
  }
  return url
}

export async function getJson(url: URL, init?: RequestInit): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch {
    throw signInFailed('unreachable')
  }
  const body = (await response.text()).slice(0, MAX_BODY_CHARS)
  if (!response.ok) throw signInFailed(`status ${response.status}`)
  try {
    return JSON.parse(body)
  } catch {
    throw signInFailed('answer')
  }
}

/** What the sign-in says of itself: who issues its tokens and where its addresses are. */
export async function discover(
  authorityAddress: string,
  access: AuthorityAccess,
): Promise<{ authority: URL; found: Discovery }> {
  let authority: URL
  try {
    authority = new URL(authorityAddress)
  } catch {
    throw new DomainError('sign_in_not_configured', 'authority')
  }
  const path = `${authority.pathname.replace(/\/$/, '')}${DISCOVERY_PATH}`
  const document = checkedAddress(new URL(path, authority).toString(), authority, access)
  const parsed = discoverySchema.safeParse(await getJson(document))
  if (!parsed.success) throw signInFailed('discovery')
  return { authority, found: parsed.data }
}
