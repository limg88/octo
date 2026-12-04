import { afterEach, describe, expect, it } from 'vitest'
import { ConnectorError } from '../src/errors.ts'
import { createLink, type LinkState, type LinkStore } from '../src/mcp/link.ts'
import { createMcpSession, McpToolError } from '../src/mcp/session.ts'
import { type FakeMcp, FakeToolRefusal, startFakeMcp } from './support/fake-mcp.ts'

const RETURN = 'http://127.0.0.1:1/api/links/brainy/callback'

function memoryStore(): LinkStore & { state: LinkState } {
  const store = {
    state: {} as LinkState,
    load: async () => store.state,
    save: async (next: LinkState) => {
      store.state = next
    },
  }
  return store
}

let fake: FakeMcp
afterEach(() => fake?.close())

async function linked(scope = 'read', store = memoryStore()) {
  const link = createLink({ serverUrl: fake.url, redirectUrl: RETURN, scope, store })
  const sent = await fake.approve(await link.begin())
  await link.finish(sent.code, sent.state)
  return { link, store }
}

describe('the link of a person to a service that speaks MCP', () => {
  it('signs in with a registered client and PKCE, and keeps the tokens', async () => {
    fake = await startFakeMcp({ tools: {}, scopes: ['read', 'write'] })
    const store = memoryStore()
    const link = createLink({
      serverUrl: fake.url,
      redirectUrl: RETURN,
      scope: 'read write',
      store,
    })
    expect(await link.linked()).toBe(false)

    const address = new URL(await link.begin())
    expect(address.searchParams.get('code_challenge_method')).toBe('S256')
    expect(address.searchParams.get('redirect_uri')).toBe(RETURN)
    expect(address.searchParams.get('scope')).toBe('read write')

    const sent = await fake.approve(address.toString())
    await link.finish(sent.code, sent.state)
    expect(await link.linked()).toBe(true)
    expect(fake.granted).toEqual(['read write'])
    expect(store.state.pending).toBeUndefined()
  })

  it('refuses a return that is not of the sign-in it started', async () => {
    fake = await startFakeMcp({ tools: {} })
    const link = createLink({
      serverUrl: fake.url,
      redirectUrl: RETURN,
      scope: 'read',
      store: memoryStore(),
    })
    const sent = await fake.approve(await link.begin())
    await expect(link.finish(sent.code, 'another')).rejects.toMatchObject({
      code: 'source_auth_failed',
    })
    expect(await link.linked()).toBe(false)
  })

  it('forgets the link', async () => {
    fake = await startFakeMcp({ tools: {} })
    const { link } = await linked()
    await link.forget()
    expect(await link.linked()).toBe(false)
  })
})

describe('a session with a service that speaks MCP', () => {
  it('calls a listed tool and parses what it answers', async () => {
    fake = await startFakeMcp({
      tools: { list_workspaces: () => [{ id: 'w1', name: 'Octo' }], fetch_page: () => '# Title' },
    })
    const { link } = await linked()
    const session = createMcpSession({
      url: fake.url,
      tools: ['list_workspaces', 'fetch_page'],
      link,
    })
    expect(await session.call('list_workspaces')).toEqual([{ id: 'w1', name: 'Octo' }])
    expect(await session.call('fetch_page', { page_id: 'p' })).toBe('# Title')
    expect(fake.calls.at(-1)).toEqual({ tool: 'fetch_page', args: { page_id: 'p' } })
    await session.close()
  })

  it('never sends a tool outside the closed list', async () => {
    fake = await startFakeMcp({ tools: { trash_page: () => 'gone' } })
    const { link } = await linked()
    const session = createMcpSession({ url: fake.url, tools: ['fetch_page'], link })
    await expect(session.call('trash_page', { page_id: 'p' })).rejects.toMatchObject({
      code: 'call_blocked',
    })
    expect(fake.calls).toEqual([])
  })

  it('renews an expired access token and keeps the rotated pair', async () => {
    fake = await startFakeMcp({ tools: { ping: () => 'pong' } })
    const { link, store } = await linked()
    const before = store.state.tokens?.refresh_token
    const session = createMcpSession({ url: fake.url, tools: ['ping'], link })
    expect(await session.call('ping')).toBe('pong')
    fake.expireAccess()
    await session.close()
    expect(await session.call('ping')).toBe('pong')
    expect(fake.renewals).toBe(1)
    expect(store.state.tokens?.refresh_token).not.toBe(before)
    await session.close()
  })

  it('says the link has expired when the service no longer renews it', async () => {
    fake = await startFakeMcp({ tools: { ping: () => 'pong' } })
    const { link } = await linked()
    fake.revoke()
    const session = createMcpSession({ url: fake.url, tools: ['ping'], link })
    await expect(session.call('ping')).rejects.toMatchObject({ code: 'credentials_expired' })
  })

  it('goes on with the tokens another process renewed meanwhile', async () => {
    fake = await startFakeMcp({ tools: { ping: () => 'pong' } })
    const store = memoryStore()
    const { link: api } = await linked('read', store)
    const worker = createLink({ serverUrl: fake.url, redirectUrl: RETURN, scope: 'read', store })
    // The worker holds the pair as it was; the API renews it, and the worker's goes dead.
    const stale = { ...store.state }
    await worker.provider.tokens()
    fake.expireAccess()
    const first = createMcpSession({ url: fake.url, tools: ['ping'], link: api })
    await first.call('ping')
    await first.close()
    const renewed = { ...store.state }
    fake.expireAccess()
    // What the worker would do with its dead pair: the service refuses it.
    store.state = stale
    const lost = createMcpSession({ url: fake.url, tools: ['ping'], link: worker })
    const call = lost.call('ping')
    store.state = renewed
    await expect(call).resolves.toBe('pong')
    expect(store.state.tokens).toBeDefined()
    await lost.close()
  })

  it('gives the words of a tool that refuses', async () => {
    fake = await startFakeMcp({
      tools: {
        move_page: () => {
          throw new FakeToolRefusal('You cannot edit this page')
        },
      },
    })
    const { link } = await linked()
    const session = createMcpSession({ url: fake.url, tools: ['move_page'], link })
    const error = await session.call('move_page').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(McpToolError)
    expect((error as McpToolError).text).toBe('You cannot edit this page')
    await session.close()
  })

  it('reads a resource', async () => {
    fake = await startFakeMcp({
      tools: {},
      resources: (uri) => (uri === 'brainy://collection/c1' ? '{"rows":2}' : null),
    })
    const { link } = await linked()
    const session = createMcpSession({ url: fake.url, tools: [], link })
    expect(await session.resource('brainy://collection/c1')).toBe('{"rows":2}')
    await session.close()
  })

  it('says a service that does not answer is unreachable', async () => {
    fake = await startFakeMcp({ tools: { ping: () => 'pong' } })
    const { link } = await linked()
    const session = createMcpSession({ url: fake.url, tools: ['ping'], link })
    await fake.close()
    const error = await session.call('ping').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ConnectorError)
    expect((error as ConnectorError).code).toBe('source_unreachable')
  })
})
