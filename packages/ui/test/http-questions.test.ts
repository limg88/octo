import { describe, expect, it } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'

const EVENTS = '/api/projects/aurora/questions/q-1/events'
const RECORD = { id: 'q-1', projectId: 'aurora', question: 'Quando si consegna?', answer: null }

const told = (name: string, data: unknown): string =>
  `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`
const line = (...events: string[]): Response =>
  new Response(events.join(''), { headers: { 'content-type': 'text/event-stream' } })

/** Stands in for the server: a question whose line of events answers as each test says. */
function server(lines: Array<() => Response | Promise<Response>>) {
  const asked: Array<{ method: string; path: string }> = []
  const fetched = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const path = String(input)
    asked.push({ method: init?.method ?? 'GET', path })
    if (path.endsWith('/questions')) return Response.json({ id: 'q-1' }, { status: 202 })
    if (path.endsWith('/stop')) return Response.json({ id: 'q-1' }, { status: 202 })
    const next = lines.shift()
    if (!next) throw new Error('the line was asked for once too many')
    return next()
  }
  const api = createHttpApi({
    origin: '',
    fetch: fetched as typeof fetch,
    signIn: {
      token: () => 'token',
      start: async () => undefined,
      complete: async () => null,
      signOut: () => undefined,
      adopt: async () => true,
      onEnded: () => () => undefined,
      failure: () => null,
    },
    pollMs: 1,
  })
  return { api, asked, listened: () => asked.filter((one) => one.path === EVENTS).length }
}

describe('a question followed from the page of a server', () => {
  it('takes the line up again when it drops: the question is still being answered', async () => {
    const unreachable = () => Promise.reject(new TypeError('fetch failed'))
    const starting = () => new Response('', { status: 502 })
    const cut = () => line(told('state', { status: 'queued', askedAt: '2026-12-11T08:00:00Z' }))
    const { api, listened } = server([cut, unreachable, starting, () => line(told('done', RECORD))])
    const states: string[] = []
    api.onAskState?.((projectId, state) => states.push(`${projectId} ${state.status}`))

    expect(await api.ask('aurora', 'Quando si consegna?', null)).toEqual({
      ok: true,
      value: RECORD,
    })

    expect(listened()).toBe(4)
    expect(states).toEqual(['aurora queued'])
  })

  it('gives up a line that never comes back, and says what the server refused', async () => {
    const gone = server(Array.from({ length: 6 }, () => () => line()))
    expect(await gone.api.followQuestion?.('aurora', 'q-1')).toEqual({
      ok: false,
      code: 'unexpected',
    })
    expect(gone.listened()).toBe(6)

    const refused = server([() => Response.json({ error: 'question_not_found' }, { status: 404 })])
    expect(await refused.api.followQuestion?.('aurora', 'q-1')).toEqual({
      ok: false,
      code: 'unexpected',
    })
    const failed = server([() => line(told('failed', { error: 'access_denied' }))])
    expect(await failed.api.followQuestion?.('aurora', 'q-1')).toEqual({
      ok: false,
      code: 'access_denied',
    })
  })

  it('stops the question it is following, and nothing when it follows none', async () => {
    let release: (line: Response) => void = () => {}
    const waiting = () => new Promise<Response>((resolve) => (release = resolve))
    const { api, asked } = server([waiting])
    expect(await api.cancelAsk('aurora')).toEqual({ ok: true, value: null })
    expect(asked).toEqual([])

    const followed = api.followQuestion?.('aurora', 'q-1')
    expect(await api.cancelAsk('aurora')).toEqual({ ok: true, value: null })
    expect(asked.at(-1)).toEqual({
      method: 'POST',
      path: '/api/projects/aurora/questions/q-1/stop',
    })
    // Another project follows nothing: nothing of this one is stopped from there.
    expect(await api.cancelAsk('boreale')).toEqual({ ok: true, value: null })
    expect(asked.filter((one) => one.path.endsWith('/stop'))).toHaveLength(1)

    release(line(told('done', { ...RECORD, error: 'agent_cancelled' })))
    expect(await followed).toMatchObject({ ok: true, value: { error: 'agent_cancelled' } })
    // Once it has its outcome it is no longer followed.
    expect(await api.cancelAsk('aurora')).toEqual({ ok: true, value: null })
    expect(asked.filter((one) => one.path.endsWith('/stop'))).toHaveLength(1)
  })
})
