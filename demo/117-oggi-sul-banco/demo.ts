// Demo 117: the risks of «Oggi», the closing of the day and a deliverable on the engine of the
// server: the project read through the tools of the desk on Postgres, every quote checked on what
// the tools gave in the run. Fake provider, database of its own, synthetic project «Aurora».
// Usage: node demo/117-oggi-sul-banco/demo.ts
import { openAiEngineOf, openAiPortsOf } from '../../apps/server/src/openai-engine.ts'
import {
  checkAnswer,
  DEFAULT_TIER_SETTINGS,
  type DeliverableKind,
} from '../../packages/domain/src/index.ts'
import { FINAL_ANSWER_TOOL } from '../../packages/infrastructure/src/index.ts'
import {
  callsTool,
  startFakeOpenAi,
} from '../../packages/infrastructure/test/openai/fake-openai.ts'
import {
  createPgEngineSettings,
  createPgProjectTexts,
} from '../../packages/persistence/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'
import { ok, say, step } from '../lib/steps.ts'

const REPORT = 'meeting:2026-12-03_sal'
const COMMITMENT = 'Bianchi manda il piano dei test entro il 10 dicembre'
const fake = await startFakeOpenAi({
  models: ['modello-standard'],
  script: [
    callsTool('search_project_texts', { question: 'piano dei test collaudo' }),
    callsTool(FINAL_ANSWER_TOOL, {
      risks: [
        {
          title: 'Piano dei test in ritardo',
          why: 'Senza piano il collaudo slitta.',
          path: REPORT,
          quote: COMMITMENT,
        },
        {
          title: 'Rischio inventato',
          why: 'Nessuna fonte.',
          path: REPORT,
          quote: 'una frase che nessuno ha detto',
        },
      ],
    }),
    callsTool('read_document', { document: REPORT }),
    callsTool(FINAL_ANSWER_TOOL, {
      verdicts: [],
      points: [
        {
          title: 'Piano dei test',
          owner: 'Bianchi',
          due: '2026-12-10',
          path: REPORT,
          quote: COMMITMENT,
        },
      ],
    }),
    callsTool('search_project_texts', { question: 'piano dei test' }),
    callsTool(FINAL_ANSWER_TOOL, {
      text: 'Il piano dei test arriva entro il 10 dicembre [1].',
      citations: [{ kind: 'document', n: 1, document: REPORT, quote: COMMITMENT }],
      missing: [],
    }),
    callsTool(FINAL_ANSWER_TOOL, {
      verdict: 'deliverable',
      findings: [],
      holds: 'La data è citata.',
    }),
  ],
})
const database = await createTestDatabase()
try {
  step('Il progetto in Postgres: il verbale di una riunione')
  const { db } = database
  await seedProject(db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
  await createPgProjectTexts(db).put(
    'aurora',
    {
      kind: 'meeting',
      id: '2026-12-03_sal',
      title: 'SAL di dicembre',
      class: 'cliente',
      at: '2026-12-03T09:00:00.000Z',
      url: null,
      path: '_octo/riunioni/2026-12-03_sal/report.md',
      meta: {},
    },
    [{ part: 0, pages: null, seconds: null, text: `${COMMITMENT}, poi si fissa il collaudo.` }],
  )
  await createPgEngineSettings(db).save(
    {
      standard: { model: 'modello-standard', effort: null },
      strong: null,
      contextWindow: 128_000,
      prices: {},
      tasks: DEFAULT_TIER_SETTINGS,
    },
    { id: 'admin', username: 'admin', name: 'Admin', email: 'admin@example.test', tenant: 't' },
  )
  const ports = openAiPortsOf(openAiEngineOf(db, { apiKey: 'chiave-di-prova', baseUrl: fake.url }))
  const place = {
    projectId: 'aurora',
    reach: { role: 'owner' as const, destination: 'interna' as const },
  }
  say('nessuna cartella: il progetto è solo in Postgres')

  step('«Oggi»: i rischi proposti')
  const risks = await ports.judge.risks({ projectFolder: '', place, known: [] })
  for (const risk of risks) say(`${risk.title} — ${risk.path}`)
  ok(risks.length === 1, 'il rischio senza una frase letta nella corsa è scartato')
  ok(
    risks[0]?.path === '_octo/riunioni/2026-12-03_sal/report.md',
    'il rischio torna con il file del verbale',
  )

  step('Chiusura del giorno: i punti aperti dalla riunione')
  const closing = await ports.reader.closing({
    projectFolder: '',
    place,
    day: '2026-12-04',
    points: [],
    meetings: [
      { title: 'SAL', started: '2026-12-03', files: ['_octo/riunioni/2026-12-03_sal/report.md'] },
    ],
  })
  for (const point of closing.points) say(`${point.title} (${point.owner}, ${point.due})`)
  ok(closing.points.length === 1, 'il punto nuovo è riscontrato sul verbale')
  const told = fake.requests.filter(({ method }) => method === 'POST')[2]?.body as {
    messages?: Array<{ content?: string }>
  }
  ok(
    told.messages?.[1]?.content?.includes(REPORT) === true,
    'il modello riceve il verbale per id, non per percorso',
  )

  step('Un deliverable per il cliente')
  const kind = {
    id: 'nota',
    title: 'Nota al cliente',
    summary: 'Una nota breve.',
    audience: 'client',
    fields: [],
    instructions: 'Scrivi una nota breve.',
    calculation: null,
  } as unknown as DeliverableKind
  const clientPlace = {
    projectId: 'aurora',
    reach: { role: 'owner' as const, destination: 'cliente' as const },
  }
  const draft = await ports.writer.draft({
    projectFolder: '',
    place: clientPlace,
    kind,
    projectInstructions: null,
    inputs: {},
    revision: null,
  })
  const checked = checkAnswer(draft, new Map(), [], draft.read ?? [])
  say(`bozza: ${checked.text}`)
  ok(
    checked.citations[0]?.status === 'verified',
    'la citazione della bozza è riscontrata sul registro della corsa',
  )
  const report = await ports.writer.redTeam({
    projectFolder: '',
    place: clientPlace,
    kind,
    text: checked.text,
  })
  say(`red team: ${report.verdict} — ${report.holds}`)
  ok(report.verdict === 'deliverable', 'il red team rilegge sul banco')
  console.log('\nDemo 117 riuscita.')
} finally {
  await fake.close()
  await database.drop()
}
