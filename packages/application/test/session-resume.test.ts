import type { Identity } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { createSession, SESSION_SECRET_KEY } from '../src/index.ts'

const paola = { id: 'u-1', name: 'Paola Verdi', email: 'pm@example.test' } as Identity

describe('who is signed in, asked while the kept sign-in is renewed', () => {
  it('is told only once the organization has answered', async () => {
    let answer: () => void = () => undefined
    const asked = new Promise<void>((resolve) => {
      answer = resolve
    })
    const kept = new Map<string, string>([[SESSION_SECRET_KEY, 'r-0']])
    const session = createSession({
      provider: {
        configured: async () => ({ authority: 'a', clientId: 'c', tenantId: 't-1' }),
        signIn: async () => ({ identity: paola, refreshToken: 'r-1' }),
        renew: async () => {
          await asked
          return { identity: paola, refreshToken: 'r-2' }
        },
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
    })

    const resumed = session.resume()
    // The window opens while the organization has not answered yet: it waits, and finds who is in.
    const seen = session.view()
    answer()

    expect((await seen).identity).toEqual(paola)
    expect((await resumed).identity).toEqual(paola)
  })
})
