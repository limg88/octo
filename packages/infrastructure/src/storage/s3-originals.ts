import { createHash } from 'node:crypto'
import type { OriginalPut, OriginalStore, StoredOriginal } from '@octo/application'
import { type S3Access, type S3Request, signedRequest } from './s3-request.ts'

const SHA256_HEADER = 'x-amz-meta-sha256'
/** Revisions in a key sort as numbers do: 000001, 000002… */
const REVISION_DIGITS = 6
const LIST_TYPE = '2'
const HTTP_NOT_FOUND = 404
const HTTP_CONFLICT = 409
const XML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
}

/** A failure of the storage, with what it answered: told at the boundary, never swallowed. */
export class ObjectStorageError extends Error {
  readonly status: number
  constructor(status: number, what: string) {
    super(`the object storage answered ${status} to ${what}`)
    this.status = status
  }
}

const segment = (value: string): string => encodeURIComponent(value)
const prefixOf = (projectId: string, id?: string): string =>
  id === undefined ? `${segment(projectId)}/` : `${segment(projectId)}/${segment(id)}/`
const keyOf = (projectId: string, id: string, revision: number): string =>
  `${prefixOf(projectId, id)}${String(revision).padStart(REVISION_DIGITS, '0')}`

const unescapeXml = (text: string): string =>
  text.replace(/&(amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity] ?? entity)
const tagOf = (xml: string, tag: string): string | null => {
  const found = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1]
  return found === undefined ? null : unescapeXml(found)
}

type Listed = { key: string; size: number }

/**
 * The originals of the projects in an S3-compatible storage (SeaweedFS in `deploy/compose.yml`):
 * one object per revision, under project/id/revision, with the hash of its content. The bucket
 * is made on the first write when it is not there.
 */
export function createS3OriginalStore(
  access: S3Access,
  fetcher: typeof fetch = globalThis.fetch,
  clock: () => Date = () => new Date(),
): OriginalStore {
  let bucketReady: Promise<void> | null = null

  async function send(request: S3Request, accepted: number[] = []): Promise<Response> {
    const { url, init } = signedRequest(access, request, clock())
    const response = await fetcher(url, init)
    if (!response.ok && !accepted.includes(response.status)) {
      throw new ObjectStorageError(response.status, `${request.method} ${request.key || '/'}`)
    }
    return response
  }

  const ensureBucket = (): Promise<void> => {
    bucketReady ??= send({ method: 'PUT', key: '' }, [HTTP_CONFLICT]).then(
      () => undefined,
      (error: unknown) => {
        bucketReady = null
        throw error
      },
    )
    return bucketReady
  }

  async function listed(prefix: string): Promise<Listed[]> {
    const found: Listed[] = []
    let token: string | null = null
    do {
      const query: Record<string, string> = { 'list-type': LIST_TYPE, prefix }
      if (token !== null) query['continuation-token'] = token
      const response = await send({ method: 'GET', key: '', query }, [HTTP_NOT_FOUND])
      if (response.status === HTTP_NOT_FOUND) return []
      const xml = await response.text()
      for (const [, entry = ''] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const key = tagOf(entry, 'Key')
        if (key !== null) found.push({ key, size: Number(tagOf(entry, 'Size')) })
      }
      token = tagOf(xml, 'IsTruncated') === 'true' ? tagOf(xml, 'NextContinuationToken') : null
    } while (token !== null)
    return found
  }

  const originalOf = ({ key, size }: Listed): StoredOriginal | null => {
    const [project, id, revision] = key.split('/')
    if (project === undefined || id === undefined || revision === undefined) return null
    return { id: decodeURIComponent(id), revision: Number(revision), size }
  }

  async function latest(projectId: string, id: string): Promise<number> {
    const revisions = (await listed(prefixOf(projectId, id))).map(originalOf)
    return Math.max(0, ...revisions.map((original) => original?.revision ?? 0))
  }

  return {
    async put(projectId, id, bytes): Promise<OriginalPut> {
      await ensureBucket()
      const sha256 = createHash('sha256').update(bytes).digest('hex')
      const before = await latest(projectId, id)
      if (before > 0) {
        const head = await send({ method: 'HEAD', key: keyOf(projectId, id, before) })
        if (head.headers.get(SHA256_HEADER) === sha256) {
          return { revision: before, sha256, size: bytes.byteLength, outcome: 'unchanged' }
        }
      }
      const revision = before + 1
      await send({
        method: 'PUT',
        key: keyOf(projectId, id, revision),
        body: bytes,
        headers: { [SHA256_HEADER]: sha256, 'content-type': 'application/octet-stream' },
      })
      return {
        revision,
        sha256,
        size: bytes.byteLength,
        outcome: before > 0 ? 'changed' : 'added',
      }
    },

    async get(projectId, id, revision) {
      const asked = revision ?? (await latest(projectId, id))
      if (asked < 1) return null
      const response = await send({ method: 'GET', key: keyOf(projectId, id, asked) }, [
        HTTP_NOT_FOUND,
      ])
      if (response.status === HTTP_NOT_FOUND) return null
      return new Uint8Array(await response.arrayBuffer())
    },

    async list(projectId) {
      return (await listed(prefixOf(projectId)))
        .map(originalOf)
        .filter((original): original is StoredOriginal => original !== null)
    },
  }
}
