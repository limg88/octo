import { DEFAULT_TIER_SETTINGS } from '@octo/domain'
import {
  createPgEngineSettings,
  createPgKeptDocuments,
  createPgProjectRules,
  createPgProjectTexts,
} from '@octo/persistence'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  callsTool,
  startFakeOpenAi,
} from '../../../packages/infrastructure/test/openai/fake-openai.ts'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { openAiEngineOf, openAiPortsOf, openAiRunnerOf } from '../src/openai-engine.ts'

type Sent = { model?: string; messages?: Array<{ role: string; content?: string }> }

describe('the engine of the server on an OpenAI-compatible API', () => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await createTestDatabase()
    await seedProject(database.db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
    await createPgProjectTexts(database.db).put(
      'aurora',
      {
        kind: 'document',
        id: 'contratti/aurora.pdf',
        title: 'Contratto Aurora',
        class: 'interna',
        at: null,
        url: null,
        path: '_octo/testo/contratti/aurora.pdf.md',
        meta: {},
      },
      [
        {
          part: 0,
          pages: { from: 4, to: 4 },
          seconds: null,
          text: 'Art. 9 — Penale per ritardata consegna.',
        },
      ],
    )
    await createPgProjectRules(database.db).save('aurora', 'Dai del lei.')
  })
  afterAll(() => database.drop())

  it('is not there until a provider and a model are set', async () => {
    const noAddress = openAiRunnerOf(openAiEngineOf(database.db, { apiKey: 'k', baseUrl: null }))
    expect(await noAddress.status()).toEqual({ available: false, reason: 'not_installed' })
    const noModel = openAiRunnerOf(
      openAiEngineOf(database.db, { apiKey: 'k', baseUrl: 'http://127.0.0.1:1/v1' }),
    )
    expect(await noModel.status()).toMatchObject({ available: false })
  })

  it('answers from Postgres, with the rules of the project and the model of its tier', async () => {
    const fake = await startFakeOpenAi({
      models: ['modello-standard', 'modello-forte'],
      script: [
        callsTool('search_project_texts', { question: 'penale' }),
        callsTool('final_answer', {
          text: 'Art. 9 [1].',
          citations: [
            {
              kind: 'document',
              n: 1,
              document: 'document:contratti/aurora.pdf',
              page: 4,
              quote: 'Penale per ritardata consegna',
            },
          ],
          missing: [],
        }),
      ],
    })
    try {
      await createPgEngineSettings(database.db).save(
        {
          standard: { model: 'modello-standard', effort: null },
          strong: { model: 'modello-forte', effort: 'high' },
          contextWindow: 64_000,
          prices: {},
          tasks: { ...DEFAULT_TIER_SETTINGS, ask: 'strong' },
        },
        { id: 'admin', username: 'admin', name: 'Admin', email: 'admin@example.test', tenant: 't' },
      )
      const runner = openAiRunnerOf(openAiEngineOf(database.db, { apiKey: 'k', baseUrl: fake.url }))
      const draft = await runner.ask({
        projectFolder: '/vista/della/corsa',
        question: 'Penali?',
        place: { projectId: 'aurora', reach: { role: 'owner', destination: 'interna' } },
      })
      expect(draft.read?.map(({ document }) => document)).toEqual(['document:contratti/aurora.pdf'])
      const [first] = fake.requests.filter(({ method }) => method === 'POST')
      const sent = (first?.body ?? {}) as Sent
      expect(sent.model).toBe('modello-forte')
      expect(sent.messages?.[0]?.content).toContain('Dai del lei.')
      const without = await runner
        .ask({ projectFolder: '/x', question: 'Q?' })
        .catch((error) => error)
      expect(without).toBeInstanceOf(Error)
    } finally {
      await fake.close()
    }
  })

  it('answers a project on the tier its project chose for the task, over the one of the server', async () => {
    const fake = await startFakeOpenAi({
      models: ['modello-standard', 'modello-forte'],
      script: [
        callsTool('final_answer', { text: 'Nessuna.', citations: [], missing: [] }),
        callsTool('final_answer', { text: 'Nessuna.', citations: [], missing: [] }),
      ],
    })
    try {
      await createPgEngineSettings(database.db).save(
        {
          standard: { model: 'modello-standard', effort: null },
          strong: { model: 'modello-forte', effort: 'high' },
          contextWindow: 64_000,
          prices: {},
          tasks: { ...DEFAULT_TIER_SETTINGS, ask: 'strong' },
        },
        { id: 'admin', username: 'admin', name: 'Admin', email: 'admin@example.test', tenant: 't' },
      )
      await createPgKeptDocuments(database.db, '').write('aurora', 'model.tiers', {
        ask: 'standard',
        write: null,
        review: null,
      })
      const runner = openAiRunnerOf(openAiEngineOf(database.db, { apiKey: 'k', baseUrl: fake.url }))
      const place = {
        projectId: 'aurora',
        reach: { role: 'owner' as const, destination: 'interna' as const },
      }
      await runner.ask({ projectFolder: '/x', question: 'Penali?', place })
      await createPgKeptDocuments(database.db, '').write('aurora', 'model.tiers', null)
      await runner.ask({ projectFolder: '/x', question: 'Penali?', place })

      const models = fake.requests
        .filter(({ method }) => method === 'POST')
        .map(({ body }) => (body as Sent).model)
      expect(models).toEqual(['modello-standard', 'modello-forte'])
    } finally {
      await fake.close()
    }
  })

  it('proposes the risks of a project from its texts in Postgres, with the file they came from', async () => {
    const fake = await startFakeOpenAi({
      models: ['modello-standard'],
      script: [
        callsTool('search_project_texts', { question: 'penale ritardo' }),
        callsTool('final_answer', {
          risks: [
            {
              title: 'Penale sui ritardi',
              why: 'Un ritardo costa.',
              path: 'document:contratti/aurora.pdf',
              quote: 'Penale per ritardata consegna',
            },
          ],
        }),
      ],
    })
    try {
      const { judge } = openAiPortsOf(
        openAiEngineOf(database.db, { apiKey: 'k', baseUrl: fake.url }),
      )
      const risks = await judge.risks({
        projectFolder: '',
        known: [],
        place: { projectId: 'aurora', reach: { role: 'owner', destination: 'interna' } },
      })
      expect(risks.map(({ path }) => path)).toEqual(['_octo/testo/contratti/aurora.pdf.md'])
    } finally {
      await fake.close()
    }
  })
})
