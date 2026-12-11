import {
  type Company,
  createAccessPolicy,
  createEngineSettings,
  type Ingestion,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type TicketLedger,
} from '@octo/application'
import { createAccessTokenVerifier, createChatClient } from '@octo/infrastructure'
import {
  createPgAuditLog,
  createPgEngineSettings,
  createPgMemberships,
  createPgProjectRules,
  createPgSharedProjects,
} from '@octo/persistence'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type FakeOpenAi,
  startFakeOpenAi,
} from '../../../packages/infrastructure/test/openai/fake-openai.ts'
import {
  type FakeEntra,
  startFakeEntra,
} from '../../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { buildApp } from '../src/app.ts'
import { serverConfigOf } from '../src/config.ts'
import type { TodayOnServer } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const ADMIN = { id: 'u-admin', name: 'Anna Rossi', email: 'admin@example.test' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }

const SETTINGS = {
  standard: { model: 'modello-standard', effort: null },
  strong: { model: 'modello-forte', effort: 'high' },
  contextWindow: 128_000,
  prices: { 'modello-forte': { input: 3, output: 15 } },
  tasks: { ask: 'standard', write: 'strong', review: 'strong' },
}

describe('the model of the server engine, through the server', () => {
  let entra: FakeEntra
  let provider: FakeOpenAi
  let database: TestDatabase
  let app: FastifyInstance
  let bare: FastifyInstance

  const call = async (
    person: { email: string },
    method: 'GET' | 'PUT',
    body?: object,
    on: FastifyInstance = app,
  ) => {
    const response = await on.inject({
      method,
      url: '/api/engine',
      headers: { authorization: `Bearer ${entra.accessTokenOf(person.email)}` },
      ...(body ? { payload: body } : {}),
    })
    return { status: response.statusCode, body: response.json() }
  }

  beforeAll(async () => {
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: ADMIN,
      others: [PAOLA],
      api: API,
    })
    provider = await startFakeOpenAi({ script: [], models: ['modello-standard', 'modello-forte'] })
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'aurora',
      name: 'Aurora',
      codes: [],
      owners: [PAOLA.email],
    })
    const base = {
      verify: createAccessTokenVerifier({
        config: {
          authority: entra.authority,
          tenantId: TENANT,
          audience: API.audience,
          scope: 'octo.access',
        },
        allowLoopbackAuthority: true,
      }),
      policy: createAccessPolicy({
        memberships: createPgMemberships(database.db),
        audit: createPgAuditLog(database.db),
        now: () => new Date(),
      }),
      projects: createPgSharedProjects(database.db),
      today: {} as TodayOnServer,
      points: {} as SharedPoints,
      ingestion: {} as Ingestion,
      ask: {} as SharedAsk,
      company: {} as Company,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      readings: null,
      tickets: null,
      publisher: null,
      web: null,
      webFolder: null,
    }
    app = buildApp({
      ...base,
      engine: createEngineSettings({
        store: createPgEngineSettings(database.db),
        catalog: createChatClient({ baseUrl: provider.url, apiKey: 'chiave-di-prova' }),
        admins: [ADMIN.id.toUpperCase()],
      }),
      rules: createPgProjectRules(database.db),
      nextReading: () => new Date('2026-12-11T10:15:00Z'),
    })
    bare = buildApp(base)
  })

  afterAll(async () => {
    await app.close()
    await bare.close()
    await database.drop()
    await provider.close()
    await entra.close()
  })

  it('tells anyone signed in when the sources are read next, and nothing where no clock reads them', async () => {
    const asked = async (on: FastifyInstance, token?: string) =>
      on.inject({
        method: 'GET',
        url: '/api/readings/next',
        ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
      })
    const paola = entra.accessTokenOf(PAOLA.email)

    expect((await asked(app, paola)).json()).toEqual({ at: '2026-12-11T10:15:00.000Z' })
    expect((await asked(bare, paola)).json()).toEqual({ at: null })
    expect((await asked(app)).statusCode).toBe(401)
  })

  it('shows the menu of the provider and that nothing is set yet', async () => {
    const { body } = await call(PAOLA, 'GET')
    expect(body).toEqual({
      settings: null,
      editable: false,
      models: ['modello-standard', 'modello-forte'],
      reachable: true,
    })
    expect(provider.requests[0]?.auth).toBe('Bearer chiave-di-prova')
  })

  it('lets only who the configuration names change it', async () => {
    expect(await call(PAOLA, 'PUT', SETTINGS)).toEqual({
      status: 403,
      body: { error: 'access_denied' },
    })
  })

  it('refuses a model the provider does not serve', async () => {
    const { status, body } = await call(ADMIN, 'PUT', {
      ...SETTINGS,
      strong: { model: 'modello-sparito', effort: null },
    })
    expect(status).toBe(400)
    expect(body).toEqual({ error: 'engine_model_not_served' })
  })

  it('keeps the settings in Postgres, without any credential', async () => {
    const { status, body } = await call(ADMIN, 'PUT', SETTINGS)
    expect(status).toBe(200)
    expect(body.editable).toBe(true)
    expect(body.settings.strong).toEqual({ model: 'modello-forte', effort: 'high' })
    const [row] = await database.db.selectFrom('engine_settings').selectAll().execute()
    expect(row?.updated_by).toBe(ADMIN.email)
    expect(JSON.stringify(row?.settings)).not.toContain('chiave-di-prova')
    expect((await call(PAOLA, 'GET')).body.settings.tasks.write).toBe('strong')
  })

  it('says not served on a server with no such page', async () => {
    expect((await call(PAOLA, 'GET', undefined, bare)).body).toEqual({ error: 'not_served' })
  })

  it('keeps the rules of a project, changed by who configures it and read by who works on it', async () => {
    const rules = async (
      person: { email: string },
      method: 'GET' | 'PUT',
      body?: object,
      on: FastifyInstance = app,
    ) => {
      const response = await on.inject({
        method,
        url: '/api/projects/aurora/rules',
        headers: { authorization: `Bearer ${entra.accessTokenOf(person.email)}` },
        ...(body ? { payload: body } : {}),
      })
      return { status: response.statusCode, body: response.json() }
    }
    expect(await rules(PAOLA, 'GET')).toEqual({ status: 200, body: { rules: '' } })
    expect(await rules(PAOLA, 'PUT', { rules: 'Dai del lei.' })).toEqual({
      status: 200,
      body: { rules: 'Dai del lei.' },
    })
    expect((await rules(PAOLA, 'GET')).body).toEqual({ rules: 'Dai del lei.' })
    expect((await rules(PAOLA, 'PUT', { rules: 'r'.repeat(60_001) })).body).toMatchObject({
      error: 'project_rules_invalid',
    })
    expect((await rules(ADMIN, 'PUT', { rules: 'altro' })).status).toBe(403)
    expect((await rules(PAOLA, 'GET', undefined, bare)).body).toMatchObject({ error: 'not_served' })
  })
})

describe('the configuration of the engine', () => {
  const required = {
    OCTO_DATABASE_URL: 'postgres://x',
    OCTO_DATA_FOLDER: '/data',
    OCTO_ENTRA_AUTHORITY: 'https://login.example/t/v2.0',
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: 'octo',
  }

  it('has no provider and no admin until they are set', () => {
    expect(serverConfigOf(required).engine).toEqual({
      provider: null,
      admins: [],
      computes: false,
    })
  })

  it('reads the provider and the admins', () => {
    const { engine } = serverConfigOf({
      ...required,
      OCTO_LLM_API_KEY: 'k',
      OCTO_LLM_BASE_URL: 'https://provider.example/v1',
      OCTO_ENGINE_ADMINS: ' 0a1b-oid, ,2c3d-oid ',
    })
    expect(engine).toEqual({
      provider: { apiKey: 'k', baseUrl: 'https://provider.example/v1' },
      admins: ['0a1b-oid', '2c3d-oid'],
      computes: false,
    })
  })
})
