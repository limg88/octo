import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { SharedLink, SharedLinks, SharingServer } from '@octo/application'
import { DOMAIN_ERROR_CODES, DomainError, type DomainErrorCode, IMPORT_SOURCE } from '@octo/domain'
import { z } from 'zod'
import { readJsonOr, writeJson } from '../fs/json-file.ts'

const LINKS_FILE = 'condivisi.json'
const PRIVATE_FILE_MODE = 0o600
const linksSchema = z.record(
  z.string(),
  z.object({ sharedId: z.string(), sharedMail: z.array(z.string()) }),
)

/** Which projects of this computer are shared, in a file beside the app's own state. */
export function createJsonSharedLinks(dataFolder: string): SharedLinks {
  const file = join(dataFolder, LINKS_FILE)
  const all = async (): Promise<Record<string, SharedLink>> => {
    const parsed = linksSchema.safeParse(await readJsonOr(file, {}))
    return parsed.success ? parsed.data : {}
  }
  return {
    get: async (projectId) => (await all())[projectId] ?? null,
    async set(projectId, link) {
      await writeJson(file, { ...(await all()), [projectId]: link }, PRIVATE_FILE_MODE)
    },
  }
}

export const sha256Of = (content: Uint8Array): string =>
  createHash('sha256').update(content).digest('hex')

export type HttpSharingOptions = {
  /** Where the server is; null: this computer was told of none. */
  origin: () => Promise<string | null>
  /** The token of who is signed in, renewed when it must be; null when nobody is. */
  token: () => Promise<string | null>
  fetch?: typeof fetch
}

const ID_CHARS = 16
const isCode = (code: unknown): code is DomainErrorCode =>
  DOMAIN_ERROR_CODES.includes(code as DomainErrorCode)

/**
 * The server as the desktop app reaches it for who is signed in. A refusal of the server is the
 * DomainError it names; an answer that names none is `feed_failed`.
 */
export function createHttpSharingServer(options: HttpSharingOptions): SharingServer {
  const send = options.fetch ?? fetch
  async function call<T>(method: string, path: string, body?: Uint8Array | object): Promise<T> {
    const origin = await options.origin()
    if (origin === null) throw new DomainError('not_served')
    const token = await options.token()
    if (token === null) throw new DomainError('not_signed_in')
    const binary = body instanceof Uint8Array
    const response = await send(`${origin}/api/projects${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined
          ? {}
          : { 'content-type': binary ? 'application/octet-stream' : 'application/json' }),
      },
      ...(body === undefined
        ? {}
        : { body: binary ? (body as RequestInit['body'] & Uint8Array) : JSON.stringify(body) }),
    })
    const answer = (await response.json().catch(() => null)) as { error?: unknown } | null
    if (!response.ok) throw new DomainError(isCode(answer?.error) ? answer.error : 'feed_failed')
    return answer as T
  }
  const of = (sharedId: string): string => `/${encodeURIComponent(sharedId)}`

  return {
    async create(name, codes) {
      return (await call<{ id: string }>('POST', '', { name, codes })).id
    },

    register: (sharedId) => call('GET', `${of(sharedId)}/evidence`),

    async publish(sharedId, files) {
      const parts = files.map((file) => ({ path: file.path, sha256: sha256Of(file.content) }))
      // Named by what it holds: the same files sent again are the same acquisition.
      const id = `desktop-${sha256Of(new TextEncoder().encode(JSON.stringify(parts))).slice(0, ID_CHARS)}`
      // An import: the settings of the sources travel with the project, for who may configure it.
      await call('PUT', `${of(sharedId)}/imports/${id}`, { source: IMPORT_SOURCE, mode: 'partial' })
      for (const [index, file] of files.entries()) {
        const query = new URLSearchParams(parts[index])
        await call('PUT', `${of(sharedId)}/acquisitions/${id}/parts?${query}`, file.content)
      }
      return call('POST', `${of(sharedId)}/acquisitions/${id}/confirm`, { parts })
    },
  }
}
