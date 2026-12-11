import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getJson } from '../src/entra/authority.ts'

describe('an answer of the sign-in that refuses', () => {
  let server: Server
  let address: URL

  beforeAll(async () => {
    server = createServer((request, response) => {
      const said =
        request.url === '/codice'
          ? { error: 'invalid_request', error_description: 'AADSTS9002327: Tokens issued for…' }
          : request.url === '/tipo'
            ? { error: 'invalid_grant', error_description: 'senza codice' }
            : { error: '<script>', error_description: 'niente' }
      response.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify(said))
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    address = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  })
  afterAll(() => server.close())

  it('keeps the code the organization gave, and nothing else of its words', async () => {
    const message = (path: string) =>
      getJson(new URL(path, address)).then(
        () => 'accepted',
        (error: Error) => error.message,
      )

    expect(await message('/codice')).toBe('sign_in_failed: status 400 AADSTS9002327')
    expect(await message('/tipo')).toBe('sign_in_failed: status 400 invalid_grant')
    expect(await message('/altro')).toBe('sign_in_failed: status 400')
  })
})
