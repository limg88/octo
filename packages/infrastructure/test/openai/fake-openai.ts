// A fake OpenAI-compatible server for the tests and the demos: it plays a script of answers, in
// order, and keeps every request it was sent. No real model is ever reached.
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

export type ScriptedReply =
  | { status?: number; body: unknown }
  /** Never answers: for the tests of a request that is cancelled or takes too long. */
  | { hang: true }

export type RecordedRequest = { method: string; path: string; auth: string; body: unknown }

export type FakeOpenAi = {
  url: string
  requests: RecordedRequest[]
  close(): Promise<void>
}

export type FakeOpenAiOptions = { script: ScriptedReply[]; models?: string[] }

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  const text = Buffer.concat(chunks).toString('utf8')
  return text === '' ? null : JSON.parse(text)
}

export async function startFakeOpenAi(options: FakeOpenAiOptions): Promise<FakeOpenAi> {
  const requests: RecordedRequest[] = []
  const script = [...options.script]
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://fake').pathname
    const body = await bodyOf(request)
    requests.push({
      method: request.method ?? '',
      path,
      auth: request.headers.authorization ?? '',
      body,
    })
    if (request.method === 'GET' && path.endsWith('/models')) {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ data: (options.models ?? []).map((id) => ({ id })) }))
      return
    }
    const reply = script.shift()
    if (!reply) {
      response.writeHead(500, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: { message: 'the script has no more answers' } }))
      return
    }
    if ('hang' in reply) return
    response.writeHead(reply.status ?? 200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(reply.body))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}/v1`,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}

let callNumber = 0

/** An answer of the model that calls one tool with these arguments. */
export function callsTool(name: string, args: unknown, model = 'fake-model'): ScriptedReply {
  callNumber += 1
  return {
    body: {
      model,
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: `call_${callNumber}`,
                type: 'function',
                function: {
                  name,
                  arguments: typeof args === 'string' ? args : JSON.stringify(args),
                },
              },
            ],
          },
          finish_reason: 'tool_calls',
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 10 },
    },
  }
}

/** An answer of the model that writes text and calls nothing. */
export function writes(text: string, finish = 'stop'): ScriptedReply {
  return {
    body: {
      model: 'fake-model',
      choices: [{ message: { content: text }, finish_reason: finish }],
      usage: { prompt_tokens: 50, completion_tokens: 5 },
    },
  }
}
