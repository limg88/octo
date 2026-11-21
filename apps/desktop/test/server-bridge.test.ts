import { describe, expect, it, vi } from 'vitest'
import { createServerBridge } from '../src/main/server-bridge.ts'

function setup(options: { address?: string | null; token?: string | null } = {}) {
  const fetched = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    Response.json({ ok: true }, { status: 201 }),
  )
  const bridge = createServerBridge({
    address: async () =>
      options.address === undefined ? 'https://octo.example.test' : options.address,
    token: async () => (options.token === undefined ? 'token-di-paola' : options.token),
    fetch: fetched as typeof fetch,
  })
  return { bridge, fetched }
}

describe('the calls of the window to the server, made by the main process', () => {
  it('signs a call with the token of who is signed in, which the window never sees', async () => {
    const { bridge, fetched } = setup()

    const answer = await bridge.call('POST', '/api/projects/aurora/questions', {
      question: 'Quando?',
    })

    expect(answer).toEqual({ status: 201, body: { ok: true } })
    const [url, init] = fetched.mock.calls[0] ?? []
    expect(url).toBe('https://octo.example.test/api/projects/aurora/questions')
    expect(init).toMatchObject({
      method: 'POST',
      headers: { authorization: 'Bearer token-di-paola', 'content-type': 'application/json' },
      body: '{"question":"Quando?"}',
    })
  })

  it('takes only the API of the server: no other host, no other path, no other method', async () => {
    const { bridge, fetched } = setup()
    const refused = { code: 'not_served' }

    for (const path of [
      'https://altrove.example/api/x',
      '//altrove.example/api/x',
      '/health',
      'api/x',
      '/api/a b',
    ]) {
      await expect(bridge.call('GET', path), path).rejects.toMatchObject(refused)
    }
    await expect(bridge.call('TRACE', '/api/projects')).rejects.toMatchObject(refused)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('calls nothing where this computer knows no server, or nobody is signed in', async () => {
    const nowhere = setup({ address: null })
    await expect(nowhere.bridge.call('GET', '/api/projects')).rejects.toMatchObject({
      code: 'not_served',
    })
    expect(await nowhere.bridge.origin()).toBeNull()
    const nobody = setup({ token: null })
    await expect(nobody.bridge.call('GET', '/api/projects')).rejects.toMatchObject({
      code: 'not_signed_in',
    })
    expect(nobody.fetched).not.toHaveBeenCalled()
  })

  it('follows an answer that comes a little at a time, piece by piece', async () => {
    const pieces = ['event: progress\n', 'data: {}\n\n', 'event: done\ndata: null\n\n']
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece))
        controller.close()
      },
    })
    const bridge = createServerBridge({
      address: async () => 'https://octo.example.test',
      token: async () => 't',
      fetch: (async () => new Response(body)) as typeof fetch,
    })
    const heard: string[] = []

    await bridge.stream('/api/projects/aurora/questions/q-1/events', (text) => heard.push(text))

    expect(heard.join('')).toBe(pieces.join(''))
    const failing = createServerBridge({
      address: async () => 'https://octo.example.test',
      token: async () => 't',
      fetch: (async () =>
        Response.json({ error: 'access_denied' }, { status: 403 })) as typeof fetch,
    })
    await expect(failing.stream('/api/x/events', () => undefined)).rejects.toMatchObject({
      code: 'not_served',
    })
  })
})
