import { DomainError } from '@octo/domain'
import { httpFailure, requestFailure } from './errors.ts'

/** Where an OpenAI-compatible server is and the credential it asks: configuration, never code. */
export type OpenAiAccess = {
  /** The address the paths are appended to, e.g. `https://provider.example/v1`. */
  baseUrl: string
  apiKey: string
  /** The longest one request may take; absent: the default. */
  requestTimeoutMs?: number
}

export type ToolCall = {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export type ChatTool = {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

/** Left out, the choice is the model's: that is what every server takes it to mean. */
export type ToolChoice = { type: 'function'; function: { name: string } }

export type ChatRequest = {
  model: string
  messages: ChatMessage[]
  tools?: ChatTool[]
  tool_choice?: ToolChoice
  /** How hard a reasoning model thinks; left out for a model that has none. */
  reasoning_effort?: string
}

export type ChatUsage = {
  prompt_tokens?: number
  completion_tokens?: number
  prompt_tokens_details?: { cached_tokens?: number } | null
}

export type ChatResponse = {
  model?: string
  choices: Array<{
    message: { content?: string | null; tool_calls?: ToolCall[] | null }
    finish_reason?: string | null
  }>
  usage?: ChatUsage | null
}

/** The two calls Octo makes of an OpenAI-compatible server: a completion, and its models. */
export interface ChatClient {
  complete(request: ChatRequest, signal?: AbortSignal): Promise<ChatResponse>
  models(signal?: AbortSignal): Promise<string[]>
}

const DEFAULT_REQUEST_TIMEOUT_MS = 3 * 60 * 1000
/** What of an error body is kept in the detail: enough to read, never a whole page. */
const MAX_DETAIL_CHARS = 300

const pathOf = (baseUrl: string, path: string): string => `${baseUrl.replace(/\/+$/, '')}${path}`

export function createChatClient(
  access: OpenAiAccess,
  fetcher: typeof fetch = globalThis.fetch,
): ChatClient {
  const timeoutMs = access.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS

  async function send(path: string, init: RequestInit, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    let response: Response
    try {
      response = await fetcher(pathOf(access.baseUrl, path), {
        ...init,
        headers: {
          Authorization: `Bearer ${access.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        signal: combined,
      })
    } catch (error) {
      throw requestFailure(error, signal?.aborted === true)
    }
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, MAX_DETAIL_CHARS)
      throw httpFailure(response.status, `HTTP ${response.status} ${detail}`)
    }
    try {
      return await response.json()
    } catch (error) {
      throw requestFailure(error, signal?.aborted === true)
    }
  }

  return {
    async complete(request, signal) {
      const body = (await send(
        '/chat/completions',
        { method: 'POST', body: JSON.stringify(request) },
        signal,
      )) as ChatResponse
      if (!Array.isArray(body?.choices) || body.choices.length === 0) {
        throw new DomainError('agent_failed', 'the answer has no choice')
      }
      return body
    },
    async models(signal) {
      const body = (await send('/models', { method: 'GET' }, signal)) as {
        data?: Array<{ id?: unknown }>
      }
      return (body?.data ?? [])
        .map((model) => model.id)
        .filter((id): id is string => typeof id === 'string')
    },
  }
}
