// A sign-in of an organization on this computer, with the shapes of OpenID Connect as Microsoft
// Entra ID speaks it: discovery, authorization with PKCE, tokens signed with a key it publishes.
// Synthetic people only; used by the tests and by the demos.
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

export type FakeEntraPerson = {
  id: string
  name: string
  email: string
  /** True: a guest of the organization, invited from another one. */
  guest?: boolean
  /** The roles of the app the organization gave this person, in place of those given to all. */
  roles?: readonly string[]
}

export type FakeEntraOptions = {
  tenantId: string
  clientId: string
  person: FakeEntraPerson
  /**
   * Other people of the organization: the sign-in is theirs when it is asked with their address,
   * or when they are chosen on its page (`interactive`).
   */
  others?: readonly FakeEntraPerson[]
  /**
   * True: the page of the sign-in shows a button the person presses, as in a demo. False: the
   * sign-in answers at once, as a test needs.
   */
  interactive?: boolean
  /** The API of Octo as the organization registered it: with it, access tokens are issued too. */
  api?: { audience: string; scope: string }
  /** The roles of the app the organization gave the person: they travel in the access token. */
  roles?: readonly string[]
  /** Where a web app may ask the sign-in to come back, besides `http://localhost:<port>`. */
  webRedirects?: readonly string[]
  /**
   * Where it listens and the address a browser reaches it at, when the two differ (inside a
   * container). Default: a free port of this computer, reached as it is.
   */
  listen?: { host: string; port: number; origin: string }
}

/** What a test can make the fake do wrong, to see that Octo refuses it. */
export type FakeEntraFault =
  | 'signature'
  | 'audience'
  | 'tenant'
  | 'issuer'
  | 'expired'
  | 'nonce'
  | 'algorithm'
  | 'no_tokens'
  /** The same, on the access token only: the token that says who the person is stays right. */
  | 'access_signature'
  | 'access_audience'
  | 'access_tenant'
  | 'access_issuer'
  | 'access_expired'
  | 'access_scope'
  /** The organization did not ask for the claim that tells its people from its guests. */
  | 'access_no_account'

export type FakeEntra = {
  origin: string
  /** What Octo is given as the place of the sign-in. */
  authority: string
  /** The next tokens are wrong in this way; null: right again. */
  fault(next: FakeEntraFault | null): void
  /** Forgets every sign-in it renewed: the next renewal is refused. */
  revoke(): void
  /**
   * An access token for the API as the sign-in would give it to this person of the organization
   * (the first, without an address): for the tests of who reads tokens, not of the sign-in.
   */
  accessTokenOf(email?: string): string
  close(): Promise<void>
}

const KEY_ID = 'fake-key-1'
const HOUR_S = 3600
const base64Url = (value: string | Uint8Array): string => Buffer.from(value).toString('base64url')

async function bodyOf(request: IncomingMessage): Promise<URLSearchParams> {
  let text = ''
  for await (const chunk of request) text += chunk
  return new URLSearchParams(text)
}

