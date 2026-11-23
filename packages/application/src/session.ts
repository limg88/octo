import { DomainError, type Identity, isDomainError, signInSetupOf } from '@octo/domain'
import type { Clock, IdentityProvider, SecretVault, SignInSetupStore } from './ports.ts'

export type SessionDeps = {
  provider: IdentityProvider
  /** Where what renews the sign-in is kept: the system's own store, never the project folder. */
  secrets: SecretVault
  /** With it, an Octo just installed can be told where its organization signs in. */
  setup?: SignInSetupStore
  /** The clock a token for the server is aged by; the system's, unless a test says otherwise. */
  clock?: Clock
}

/** What the interface is told about who is using Octo. */
export type SessionView = {
  identity: Identity | null
  /** False when Octo was not told where the organization signs in: nobody can enter. */
  configured: boolean
}

export type Session = {
  /** Who is signed in now; null when nobody is. */
  current(): Identity | null
  /** Throws `not_signed_in` when nobody is signed in: Octo does nothing for nobody. */
  require(): Identity
  view(): Promise<SessionView>
  /**
   * At every start: renews the sign-in kept on this computer without asking. When it cannot
   * (no network, access withdrawn), nobody is signed in and the person is asked again.
   */
  resume(): Promise<SessionView>
  /**
   * Tells an Octo that does not know it yet where the organization signs in, with the two ids a
   * colleague who already uses Octo passes on. Throws `sign_in_setup_invalid` for what is not
   * such ids. An Octo that already knows is not told again: nobody is sent to sign in elsewhere.
   */
  configure(tenantId: string, clientId: string): Promise<SessionView>
  signIn(): Promise<SessionView>
  /** Stops a sign-in that waits for the browser. */
  cancelSignIn(): void
  signOut(): Promise<SessionView>
  /**
   * A token for the server of Octo, renewed without asking when the one kept is old; null when
   * nobody is signed in, the organization gave Octo no API, or the sign-in cannot be renewed.
   */
  serverToken(): Promise<string | null>
}

export const SESSION_SECRET_KEY = 'session/refresh-token'
/** A token for the server is used this long before a new one is asked: well inside its life. */
const SERVER_TOKEN_FRESH_MS = 10 * 60 * 1000

export function createSession(deps: SessionDeps): Session {
  let identity: Identity | null = null
  let waiting: AbortController | null = null
  /** The token for the server last given by the sign-in, and when. */
  let forServer: { token: string; at: number } | null = null
  const now = (): number => (deps.clock ?? { now: () => new Date() }).now().getTime()
  const remember = (token: string | null): void => {
    forServer = token === null ? null : { token, at: now() }
  }

  /** The renewal of the kept sign-in while it goes: who asks meanwhile waits for its outcome. */
  let resuming: Promise<void> | null = null

  async function view(): Promise<SessionView> {
    // Asked while the kept sign-in is renewed, nobody would seem signed in for a moment.
    await resuming?.catch(() => undefined)
    return { identity, configured: (await deps.provider.configured()) !== null }
  }

  async function keep(refreshToken: string | null): Promise<void> {
    // Without a safe store the sign-in simply lasts until Octo is closed.
    try {
      if (refreshToken === null) await deps.secrets.remove(SESSION_SECRET_KEY)
      else await deps.secrets.set(SESSION_SECRET_KEY, refreshToken)
    } catch (error) {
      if (!isDomainError(error)) throw error
    }
  }

  return {
    current: () => identity,

    require() {
      if (identity === null) throw new DomainError('not_signed_in')
      return identity
    },

    view,

    async resume() {
      identity = null
      const renewal = (async () => {
        const kept = await deps.secrets.get(SESSION_SECRET_KEY).catch(() => null)
        if (kept === null) return
        try {
          const signedIn = await deps.provider.renew(kept)
          identity = signedIn.identity
          remember(signedIn.accessToken ?? null)
          await keep(signedIn.refreshToken ?? kept)
        } catch (error) {
          if (!isDomainError(error)) throw error
        }
      })()
      resuming = renewal
      try {
        await renewal
      } finally {
        resuming = null
      }
      return view()
    },

    async configure(tenantId, clientId) {
      if (!deps.setup || (await deps.provider.configured()) !== null) return view()
      const setup = signInSetupOf(tenantId, clientId)
      if (setup === null) throw new DomainError('sign_in_setup_invalid')
      await deps.setup.save(setup)
      return view()
    },

    async signIn() {
      if ((await deps.provider.configured()) === null) {
        throw new DomainError('sign_in_not_configured')
      }
      waiting?.abort()
      const abort = new AbortController()
      waiting = abort
      try {
        const signedIn = await deps.provider.signIn(abort.signal)
        identity = signedIn.identity
        remember(signedIn.accessToken ?? null)
        await keep(signedIn.refreshToken)
        return view()
      } finally {
        if (waiting === abort) waiting = null
      }
    },

    async serverToken() {
      if (identity === null) return null
      if (forServer !== null && now() - forServer.at < SERVER_TOKEN_FRESH_MS) return forServer.token
      const kept = await deps.secrets.get(SESSION_SECRET_KEY).catch(() => null)
      if (kept === null) return forServer?.token ?? null
      try {
        const renewed = await deps.provider.renew(kept)
        remember(renewed.accessToken ?? null)
        await keep(renewed.refreshToken ?? kept)
      } catch (error) {
        if (!isDomainError(error)) throw error
        forServer = null
      }
      return forServer?.token ?? null
    },

    cancelSignIn() {
      waiting?.abort()
    },

    async signOut() {
      identity = null
      forServer = null
      await keep(null)
      return view()
    },
  }
}
