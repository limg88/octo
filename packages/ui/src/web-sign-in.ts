// The sign-in of the organization from a browser: authorization code with PKCE, as a public
// client. The page leaves for the sign-in and comes back with a code, changed here for the token
// the server asks for. The token lives as long as the tab: closing it signs the person out.

/** What the server tells a browser to sign in; none of it is a secret. */
export type WebSignInConfig = { authority: string; clientId: string; scope: string }

/** The parts of a browser the sign-in uses, so that a test can stand in for them. */
export type WebSignInDeps = {
  config: WebSignInConfig
  /** Where the sign-in comes back: the address of the web app, as the organization registered it. */
  redirectUri: string
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  fetch: typeof fetch
  /** Leaves the page for an address. */
  leave: (address: string) => void
  /** The path the person is at when the sign-in starts: the page comes back there. */
  here?: () => string
}

export type WebSignIn = {
  /** The token for the server; null when nobody is signed in. */
  token(): string | null
  /** Leaves for the sign-in of the organization: the page comes back at `redirectUri`. */
  start(): Promise<void>
  /**
   * When the page came back from the sign-in, changes the code for the token; says the address
   * to show in place of the one with the code, or null when the page did not come from there.
   * Throws when the sign-in did not hold.
   */
  complete(address: string): Promise<string | null>
  signOut(): void
}

const TOKEN_KEY = 'octo.token'
const PENDING_KEY = 'octo.sign-in'
const VERIFIER_BYTES = 32
/** A path of this site and of no other: `//host` would lead elsewhere. */
const OWN_PATH = /^\/(?!\/)/

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

const random = (): string => base64Url(crypto.getRandomValues(new Uint8Array(VERIFIER_BYTES)))

async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}

type Discovery = { authorization_endpoint: string; token_endpoint: string }

export function createWebSignIn(deps: WebSignInDeps): WebSignIn {
  const { config, storage } = deps
  const discover = async (): Promise<Discovery> => {
    const response = await deps.fetch(`${config.authority}/.well-known/openid-configuration`)
    if (!response.ok) throw new Error('sign-in not reachable')
    return (await response.json()) as Discovery
  }

  return {
    token: () => storage.getItem(TOKEN_KEY),
    async start() {
      const pending = { state: random(), verifier: random(), from: deps.here?.() ?? null }
      storage.setItem(PENDING_KEY, JSON.stringify(pending))
      const address = new URL((await discover()).authorization_endpoint)
      address.search = new URLSearchParams({
        client_id: config.clientId,
        response_type: 'code',
        redirect_uri: deps.redirectUri,
        scope: `openid profile ${config.scope}`,
        state: pending.state,
        code_challenge: await challengeOf(pending.verifier),
        code_challenge_method: 'S256',
      }).toString()
      deps.leave(address.toString())
    },
    async complete(address) {
      const back = new URL(address)
      const code = back.searchParams.get('code')
      if (code === null) return null
      const kept = storage.getItem(PENDING_KEY)
      storage.removeItem(PENDING_KEY)
      const pending =
        kept === null
          ? null
          : (JSON.parse(kept) as { state: string; verifier: string; from?: string | null })
      // A code this page did not ask for is not changed for anything.
      if (pending === null || back.searchParams.get('state') !== pending.state) {
        throw new Error('sign-in not asked from here')
      }
      const response = await deps.fetch((await discover()).token_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          grant_type: 'authorization_code',
          code,
          redirect_uri: deps.redirectUri,
          code_verifier: pending.verifier,
        }),
      })
      const tokens = (await response.json()) as { access_token?: unknown }
      if (!response.ok || typeof tokens.access_token !== 'string') {
        throw new Error('sign-in refused')
      }
      storage.setItem(TOKEN_KEY, tokens.access_token)
      const from = pending.from
      return typeof from === 'string' && OWN_PATH.test(from)
        ? new URL(from, deps.redirectUri).toString()
        : deps.redirectUri
    },
    signOut: () => storage.removeItem(TOKEN_KEY),
  }
}
