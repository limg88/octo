import { describe, expect, it } from 'vitest'
import { originalsConfigOf, remoteConfigOf, serverConfigOf, workerConfigOf } from '../src/config.ts'

const ENV = {
  OCTO_DATABASE_URL: 'postgres://octo:segreto@db:5432/octo',
  OCTO_ENTRA_AUTHORITY: 'https://login.example/t-1/v2.0',
  OCTO_ENTRA_TENANT_ID: 't-1',
  OCTO_API_AUDIENCE: 'octo-api',
  OCTO_DATA_FOLDER: '/dati',
}

describe('the configuration of the server', () => {
  it('is read from the environment, with the defaults that are not secrets', () => {
    expect(serverConfigOf(ENV)).toEqual({
      engine: { provider: null, admins: [], computes: false },
      originals: null,
      databaseUrl: ENV.OCTO_DATABASE_URL,
      access: {
        authority: ENV.OCTO_ENTRA_AUTHORITY,
        tenantId: 't-1',
        audience: 'octo-api',
        scope: 'octo.access',
      },
      allowLoopbackAuthority: false,
      dataFolder: '/dati',
      budget: { monthlyCapUsd: 50, reservationUsd: 0.5 },
      sources: { mainKey: null, devEndpoints: {}, linked: {} },
      readingsCron: '*/15 * * * *',
      web: null,
      webFolder: null,
      publisherKey: null,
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
      OCTO_CALCULATIONS: 'on',
    })

    expect(config.engine.computes).toBe(true)
    expect(config.access.scope).toBe('altro.permesso')
    expect([config.host, config.port, config.allowLoopbackAuthority]).toEqual([
      '127.0.0.1',
      9090,
      true,
    ])
  })

  it('has a web app when the organization registered one', () => {
    const config = serverConfigOf({
      ...ENV,
      OCTO_WEB_CLIENT_ID: 'octo-web',
      OCTO_WEB_API_SCOPE: 'api://octo-api/octo.access',
      OCTO_WEB_FOLDER: '/web',
    })

    expect(config.web).toEqual({
      authority: ENV.OCTO_ENTRA_AUTHORITY,
      clientId: 'octo-web',
      scope: 'api://octo-api/octo.access',
    })
    expect(config.webFolder).toBe('/web')
    expect(serverConfigOf({ ...ENV, OCTO_WEB_CLIENT_ID: 'octo-web' }).web).toBeNull()
    expect(serverConfigOf({ ...ENV, OCTO_WEB_CLIENT_ID: '', OCTO_API_SCOPE: '' })).toMatchObject({
      web: null,
      access: { scope: 'octo.access' },
    })
  })

  it('names what is missing or wrong, and never a value', () => {
    const wrong = { ...ENV, OCTO_DATABASE_URL: undefined, OCTO_PORT: 'ottanta' }

    expect(() => serverConfigOf(wrong)).toThrow(
      'The server is not configured: check OCTO_DATABASE_URL, OCTO_PORT',
    )
  })
})

