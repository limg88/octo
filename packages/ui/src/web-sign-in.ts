// The sign-in of the organization from a browser: authorization code with PKCE, as a public
// client. The page leaves for the sign-in and comes back with a code, changed here for the token
// the server asks for. The token lives as long as the tabs of the site: a new tab asks the open
// ones for it, nothing is written to the disk, and closing the last tab signs the person out.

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
  /** The other tabs of this site in the same browser; absent: each tab signs in by itself. */
  tabs?: TabChannel
}

/** What a tab says to the other tabs of the site, and hears from them: never from itself. */
export type TabChannel = {
  post(message: unknown): void
  listen(handler: (message: unknown) => void): void
}

/** Why the sign-in the page came back from did not hold. */
export type SignInFailure = {
  kind: 'turned_down' | 'cancelled'
  /** The code the organization answered (AADSTS…, or the kind of error), for who looks after it. */
  reason: string | null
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
  /**
   * Without a token, asks the other tabs for theirs and waits a moment for an answer; true when
   * the tab is signed in, by itself or by what another tab gave.
   */
  adopt(waitMs?: number): Promise<boolean>
  /** Why the sign-in this page came back from did not hold; null when nothing failed. */
  failure(): SignInFailure | null
  /** Signs out here and in every other tab of the site. */
  signOut(): void
  /** Tells when another tab signed out, after the token is forgotten here too. */
  onEnded(listener: () => void): () => void
}

/** How long a new tab waits for a tab that is signed in to answer. */
const ADOPT_WAIT_MS = 300
type TabMessage = { kind: 'ask' } | { kind: 'token'; token: string } | { kind: 'out' }
/** What another tab said, when it is one of the things tabs say; anything else is not heard. */
function heardOf(message: unknown): TabMessage | null {
  if (typeof message !== 'object' || message === null || !('kind' in message)) return null
  if (message.kind === 'ask' || message.kind === 'out') return { kind: message.kind }
  if (message.kind === 'token' && 'token' in message && typeof message.token === 'string') {
    return message.token === '' ? null : { kind: 'token', token: message.token }
  }
  return null
}

const TOKEN_KEY = 'octo.token'
const PENDING_KEY = 'octo.sign-in'
const VERIFIER_BYTES = 32
/** A path of this site and of no other: `//host` would lead elsewhere. */
const OWN_PATH = /^\/(?!\/)/
/** What the organization answers when the person stopped the sign-in. */
const STOPPED_BY_PERSON = 'access_denied'
/** The code of the organization inside its description; the rest is its own words, not shown. */
const ORGANIZATION_CODE = /AADSTS\d+/
/** The kind of an error as OAuth names them; anything else is not repeated on the page. */
const ERROR_KIND = /^[a-z_]{1,40}$/

/** What the organization said, reduced to a code that is safe to show. */
function reasonOf(error: unknown, description: unknown): string | null {
  const code = typeof description === 'string' ? ORGANIZATION_CODE.exec(description) : null
  if (code) return code[0]
  return typeof error === 'string' && ERROR_KIND.test(error) ? error : null
}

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

  const ended = new Set<() => void>()
  let failed: SignInFailure | null = null
  /** Set while this tab waits for the token of another: an answer nobody waits for is dropped. */
  let given: ((token: string) => void) | null = null
  const say = (message: TabMessage): void => deps.tabs?.post(message)
  deps.tabs?.listen((message) => {
    const heard = heardOf(message)
    const mine = storage.getItem(TOKEN_KEY)
    if (heard?.kind === 'ask' && mine !== null) say({ kind: 'token', token: mine })
    if (heard?.kind === 'token') given?.(heard.token)
    if (heard?.kind === 'out' && mine !== null) {
      storage.removeItem(TOKEN_KEY)
      for (const told of ended) told()
    }
  })

  return {
    token: () => storage.getItem(TOKEN_KEY),
    failure: () => failed,
    adopt(waitMs = ADOPT_WAIT_MS) {
      if (storage.getItem(TOKEN_KEY) !== null) return Promise.resolve(true)
      if (!deps.tabs) return Promise.resolve(false)
      return new Promise((done) => {
        const close = (signedIn: boolean) => {
          given = null
          clearTimeout(waiting)
          done(signedIn)
        }
        const waiting = setTimeout(() => close(false), waitMs)
        given = (token) => {
          storage.setItem(TOKEN_KEY, token)
          close(true)
        }
        say({ kind: 'ask' })
      })
    },
    onEnded(listener) {
      ended.add(listener)
      return () => ended.delete(listener)
    },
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
      const error = back.searchParams.get('error')
      if (code === null && error === null) return null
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
      if (code === null) {
        failed = {
          kind: error === STOPPED_BY_PERSON ? 'cancelled' : 'turned_down',
          reason: reasonOf(error, back.searchParams.get('error_description')),
        }
        throw new Error('sign-in turned down')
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
      const tokens = (await response.json()) as {
        access_token?: unknown
        error?: unknown
        error_description?: unknown
      }
      if (!response.ok || typeof tokens.access_token !== 'string') {
        failed = { kind: 'turned_down', reason: reasonOf(tokens.error, tokens.error_description) }
        throw new Error('sign-in refused')
      }
      storage.setItem(TOKEN_KEY, tokens.access_token)
      const from = pending.from
      return typeof from === 'string' && OWN_PATH.test(from)
        ? new URL(from, deps.redirectUri).toString()
        : deps.redirectUri
    },
    signOut() {
      storage.removeItem(TOKEN_KEY)
      say({ kind: 'out' })
    },
  }
}
