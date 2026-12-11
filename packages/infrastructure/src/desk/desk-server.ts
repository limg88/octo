import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import type { Desk, DeskTool } from '@octo/application'
import { DomainError } from '@octo/domain'

/** Only this computer: the desk is for the runs the worker itself starts. */
const LOOPBACK = '127.0.0.1'
const PATH = '/mcp'
const CREDENTIAL_BYTES = 32
const BEARER = /^Bearer (.+)$/
/** A call of a tool is a question or a name: nothing near this size is one. */
const MAX_BODY_BYTES = 256 * 1024
const IDENTITY = { name: 'octo-desk', version: '1' }
const UNAUTHORIZED = 401
const NOT_FOUND = 404
const METHOD_NOT_ALLOWED = 405
const BAD_REQUEST = 400

export type DeskServer = Desk & { close(): Promise<void> }

export type DeskServerOptions = {
  /** The port to listen on; absent: one the system gives. */
  port?: number
  /** Told what a tool threw: the run is only told that the tool failed. */
  report?: (error: unknown) => void
}

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean }

const said = (text: string, isError = false): ToolResult => ({
  content: [{ type: 'text', text }],
  ...(isError ? { isError } : {}),
})

/** What a run is told when a tool gave nothing: the reason by its code, never the detail. */
function failureText(tool: string, error: unknown): string {
  const reason = error instanceof DomainError ? error.code : 'failed'
  return `The tool ${tool} could not answer (${reason}).`
}

/** The MCP side of one request: the tools of the run whose credential came with it. */
function serverFor(tools: readonly DeskTool[], report: (error: unknown) => void): Server {
  const server = new Server(IDENTITY, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(({ name, description, input }) => ({
      name,
      description,
      inputSchema: input,
    })),
  }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const tool = tools.find(({ name }) => name === params.name)
    if (!tool) return said(`There is no tool ${params.name} here.`, true)
    try {
      return said(await tool.call(params.arguments ?? {}))
    } catch (error) {
      report(error)
      return said(failureText(tool.name, error), true)
    }
  })
  return server
}

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) throw new Error('too large')
    chunks.push(chunk as Buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

const refuse = (response: ServerResponse, status: number): void => {
  response.writeHead(status).end()
}

/**
 * The desk of the worker: an MCP server on this computer alone, where a run of the model asks
 * for what the worker reads on its behalf. Each run is opened with its own tools and a
 * credential made for it; a request without a living credential is refused before any tool is
 * looked at. Nothing is kept between requests.
 */
export async function startDeskServer(options: DeskServerOptions = {}): Promise<DeskServer> {
  const runs = new Map<string, readonly DeskTool[]>()
  const report = options.report ?? (() => {})

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (new URL(request.url ?? '/', `http://${LOOPBACK}`).pathname !== PATH) {
      return refuse(response, NOT_FOUND)
    }
    const credential = BEARER.exec(request.headers.authorization ?? '')?.[1]
    const tools = credential === undefined ? undefined : runs.get(credential)
    if (tools === undefined) return refuse(response, UNAUTHORIZED)
    if (request.method !== 'POST') return refuse(response, METHOD_NOT_ALLOWED)
    const body = await bodyOf(request).catch(() => undefined)
    if (body === undefined) return refuse(response, BAD_REQUEST)
    const server = serverFor(tools, report)
    // No session, since no id generator is given: every request stands alone, and is of the
    // run its credential names.
    const transport = new StreamableHTTPServerTransport()
    response.on('close', () => void server.close())
    await server.connect(transport)
    await transport.handleRequest(request, response, body)
  }

  const http = createServer((request, response) => {
    answer(request, response).catch((error) => {
      report(error)
      if (!response.headersSent) refuse(response, BAD_REQUEST)
    })
  })
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(options.port ?? 0, LOOPBACK, resolve)
  })
  const { port } = http.address() as AddressInfo
  const url = `http://${LOOPBACK}:${port}${PATH}`

  return {
    open(tools) {
      const credential = randomBytes(CREDENTIAL_BYTES).toString('base64url')
      runs.set(credential, tools)
      return {
        access: { url, credential, tools: tools.map(({ name }) => name) },
        close: () => void runs.delete(credential),
      }
    },
    close: () =>
      new Promise<void>((resolve) => {
        runs.clear()
        http.close(() => resolve())
        http.closeAllConnections()
      }),
  }
}
