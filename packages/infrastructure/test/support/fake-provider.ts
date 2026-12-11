// A provider of the model on this computer, with the shapes of an OpenAI-compatible one: it
// lists two models and answers a run without ever reaching a model. It searches with the tools
// it is offered and writes an answer out of what they gave, quoting it word for word; any other
// final answer is the smallest value its schema accepts. «[lenta]» in what it is asked makes it
// slow, «[errore]» makes it fail. Synthetic answers only; used by the simulations and the demos.
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export const FAKE_PROVIDER_MODELS = ['sim/standard', 'sim/strong'] as const
/** The marks a person writes in a question to see a slow run and a failed one. */
export const SLOW_MARK = '[lenta]'
export const FAILING_MARK = '[errore]'

const SEARCHES = ['search_project_texts', 'search_mail', 'search_records']
const FINAL = 'final_answer'
const MARKS = /\[(lenta|errore)\]/gi
const QUESTION_CHARS = 300
const QUOTE_CHARS = 200
const QUOTE_MIN_CHARS = 12
const PASSAGES_CITED = 4
const PLACEHOLDER = 'simulato'
const NOTHING_FOUND =
  'Risposta simulata: nelle fonti del progetto che posso leggere non trovo nulla su questo.'
const NOTHING_FOUND_MISSING = 'Nessuna fonte del progetto risponde a questa richiesta.'
const FOUND = 'Risposta simulata (nessun modello vero). Dalle fonti del progetto:'

type Message = { role: string; content?: string | null }
type Schema = {
  const?: unknown
  enum?: unknown[]
  anyOf?: Schema[]
  type?: string | string[]
  required?: string[]
  properties?: Record<string, Schema>
  items?: Schema
  minItems?: number
  minimum?: number
  exclusiveMinimum?: number
}
type Tool = { function: { name: string; parameters?: Schema } }
export type FakeProviderRequest = { model: string; messages: Message[]; tools?: Tool[] }
type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }
export type FakeProviderReply = {
  model: string
  choices: [{ message: { content: null; tool_calls: ToolCall[] }; finish_reason: 'tool_calls' }]
  usage: { prompt_tokens: number; completion_tokens: number }
}

/** The smallest value a schema accepts: what a final answer nobody can write is filled with. */
function instanceOf(schema: Schema): unknown {
  if (schema.const !== undefined) return schema.const
  if (schema.enum) return schema.enum[0]
  if (schema.anyOf?.[0]) return instanceOf(schema.anyOf[0])
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type
  if (type === 'object') {
    return Object.fromEntries(
      (schema.required ?? []).map((name) => [name, instanceOf(schema.properties?.[name] ?? {})]),
    )
  }
  if (type === 'array') {
    return Array.from({ length: schema.minItems ?? 0 }, () => instanceOf(schema.items ?? {}))
  }
  if (type === 'number' || type === 'integer') {
    return schema.minimum ?? (schema.exclusiveMinimum ?? 0) + 1
  }
  if (type === 'boolean') return false
  if (type === 'null') return null
  return PLACEHOLDER
}

type Passage = { document: string; page?: number; quote: string }

