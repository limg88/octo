import { describe, expect, it } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'

const signIn = { token: () => 't', onEnded: () => () => undefined } as never
const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A server whose worker takes a reading after it was asked about a few times. */
function serverWith(states: unknown[]) {
  const asked: string[] = []
  const fetch = async (address: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const path = String(address)
    asked.push(`${init?.method} ${path}`)
    if (init?.method === 'POST') return answer(202, { reading: 'r-1' })
    return answer(200, states.shift() ?? { status: 'done', result: null, error: null, by: '' })
  }
  return { asked, fetch }
}
const queued = { status: 'queued', result: null, error: null, by: 'Paola Verdi' }
const running = { ...queued, status: 'running' }

describe('a reading asked of a server from a page', () => {
  it('is waited for to its outcome, and where it is is told meanwhile', async () => {
    const run = { tracker: 'jira', items: 2 }
    const server = serverWith([queued, running, { ...running, status: 'done', result: run }])
    const api = createHttpApi({ origin: '', signIn, fetch: server.fetch, pollMs: 1 })
    const told: Array<[string, string | null]> = []
    api.onReadingState?.((projectId, state) => told.push([projectId, state?.status ?? null]))

    expect(await api.readTrackerSnapshot('aurora')).toEqual({ ok: true, value: run })

    expect(server.asked).toEqual([
      'POST /api/projects/aurora/dashboard/readings',
      'GET /api/projects/aurora/readings/r-1',
      'GET /api/projects/aurora/readings/r-1',
      'GET /api/projects/aurora/readings/r-1',
    ])
    // In line, then being read, then nothing more to say.
    expect(told).toEqual([
      ['aurora', 'queued'],
      ['aurora', 'running'],
      ['aurora', null],
    ])
  })

  it('gives the code of a reading that did not go, and what each kind of reading asks', async () => {
    const failed = serverWith([{ ...queued, status: 'done', error: 'secret_missing' }])
    const api = createHttpApi({ origin: '', signIn, fetch: failed.fetch, pollMs: 1 })
    expect(await api.readTrackerSnapshot('aurora')).toEqual({ ok: false, code: 'secret_missing' })

    // What the page asks by itself (the reading gone old) is waited for without a word.
    const silent = serverWith([queued, { ...queued, status: 'done' }])
    const quiet = createHttpApi({ origin: '', signIn, fetch: silent.fetch, pollMs: 1 })
    const said: unknown[] = []
    quiet.onReadingState?.((_projectId, state) => said.push(state))
    expect(await quiet.refreshTrackerSnapshot('aurora')).toEqual({ ok: true, value: null })
    expect(said).toEqual([])

    const server = serverWith([])
    const other = createHttpApi({ origin: '', signIn, fetch: server.fetch, pollMs: 1 })
    await other.syncFeed('aurora', 'jira')
    await other.fill('aurora')
    await other.refreshTrackerSnapshot('aurora')
    await other.readTrackerHours('aurora', { from: '2026-12-01', to: '2026-12-11' })
    expect(server.asked.filter((line) => line.startsWith('POST'))).toEqual([
      'POST /api/projects/aurora/feeds/jira/readings',
      'POST /api/projects/aurora/feeding',
      'POST /api/projects/aurora/dashboard/refresh',
      'POST /api/projects/aurora/hours/readings',
    ])
  })

  it('reads Brainy and Galley in line, then gives the links as they are after it', async () => {
    const view = { services: [{ service: 'brainy', last: { outcome: 'read' } }] }
    const server = serverWith([queued, { ...queued, status: 'done' }, view])
    const api = createHttpApi({ origin: '', signIn, fetch: server.fetch, pollMs: 1 })

    expect(await api.readLinkedSources?.('aurora')).toEqual({ ok: true, value: view })
    expect(server.asked).toEqual([
      'POST /api/projects/aurora/linked/read',
      'GET /api/projects/aurora/readings/r-1',
      'GET /api/projects/aurora/readings/r-1',
      'GET /api/projects/aurora/linked',
    ])
  })

  it('says a refusal of the server at once, with nothing to wait for', async () => {
    const fetch = async (): Promise<Response> => answer(400, { error: 'hours_period_invalid' })
    const api = createHttpApi({ origin: '', signIn, fetch, pollMs: 1 })
    expect(await api.readTrackerHours('aurora', { from: 'ieri', to: 'oggi' })).toEqual({
      ok: false,
      code: 'hours_period_invalid',
    })
  })
})
