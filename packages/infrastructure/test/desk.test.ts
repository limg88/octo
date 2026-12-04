import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { DeskAccess, DeskTool } from '@octo/application'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createClaudeDeliverableWriter } from '../src/claude/deliverable-writer.ts'
import { deskGrant } from '../src/claude/structured-run.ts'
import { createClaudeCliRunner, type DeskServer, startDeskServer } from '../src/index.ts'

const FAKE_CLAUDE = fileURLToPath(new URL('./fake-claude.mjs', import.meta.url))

const echo = (name: string, says: string): DeskTool => ({
  name,
  description: `Says ${says}`,
  input: { type: 'object', properties: { about: { type: 'string' } }, required: ['about'] },
  call: async (input) => `${says}: ${String(input.about)}`,
})

let desk: DeskServer
const clients: Client[] = []

async function connected(access: Pick<DeskAccess, 'url' | 'credential'>): Promise<Client> {
  const client = new Client({ name: 'test', version: '0' })
  clients.push(client)
  await client.connect(
    new StreamableHTTPClientTransport(new URL(access.url), {
      requestInit: { headers: { authorization: `Bearer ${access.credential}` } },
    }),
  )
  return client
}

const textOf = (result: unknown): string =>
  (result as { content: { text: string }[] }).content.map(({ text }) => text).join('')

beforeEach(async () => {
  desk = await startDeskServer()
})

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close().catch(() => undefined)))
  await desk.close()
})

describe('the desk a run of the model asks the worker through', () => {
  it('listens on this computer alone and gives a run its own tools, by its credential', async () => {
    const { access } = desk.open([echo('search_documents', 'trovato')])
    expect(new URL(access.url).hostname).toBe('127.0.0.1')
    expect(access.tools).toEqual(['search_documents'])

    const client = await connected(access)
    const { tools } = await client.listTools()
    expect(tools.map(({ name }) => name)).toEqual(['search_documents'])
    const result = await client.callTool({ name: 'search_documents', arguments: { about: 'x' } })
    expect(textOf(result)).toBe('trovato: x')
  })

  it('keeps the runs apart: each sees and calls only what it was opened with', async () => {
    const aurora = desk.open([echo('search_documents', 'aurora')])
    const borea = desk.open([echo('read_transcript', 'borea')])
    expect(aurora.access.credential).not.toBe(borea.access.credential)

    const client = await connected(aurora.access)
    expect((await client.listTools()).tools.map(({ name }) => name)).toEqual(['search_documents'])
    const refused = await client.callTool({ name: 'read_transcript', arguments: { about: 'x' } })
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).not.toContain('borea')
  })

  it('refuses who has no credential, a wrong one, or one of a run that ended', async () => {
    const { access, close } = desk.open([echo('search_documents', 'trovato')])
    await expect(connected({ url: access.url, credential: 'wrong' })).rejects.toThrow()
    const bare = await fetch(access.url, { method: 'POST', body: '{}' })
    expect(bare.status).toBe(401)

    close()
    await expect(connected(access)).rejects.toThrow()
  })

  it('tells a tool that failed as a failure of the tool, without what went wrong inside', async () => {
    const { access } = desk.open([
      {
        ...echo('search_documents', 'trovato'),
        call: async () => {
          throw new Error('token abc123 refused by https://galley.example')
        },
      },
    ])
    const client = await connected(access)
    const result = await client.callTool({ name: 'search_documents', arguments: { about: 'x' } })
    expect(result.isError).toBe(true)
    expect(textOf(result)).not.toContain('abc123')
  })
})

// Windows has no modes to give a file: there it is the folder of the user that keeps the file
// from the others, and every file reads as 666.
const OWNER_ONLY_MODE = process.platform === 'win32' ? 'mode:666' : 'mode:600'

describe('what a run is granted when it has a desk', () => {
  it('adds the tools of the desk by name and the desk as the only connector', () => {
    const access: DeskAccess = {
      url: 'http://127.0.0.1:4100/mcp',
      credential: 's3cret',
      tools: ['search_documents'],
    }
    const base = { tools: ['Read'], allowed: ['Read'], more: ['--x'] }
    const grant = deskGrant(base, access)

    expect(grant.tools).toEqual(['Read'])
    expect(grant.allowed).toEqual(['Read', 'mcp__octo__search_documents'])
    // The credential is never among the arguments, which any user of the computer can list.
    expect(grant.more).toEqual(['--x'])
    expect(JSON.parse(grant.connectors ?? '')).toEqual({
      mcpServers: {
        octo: {
          type: 'http',
          url: access.url,
          headers: { Authorization: 'Bearer s3cret' },
        },
      },
    })
    // Without a desk the grant is what it was.
    expect(deskGrant(base, undefined)).toBe(base)
  })

  it('hands the credential to the CLI in a file of this user alone, gone when the run ends', async () => {
    const project = await mkdtemp(join(tmpdir(), 'octo-desk-run-'))
    const runner = createClaudeCliRunner({
      command: process.execPath,
      prefixArgs: [FAKE_CLAUDE],
      env: process.env,
    })
    const draft = await runner.ask({
      projectFolder: project,
      question: '#sportello',
      desk: { url: 'http://127.0.0.1:4100/mcp', credential: 's3cret', tools: ['search_documents'] },
    })
    await rm(project, { recursive: true, force: true })

    const [file, ...rest] = draft.missing
    expect(rest).toEqual([OWNER_ONLY_MODE, 'in-args:false', 'allowed:true'])
    expect(existsSync((file ?? '').replace('file:', ''))).toBe(false)
  })

  it('launches the draft of a deliverable with the desk too, the credential in the same file', async () => {
    const project = await mkdtemp(join(tmpdir(), 'octo-desk-draft-'))
    const writer = createClaudeDeliverableWriter({
      command: process.execPath,
      prefixArgs: [FAKE_CLAUDE],
      env: process.env,
    })
    const kind = { id: 'nota', title: 'Nota', audience: 'internal', fields: [] } as never
    const request = { projectFolder: project, kind, projectInstructions: null, revision: null }
    const draft = await writer.draft({
      ...request,
      inputs: { tema: '#sportello' },
      desk: { url: 'http://127.0.0.1:4100/mcp', credential: 's3cret', tools: ['search_documents'] },
    })
    const [file, ...rest] = draft.missing
    expect(rest).toEqual([OWNER_ONLY_MODE, 'in-args:false', 'allowed:true'])
    expect(existsSync((file ?? '').replace('file:', ''))).toBe(false)
    // Without the desk a draft has no connector at all.
    const plain = await writer.draft({ ...request, inputs: { tema: 'consegna' } })
    await rm(project, { recursive: true, force: true })
    expect(plain.missing.join()).not.toContain('file:')
  })
})
