// Brings a project that lives in a folder of a computer to the server, through the one contract
// of ingestion, and checks what arrived: the same files, the same contents, links that still lead
// somewhere. It reads the folder and never writes in it.
import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, posix } from 'node:path'
import {
  type AcquisitionOutcome,
  type EvidencePart,
  evidencePathOf,
  IMPORT_SOURCE,
  type RegisteredEvidence,
} from '@octo/domain'

/** The ingestion of a shared project as a client reaches it. */
export type IngestionClient = {
  open(id: string, input: { source: string; mode: 'full' | 'partial' }): Promise<void>
  upload(
    id: string,
    part: Pick<EvidencePart, 'path' | 'sha256'>,
    content: Uint8Array,
  ): Promise<void>
  confirm(
    id: string,
    expected: readonly Pick<EvidencePart, 'path' | 'sha256'>[],
  ): Promise<AcquisitionOutcome>
  register(): Promise<RegisteredEvidence[]>
}

export type HttpIngestionOptions = {
  /** Where the server is. */
  origin: string
  projectId: string
  /** The token of who imports, as the sign-in of the organization gave it. */
  token: () => string
  fetch?: typeof fetch
}

/** The ingestion of the server over HTTP. A refusal is an error that carries the server's code. */
export function createHttpIngestionClient(options: HttpIngestionOptions): IngestionClient {
  const send = options.fetch ?? fetch
  const base = `${options.origin}/api/projects/${encodeURIComponent(options.projectId)}`
  async function call<T>(method: string, path: string, body?: Uint8Array | object): Promise<T> {
    const binary = body instanceof Uint8Array
    const response = await send(`${base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${options.token()}`,
        ...(body === undefined
          ? {}
          : { 'content-type': binary ? 'application/octet-stream' : 'application/json' }),
      },
      ...(body === undefined
        ? {}
        : { body: binary ? (body as RequestInit['body'] & Uint8Array) : JSON.stringify(body) }),
    })
    const answer = (await response.json().catch(() => null)) as { error?: string } | null
    if (!response.ok) throw new Error(`the server refused: ${answer?.error ?? response.status}`)
    return answer as T
  }
  const of = (id: string): string => `/acquisitions/${encodeURIComponent(id)}`

  return {
    async open(id, input) {
      // An import is opened where the server asks who may configure the project.
      const imported = input.source === IMPORT_SOURCE
      await call('PUT', imported ? `/imports/${encodeURIComponent(id)}` : of(id), input)
    },
    async upload(id, part, content) {
      const query = new URLSearchParams({ path: part.path, sha256: part.sha256 })
      await call('PUT', `${of(id)}/parts?${query}`, content)
    },
    confirm: (id, expected) => call('POST', `${of(id)}/confirm`, { parts: expected }),
    register: () => call('GET', '/evidence'),
  }
}

/** What a system leaves in a folder that is not of the project. */
const NOT_OF_THE_PROJECT = new Set([
  '.DS_Store',
  'Thumbs.db',
  'desktop.ini',
  '.git',
  'node_modules',
])
/** Larger files are left on the computer and named in the report: nothing is cut. */
export const MAX_IMPORTED_BYTES = 50 * 1024 * 1024
const MARKDOWN = /\.md$/i
/** A link of Markdown to something of the folder: `[text](target)`, without its title. */
const LINK = /\]\(\s*(?:<([^>]+)>|([^)\s]+))(?:\s+"[^"]*")?\s*\)/g
const ELSEWHERE = /^([a-z][a-z0-9+.-]*:|#|\/\/)/i

type LocalFile = { path: string; file: string; size: number }

async function filesOf(folder: string, under = ''): Promise<LocalFile[]> {
  const found: LocalFile[] = []
  for (const entry of await readdir(join(folder, under), { withFileTypes: true })) {
    if (NOT_OF_THE_PROJECT.has(entry.name)) continue
    const path = under === '' ? entry.name : `${under}/${entry.name}`
    if (entry.isDirectory()) found.push(...(await filesOf(folder, path)))
    // Only real files: a link could lead out of the folder.
    else if (entry.isFile()) {
      const file = join(folder, path)
      found.push({ path, file, size: (await stat(file)).size })
    }
  }
  return found.sort((a, b) => (a.path < b.path ? -1 : 1))
}

/** The targets of the links of a Markdown text that point inside the folder, from its file. */
export function linkedPaths(markdown: string, from: string): string[] {
  const targets: string[] = []
  for (const [, bracketed, plain] of markdown.matchAll(LINK)) {
    const raw = bracketed ?? plain
    if (raw === undefined || ELSEWHERE.test(raw)) continue
    let target: string
    try {
      target = decodeURIComponent(raw.split('#')[0]?.split('?')[0] ?? '')
    } catch {
      target = raw
    }
    if (target === '') continue
    targets.push(
      target.startsWith('/')
        ? target.slice(1)
        : posix.normalize(posix.join(posix.dirname(from), target)),
    )
  }
  return targets
}

export type ImportReport = {
  acquisitionId: string
  /** The files of the folder that were sent. */
  files: number
  outcome: AcquisitionOutcome
  /** Files the register does not hold as the folder has them: none, when the import is whole. */
  mismatched: string[]
  /** Links of the Markdown files of the folder that lead to nothing on the server. */
  brokenLinks: Array<{ from: string; to: string }>
  /** Files left on the computer, each with why. */
  skipped: Array<{ path: string; why: 'too_large' | 'name' }>
}

/**
 * Imports the folder of a project. The acquisition is named after what the folder contains: the
 * same folder imported again is the same acquisition, and a folder that changed is a new one
 * that adds only what differs.
 */
export async function importProject(options: {
  folder: string
  client: IngestionClient
  /** Larger files stay on the computer; the default is `MAX_IMPORTED_BYTES`. */
  maxBytes?: number
}): Promise<ImportReport> {
  const { client } = options
  const skipped: ImportReport['skipped'] = []
  const parts: Array<EvidencePart & { content: Uint8Array }> = []
  const links: Array<{ from: string; to: string }> = []
  for (const local of await filesOf(options.folder)) {
    if (evidencePathOf(local.path) === null) skipped.push({ path: local.path, why: 'name' })
    else if (local.size > (options.maxBytes ?? MAX_IMPORTED_BYTES))
      skipped.push({ path: local.path, why: 'too_large' })
    else {
      const content = await readFile(local.file)
      const sha256 = createHash('sha256').update(content).digest('hex')
      parts.push({ path: local.path, sha256, size: content.byteLength, content })
      if (MARKDOWN.test(local.path)) {
        for (const to of linkedPaths(content.toString('utf8'), local.path)) {
          links.push({ from: local.path, to })
        }
      }
    }
  }
  const expected = parts.map(({ path, sha256 }) => ({ path, sha256 }))
  const naming = createHash('sha256').update(JSON.stringify(expected)).digest('hex')
  const acquisitionId = `import-${naming.slice(0, 32)}`

  await client.open(acquisitionId, { source: IMPORT_SOURCE, mode: 'full' })
  for (const part of parts) {
    await client.upload(acquisitionId, { path: part.path, sha256: part.sha256 }, part.content)
  }
  const outcome = await client.confirm(acquisitionId, expected)

  const registered = new Map((await client.register()).map((evidence) => [evidence.path, evidence]))
  return {
    acquisitionId,
    files: parts.length,
    outcome,
    mismatched: parts
      .filter((part) => registered.get(part.path)?.sha256 !== part.sha256)
      .map((part) => part.path),
    brokenLinks: links.filter((link) => !registered.has(link.to)),
    skipped,
  }
}
