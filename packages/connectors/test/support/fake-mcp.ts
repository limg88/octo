import { createHash, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'

/** What a tool of the fake answers: any value, sent as JSON text; a string is sent as it is. */
export type FakeTool = (args: Record<string, unknown>) => unknown

/** Thrown by a tool to answer as a service that refuses: the text reaches the caller. */
export class FakeToolRefusal extends Error {}

export type FakeMcpOptions = {
  tools: Record<string, FakeTool>
  resources?: (uri: string) => string | null
  /** The scopes the service offers. */
  scopes?: string[]
}

export type FakeMcp = {
  /** The MCP endpoint, as a service configured in Octo. */
  url: string
  origin: string
  /** Every tool called, in order. */
  calls: Array<{ tool: string; args: Record<string, unknown> }>
  /** The scopes of the tokens given so far. */
  granted: string[]
  /** How many times a refresh token was exchanged. */
  renewals: number
  /** The access tokens given so far stop being accepted: the next call must renew. */
  expireAccess(): void
  /** The refresh tokens too: the person must sign in again. */
  revoke(): void
  /** Signs a person in without a browser: follows the authorization address to its return. */
  approve(authorizationUrl: string): Promise<{ code: string; state: string }>
  close(): Promise<void>
}

const MCP_PATH = '/mcp'
const HTTP_OK = 200
const HTTP_FOUND = 302
const HTTP_BAD_REQUEST = 400
const HTTP_UNAUTHORIZED = 401
const HTTP_NOT_FOUND = 404
const ACCESS_SECONDS = 3600

const json = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function bodyOf(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * A service that speaks MCP over Streamable HTTP behind OAuth 2.1, on this computer: dynamic
 * registration, PKCE (S256), refresh tokens that rotate. For the tests and the demos only.
 */
export async function startFakeMcp(options: FakeMcpOptions): Promise<FakeMcp> {
  const scopes = options.scopes ?? ['read']
  const clients = new Map<string, { redirect_uris: string[] }>()
  const codes = new Map<string, { challenge: string; scope: string; clientId: string }>()
  const access = new Set<string>()
  const refresh = new Map<string, string>()
  const fake: Pick<FakeMcp, 'calls' | 'granted' | 'renewals'> = {
    calls: [],
    granted: [],
    renewals: 0,
  }

  const tokens = (scope: string) => {
    const pair = { access: `at-${randomUUID()}`, refresh: `rt-${randomUUID()}` }
    access.add(pair.access)
    refresh.set(pair.refresh, scope)
    fake.granted.push(scope)
    return {
      access_token: pair.access,
      refresh_token: pair.refresh,
      token_type: 'Bearer',
      expires_in: ACCESS_SECONDS,
      scope,
    }
  }

  async function token(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const form = new URLSearchParams(await bodyOf(req))
    if (form.get('grant_type') === 'refresh_token') {
      const scope = refresh.get(form.get('refresh_token') ?? '')
      if (scope === undefined) return json(res, HTTP_BAD_REQUEST, { error: 'invalid_grant' })
      // Rotation: a refresh token is good once.
      refresh.delete(form.get('refresh_token') ?? '')
      fake.renewals += 1
      return json(res, HTTP_OK, tokens(scope))
    }
    const code = codes.get(form.get('code') ?? '')
    const verifier = form.get('code_verifier') ?? ''
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    if (!code || code.challenge !== challenge || code.clientId !== form.get('client_id')) {
      return json(res, HTTP_BAD_REQUEST, { error: 'invalid_grant' })
    }
    codes.delete(form.get('code') ?? '')
    return json(res, HTTP_OK, tokens(code.scope))
  }

  function authorize(url: URL, res: ServerResponse): void {
    const client = clients.get(url.searchParams.get('client_id') ?? '')
    const back = url.searchParams.get('redirect_uri') ?? ''
    if (!client?.redirect_uris.includes(back)) {
      res.writeHead(HTTP_BAD_REQUEST).end('unknown client or return address')
      return
    }
    const code = `code-${randomUUID()}`
    codes.set(code, {
      challenge: url.searchParams.get('code_challenge') ?? '',
      scope: url.searchParams.get('scope') ?? scopes.join(' '),
      clientId: url.searchParams.get('client_id') ?? '',
    })
    const target = new URL(back)
    target.searchParams.set('code', code)
    target.searchParams.set('state', url.searchParams.get('state') ?? '')
    res.writeHead(HTTP_FOUND, { location: target.toString() }).end()
  }

  async function mcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const server = new Server(
      { name: 'fake-mcp', version: '1.0.0' },
      { capabilities: { tools: {}, resources: {} } },
    )
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: Object.keys(options.tools).map((name) => ({
        name,
        inputSchema: { type: 'object' as const },
      })),
    }))
    server.setRequestHandler(CallToolRequestSchema, (request) => {
      const { name, arguments: args = {} } = request.params
      fake.calls.push({ tool: name, args })
      const tool = options.tools[name]
      if (!tool) return { content: [{ type: 'text', text: `Unknown tool ${name}` }], isError: true }
      try {
        const answer = tool(args)
        const text = typeof answer === 'string' ? answer : JSON.stringify(answer)
        return { content: [{ type: 'text', text }] }
      } catch (error) {
        if (!(error instanceof FakeToolRefusal)) throw error
        return { content: [{ type: 'text', text: error.message }], isError: true }
      }
    })
    server.setRequestHandler(ReadResourceRequestSchema, (request) => {
      const text = options.resources?.(request.params.uri) ?? null
      if (text === null) throw new Error(`Unknown resource ${request.params.uri}`)
      return { contents: [{ uri: request.params.uri, mimeType: 'application/json', text }] }
    })
    // Stateless: one server and one transport per request, as the SDK suggests for it.
    const transport = new StreamableHTTPServerTransport({})
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    const text = await bodyOf(req)
    await transport.handleRequest(req, res, text === '' ? undefined : JSON.parse(text))
  }

  const http = createServer((req, res) => {
    const origin = `http://${req.headers.host}`
    const url = new URL(req.url ?? '/', origin)
    const path = url.pathname
    const handle = async (): Promise<void> => {
      if (path.startsWith('/.well-known/oauth-protected-resource')) {
        return json(res, HTTP_OK, {
          resource: `${origin}${MCP_PATH}`,
          authorization_servers: [origin],
          scopes_supported: scopes,
          bearer_methods_supported: ['header'],
        })
      }
      if (path.startsWith('/.well-known/oauth-authorization-server')) {
        return json(res, HTTP_OK, {
          issuer: origin,
          authorization_endpoint: `${origin}/oauth/authorize`,
          token_endpoint: `${origin}/oauth/token`,
          registration_endpoint: `${origin}/oauth/register`,
          scopes_supported: scopes,
          response_types_supported: ['code'],
          grant_types_supported: ['authorization_code', 'refresh_token'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none'],
        })
      }
      if (path === '/oauth/register' && req.method === 'POST') {
        const asked = JSON.parse(await bodyOf(req)) as { redirect_uris: string[] }
        const id = `client-${randomUUID()}`
        clients.set(id, { redirect_uris: asked.redirect_uris })
        return json(res, 201, { ...asked, client_id: id })
      }
      if (path === '/oauth/authorize') return authorize(url, res)
      if (path === '/oauth/token' && req.method === 'POST') return token(req, res)
      if (path !== MCP_PATH) {
        res.writeHead(HTTP_NOT_FOUND).end()
        return
      }
      const sent = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
      if (!sent || !access.has(sent)) {
        res
          .writeHead(HTTP_UNAUTHORIZED, {
            'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource${MCP_PATH}"`,
          })
          .end()
        return
      }
      return mcp(req, res)
    }
    handle().catch((error: unknown) => {
      if (!res.headersSent) res.writeHead(500)
      res.end(String(error))
    })
  })
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
  const { port } = http.address() as AddressInfo
  const origin = `http://127.0.0.1:${port}`

  return Object.assign(fake, {
    url: `${origin}${MCP_PATH}`,
    origin,
    expireAccess: () => access.clear(),
    revoke: () => {
      access.clear()
      refresh.clear()
    },
    async approve(authorizationUrl: string) {
      const answer = await fetch(authorizationUrl, { redirect: 'manual' })
      const back = new URL(answer.headers.get('location') ?? '')
      return {
        code: back.searchParams.get('code') ?? '',
        state: back.searchParams.get('state') ?? '',
      }
    },
    close: () =>
      new Promise<void>((resolve) => {
        http.closeAllConnections()
        http.close(() => resolve())
      }),
  })
}
