// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type FakeEntra, startFakeEntra } from '../../infrastructure/test/support/fake-entra.ts'
import { createHttpApi } from '../src/http-api.ts'
import { createWebSignIn, type WebSignIn } from '../src/web-sign-in.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const HERE = 'https://octo.example/'

/** A browser as the sign-in uses it: a storage of the tab and the address it was sent to. */
function browser(entra: FakeEntra, redirectUri = HERE, here?: () => string) {
  const kept = new Map<string, string>()
  let left: string | null = null
  const signIn = createWebSignIn({
    ...(here ? { here } : {}),
    config: { authority: entra.authority, clientId: 'octo-web', scope: API.scope },
    redirectUri,
    storage: {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
      removeItem: (key) => void kept.delete(key),
    },
    fetch,
    leave: (address) => {
      left = address
    },
  })
  /** Follows the sign-in as the browser would: the address the organization sends back to. */
  const back = async (): Promise<string> => {
    const response = await fetch(left ?? '', { redirect: 'manual' })
    return response.headers.get('location') ?? ''
  }
  return { signIn, back, kept, left: () => left }
}

describe('the sign-in from a browser', () => {
  let entra: FakeEntra

  beforeAll(async () => {
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-web',
      person: { id: 'u-1', name: 'Paola Verdi', email: 'pm@example.test' },
      api: API,
      webRedirects: [HERE],
    })
  })
  afterAll(() => entra.close())

  it('leaves for the organization and comes back with a token for the server', async () => {
    const { signIn, back, left } = browser(entra)
    expect(signIn.token()).toBeNull()

    await signIn.start()
    const asked = new URL(left() ?? '')
    const shown = await signIn.complete(await back())

    expect(asked.searchParams.get('code_challenge_method')).toBe('S256')
    expect(asked.searchParams.get('scope')).toContain(API.scope)
    expect(shown).toBe(HERE)
    expect(signIn.token()?.split('.')).toHaveLength(3)
  })

  it('comes back to the place the person left from, and to no address of another site', async () => {
    const inside = browser(entra, HERE, () => '/progetti/aurora/chiedi/c-1')
    await inside.signIn.start()
    expect(await inside.signIn.complete(await inside.back())).toBe(
      'https://octo.example/progetti/aurora/chiedi/c-1',
    )

    const outside = browser(entra, HERE, () => '//altrove.example/x')
    await outside.signIn.start()
    expect(await outside.signIn.complete(await outside.back())).toBe(HERE)
  })

  it('does nothing on a page that did not come back from the sign-in', async () => {
    const { signIn } = browser(entra)

    expect(await signIn.complete(HERE)).toBeNull()
    expect(signIn.token()).toBeNull()
  })

  it('does not change a code it did not ask for, or one that comes back with another state', async () => {
    const stranger = browser(entra)
    await expect(stranger.signIn.complete(`${HERE}?code=abc&state=xyz`)).rejects.toThrow()

    const { signIn, back } = browser(entra)
    await signIn.start()
    const address = new URL(await back())
    address.searchParams.set('state', 'un-altro')
    await expect(signIn.complete(address.toString())).rejects.toThrow()
    expect(signIn.token()).toBeNull()
  })

  it('has no token when the organization refuses the code', async () => {
    const { signIn, back, kept } = browser(entra)
    await signIn.start()
    const address = await back()
    // The page was tampered with between leaving and coming back: the proof no longer holds.
    const pending = JSON.parse(kept.get('octo.sign-in') ?? '{}')
    kept.set('octo.sign-in', JSON.stringify({ ...pending, verifier: 'un-altra-prova' }))

    await expect(signIn.complete(address)).rejects.toThrow('sign-in refused')
    expect(signIn.token()).toBeNull()
  })

  it('says the organization turned the sign-in down, or that the person stopped it', async () => {
    const turnedDown = browser(entra)
    await turnedDown.signIn.start()
    const asked = JSON.parse(turnedDown.kept.get('octo.sign-in') ?? '{}') as { state: string }
    const refused = `${HERE}?error=invalid_resource&error_description=AADSTS500011&state=${asked.state}`
    await expect(turnedDown.signIn.complete(refused)).rejects.toThrow('sign-in turned down')
    expect(turnedDown.signIn.failure()).toEqual({ kind: 'turned_down', reason: 'AADSTS500011' })
    expect(turnedDown.kept.has('octo.sign-in')).toBe(false)

    const stopped = browser(entra)
    await stopped.signIn.start()
    const its = JSON.parse(stopped.kept.get('octo.sign-in') ?? '{}') as { state: string }
    await expect(
      stopped.signIn.complete(`${HERE}?error=access_denied&state=${its.state}`),
    ).rejects.toThrow()
    expect(stopped.signIn.failure()).toEqual({ kind: 'cancelled', reason: 'access_denied' })

    // An error this page did not ask for says nothing of its own sign-in.
    const stranger = browser(entra)
    await expect(
      stranger.signIn.complete(`${HERE}?error=invalid_resource&state=x`),
    ).rejects.toThrow()
    expect(stranger.signIn.failure()).toBeNull()
  })

  it('says so when the sign-in is not reachable', async () => {
    const { signIn } = browser({ ...entra, authority: `${entra.origin}/nessuno/v2.0` })

    await expect(signIn.start()).rejects.toThrow('sign-in not reachable')
  })

  it('signs out by forgetting the token', async () => {
    const { signIn, back } = browser(entra)
    await signIn.start()
    await signIn.complete(await back())

    signIn.signOut()

    expect(signIn.token()).toBeNull()
  })
})

