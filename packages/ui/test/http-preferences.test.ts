import { describe, expect, it } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'

const signIn = { token: () => 't', onEnded: () => () => undefined } as never
const never = async (): Promise<Response> => {
  throw new Error('the preferences of a browser ask nothing of the server')
}

/** Stands in for the storage a browser keeps for a site. */
function browserStorage(start: Record<string, string> = {}) {
  const held = new Map(Object.entries(start))
  return {
    held,
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
  }
}

describe('the preferences of the web app, kept by the browser', () => {
  it('finds at the next opening the theme the person chose', async () => {
    const kept = browserStorage()
    const first = createHttpApi({ origin: '', signIn, fetch: never, kept })
    expect(await first.preferences()).toEqual({ ok: true, value: { theme: 'system' } })

    expect(await first.savePreferences({ theme: 'light' })).toEqual({
      ok: true,
      value: { theme: 'light' },
    })

    // Another opening of the page: a new api over the same storage.
    const second = createHttpApi({ origin: '', signIn, fetch: never, kept })
    expect(await second.preferences()).toEqual({ ok: true, value: { theme: 'light' } })
  })

  it('follows the system when what the browser kept is not understood, or it keeps nothing', async () => {
    const broken = browserStorage({ 'octo.preferences': '{non json' })
    const api = createHttpApi({ origin: '', signIn, fetch: never, kept: broken })
    expect(await api.preferences()).toEqual({ ok: true, value: { theme: 'system' } })

    const refusing = {
      getItem: () => {
        throw new Error('storage is off')
      },
      setItem: () => {
        throw new Error('storage is off')
      },
    }
    const without = createHttpApi({ origin: '', signIn, fetch: never, kept: refusing })
    expect(await without.preferences()).toEqual({ ok: true, value: { theme: 'system' } })
    // The choice holds for the page that is open, and nothing breaks.
    expect((await without.savePreferences({ theme: 'dark' })).ok).toBe(true)
  })
})
