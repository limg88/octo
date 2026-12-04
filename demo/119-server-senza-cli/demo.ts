// Demo 119: the worker with no Claude Code. A question is answered by the engine of the server,
// which reads the project on Postgres and a Brainy page through the desk of the worker, in the
// same process (A14.9): no MCP server, no port, no CLI. Fake provider, fake Brainy tool, database
// of its own, synthetic project «Aurora»: nothing real is read or sent.
// Usage: node demo/119-server-senza-cli/demo.ts <empty data folder>
import { readdir, readFile } from 'node:fs/promises'
import { workerConfigOf } from '../../apps/server/src/config.ts'
import { openAiEngineOf, openAiRunnerOf } from '../../apps/server/src/openai-engine.ts'
import { checkAnswer, DEFAULT_TIER_SETTINGS } from '../../packages/domain/src/index.ts'
import { createLocalDesk, FINAL_ANSWER_TOOL } from '../../packages/infrastructure/src/index.ts'
import {
  callsTool,
  startFakeOpenAi,
} from '../../packages/infrastructure/test/openai/fake-openai.ts'
import { createPgEngineSettings } from '../../packages/persistence/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'
import { ok, say, step } from '../lib/steps.ts'

const [dataFolder] = process.argv.slice(2)
if (!dataFolder) throw new Error('usage: demo.ts <empty data folder>')
const BRAINY_PAGE = '_octo/riunioni/2026-11-20_collaudo/report.md'

const fake = await startFakeOpenAi({
  models: ['modello-standard'],
  script: [
    callsTool('search_meetings', { query: 'collaudo' }),
    callsTool(FINAL_ANSWER_TOOL, {
      text: 'Il collaudo dura due settimane [1].',
      citations: [{ kind: 'document', n: 1, document: BRAINY_PAGE, quote: 'dura due settimane' }],
      missing: [],
    }),
  ],
})
const database = await createTestDatabase()
try {
  step("L'immagine del worker")
  const dockerfile = await readFile('deploy/server/Dockerfile', 'utf8')
  const worker = dockerfile.slice(dockerfile.indexOf('AS worker'))
  const workerStage = worker.slice(0, worker.indexOf('\nFROM '))
  ok(!workerStage.includes('claude-code'), 'il worker non installa Claude Code')
  ok(!workerStage.includes('ripgrep'), 'né la sua ricerca (ripgrep)')

  step('La configurazione, senza OCTO_ENGINE')
  const config = workerConfigOf({
    OCTO_DATABASE_URL: database.url,
    OCTO_DATA_FOLDER: dataFolder,
    OCTO_LLM_API_KEY: 'chiave-di-prova',
    OCTO_LLM_BASE_URL: fake.url,
  })
  say(`provider: ${config.provider.baseUrl}`)
  ok(!('engine' in config), 'non c’è più un motore da scegliere')

  step('Brainy sul banco del worker, nello stesso processo')
  const { db } = database
  await seedProject(db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
  await createPgEngineSettings(db).save(
    {
      standard: { model: 'modello-standard', effort: null },
      strong: { model: 'modello-standard', effort: null },
      contextWindow: 128_000,
      prices: {},
      tasks: DEFAULT_TIER_SETTINGS,
    },
    { id: 'admin', username: 'admin', name: 'Admin', email: 'admin@example.test', tenant: 't' },
  )
  const localDesk = createLocalDesk()
  const opened = localDesk.open([
    {
      name: 'search_meetings',
      description: 'Searches the meetings of the project in Brainy.',
      input: { type: 'object', properties: { query: { type: 'string' } } },
      call: async () =>
        `## ${BRAINY_PAGE}\nCollaudo, 2026-11-20\n\nIl collaudo dura due settimane.`,
    },
  ])
  say(`accesso della corsa: ${opened.access.url}, strumenti ${opened.access.tools.join(', ')}`)
  ok(opened.access.url === 'octo:local-desk', 'nessun indirizzo né porta da raggiungere')

  step('La domanda')
  const runner = openAiRunnerOf(openAiEngineOf(db, config.provider, localDesk))
  const draft = await runner.ask({
    projectFolder: dataFolder,
    question: 'Quanto dura il collaudo?',
    desk: opened.access,
    place: { projectId: 'aurora', reach: { role: 'owner', destination: 'interna' } },
    onProgress: (progress) => say(`avanzamento: ${progress.kind} «${progress.target}»`),
  })
  opened.close()
  const checked = checkAnswer(draft, new Map(), [], draft.read ?? [])
  say(`risposta: ${checked.text}`)
  for (const citation of checked.citations) say(`[${citation.n}] → ${citation.status}`)
  ok(checked.citations[0]?.status === 'verified', 'la riunione di Brainy citata è riscontrata')
  ok(localDesk.toolsOf(opened.access).length === 0, 'chiusa la corsa, il banco non le dà più nulla')
  ok((await readdir(dataFolder)).length === 0, 'la cartella dei dati è rimasta vuota')
  console.log('\nDemo 119 riuscita.')
} finally {
  await fake.close()
  await database.drop()
}