describe('OctoApi over HTTP', () => {
  const SESSION = { identity: { id: 'u-1', name: 'Paola Verdi' }, configured: true }
  type Answer = { status: number; body: unknown }
  function setup(answers: Record<string, Answer>, token: string | null = 'un-token') {
    let held = token
    const asked: Array<{ path: string; authorization: string | null }> = []
    let started = false
    const signIn: WebSignIn = {
      token: () => held,
      start: async () => {
        started = true
      },
      complete: async () => null,
      signOut: () => {
        held = null
      },
      adopt: async () => true,
      onEnded: () => () => undefined,
      failure: () => null,
    }
    const api = createHttpApi({
      origin: 'https://octo.example',
      signIn,
      fetch: async (input, init) => {
        const path = String(input).replace('https://octo.example', '')
        asked.push({ path, authorization: new Headers(init?.headers).get('authorization') })
        const answer = answers[path]
        if (!answer) throw new TypeError('network')
        return new Response(JSON.stringify(answer.body), { status: answer.status })
      },
    })
    return { api, asked, token: () => held, started: () => started }
  }

  it('says nobody is signed in without a token, and asks the server nothing', async () => {
    const { api, asked } = setup({}, null)

    expect(await api.session()).toEqual({ ok: true, value: { identity: null, configured: true } })
    expect(await api.listProjects()).toEqual({ ok: false, code: 'not_signed_in' })
    expect(asked).toEqual([])
  })

  it('asks the server who is signed in, with the token', async () => {
    const { api, asked } = setup({ '/api/session': { status: 200, body: SESSION } })

    expect(await api.session()).toEqual({ ok: true, value: SESSION })
    expect(asked).toEqual([{ path: '/api/session', authorization: 'Bearer un-token' }])
  })

  it('takes a token the server no longer accepts as nobody signed in', async () => {
    const { api, token } = setup({
      '/api/session': { status: 401, body: { error: 'sign_in_failed' } },
    })

    expect(await api.session()).toEqual({ ok: true, value: { identity: null, configured: true } })
    expect(token()).toBeNull()
  })

  it('lists the shared projects as the interface lists a project, without a folder', async () => {
    const { api } = setup({
      '/api/projects': {
        status: 200,
        body: [{ id: 'aurora', name: 'Aurora', codes: ['AUR-1'], role: 'owner' }],
      },
    })

    expect(await api.listProjects()).toEqual({
      ok: true,
      // A project of the server says so, with the role of who looks at it.
      value: [
        { id: 'aurora', name: 'Aurora', folder: '', addedAt: '', shared: true, role: 'owner' },
      ],
    })
  })

  it('reads the page of the day of a project, and tells a refusal by its code', async () => {
    const { api } = setup({
      '/api/projects/aurora/today': { status: 200, body: { day: '2026-11-21', count: 2 } },
      '/api/projects/a%2Fb/today': { status: 403, body: { error: 'access_denied' } },
    })

    expect(await api.todayView('aurora')).toEqual({
      ok: true,
      value: { day: '2026-11-21', count: 2 },
    })
    expect(await api.todayView('a/b')).toEqual({ ok: false, code: 'access_denied' })
  })

  it('says a failure it cannot name as unexpected, and a server it cannot reach as that', async () => {
    const { api } = setup({ '/api/projects': { status: 500, body: { error: 'internal' } } })

    expect(await api.listProjects()).toEqual({ ok: false, code: 'unexpected' })
    expect(await api.todayView('aurora')).toEqual({ ok: false, code: 'server_unreachable' })
  })

  it('tells who listens that the sign-in ended, once, when the server no longer takes the token', async () => {
    const { api, token } = setup({
      '/api/projects': { status: 401, body: { error: 'sign_in_failed' } },
    })
    let ended = 0
    const stop = api.onSessionEnded?.(() => {
      ended += 1
    })

    expect(await api.listProjects()).toEqual({ ok: false, code: 'not_signed_in' })
    await api.listProjects()
    expect([ended, token()]).toEqual([1, null])
    stop?.()
  })

  it('says what the server does not answer yet, and never tells what only the app is told', async () => {
    const { api } = setup({
      '/api/readings/next': { status: 200, body: { at: '2026-12-11T10:15:00.000Z' } },
    })

    // Filling the spreadsheet of the administration is still of the app on the computer.
    expect(await api.compileForecast('aurora', '2026-10')).toEqual({
      ok: false,
      code: 'not_served',
    })
    // When the sources are read next is of the worker: the server says it.
    expect(await api.nextReading()).toEqual({ ok: true, value: '2026-12-11T10:15:00.000Z' })
    expect(await api.cancelSignIn()).toEqual({ ok: true, value: null })
    const stop = api.onSourcesChanged(() => {
      throw new Error('never told')
    })
    expect(stop()).toBeUndefined()
  })

  it('changes a point saying the version the page read, and gives back a conflict with both versions', async () => {
    const conflict = { id: 'p-1', theirs: { id: 'p-1', version: 4 }, mine: { id: 'p-1' } }
    const sent: Array<{ path: string; method: string; body: unknown }> = []
    const held = { token: 'un-token' }
    const answers: Record<string, { status: number; body: unknown }> = {
      'GET /api/projects/aurora/today': {
        status: 200,
        body: { day: 'd', pointVersions: { 'p-1': 3 } },
      },
      'PUT /api/projects/aurora/today/meetings/serie%2F1': {
        status: 200,
        body: { day: 'd', pointVersions: { 'p-1': 3 } },
      },
      'PATCH /api/projects/aurora/open-points/p-1': {
        status: 409,
        body: { error: 'conflict', conflict },
      },
      'POST /api/projects/aurora/open-points/p-1/kept': {
        status: 200,
        body: { day: 'd', pointVersions: { 'p-1': 4 } },
      },
      'POST /api/projects/aurora/open-points': {
        status: 200,
        body: { day: 'd', pointVersions: { 'p-1': 4, 'p-2': 1 } },
      },
      'GET /api/projects/aurora/open-points/p-1/history': { status: 200, body: [] },
    }
    const api = createHttpApi({
      origin: '',
      signIn: {
        token: () => held.token,
        start: async () => undefined,
        complete: async () => null,
        signOut: () => undefined,
        adopt: async () => true,
        onEnded: () => () => undefined,
        failure: () => null,
      },
      fetch: async (input, init) => {
        const method = init?.method ?? 'GET'
        sent.push({
          path: String(input),
          method,
          body: init?.body ? JSON.parse(String(init.body)) : null,
        })
        const answer = answers[`${method} ${String(input)}`]
        return new Response(JSON.stringify(answer?.body ?? { error: 'internal' }), {
          status: answer?.status ?? 500,
        })
      },
    })
    const bodyOf = (method: string) => sent.findLast((call) => call.method === method)?.body

    expect(await api.todayView('aurora')).toEqual({ ok: true, value: { day: 'd' } })
    // The answer to what a point waits for says the version the page read.
    await api.confirmOpenPoint('aurora', 'p-1', true)
    expect(sent.at(-1)).toMatchObject({
      path: '/api/projects/aurora/open-points/p-1/confirmation',
      body: { resolved: true, expected: 3 },
    })
    // Whose a meeting left in doubt is: the word goes to the server, the page comes back.
    expect(await api.placeMeeting('aurora', 'serie/1', 'other')).toEqual({
      ok: true,
      value: { day: 'd' },
    })
    expect(sent.at(-1)?.body).toEqual({ place: 'other' })
    const refused = await api.updateOpenPoint('aurora', 'p-1', { state: 'resolved' })
    expect(refused).toEqual({ ok: false, code: 'conflict', conflict })
    expect(bodyOf('PATCH')).toEqual({ change: { state: 'resolved' }, expected: 3 })

    await api.resolveOpenPoint?.('aurora', conflict as never, { state: 'resolved' }, 'mine')
    expect(bodyOf('PATCH')).toEqual({ change: { state: 'resolved' }, expected: 4, resolving: true })
    expect(await api.resolveOpenPoint?.('aurora', conflict as never, {}, 'theirs')).toEqual({
      ok: true,
      value: { day: 'd' },
    })
    expect(bodyOf('POST')).toEqual({ version: 4 })

    await api.addOpenPoint('aurora', { title: 'Nuovo' })
    expect(bodyOf('POST')).toEqual({ title: 'Nuovo' })
    // A point the page has never read is said at no version.
    await api.updateOpenPoint('aurora', 'mai-letto', { title: 'x' })
    expect(sent.at(-1)?.body).toEqual({ change: { title: 'x' }, expected: 0 })
    expect(await api.openPointHistory?.('aurora', 'p-1')).toEqual({ ok: true, value: [] })
  })

  it('follows what Claude was asked beside the dashboard until its outcome', async () => {
    const comment = { sentences: [{ text: 'Tutto fermo.', ids: [] }], dropped: 0 }
    const states = [
      { status: 'queued', result: null, error: null },
      { status: 'done', result: comment, error: null },
      { status: 'done', result: null, error: 'tracker_item_not_waiting' },
    ]
    const sent: Array<{ path: string; body: unknown }> = []
    const api = createHttpApi({
      origin: '',
      pollMs: 1,
      signIn: {
        token: () => 'un-token',
        start: async () => undefined,
        complete: async () => null,
        signOut: () => undefined,
        adopt: async () => true,
        onEnded: () => () => undefined,
        failure: () => null,
      },
      fetch: async (input, init) => {
        const path = String(input)
        if (init?.method === 'POST') {
          sent.push({ path, body: init.body ? JSON.parse(String(init.body)) : null })
          return new Response(
            JSON.stringify(
              path.endsWith('/comments') ? { id: 'r-1' } : { error: 'usage_cap_reached' },
            ),
            { status: path.endsWith('/comments') ? 202 : 400 },
          )
        }
        return new Response(JSON.stringify(states.shift()), { status: 200 })
      },
    })
    const range = { from: '2026-10-01', to: '2026-11-30', granularity: 'week' as const }

    expect(await api.commentDashboard('aurora', range)).toEqual({ ok: true, value: comment })
    expect(sent[0]).toEqual({ path: '/api/projects/aurora/dashboard/comments', body: range })
    // The outcome of a request may be why it gave nothing; one not taken is never followed.
    expect(await api.commentDashboard('aurora', range)).toEqual({
      ok: false,
      code: 'tracker_item_not_waiting',
    })
    expect(await api.draftReminder('aurora', 'AUR-1')).toEqual({
      ok: false,
      code: 'usage_cap_reached',
    })
    expect(sent.at(-1)?.body).toEqual({ itemId: 'AUR-1' })
    // The mail weighed by a run in line: a request not taken is said, and the page is not read.
    expect(await api.evaluateToday('aurora', true)).toEqual({
      ok: false,
      code: 'usage_cap_reached',
    })
    expect(sent.at(-1)).toEqual({
      path: '/api/projects/aurora/today/evaluations',
      body: { all: true },
    })
    // The closing of the day is asked in line too.
    expect(await api.closeToday('aurora')).toEqual({ ok: false, code: 'usage_cap_reached' })
    expect(sent.at(-1)?.path).toBe('/api/projects/aurora/today/closings')
    // Where the model of the administration is, is never proposed from the server.
    expect(await api.forecastCandidates('aurora')).toEqual({ ok: true, value: [] })
  })

  it('reads and changes the register of the risks of a shared project', async () => {
    const register = {
      risks: [],
      candidates: [],
      dismissed: [],
      proposedAt: null,
      proposedBy: null,
    }
    const sent: string[] = []
    const api = createHttpApi({
      origin: '',
      pollMs: 1,
      signIn: {
        token: () => 'un-token',
        start: async () => undefined,
        complete: async () => null,
        signOut: () => undefined,
        adopt: async () => true,
        onEnded: () => () => undefined,
        failure: () => null,
      },
      fetch: async (input, init) => {
        const path = String(input).replace('/api/projects/aurora/', '')
        sent.push(`${init?.method ?? 'GET'} ${path} ${init?.body ? String(init.body) : ''}`.trim())
        if (path === 'risks/proposals') return new Response('{"id":"r-9"}', { status: 202 })
        const body = path.startsWith('advice/')
          ? { status: 'done', result: null, error: null }
          : register
        return new Response(JSON.stringify(body), { status: 200 })
      },
    })

    expect(await api.risks('aurora')).toEqual({ ok: true, value: register })
    // The other things of a shared project asked the same way: each at its own address.
    await api.tickets?.('aurora')
    await api.previewTicketExport?.('aurora', 'a;b', null)
    await api.classifyEvidence?.('aurora', 'wiki/stato.md', 'cliente')
    await api.saveDashboardSettings('aurora', { stuckDays: 9 } as never)
    expect(sent.splice(1)).toEqual([
      'GET tickets',
      'POST ticket-exports/preview {"text":"a;b","mapping":null}',
      'PUT evidence/class {"path":"wiki/stato.md","class":"cliente"}',
      'PUT dashboard/settings {"stuckDays":9}',
    ])
    await api.addRisk('aurora', 'Ritardo')
    await api.updateRisk('aurora', 'r/1', { state: 'closed' })
    await api.acceptRisk('aurora', 'c-1', 'Collaudo')
    await api.dismissRisk('aurora', 'c-2')
    // What Claude proposes is asked in line, followed, and the register is read again.
    expect(await api.proposeRisks('aurora')).toEqual({ ok: true, value: register })
    expect(sent).toEqual([
      'GET risks',
      'POST risks {"title":"Ritardo"}',
      'PATCH risks/r%2F1 {"state":"closed"}',
      'POST risks/candidates/c-1 {"title":"Collaudo"}',
      'DELETE risks/candidates/c-2',
      'POST risks/proposals',
      'GET advice/r-9',
      'GET risks',
    ])
  })

  it('leaves for the sign-in, and forgets the token at the sign-out', async () => {
    const { api, started, token } = setup({})

    void api.signIn()
    await Promise.resolve()

    expect(started()).toBe(true)
    expect(await api.signOut()).toEqual({ ok: true, value: { identity: null, configured: true } })
    expect(token()).toBeNull()
  })
})

