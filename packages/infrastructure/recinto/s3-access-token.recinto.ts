// Stop test S3 (docs/architettura-server.md §10): an access token for the API of Octo is
// obtained from a real browser and from the desktop against the fake sign-in of the
// organization, and the API side refuses it when forged or of another organization.
// It is not part of the suite because it starts a browser: `pnpm test:recinto s3`.
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { DomainError } from '@octo/domain'
import { type Browser, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAccessTokenVerifier } from '../src/entra/token.ts'
import { createOidcIdentityProvider } from '../src/index.ts'
import { type FakeEntra, startFakeEntra } from '../test/support/fake-entra.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const CLIENT = 'octo-web'
const API = { audience: 'octo-api', scope: 'api://octo-api/octo.access' }
const PERSON = { id: 'u-1', name: 'Paola Verdi', email: 'pm@example.test' }
const SCOPE = `openid profile email offline_access ${API.scope}`
const TIMEOUT_MS = 60 * 1000

/**
 * What a web app does to sign a person in, with nothing but the browser: authorization code
 * with PKCE as a public client, the code exchanged from the page itself. The real one is
 * written in A3; this is the least that proves the flow.
 */
const WEB_APP = `<!doctype html><meta charset="utf-8"><title>Octo (prova)</title><script type="module">
const here = new URL(location.href)
const base64Url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const random = () => base64Url(crypto.getRandomValues(new Uint8Array(32)))
const redirectUri = here.origin + '/'
try {
  if (here.searchParams.has('authority')) {
    const authority = here.searchParams.get('authority')
    const found = await (await fetch(authority + '/.well-known/openid-configuration')).json()
    const verifier = random(), state = random()
    sessionStorage.setItem('prova', JSON.stringify({ verifier, state, token: found.token_endpoint }))
    const challenge = base64Url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    const page = new URL(found.authorization_endpoint)
    const asked = { client_id: '${CLIENT}', response_type: 'code', redirect_uri: redirectUri, scope: '${SCOPE}', state, nonce: random(), code_challenge: challenge, code_challenge_method: 'S256' }
    for (const [name, value] of Object.entries(asked)) page.searchParams.set(name, value)
    location.assign(page)
  } else {
    const kept = JSON.parse(sessionStorage.getItem('prova'))
    if (here.searchParams.get('state') !== kept.state) throw new Error('state')
    const body = new URLSearchParams({ client_id: '${CLIENT}', grant_type: 'authorization_code', code: here.searchParams.get('code'), redirect_uri: redirectUri, code_verifier: kept.verifier, scope: '${SCOPE}' })
    const answer = await fetch(kept.token, { method: 'POST', body })
    window.outcome = { status: answer.status, tokens: await answer.json() }
  }
} catch (error) {
  window.outcome = { status: 0, error: String(error) }
}
</script>`

function serveWebApp(): Promise<Server> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(WEB_APP)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

const originOf = (server: Server): string =>
  `http://localhost:${(server.address() as AddressInfo).port}`

const codeOf = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'accepted',
    (error: DomainError) => error.code,
  )

describe('S3: an access token for the API, from the browser and from the desktop', () => {
  let web: Server
  let stranger: Server
  let entra: FakeEntra
  let browser: Browser
  let verify: ReturnType<typeof createAccessTokenVerifier>

  type Outcome = { status: number; tokens?: { access_token?: string }; error?: string }
  /** Signs in from a page of the given origin, in a browser that knows nothing of Octo. */
  async function signInFromBrowser(origin: string): Promise<Outcome> {
    const context = await browser.newContext()
    try {
      const page = await context.newPage()
      await page.goto(`${origin}/?authority=${encodeURIComponent(entra.authority)}`)
      const handle = await page.waitForFunction('window.outcome', undefined, { timeout: 15_000 })
      return (await handle.jsonValue()) as Outcome
    } catch (error) {
      return { status: 0, error: String(error) }
    } finally {
      await context.close()
    }
  }

  beforeAll(async () => {
    web = await serveWebApp()
    stranger = await serveWebApp()
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: CLIENT,
      person: PERSON,
      api: API,
      webRedirects: [`${originOf(web)}/`],
    })
    browser = await chromium.launch()
    verify = createAccessTokenVerifier({
      config: {
        authority: entra.authority,
        tenantId: TENANT,
        audience: API.audience,
        scope: 'octo.access',
      },
      allowLoopbackAuthority: true,
    })
  }, TIMEOUT_MS)

  afterAll(async () => {
    await browser?.close()
    await entra?.close()
    for (const server of [web, stranger]) server?.close()
  })

  it(
    'a web app signs in with PKCE and the API takes its token',
    async () => {
      const outcome = await signInFromBrowser(originOf(web))
      expect(outcome.error).toBeUndefined()
      expect(outcome.status).toBe(200)
      const caller = await verify(outcome.tokens?.access_token ?? '')
      expect(caller.identity).toMatchObject({ id: 'u-1', email: 'pm@example.test', tenant: TENANT })
    },
    TIMEOUT_MS,
  )

  it(
    'a page the organization did not register gets no token',
    async () => {
      const outcome = await signInFromBrowser(originOf(stranger))
      expect(outcome.tokens?.access_token).toBeUndefined()
    },
    TIMEOUT_MS,
  )

  it(
    'the desktop gets one with the sign-in it already does',
    async () => {
      const desktop = createOidcIdentityProvider({
        config: async () => ({
          authority: entra.authority,
          clientId: CLIENT,
          tenantId: TENANT,
          apiScope: API.scope,
        }),
        openBrowser: async (url) => {
          await fetch(url)
        },
        allowLoopbackAuthority: true,
      })
      const signedIn = await desktop.signIn(new AbortController().signal)
      expect((await verify(signedIn.accessToken ?? '')).identity.id).toBe('u-1')
    },
    TIMEOUT_MS,
  )

  it(
    'the API refuses a forged token and one of another organization, from the browser too',
    async () => {
      const good = (await signInFromBrowser(originOf(web))).tokens?.access_token ?? ''
      const [header, claims, signature] = good.split('.')
      const changed = {
        ...JSON.parse(Buffer.from(claims ?? '', 'base64url').toString()),
        oid: 'u-2',
      }
      const forged = `${header}.${Buffer.from(JSON.stringify(changed)).toString('base64url')}.${signature}`
      expect(await codeOf(verify(forged))).toBe('sign_in_failed')

      const outcomes: Record<string, string> = {}
      for (const fault of ['access_signature', 'access_audience', 'access_tenant'] as const) {
        entra.fault(fault)
        const token = (await signInFromBrowser(originOf(web))).tokens?.access_token ?? ''
        outcomes[fault] = await codeOf(verify(token))
      }
      entra.fault(null)
      expect(outcomes).toEqual({
        access_signature: 'sign_in_failed',
        access_audience: 'sign_in_failed',
        access_tenant: 'sign_in_refused',
      })
    },
    TIMEOUT_MS,
  )
})
