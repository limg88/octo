import type { DomainError, SignInConfig } from '@octo/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type ApiAccessConfig, createAccessTokenVerifier } from '../src/entra/token.ts'
import { createOidcIdentityProvider } from '../src/index.ts'
import { type FakeEntra, startFakeEntra } from './support/fake-entra.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const CLIENT = 'octo-test'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PERSON = { id: 'u-1', name: 'Paola Verdi', email: 'pm@example.test' }
const GUEST = { id: 'u-2', name: 'Ospite', email: 'ospite@altrove.example', guest: true }

const codeOf = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'no failure',
    (error: DomainError) => error.code,
  )

describe('the access token for the API of Octo', () => {
  let entra: FakeEntra
  let signInConfig: SignInConfig
  let apiConfig: ApiAccessConfig

  const provider = (config: SignInConfig = signInConfig) =>
    createOidcIdentityProvider({
      config: async () => config,
      openBrowser: async (url) => {
        await fetch(url)
      },
      allowLoopbackAuthority: true,
    })
  const verifier = (overrides: Partial<Parameters<typeof createAccessTokenVerifier>[0]> = {}) =>
    createAccessTokenVerifier({ config: apiConfig, allowLoopbackAuthority: true, ...overrides })
  const accessToken = async (): Promise<string> => {
    const signedIn = await provider().signIn(new AbortController().signal)
    return signedIn.accessToken ?? ''
  }
  /** The same token with one claim changed and the signature it had: a forgery. */
  const forged = (token: string, change: Record<string, unknown>): string => {
    const [header, claims, signature] = token.split('.')
    const changed = { ...JSON.parse(Buffer.from(claims ?? '', 'base64url').toString()), ...change }
    return `${header}.${Buffer.from(JSON.stringify(changed)).toString('base64url')}.${signature}`
  }

  beforeAll(async () => {
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: CLIENT,
      person: PERSON,
      others: [GUEST],
      api: API,
      roles: ['Octo.ResponsabileBU'],
    })
    signInConfig = {
      authority: entra.authority,
      clientId: CLIENT,
      tenantId: TENANT,
      apiScope: API.scope,
    }
    apiConfig = {
      authority: entra.authority,
      tenantId: TENANT,
      audience: API.audience,
      scope: 'octo.access',
    }
  })
  afterAll(() => entra.close())

  it('comes with the sign-in when Octo has an API, and says who calls with which roles', async () => {
    const signedIn = await provider().signIn(new AbortController().signal)
    const verify = verifier()
    expect(await verify(signedIn.accessToken ?? '')).toEqual({
      identity: {
        id: 'u-1',
        username: 'pm@example.test',
        email: 'pm@example.test',
        name: 'Paola Verdi',
        tenant: TENANT,
      },
      roles: ['Octo.ResponsabileBU'],
    })
    // A renewed sign-in gives a new one, without asking the person.
    const renewed = await provider().renew(signedIn.refreshToken ?? '')
    expect((await verify(renewed.accessToken ?? '')).identity.id).toBe('u-1')
  })

  it('is not asked for when Octo has no API', async () => {
    const { apiScope: _none, ...local } = signInConfig
    const signedIn = await provider(local).signIn(new AbortController().signal)
    expect(signedIn.accessToken).toBeNull()
  })

  it('is refused when forged, expired, for another API, or without the permission', async () => {
    const verify = verifier()
    const good = await accessToken()
    expect(await codeOf(verify(forged(good, { oid: 'u-2' })))).toBe('sign_in_failed')
    expect(await codeOf(verify(forged(good, { roles: ['Octo.Altro'] })))).toBe('sign_in_failed')
    expect(await codeOf(verify('non.un.token'))).toBe('sign_in_failed')
    expect(await codeOf(verify('senza-punti'))).toBe('sign_in_failed')
    for (const fault of [
      'access_signature',
      'access_audience',
      'access_issuer',
      'access_expired',
      'access_scope',
    ] as const) {
      entra.fault(fault)
      expect(await codeOf(verify(await accessToken())), fault).toBe('sign_in_failed')
    }
    entra.fault(null)
    // A token signed with a key the organization never published.
    const [header, claims, signature] = good.split('.')
    const otherKey = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'mai-vista' })).toString(
      'base64url',
    )
    expect(await codeOf(verify(`${otherKey}.${claims}.${signature}`))).toBe('sign_in_failed')
    const unsigned = Buffer.from(JSON.stringify({ alg: 'none', kid: 'fake-key-1' })).toString(
      'base64url',
    )
    expect(await codeOf(verify(`${unsigned}.${claims}.`))).toBe('sign_in_failed')
    expect(await codeOf(verify(`${header}.${claims}.firma-rotta`))).toBe('sign_in_failed')
    // A clock two days ahead finds it expired.
    const later = () => new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
    expect(await codeOf(verifier({ now: later })(good))).toBe('sign_in_failed')
  })

  it('refuses a person of another organization, though signed in well', async () => {
    entra.fault('access_tenant')
    const token = await accessToken()
    entra.fault(null)
    expect(await codeOf(verifier()(token))).toBe('sign_in_refused')
  })

  it('carries no role when the organization gave none', async () => {
    const plain = await startFakeEntra({
      tenantId: TENANT,
      clientId: CLIENT,
      person: PERSON,
      api: API,
    })
    try {
      const config = { ...signInConfig, authority: plain.authority }
      const signedIn = await provider(config).signIn(new AbortController().signal)
      const verify = createAccessTokenVerifier({
        config: { ...apiConfig, authority: plain.authority },
        allowLoopbackAuthority: true,
      })
      expect((await verify(signedIn.accessToken ?? '')).roles).toEqual([])
    } finally {
      await plain.close()
    }
  })

  it('refuses a sign-in that is not where it says, and asks again once it answers', async () => {
    const good = await accessToken()
    // Without the permission of a demo, a sign-in on this computer over plain HTTP is refused.
    expect(await codeOf(verifier({ allowLoopbackAuthority: false })(good))).toBe('sign_in_failed')
    const nowhere = verifier({ config: { ...apiConfig, authority: 'non un indirizzo' } })
    expect(await codeOf(nowhere(good))).toBe('sign_in_not_configured')
    // The sign-in does not answer at first: the next call asks it again.
    const realFetch = globalThis.fetch
    const verify = verifier()
    globalThis.fetch = async () => {
      throw new Error('offline')
    }
    try {
      expect(await codeOf(verify(good))).toBe('sign_in_failed')
    } finally {
      globalThis.fetch = realFetch
    }
    expect((await verify(good)).identity.id).toBe('u-1')
  })

  it('says which check a refused token failed, so that whoever runs the server can tell', async () => {
    const verify = verifier()
    const said = async (fault: Parameters<FakeEntra['fault']>[0]) => {
      entra.fault(fault)
      try {
        return await verify(await accessToken()).then(
          () => 'accepted',
          (error: Error) => error.message,
        )
      } finally {
        entra.fault(null)
      }
    }

    expect(await said('access_issuer')).toBe('sign_in_failed: token issuer')
    expect(await said('access_audience')).toBe('sign_in_failed: token audience')
    expect(await said('access_scope')).toBe('sign_in_failed: token scope')
    expect(await said('access_no_account')).toBe('sign_in_failed: token account')
  })

  it('refuses a guest of the organization, invited from another one', async () => {
    expect(await codeOf(verifier()(entra.accessTokenOf(GUEST.email)))).toBe('sign_in_refused')
  })

  it('lets nobody in with a token that does not tell a member from a guest', async () => {
    entra.fault('access_no_account')
    try {
      expect(await codeOf(verifier()(entra.accessTokenOf()))).toBe('sign_in_failed')
    } finally {
      entra.fault(null)
    }
  })
})