/** The tabs of one browser on the site: what one posts, the others hear, never itself. */
function tabsOfBrowser() {
  const hearing: Array<(message: unknown) => void> = []
  const posted: unknown[] = []
  const tab = (token: string | null = null) => {
    const kept = new Map<string, string>(token === null ? [] : [['octo.token', token]])
    let mine: ((message: unknown) => void) | null = null
    const signIn = createWebSignIn({
      config: { authority: 'https://login.example', clientId: 'octo-web', scope: 's' },
      redirectUri: HERE,
      storage: {
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, value) => void kept.set(key, value),
        removeItem: (key) => void kept.delete(key),
      },
      fetch,
      leave: () => undefined,
      tabs: {
        post: (message) => {
          posted.push(message)
          for (const heard of hearing) if (heard !== mine) queueMicrotask(() => heard(message))
        },
        listen: (handler) => {
          mine = handler
          hearing.push(handler)
        },
      },
    })
    return { signIn, kept }
  }
  return { tab, posted }
}

describe('the sign-in among the tabs of a browser', () => {
  it('gives a new tab the token of a tab that is signed in, and keeps it off the disk', async () => {
    const { tab } = tabsOfBrowser()
    tab('token-di-paola')
    const second = tab()

    expect(second.signIn.token()).toBeNull()
    expect(await second.signIn.adopt()).toBe(true)
    expect(second.signIn.token()).toBe('token-di-paola')
  })

  it('waits a moment and no more when no tab is signed in, or the browser has no channel', async () => {
    const { tab } = tabsOfBrowser()
    tab()
    expect(await tab().signIn.adopt(20)).toBe(false)

    const alone = browser({ authority: 'https://login.example' } as FakeEntra)
    expect(await alone.signIn.adopt(20)).toBe(false)
  })

  it('takes no token it did not ask for, and none that is not one', async () => {
    const { tab } = tabsOfBrowser()
    const first = tab('token-di-paola')
    const idle = tab()
    // Another tab asks: the answer is for who asked, not for a tab that sits at the sign-in.
    await tab().signIn.adopt()
    expect(idle.signIn.token()).toBeNull()
    expect(first.signIn.token()).toBe('token-di-paola')
  })

  it('signs every tab out when one signs out, and tells each page its sign-in ended', async () => {
    const { tab } = tabsOfBrowser()
    const first = tab('token-di-paola')
    const second = tab('token-di-paola')
    let ended = 0
    second.signIn.onEnded(() => {
      ended += 1
    })

    first.signIn.signOut()
    await new Promise((done) => setTimeout(done, 0))

    expect(second.signIn.token()).toBeNull()
    expect(ended).toBe(1)
    // A tab that was signed out already is told nothing more.
    first.signIn.signOut()
    await new Promise((done) => setTimeout(done, 0))
    expect(ended).toBe(1)
  })
})
