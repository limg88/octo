// Demo 115: a question answered by the engine of the server, on an OpenAI-compatible API: the worker
// configuration, the models of the page «Modello del server» and the rules of the project from
// Postgres, the project read through the tools of the desk, the data folder empty. Fake provider,
// database of its own, synthetic project «Aurora»: nothing real is read or sent.
// Usage: node demo/115-domanda-motore-openai/demo.ts <empty data folder>
import { readdir } from 'node:fs/promises'
import { workerConfigOf } from '../../apps/server/src/config.ts'
import { openAiEngineOf, openAiRunnerOf } from '../../apps/server/src/openai-engine.ts'
import { checkAnswer, DEFAULT_TIER_SETTINGS } from '../../packages/domain/src/index.ts'
import { FINAL_ANSWER_TOOL } from '../../packages/infrastructure/src/index.ts'
import {
  callsTool,
  startFakeOpenAi,
} from '../../packages/infrastructure/test/openai/fake-openai.ts'
import {
  createPgEngineSettings,
  createPgProjectRules,
  createPgProjectTexts,
} from '../../packages/persistence/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'
import { ok, say, step } from '../lib/steps.ts'

const [dataFolder] = process.argv.slice(2)
if (!dataFolder) throw new Error('usage: demo.ts <empty data folder>')
type Sent = { model?: string; messages?: Array<{ content?: string }> }

const fake = await startFakeOpenAi({
  models: ['modello-standard', 'modello-forte'],
  script: [
    callsTool('search_project_texts', { question: 'collaudo' }),
    callsTool(FINAL_ANSWER_TOOL, {
      text: 'Il collaudo parte il 12 gennaio [1].',
      citations: [
        {
          kind: 'document',
          n: 1,
          document: 'meeting:2026-11-10_kickoff',
          quote: 'Il collaudo parte il 12 gennaio',
        },
      ],
      missing: [],
    }),
  ],
})
const database = await createTestDatabase()
try {
  step('La configurazione del worker')
  const config = workerConfigOf({
    OCTO_DATABASE_URL: database.url,
    OCTO_DATA_FOLDER: dataFolder,
    OCTO_LLM_API_KEY: 'chiave-di-prova',
    OCTO_LLM_BASE_URL: fake.url,
  })
  say(
    `provider: ${config.provider.baseUrl}, cartella dei dati: ${(await readdir(dataFolder)).length} file`,
  )
  ok(config.provider.baseUrl === fake.url, 'il worker parla con il provider OpenAI-compatibile')

  step('Progetto, regole e modello in Postgres')
  const { db } = database
  await seedProject(db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
  await createPgProjectTexts(db).put(
    'aurora',
    {
      kind: 'meeting',
      id: '2026-11-10_kickoff',
      title: 'Kickoff Aurora',
      class: 'interna',
      at: '2026-11-10T09:00:00.000Z',
      url: null,
      path: '_octo/riunioni/2026-11-10_kickoff/report.md',
      meta: {},
    },
    [{ part: 0, pages: null, seconds: null, text: 'Il collaudo parte il 12 gennaio.' }],
  )
  await createPgProjectRules(db).save('aurora', 'Con il cliente si dà del lei.')
  await createPgEngineSettings(db).save(
    {
      standard: { model: 'modello-standard', effort: null },
      strong: { model: 'modello-forte', effort: 'high' },
      contextWindow: 128_000,
      prices: {},
      tasks: DEFAULT_TIER_SETTINGS,
    },
    { id: 'admin', username: 'admin', name: 'Admin', email: 'admin@example.test', tenant: 't' },
  )
  const runner = openAiRunnerOf(openAiEngineOf(db, config.provider))
  const status = await runner.status()
  say(`stato del motore: ${JSON.stringify(status)}`)
  ok(status.available, 'il motore è pronto')

  step('La domanda')
  const draft = await runner.ask({
    projectFolder: dataFolder,
    question: 'Quando parte il collaudo?',
    place: { projectId: 'aurora', reach: { role: 'owner', destination: 'interna' } },
    onProgress: (progress) => say(`avanzamento: ${progress.kind} «${progress.target}»`),
  })
  const checked = checkAnswer(draft, new Map(), [], draft.read ?? [])
  say(`risposta: ${checked.text}`)
  for (const citation of checked.citations) say(`[${citation.n}] → ${citation.status}`)
  ok(
    checked.citations[0]?.status === 'verified',
    'la citazione è riscontrata sul registro della corsa',
  )
  const sent = (fake.requests.find(({ method }) => method === 'POST')?.body ?? {}) as Sent
  ok(sent.model === 'modello-standard', '«Chiedi» usa il livello standard')
  ok(
    sent.messages?.[0]?.content?.includes('dà del lei') === true,
    'le regole del progetto sono nel prompt',
  )
  ok(
    (await readdir(dataFolder)).length === 0,
    'nessun file è stato letto né scritto nella cartella dei dati',
  )
  console.log('\nDemo 115 riuscita.')
} finally {
  await fake.close()
  await database.drop()
}
