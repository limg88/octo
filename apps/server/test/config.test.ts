import { describe, expect, it } from 'vitest'
import { serverConfigOf } from '../src/config.ts'

const ENV = {
  OCTO_DATABASE_URL: 'postgres://octo:segreto@db:5432/octo',
  OCTO_ENTRA_AUTHORITY: 'https://login.example/t-1/v2.0',
  OCTO_ENTRA_TENANT_ID: 't-1',
  OCTO_API_AUDIENCE: 'octo-api',
}

describe('the configuration of the server', () => {
  it('is read from the environment, with the defaults that are not secrets', () => {
    expect(serverConfigOf(ENV)).toEqual({
      databaseUrl: ENV.OCTO_DATABASE_URL,
      access: {
        authority: ENV.OCTO_ENTRA_AUTHORITY,
        tenantId: 't-1',
        audience: 'octo-api',
        scope: 'octo.access',
      },
      allowLoopbackAuthority: false,
      host: '0.0.0.0',
      port: 8080,
    })
  })

  it('takes what a demo sets', () => {
    const config = serverConfigOf({
      ...ENV,
      OCTO_API_SCOPE: 'altro.permesso',
      OCTO_HOST: '127.0.0.1',
      OCTO_PORT: '9090',
      OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
    })

    expect(config.access.scope).toBe('altro.permesso')
    expect([config.host, config.port, config.allowLoopbackAuthority]).toEqual([
      '127.0.0.1',
      9090,
      true,
    ])
  })

  it('names what is missing or wrong, and never a value', () => {
    const wrong = { ...ENV, OCTO_DATABASE_URL: undefined, OCTO_PORT: 'ottanta' }

    expect(() => serverConfigOf(wrong)).toThrow(
      'The server is not configured: check OCTO_DATABASE_URL, OCTO_PORT',
    )
  })
})
