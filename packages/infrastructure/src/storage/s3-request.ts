import { createHash, createHmac } from 'node:crypto'

/** Where an S3-compatible storage is and who reads and writes in it. */
export type S3Access = {
  /** The address of the service, as `http://objects:8333`: path-style addressing. */
  endpoint: string
  region: string
  bucket: string
  accessKey: string
  secretKey: string
}

const ALGORITHM = 'AWS4-HMAC-SHA256'
const SERVICE = 's3'
const TERMINATION = 'aws4_request'
const EMPTY = new Uint8Array()

const sha256Hex = (data: Uint8Array | string): string =>
  createHash('sha256').update(data).digest('hex')
const hmac = (key: Uint8Array | string, data: string): Buffer =>
  createHmac('sha256', key).update(data).digest()

/** Encoded as Signature Version 4 asks: every byte but the unreserved ones. */
export const encodeRfc3986 = (value: string): string =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )

/** `20261204T180000Z`: the time of a signature. */
const amzDateOf = (now: Date): string => now.toISOString().replace(/[:-]|\.\d{3}/g, '')

export type S3Request = {
  method: 'GET' | 'PUT' | 'HEAD'
  /** The key of the object, '' for the bucket itself. */
  key: string
  query?: Record<string, string>
  body?: Uint8Array
  headers?: Record<string, string>
}

/**
 * A request to the storage, signed with Signature Version 4. The key is encoded segment by
 * segment, once, as the signature expects: what is sent is what is signed.
 */
export function signedRequest(
  access: S3Access,
  request: S3Request,
  now: Date,
): { url: string; init: RequestInit } {
  const body = request.body ?? EMPTY
  const path = [access.bucket, ...(request.key === '' ? [] : request.key.split('/'))]
    .map(encodeRfc3986)
    .join('/')
  const query = Object.entries(request.query ?? {})
    .map(([name, value]) => [encodeRfc3986(name), encodeRfc3986(value)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join('&')
  const base = new URL(access.endpoint)
  const url = `${base.origin}/${path}${query === '' ? '' : `?${query}`}`
  const amzDate = amzDateOf(now)
  const day = amzDate.slice(0, 8)
  const payload = sha256Hex(body)
  const headers: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(request.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]),
    ),
    host: base.host,
    'x-amz-content-sha256': payload,
    'x-amz-date': amzDate,
  }
  const names = Object.keys(headers).sort()
  const canonical = [
    request.method,
    `/${path}`,
    query,
    ...names.map((name) => `${name}:${headers[name]?.trim()}`),
    '',
    names.join(';'),
    payload,
  ].join('\n')
  const scope = `${day}/${access.region}/${SERVICE}/${TERMINATION}`
  const toSign = [ALGORITHM, amzDate, scope, sha256Hex(canonical)].join('\n')
  const key = [day, access.region, SERVICE, TERMINATION].reduce<Uint8Array | string>(
    (signing, part) => hmac(signing, part),
    `AWS4${access.secretKey}`,
  )
  const signature = hmac(key, toSign).toString('hex')
  const { host: _host, ...sent } = headers
  return {
    url,
    init: {
      method: request.method,
      headers: {
        ...sent,
        authorization: `${ALGORITHM} Credential=${access.accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
      },
      ...(request.method === 'PUT' ? { body: new Uint8Array(body) } : {}),
    },
  }
}
