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
})
