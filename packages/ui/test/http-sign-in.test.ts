import { describe, expect, it } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'
import type { WebSignIn } from '../src/web-sign-in.ts'

describe('the sign-in of a browser, through the server', () => {
  it('says the sign-in failed when it cannot even start, instead of waiting for ever', async () => {
    const signIn = {
      token: () => null,
      onEnded: () => () => undefined,
      start: async () => {
        throw new TypeError('Failed to fetch')
      },
    } as unknown as WebSignIn
    const api = createHttpApi({ origin: '', signIn, fetch: async () => new Response('{}') })

    expect(await api.signIn()).toEqual({ ok: false, code: 'sign_in_failed' })
  })

  it('tells the page why the sign-in it came back from did not hold', async () => {
    const answered = async (failure: ReturnType<WebSignIn['failure']>) => {
      const signIn = { token: () => null, onEnded: () => () => undefined, failure: () => failure }
      const api = createHttpApi({
        origin: '',
        signIn: signIn as unknown as WebSignIn,
        fetch: async () => new Response('{}'),
      })
      return api.signInFailure?.()
    }

    expect(await answered({ kind: 'turned_down', reason: 'AADSTS500011' })).toEqual({
      code: 'sign_in_turned_down',
      reason: 'AADSTS500011',
    })
    expect(await answered({ kind: 'cancelled', reason: null })).toEqual({
      code: 'sign_in_cancelled',
      reason: null,
    })
    expect(await answered(null)).toBeNull()
  })
})
