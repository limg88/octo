import { randomBytes } from 'node:crypto'
import { auth, type OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js'
import { ConnectorError } from '../errors.ts'

/**
 * What is kept of the link of a person to a service that speaks MCP: the client the service
 * registered for Octo, the tokens of the person and, while a sign-in is under way, what must
 * come back with it. Kept sealed, whole, wherever it is stored.
 */
export type LinkState = {
  client?: OAuthClientInformationMixed
  tokens?: OAuthTokens
  pending?: { verifier: string; state: string }
}

export interface LinkStore {
  load(): Promise<LinkState>
  save(state: LinkState): Promise<void>
}

export type LinkOptions = {
  /** The address of the MCP endpoint of the service. */
  serverUrl: string
  /** Where the service sends the person back after the sign-in: an address of Octo. */
  redirectUrl: string
  /** The scopes asked, space separated. */
  scope: string
  store: LinkStore
  fetch?: typeof fetch
}

export type Link = {
  /** What a session authenticates with: renews the access token and keeps the new pair. */
  provider: OAuthClientProvider
  /** Starts a sign-in: the address to send the person's browser to. */
  begin(): Promise<string>
  /** Ends a sign-in with what the service sent back; `source_auth_failed` when it is not ours. */
  finish(code: string, state: string): Promise<void>
  linked(): Promise<boolean>
  forget(): Promise<void>
  /** True when the tokens kept are no longer those this link last used: somebody renewed them. */
  renewedElsewhere(): Promise<boolean>
}

const CLIENT_NAME = 'Octo'
const STATE_BYTES = 24

/**
 * The link of one person to one service: OAuth 2.1 with dynamic registration and PKCE, as the
 * MCP SDK does it, over a store that outlives the process. The refresh token rotates at every
 * use: the new pair is saved before it is used, and tokens renewed by another process are
 * never thrown away because an older pair was refused here.
 */
export function createLink(options: LinkOptions): Link {
  const { store, redirectUrl, scope, serverUrl } = options
  /** The address the SDK was told to send the person to, during `begin` only. */
  let authorization: URL | null = null
  let beginning = false
  /** The refresh token this link last handed to the SDK. */
  let seen: string | undefined

  const metadata: OAuthClientMetadata = {
    client_name: CLIENT_NAME,
    redirect_uris: [redirectUrl],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope,
  }

  const provider: OAuthClientProvider = {
    get redirectUrl() {
      return redirectUrl
    },
    get clientMetadata() {
      return metadata
    },
    async state() {
      return (await store.load()).pending?.state ?? ''
    },
    async clientInformation() {
      return (await store.load()).client
    },
    async saveClientInformation(client) {
      await store.save({ ...(await store.load()), client })
    },
    async tokens() {
      const { tokens } = await store.load()
      seen = tokens?.refresh_token
      return tokens
    },
    async saveTokens(tokens) {
      const { client } = await store.load()
      seen = tokens.refresh_token
      await store.save({ ...(client ? { client } : {}), tokens })
    },
    redirectToAuthorization(url) {
      // Outside a sign-in the person is not there to be sent anywhere: the link has expired.
      if (!beginning) throw new ConnectorError('credentials_expired')
      authorization = url
    },
    async saveCodeVerifier(verifier) {
      const state = await store.load()
      await store.save({ ...state, pending: { state: state.pending?.state ?? '', verifier } })
    },
    async codeVerifier() {
      return (await store.load()).pending?.verifier ?? ''
    },
    async invalidateCredentials(what) {
      const state = await store.load()
      if (what === 'all' || what === 'client') return store.save({})
      if (what !== 'tokens') return
      // Renewed by another process meanwhile: those tokens are good, the refused ones were ours.
      if (state.tokens?.refresh_token !== seen) return
      const { tokens: _refused, ...rest } = state
      await store.save(rest)
    },
  }

  const fetchFn = options.fetch ? { fetchFn: options.fetch } : {}

  return {
    provider,

    async begin() {
      const { client } = await store.load()
      // A client registered for another return address is of no use: the service refuses it.
      const usable = client && (!('redirect_uris' in client) || sameReturn(client, redirectUrl))
      const state = randomBytes(STATE_BYTES).toString('base64url')
      await store.save({ ...(usable ? { client } : {}), pending: { state, verifier: '' } })
      beginning = true
      authorization = null
      try {
        await auth(provider, { serverUrl, scope, ...fetchFn })
      } finally {
        beginning = false
      }
      if (authorization === null) throw new ConnectorError('source_bad_response')
      return (authorization as URL).toString()
    },

    async finish(code, state) {
      const { pending } = await store.load()
      if (!pending || pending.state === '' || pending.state !== state) {
        throw new ConnectorError('source_auth_failed', { reason: 'state' })
      }
      await auth(provider, { serverUrl, authorizationCode: code, ...fetchFn })
    },

    linked: async () => (await store.load()).tokens !== undefined,
    forget: () => store.save({}),
    renewedElsewhere: async () => {
      const kept = (await store.load()).tokens?.refresh_token
      return kept !== undefined && kept !== seen
    },
  }
}

function sameReturn(client: OAuthClientInformationMixed, redirectUrl: string): boolean {
  const registered = (client as { redirect_uris?: string[] }).redirect_uris
  return registered === undefined || registered.includes(redirectUrl)
}
