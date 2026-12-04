import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createS3OriginalStore, ObjectStorageError } from '../../src/storage/s3-originals.ts'
import { encodeRfc3986, type S3Access } from '../../src/storage/s3-request.ts'

const ENV_FILE = fileURLToPath(new URL('../../../../.env.local', import.meta.url))

/** The test storage of `pnpm db:setup`: one bucket, a project of its own for each test. */
function testAccess(): S3Access {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE)
  const endpoint = process.env.OCTO_TEST_S3_URL
  if (!endpoint) throw new Error('The storage tests need OCTO_TEST_S3_URL: run `pnpm db:setup`')
  return {
    endpoint,
    region: 'us-east-1',
    bucket: 'octo-test',
    accessKey: 'octo-test',
    secretKey: 'octo-test-only',
  }
}

const project = (): string => `progetto-${randomBytes(4).toString('hex')}`
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const textOf = (data: Uint8Array | null): string | null =>
  data === null ? null : new TextDecoder().decode(data)

describe('the originals in an S3-compatible storage (SeaweedFS of the tests)', () => {
  it('keeps a revision per content, by project and id, and reads any of them', async () => {
    const store = createS3OriginalStore(testAccess())
    const [aurora, borea] = [project(), project()]
    const id = 'allegati/Offerta finale (v2) + costi.xlsx'
    expect(await store.get(aurora, id)).toBeNull()
    expect(await store.list(aurora)).toEqual([])
    expect(await store.put(aurora, id, bytes('prima'))).toMatchObject({
      revision: 1,
      outcome: 'added',
      size: 5,
    })
    expect(await store.put(aurora, id, bytes('prima'))).toMatchObject({
      revision: 1,
      outcome: 'unchanged',
    })
    expect(await store.put(aurora, id, bytes('seconda'))).toMatchObject({
      revision: 2,
      outcome: 'changed',
    })
    await store.put(borea, id, bytes('altro progetto'))
    expect(textOf(await store.get(aurora, id))).toBe('seconda')
    expect(textOf(await store.get(aurora, id, 1))).toBe('prima')
    expect(await store.get(aurora, id, 3)).toBeNull()
    expect(await store.list(aurora)).toEqual([
      { id, revision: 1, size: 5 },
      { id, revision: 2, size: 7 },
    ])
  })

  it('refuses a key it does not know', async () => {
    const store = createS3OriginalStore({ ...testAccess(), secretKey: 'sbagliata' })
    await expect(store.put('aurora', 'x', bytes('x'))).rejects.toThrow(ObjectStorageError)
  })
})

describe('the requests to the storage', () => {
  const access: S3Access = {
    endpoint: 'http://objects.test:8333',
    region: 'us-east-1',
    bucket: 'octo',
    accessKey: 'k',
    secretKey: 's',
  }

  it('encodes as the signature asks', () => {
    expect(encodeRfc3986("a b!'()*/")).toBe('a%20b%21%27%28%29%2A%2F')
  })

  it('follows the pages of a long list and reads the entities of the keys', async () => {
    const asked: string[] = []
    const page = (keys: string[], next: string | null) =>
      `<ListBucketResult>${keys.map((key) => `<Contents><Key>${key}</Key><Size>3</Size></Contents>`).join('')}<IsTruncated>${next !== null}</IsTruncated>${next ? `<NextContinuationToken>${next}</NextContinuationToken>` : ''}</ListBucketResult>`
    const fetcher = (async (url: string) => {
      asked.push(url)
      return new Response(
        url.includes('continuation-token')
          ? page(['aurora/b%26c/000001'], null)
          : page(['aurora/a/000001', 'malformed'], 'pagina&amp;2'),
      )
    }) as typeof fetch
    const store = createS3OriginalStore(access, fetcher)
    expect(await store.list('aurora')).toEqual([
      { id: 'a', revision: 1, size: 3 },
      { id: 'b&c', revision: 1, size: 3 },
    ])
    expect(asked[1]).toContain('continuation-token=pagina%262')
  })

  it('says what the storage answered, and makes the bucket again after a failure', async () => {
    let bucketTries = 0
    const fetcher = (async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT' && new URL(url).pathname === '/octo') {
        bucketTries += 1
        return new Response('', { status: bucketTries === 1 ? 500 : 409 })
      }
      if (init?.method === 'GET' && new URL(url).pathname === '/octo') {
        return new Response('', { status: 404 })
      }
      return new Response('', { status: 200 })
    }) as typeof fetch
    const store = createS3OriginalStore(access, fetcher)
    await expect(store.put('aurora', 'x', bytes('x'))).rejects.toMatchObject({ status: 500 })
    expect(await store.put('aurora', 'x', bytes('x'))).toMatchObject({ outcome: 'added' })
    expect(await store.get('aurora', 'x')).toBeNull()
  })
})
