import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { startFakeEntra } from './support/fake-entra.ts'

const PAOLA = { id: 'sim-pm', name: 'Paola Verdi', email: 'pm@example.test' }
const DARIO = { id: 'sim-delegato', name: 'Dario Delegato', email: 'delegato@example.test' }
const VERIFIER = 'a-verifier-long-enough-for-the-proof-of-possession'
const REDIRECT = 'http://localhost:4173'
const challenge = createHash('sha256').update(VERIFIER).digest('base64url')

let close: (() => Promise<void>) | null = null
afterEach(async () => {
  await close?.()
  close = null
})

describe('the page of the fake sign-in', () => {
  it('lets who is in front of it choose which person of the organization signs in', async () => {
    const entra = await startFakeEntra({
      tenantId: 'tenant',
      clientId: 'client',
      person: PAOLA,
      others: [DARIO],
      interactive: true,
    })
    close = entra.close
    const asked = new URL(`${entra.authority}/authorize`)
    asked.search = new URLSearchParams({
      client_id: 'client',
      redirect_uri: REDIRECT,
      code_challenge: challenge,
      nonce: 'n-1',
      state: 's-1',
      scope: 'openid',
    }).toString()
    const page = await (await fetch(asked)).text()
    const links = [...page.matchAll(/<a href="([^"]+)"[^>]*>Entra come ([^<]+)<\/a>/g)]
    expect(links.map(([, , name]) => name)).toEqual([PAOLA.name, DARIO.name])

    const back = new URL((links[1]?.[1] ?? '').replaceAll('&amp;', '&'))
    expect(back.searchParams.get('state')).toBe('s-1')
    const tokens = (await (
      await fetch(`${entra.authority}/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: back.searchParams.get('code') ?? '',
          code_verifier: VERIFIER,
          redirect_uri: REDIRECT,
        }),
      })
    ).json()) as { id_token: string }
    const claims = JSON.parse(
      Buffer.from(tokens.id_token.split('.')[1] ?? '', 'base64url').toString(),
    )
    expect(claims.name).toBe(DARIO.name)
  })
})