describe('the configuration of the worker', () => {
  const WORKER = {
    OCTO_DATABASE_URL: ENV.OCTO_DATABASE_URL,
    OCTO_DATA_FOLDER: '/dati',
    OCTO_LLM_API_KEY: 'chiave-del-provider',
  }

  it('is read from the environment: the provider is paid by use, few runs at a time', () => {
    expect(workerConfigOf(WORKER)).toEqual({
      originals: null,
      databaseUrl: ENV.OCTO_DATABASE_URL,
      dataFolder: '/dati',
      budget: { monthlyCapUsd: 50, reservationUsd: 0.5 },
      provider: { apiKey: 'chiave-del-provider', baseUrl: null },
      concurrency: 2,
      sources: { mainKey: null, devEndpoints: {}, linked: {} },
      readingsCron: '*/15 * * * *',
      sandbox: null,
    })
  })

  it('runs calculations only where both runsc and its root are set, as nobody', () => {
    expect(workerConfigOf({ ...WORKER, OCTO_RUNSC: '/usr/bin/runsc' }).sandbox).toBeNull()
    expect(
      workerConfigOf({ ...WORKER, OCTO_RUNSC: '/usr/bin/runsc', OCTO_RUNSC_ROOTFS: '/opt/py' })
        .sandbox,
    ).toEqual({
      runsc: '/usr/bin/runsc',
      rootfs: '/opt/py',
      python: '/usr/local/bin/python3',
      workRoot: '/var/lib/octo/calcoli',
      user: { uid: 65534, gid: 65534 },
    })
  })

  it('takes the address of the provider and the budget when they are set', () => {
    const config = workerConfigOf({
      ...WORKER,
      OCTO_LLM_BASE_URL: 'https://llm.example/v1',
      OCTO_RUN_CONCURRENCY: '4',
      OCTO_LLM_MONTHLY_CAP_USD: '20',
      OCTO_LLM_RESERVATION_USD: '0.25',
    })

    expect(config).toMatchObject({
      provider: { baseUrl: 'https://llm.example/v1' },
      concurrency: 4,
      budget: { monthlyCapUsd: 20, reservationUsd: 0.25 },
    })
  })

  it('reaches a gateway with the token of a subscription, or with no credential at all', () => {
    const { OCTO_LLM_API_KEY: _key, ...bare } = WORKER
    expect(workerConfigOf(bare).provider).toEqual({ apiKey: null, baseUrl: null })
    const seat = { ...bare, OCTO_LLM_OAUTH_TOKEN: 'token-dell-abbonamento' }
    expect(workerConfigOf(seat).provider.apiKey).toBe('token-dell-abbonamento')
    // A key paid by use comes first: the token of a person is the fallback, never the default.
    expect(workerConfigOf({ ...seat, OCTO_LLM_API_KEY: 'chiave' }).provider.apiKey).toBe('chiave')
    expect(
      serverConfigOf({ ...ENV, ...seat, OCTO_LLM_BASE_URL: 'http://127.0.0.1:8080/v1' }).engine
        .provider,
    ).toEqual({ apiKey: 'token-dell-abbonamento', baseUrl: 'http://127.0.0.1:8080/v1' })
    expect(
      serverConfigOf({ ...ENV, OCTO_LLM_BASE_URL: 'http://127.0.0.1:8080/v1' }).engine.provider,
    ).toEqual({ apiKey: null, baseUrl: 'http://127.0.0.1:8080/v1' })
    expect(serverConfigOf({ ...ENV, OCTO_LLM_API_KEY: 'chiave' }).engine.provider).toBeNull()
  })

  it('takes the main key of the credentials and the hours of the readings', () => {
    const key = Buffer.alloc(32, 7)
    const config = workerConfigOf({
      ...WORKER,
      OCTO_MASTER_KEY: key.toString('base64'),
      OCTO_READINGS_CRON: '0 * * * *',
      OCTO_DEV_JIRA_URL: 'http://127.0.0.1:9000',
      OCTO_BRAINY_URL: 'https://brainy.example/api/mcp',
      // Set to nothing, as a compose file passes what it does not have: Galley is not linked.
      OCTO_GALLEY_URL: '',
      OCTO_PUBLIC_URL: 'https://octo.example/',
    })

    expect(config.sources).toEqual({
      mainKey: key,
      devEndpoints: { jira: 'http://127.0.0.1:9000' },
      linked: { brainy: 'https://brainy.example/api/mcp', publicUrl: 'https://octo.example' },
    })
    expect(config.readingsCron).toBe('0 * * * *')
    // The server reads the same line, to tell the page of the day when the next reading is.
    expect(serverConfigOf({ ...ENV, OCTO_READINGS_CRON: '0 * * * *' }).readingsCron).toBe(
      '0 * * * *',
    )
  })

  it('takes a fake system only on this computer: elsewhere it would be sent real credentials', () => {
    expect(() =>
      workerConfigOf({ ...WORKER, OCTO_DEV_JIRA_URL: 'https://jira.altrove.example' }),
    ).toThrow('The worker is not configured: check OCTO_DEV_JIRA_URL')
  })

  it('refuses a main key that is not 32 bytes, without saying it', () => {
    expect(() => workerConfigOf({ ...WORKER, OCTO_MASTER_KEY: 'troppo-corta' })).toThrow(
      'The worker is not configured: check OCTO_MASTER_KEY',
    )
  })
})

describe('the configuration of the remote reader', () => {
  const REMOTE = {
    OCTO_SERVER_URL: 'https://octo.example.test/',
    OCTO_PUBLISHER_KEY: 'k'.repeat(40),
    OCTO_DWSI_HOST: 'dwsi.example.test',
    OCTO_DWSI_DATABASE: 'dwsi',
    OCTO_DWSI_USER: 'octo_ro',
    OCTO_DWSI_PASSWORD: 'segreta',
    OCTO_DWSI_SINCE: '2026-01-01',
  }

  it('is read from the environment of its host, with a verified connection by default', () => {
    expect(remoteConfigOf(REMOTE)).toEqual({
      serverUrl: 'https://octo.example.test',
      publisherKey: 'k'.repeat(40),
      warehouse: {
        host: 'dwsi.example.test',
        port: 5432,
        database: 'dwsi',
        user: 'octo_ro',
        secret: 'segreta',
        tls: 'verify_full',
        since: '2026-01-01',
        targetFolder: '_octo/fonti/NetSuite',
      },
      allowLoopback: false,
    })
  })

  it('names what is missing or wrong, and never a value', () => {
    expect(() =>
      remoteConfigOf({ ...REMOTE, OCTO_PUBLISHER_KEY: 'corta', OCTO_DWSI_SINCE: 'ieri' }),
    ).toThrow('The remote reader is not configured: check OCTO_PUBLISHER_KEY, OCTO_DWSI_SINCE')
  })
})

describe('the storage of the originals', () => {
  it('is kept only with an address and both keys, in the bucket said or the usual one', () => {
    const keys = { OCTO_S3_ACCESS_KEY: 'k', OCTO_S3_SECRET_KEY: 's' }
    expect(originalsConfigOf({ OCTO_S3_URL: 'http://objects:8333', ...keys })).toEqual({
      endpoint: 'http://objects:8333',
      region: 'us-east-1',
      bucket: 'octo-originals',
      accessKey: 'k',
      secretKey: 's',
    })
    expect(originalsConfigOf({ OCTO_S3_URL: 'http://objects:8333' })).toBeNull()
    expect(originalsConfigOf(keys)).toBeNull()
    expect(() => originalsConfigOf({ OCTO_S3_URL: 'non un indirizzo' })).toThrow(/OCTO_S3_URL/)
  })
})