export async function startFakeEntra(options: FakeEntraOptions): Promise<FakeEntra> {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
  type Asked = {
    challenge: string
    nonce: string
    redirectUri: string
    scope: string
    person: FakeEntraPerson
  }
  const codes = new Map<string, Asked>()
  const refreshTokens = new Map<string, FakeEntraPerson>()
  const people = [options.person, ...(options.others ?? [])]
  /** Who signs in: the person the request names by address, or the first. */
  const personOf = (email: string | null): FakeEntraPerson =>
    people.find((person) => person.email === email) ?? options.person
  let fault: FakeEntraFault | null = null
  let origin = ''
  const path = `/${options.tenantId}/v2.0`
  const issuer = () => `${origin}${path}`

  const OTHER_TENANT = '99999999-9999-9999-9999-999999999999'
  const ELSEWHERE = 'https://altrove.example/v2.0'

  function signedToken(claims: object, wrong: { key: boolean; algorithm: boolean }): string {
    const header = { alg: wrong.algorithm ? 'HS256' : 'RS256', typ: 'JWT', kid: KEY_ID }
    const signed = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(claims))}`
    const key = wrong.key ? other.privateKey : privateKey
    return `${signed}.${base64Url(sign('RSA-SHA256', Buffer.from(signed), key))}`
  }

  function idToken(nonce: string | null, person: FakeEntraPerson): string {
    const now = Math.floor(Date.now() / 1000)
    const claims = {
      iss: fault === 'issuer' ? ELSEWHERE : issuer(),
      aud: fault === 'audience' ? 'un-altra-app' : options.clientId,
      exp: fault === 'expired' ? now - 2 * HOUR_S : now + HOUR_S,
      iat: now,
      tid: fault === 'tenant' ? OTHER_TENANT : options.tenantId,
      oid: person.id,
      name: person.name,
      preferred_username: person.email,
      email: person.email,
      ...(nonce === null ? {} : { nonce: fault === 'nonce' ? 'un-altro' : nonce }),
    }
    return signedToken(claims, { key: fault === 'signature', algorithm: fault === 'algorithm' })
  }

  /** The token for the API of Octo, when the organization registered one and its scope is asked. */
  function accessToken(scope: string, person: FakeEntraPerson): string | null {
    const api = options.api
    if (!api || !scope.split(' ').includes(api.scope)) return null
    const now = Math.floor(Date.now() / 1000)
    const claims = {
      iss: fault === 'access_issuer' ? ELSEWHERE : issuer(),
      aud: fault === 'access_audience' ? 'un-altra-api' : api.audience,
      exp: fault === 'access_expired' ? now - 2 * HOUR_S : now + HOUR_S,
      iat: now,
      tid: fault === 'access_tenant' ? OTHER_TENANT : options.tenantId,
      oid: person.id,
      name: person.name,
      preferred_username: person.email,
      ...(fault === 'access_no_account' ? {} : { acct: person.guest ? 1 : 0 }),
      scp: fault === 'access_scope' ? 'altro.permesso' : api.scope.split('/').at(-1),
      azp: options.clientId,
      ...((person.roles ?? options.roles) ? { roles: person.roles ?? options.roles } : {}),
    }
    return signedToken(claims, { key: fault === 'access_signature', algorithm: false })
  }

  const webOrigins = new Set((options.webRedirects ?? []).map((address) => new URL(address).origin))
  const tokensFor = (scope: string, person: FakeEntraPerson): object => {
    const access = accessToken(scope, person)
    return access === null ? {} : { access_token: access, token_type: 'Bearer' }
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', origin)
    // A web app of another origin reads the answers only when the organization registered it.
    const from = request.headers.origin ?? ''
    const cors = webOrigins.has(from) ? { 'access-control-allow-origin': from } : {}
    const json = (status: number, value: unknown) =>
      response
        .writeHead(status, { 'content-type': 'application/json', ...cors })
        .end(JSON.stringify(value))

    if (url.pathname === `${path}/.well-known/openid-configuration`) {
      return json(200, {
        issuer: issuer(),
        authorization_endpoint: `${issuer()}/authorize`,
        token_endpoint: `${issuer()}/token`,
        jwks_uri: `${issuer()}/keys`,
      })
    }
    if (url.pathname === `${path}/keys`) {
      return json(200, {
        keys: [{ ...publicKey.export({ format: 'jwk' }), kid: KEY_ID, use: 'sig' }],
      })
    }
    if (url.pathname === `${path}/authorize`) {
      const redirectUri = url.searchParams.get('redirect_uri') ?? ''
      const wrongClient = url.searchParams.get('client_id') !== options.clientId
      const registered =
        /^http:\/\/localhost:\d+$/.test(redirectUri) ||
        (options.webRedirects ?? []).includes(redirectUri)
      if (wrongClient || !registered) {
        return response.writeHead(400).end('richiesta non valida')
      }
      /** The address the sign-in comes back to for one person, with a code that is theirs. */
      const backFor = (person: FakeEntraPerson): string => {
        const code = randomUUID()
        codes.set(code, {
          challenge: url.searchParams.get('code_challenge') ?? '',
          nonce: url.searchParams.get('nonce') ?? '',
          redirectUri,
          scope: url.searchParams.get('scope') ?? '',
          person,
        })
        const back = new URL(redirectUri)
        back.searchParams.set('code', code)
        back.searchParams.set('state', url.searchParams.get('state') ?? '')
        return back.toString()
      }
      if (!options.interactive) {
        const person = personOf(url.searchParams.get('login_hint'))
        return response.writeHead(302, { location: backFor(person) }).end()
      }
      // Who is in front of the page chooses the person: the web app names none.
      const choices = people
        .map(
          (person) =>
            `<p><a href="${backFor(person).replaceAll('&', '&amp;')}" style="font-size:1.2rem">Entra come ${person.name}</a></p>`,
        )
        .join('\n')
      return response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(
        `<!doctype html><html lang="it"><meta charset="utf-8"><title>Accesso (finto)</title>
<body style="font-family:system-ui;margin:3rem"><h1>Accesso dell’organizzazione (finto)</h1>
<p>Questa pagina sta al posto dell’accesso aziendale: nessuna password viene chiesta.</p>
${choices}</body></html>`,
      )
    }
    if (url.pathname === `${path}/token` && request.method === 'POST') {
      const body = await bodyOf(request)
      if (fault === 'no_tokens') return json(200, { token_type: 'Bearer' })
      if (body.get('grant_type') === 'refresh_token') {
        const renewed = refreshTokens.get(body.get('refresh_token') ?? '')
        if (!renewed) return json(400, { error: 'invalid_grant' })
        return json(200, {
          id_token: idToken(null, renewed),
          ...tokensFor(body.get('scope') ?? '', renewed),
        })
      }
      const asked = codes.get(body.get('code') ?? '')
      codes.delete(body.get('code') ?? '')
      const proof = base64Url(
        createHash('sha256')
          .update(body.get('code_verifier') ?? '')
          .digest(),
      )
      if (!asked || proof !== asked.challenge || body.get('redirect_uri') !== asked.redirectUri) {
        return json(400, { error: 'invalid_grant' })
      }
      const refreshToken = randomUUID()
      refreshTokens.set(refreshToken, asked.person)
      return json(200, {
        id_token: idToken(asked.nonce, asked.person),
        refresh_token: refreshToken,
        ...tokensFor(asked.scope, asked.person),
      })
    }
    return response.writeHead(404).end()
  })
  const { host, port } = options.listen ?? { host: '127.0.0.1', port: 0 }
  await new Promise<void>((resolve) => server.listen(port, host, resolve))
  origin = options.listen?.origin ?? `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    origin,
    authority: `${origin}${path}`,
    fault: (next) => {
      fault = next
    },
    revoke: () => refreshTokens.clear(),
    accessTokenOf: (email) => {
      const token = options.api ? accessToken(options.api.scope, personOf(email ?? null)) : null
      if (token === null) throw new Error('The fake sign-in was given no API')
      return token
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
