import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { ConnectorError } from '../errors.ts'
import type { Link } from './link.ts'

export type McpSessionOptions = {
  /** The address of the MCP endpoint of the service. */
  url: string
  /** The only tools Octo calls on this service: any other is refused before it leaves. */
  tools: readonly string[]
  link: Pick<Link, 'provider' | 'renewedElsewhere'>
  fetch?: typeof fetch
  /** Per call. */
  timeoutMs?: number
}

/** A service that speaks MCP, as one person: tools by name, resources by address. */
export type McpSession = {
  /** The answer of a tool: parsed when it is JSON, the text otherwise. */
  call(tool: string, args?: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>
  /** The text of a resource. */
  resource(uri: string, signal?: AbortSignal): Promise<string>
  close(): Promise<void>
}

/** What a tool answered when it refused: the text is the service's own, shown as it is. */
export class McpToolError extends ConnectorError {
  readonly text: string

  constructor(tool: string, text: string) {
    super('source_http_error', { reason: `tool:${tool}` })
    this.name = 'McpToolError'
    this.text = text
  }
}

const DEFAULT_TIMEOUT_MS = 30_000
const CLIENT = { name: 'octo', version: '1.0.0' }
/** What the SDK throws when a call ran out of time. */
const TIMED_OUT = -32001

type Content = { type: string; text?: string }

const textOf = (content: unknown): string =>
  (Array.isArray(content) ? (content as Content[]) : [])
    .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
    .join('')

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** A failure as the connectors name it; one of theirs passes as it is. */
function failure(error: unknown): unknown {
  if (error instanceof ConnectorError) return error
  if (error instanceof UnauthorizedError) return new ConnectorError('credentials_expired')
  if (!(error instanceof Error)) return error
  if (error.name === 'AbortError') return error
  if ((error as { code?: unknown }).code === TIMED_OUT) return new ConnectorError('source_timeout')
  // The SDK names the status in the message of a refused request.
  if (/\b401\b|invalid_grant|invalid_token/i.test(error.message)) {
    return new ConnectorError('credentials_expired')
  }
  if (error instanceof TypeError || /fetch failed|ECONN|ENOTFOUND/i.test(error.message)) {
    return new ConnectorError('source_unreachable')
  }
  return new ConnectorError('source_bad_response')
}

/**
 * One session with a service, opened at the first call. Tools outside the closed list never
 * leave Octo. A call refused for its token is tried once more when another process renewed
 * the tokens meanwhile: the refresh token rotates, and the loser of that race holds a dead one.
 */
export function createMcpSession(options: McpSessionOptions): McpSession {
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  let open: Promise<Client> | null = null

  const connect = (): Promise<Client> => {
    open ??= (async () => {
      const client = new Client(CLIENT)
      const transport = new StreamableHTTPClientTransport(new URL(options.url), {
        authProvider: options.link.provider,
        ...(options.fetch ? { fetch: options.fetch } : {}),
      })
      await client.connect(transport, { timeout })
      return client
    })()
    return open
  }

  const close = async (): Promise<void> => {
    const was = open
    open = null
    await was?.then((client) => client.close()).catch(() => undefined)
  }

  async function attempt<Result>(run: (client: Client) => Promise<Result>): Promise<Result> {
    try {
      return await run(await connect())
    } catch (error) {
      await close()
      throw failure(error)
    }
  }

  async function withRenewal<Result>(run: (client: Client) => Promise<Result>): Promise<Result> {
    try {
      return await attempt(run)
    } catch (error) {
      const expired = error instanceof ConnectorError && error.code === 'credentials_expired'
      if (!expired || !(await options.link.renewedElsewhere())) throw error
      return attempt(run)
    }
  }

  return {
    async call(tool, args = {}, signal) {
      if (!options.tools.includes(tool)) {
        throw new ConnectorError('call_blocked', { reason: `tool:${tool}` })
      }
      const result = await withRenewal((client) =>
        client.callTool({ name: tool, arguments: args }, undefined, {
          timeout,
          ...(signal ? { signal } : {}),
        }),
      )
      const text = textOf(result.content)
      if (result.isError) throw new McpToolError(tool, text)
      return parsed(text)
    },

    async resource(uri, signal) {
      const result = await withRenewal((client) =>
        client.readResource({ uri }, { timeout, ...(signal ? { signal } : {}) }),
      )
      return result.contents.map((part) => ('text' in part ? String(part.text) : '')).join('')
    },

    close,
  }
}
