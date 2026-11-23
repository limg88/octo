import type { Identity } from '@octo/domain'
import { DomainError } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { createSession, type IdentityProvider, SESSION_SECRET_KEY } from '../src/index.ts'

const paola = { id: 'u-1', name: 'Paola Verdi', email: 'pm@example.test' } as Identity
const MINUTE = 60_000

function setup(overrides: Partial<IdentityProvider> = {}) {
  const kept = new Map<string, string>()
  let now = new Date('2026-11-21T10:00:00Z').getTime()
  let renewed = 0
  const session = createSession({
    provider: {
      configured: async () => ({ authority: 'a', clientId: 'c', tenantId: 't-1', apiScope: 's' }),
      signIn: async () => ({ identity: paola, refreshToken: 'r-1', accessToken: 'token-1' }),
      renew: async () => {
        renewed += 1
        return { identity: paola, refreshToken: 'r-2', accessToken: `token-${renewed + 1}` }
      },
      ...overrides,
    },
    secrets: {
      get: async (key) => kept.get(key) ?? null,
      set: async (key, value) => {
        kept.set(key, value)
      },
      remove: async (key) => {
        kept.delete(key)
      },
    },
    clock: { now: () => new Date(now) },
  })
  return {
    session,
    kept,
    renewals: () => renewed,
    wait: (ms: number) => {
      now += ms
    },
  }
}

describe('the token of who is signed in, for the server', () => {
  it('is none while nobody is signed in', async () => {
    const { session, renewals } = setup()
    expect(await session.serverToken()).toBeNull()
    expect(renewals()).toBe(0)
  })

  it('is the one the sign-in gave while it is fresh, then one renewed without asking', async () => {
    const { session, kept, renewals, wait } = setup()
    await session.signIn()

    expect(await session.serverToken()).toBe('token-1')
    wait(9 * MINUTE)
    expect(await session.serverToken()).toBe('token-1')
    expect(renewals()).toBe(0)

    wait(2 * MINUTE)
    expect(await session.serverToken()).toBe('token-2')
    expect(kept.get(SESSION_SECRET_KEY)).toBe('r-2')
    expect(await session.serverToken()).toBe('token-2')
    expect(renewals()).toBe(1)
  })

  it('comes with the sign-in resumed at the start', async () => {
    const { session, kept } = setup()
    kept.set(SESSION_SECRET_KEY, 'r-0')

    await session.resume()

    expect(await session.serverToken()).toBe('token-2')
  })

  it('tells who is signed in only once the sign-in kept at the start is renewed', async () => {
    let answer: () => void = () => undefined
    const asked = new Promise<void>((resolve) => {
      answer = resolve
    })
    const { session, kept } = setup({
      renew: async () => {
        await asked
        return { identity: paola, refreshToken: 'r-2', accessToken: 'token-2' }
      },
    })
    kept.set(SESSION_SECRET_KEY, 'r-0')

    const resumed = session.resume()
    // The window opens while the organization has not answered yet: it waits, and finds who is in.
    const seen = session.view()
    answer()

    expect((await seen).identity).toEqual(paola)
    expect((await resumed).identity).toEqual(paola)
  })

  it('is none where the organization gave Octo no API, and after signing out', async () => {
    const without = setup({
      signIn: async () => ({ identity: paola, refreshToken: 'r-1' }),
      renew: async () => ({ identity: paola, refreshToken: null }),
    })
    await without.session.signIn()
    expect(await without.session.serverToken()).toBeNull()

    const out = setup()
    await out.session.signIn()
    await out.session.signOut()
    expect(await out.session.serverToken()).toBeNull()
  })

  it('is none when the sign-in can no longer be renewed, and a defect is not hidden', async () => {
    const expired = setup({
      renew: async () => {
        throw new DomainError('sign_in_failed')
      },
    })
    await expired.session.signIn()
    expired.wait(11 * MINUTE)
    expect(await expired.session.serverToken()).toBeNull()

    const broken = setup({
      renew: async () => {
        throw new Error('a bug of ours')
      },
    })
    await broken.session.signIn()
    broken.wait(11 * MINUTE)
    await expect(broken.session.serverToken()).rejects.toThrow('a bug of ours')
  })
})
