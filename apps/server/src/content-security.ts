/** The origin of an address, when it is one of the web; null otherwise. */
function originOf(address: string | null): string | null {
  if (address === null) return null
  try {
    const { origin, protocol } = new URL(address)
    return protocol === 'https:' || protocol === 'http:' ? origin : null
  } catch {
    return null
  }
}

/**
 * What a page of this server lets the browser load and run: the files of the site and no other.
 * The token of who is signed in is in the page, so no script written into it, and none from
 * elsewhere, is ever run. The page talks to the site and to the sign-in of the organization;
 * a style written on an element is allowed, since the interface sets sizes that way.
 */
export function contentSecurityPolicy(authority: string | null): string {
  const signIn = originOf(authority)
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    `connect-src 'self'${signIn === null ? '' : ` ${signIn}`}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

export const CONTENT_SECURITY_HEADER = 'content-security-policy'