/** The first sentence of each text the searches gave, with the text it is of: one per text. */
function passagesOf(messages: readonly Message[]): Passage[] {
  const found: Passage[] = []
  for (const message of messages) {
    if (message.role !== 'tool' || !message.content) continue
    for (const block of message.content.split(/^## /m).slice(1)) {
      const [id = '', title = '', ...rest] = block.split('\n')
      const document = id.trim()
      if (!/^[a-z]+:.+/.test(document) || found.some((passage) => passage.document === document)) {
        continue
      }
      const line = rest
        .map((candidate) => candidate.trim())
        .find(
          (candidate) =>
            candidate.length >= QUOTE_MIN_CHARS &&
            !candidate.startsWith('#') &&
            !candidate.startsWith('---'),
        )
      if (!line) continue
      const stop = line.indexOf('. ')
      const quote = (stop >= QUOTE_MIN_CHARS ? line.slice(0, stop + 1) : line).slice(0, QUOTE_CHARS)
      const page = /, p\. (\d+)$/.exec(title.trim())?.[1]
      found.push({ document, ...(page ? { page: Number(page) } : {}), quote })
    }
  }
  return found.slice(0, PASSAGES_CITED)
}

const call = (id: string, name: string, args: unknown): ToolCall => ({
  id,
  type: 'function',
  function: { name, arguments: JSON.stringify(args) },
})

const reply = (model: string, calls: ToolCall[]): FakeProviderReply => ({
  model,
  choices: [{ message: { content: null, tool_calls: calls }, finish_reason: 'tool_calls' }],
  usage: { prompt_tokens: 1200, completion_tokens: 150 },
})

/**
 * What the fake answers to one request of a run: first every search it is offered, then the
 * final answer. `turn` tells the calls of one request from those of another.
 */
export function fakeProviderReply(request: FakeProviderRequest, turn = 1): FakeProviderReply {
  const tools = request.tools ?? []
  const offered = tools.map((tool) => tool.function.name)
  const asked = request.messages
    .filter((message) => message.role === 'user')
    .map((message) => message.content ?? '')
    .join('\n')
  const searches = SEARCHES.filter((name) => offered.includes(name))
  const read = request.messages.some((message) => message.role === 'tool')
  if (!read && searches.length > 0) {
    const question = asked.replace(MARKS, '').trim().slice(0, QUESTION_CHARS)
    return reply(
      request.model,
      searches.map((name, index) => call(`sim_${turn}_${index}`, name, { question })),
    )
  }
  const schema = tools.find((tool) => tool.function.name === FINAL)?.function.parameters ?? {}
  const made = instanceOf(schema) as Record<string, unknown>
  if (schema.properties?.citations && schema.properties?.text) {
    const passages = passagesOf(request.messages)
    const lines = passages.map((passage, index) => `- ${passage.quote} [${index + 1}]`)
    made.citations = passages.map((passage, index) => ({
      kind: 'document',
      n: index + 1,
      ...passage,
    }))
    made.text = passages.length === 0 ? NOTHING_FOUND : `${FOUND}\n\n${lines.join('\n')}`
    made.missing = passages.length === 0 ? [NOTHING_FOUND_MISSING] : []
  }
  return reply(request.model, [call(`sim_${turn}_${FINAL}`, FINAL, made)])
}

export type FakeProviderOptions = {
  /** Where it listens. Default: a free port of this computer. */
  listen?: { host: string; port: number }
  /** How long an answer takes, and one asked with the slow mark. */
  delayMs?: number
  slowMs?: number
}

const DEFAULT_DELAY_MS = 1500
const DEFAULT_SLOW_MS = 60_000

/** Starts the fake provider; `baseUrl` is what OCTO_LLM_BASE_URL is set to. */
export async function startFakeProvider(options: FakeProviderOptions = {}): Promise<{
  baseUrl: string
  close(): Promise<void>
}> {
  const delayMs = options.delayMs ?? DEFAULT_DELAY_MS
  const slowMs = options.slowMs ?? DEFAULT_SLOW_MS
  let turns = 0
  const server = createServer(async (request, response) => {
    const send = (status: number, value: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(value))
    }
    if (request.method === 'GET' && request.url === '/v1/models') {
      const data = FAKE_PROVIDER_MODELS.map((id) => ({ id, object: 'model' }))
      return send(200, { object: 'list', data })
    }
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
      return send(404, { error: { message: 'the fake provider has nothing here' } })
    }
    let text = ''
    for await (const chunk of request) text += chunk
    try {
      const body = JSON.parse(text) as FakeProviderRequest
      const said = JSON.stringify(body.messages).toLowerCase()
      if (said.includes(FAILING_MARK)) {
        return send(500, { error: { message: 'simulated failure of the provider' } })
      }
      await new Promise((resolve) =>
        setTimeout(resolve, said.includes(SLOW_MARK) ? slowMs : delayMs),
      )
      turns += 1
      return send(200, fakeProviderReply(body, turns))
    } catch (error) {
      return send(400, { error: { message: String(error) } })
    }
  })
  const { host, port } = options.listen ?? { host: '127.0.0.1', port: 0 }
  await new Promise<void>((resolve) => server.listen(port, host, resolve))
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
