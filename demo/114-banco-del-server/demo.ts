// Demo 114: the tools of the desk of the server on Postgres (mails, documents by page, tracker,
// economics), given to a run by who asks and who the result is for. A run for the client, on a
// fake OpenAI-compatible provider, cites what its tools gave it and cannot cite what was kept out.
// Database of its own, synthetic project «Aurora», fake provider: nothing real is read or sent.
// Usage: node demo/114-banco-del-server/demo.ts
import { createDeskTools, type DeskRun } from '../../packages/application/src/index.ts'
import { checkDocumentCitation, type ProjectText } from '../../packages/domain/src/index.ts'
import {
  createChatClient,
  FINAL_ANSWER_TOOL,
  runTools,
} from '../../packages/infrastructure/src/index.ts'
import {
  callsTool,
  startFakeOpenAi,
} from '../../packages/infrastructure/test/openai/fake-openai.ts'
import { citedAnswer } from '../../packages/infrastructure/test/openai/sample-schema.ts'
import {
  createPgCompanyRecords,
  createPgProjectTexts,
  createPgSharedRecords,
  createPgTicketChangeLog,
} from '../../packages/persistence/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'
import { ok, say, step } from '../lib/steps.ts'

const mail = (id: string, title: string, cls: 'interna' | 'cliente'): ProjectText => ({
  kind: 'mail',
  id,
  title,
  class: cls,
  at: '2026-11-20T09:30:00.000Z',
  url: null,
  path: id,
  meta: { from: 'marco@cliente.example' },
})
const piece = (text: string, page: number | null = null, part = 0) => ({
  part,
  pages: page === null ? null : { from: page, to: page },
  seconds: null,
  text,
})

const database = await createTestDatabase()
const fake = await startFakeOpenAi({
  models: ['modello-standard'],
  script: [
    callsTool('search_mail', { question: 'penale ritardo' }),
    callsTool('read_document', { document: 'document:contratti/aurora.pdf', from: 4, to: 4 }),
    callsTool(FINAL_ANSWER_TOOL, {
      text: 'La penale resta [1] ed è all’art. 9 [2]; internamente si parla dello 0,5% [3].',
      citations: [
        {
          kind: 'document',
          n: 1,
          document: 'mail:posta/verbale.md',
          quote: 'la penale resta confermata',
        },
        {
          kind: 'document',
          n: 2,
          document: 'document:contratti/aurora.pdf',
          page: 4,
          quote: 'Penale per ritardata consegna',
        },
        {
          kind: 'document',
          n: 3,
          document: 'mail:posta/interna.md',
          quote: 'la penale interna è dello 0,5%',
        },
      ],
    }),
  ],
})
try {
  const { db } = database
  await seedProject(db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
  const texts = createPgProjectTexts(db)
  await texts.put('aurora', mail('posta/interna.md', 'Penali (interno)', 'interna'), [
    piece('Tra noi: la penale interna è dello 0,5% a settimana.'),
  ])
  await texts.put('aurora', mail('posta/verbale.md', 'Verbale al cliente', 'cliente'), [
    piece('Gentile cliente, la penale resta confermata come da contratto.'),
  ])
  await texts.put(
    'aurora',
    {
      kind: 'document',
      id: 'contratti/aurora.pdf',
      title: 'Contratto Aurora',
      class: 'cliente',
      at: null,
      url: null,
      path: '_octo/testo/contratti/aurora.pdf.md',
      meta: {},
    },
    [piece('Oggetto della fornitura.', 3), piece('Art. 9 — Penale per ritardata consegna.', 4, 1)],
  )
  await createPgCompanyRecords(db).setEconomics(
    'aurora',
    '2026-11',
    [{ code: 'AUR01', name: 'Aurora', ordered: 90000, invoiced: 30000, recognized: 25000 }],
    new Date('2026-12-01T00:00:00Z'),
  )
  const desk = createDeskTools({
    texts,
    company: createPgCompanyRecords(db),
    tickets: createPgTicketChangeLog(db),
    records: createPgSharedRecords(db),
  })
  const runOf = (destination: 'interna' | 'cliente', role: 'owner' | 'bu_manager' = 'owner') =>
    ({ projectId: 'aurora', reach: { role, destination }, register: [], trace: [] }) as DeskRun

  step('Chi decide quali strumenti apre una corsa')
  const internal = desk.for(runOf('interna'))
  const forClient = desk.for(runOf('cliente'))
  say(`interna: ${internal.map(({ name }) => name).join(', ')}`)
  say(`per il cliente: ${forClient.map(({ name }) => name).join(', ')}`)
  ok(desk.for(runOf('interna', 'bu_manager')).length === 0, 'chi può solo vedere non ha strumenti')
  ok(!forClient.some(({ name }) => name === 'read_economics'), 'per il cliente niente economici')
  const money = await internal.find(({ name }) => name === 'read_economics')?.call({})
  say(money?.split('\n').slice(3).join(' | ') ?? '')
  ok(money?.includes('ordinato 90000') === true, 'gli economici si leggono da Postgres')

  step('Una corsa per il cliente sul fornitore finto')
  const run = runOf('cliente')
  const answer = await runTools(
    {
      client: createChatClient({ baseUrl: fake.url, apiKey: 'chiave-di-prova' }),
      tiers: { standard: { model: 'modello-standard', effort: null }, strong: null },
      contextWindow: 128_000,
      prices: {},
    },
    {
      input: 'Che cosa diciamo al cliente sulle penali?',
      systemPrompt: 'Rispondi citando i documenti letti dagli strumenti.',
      schema: citedAnswer,
      tools: desk.for(run),
      tier: 'standard',
      onProgress: (progress) => say(`avanzamento: ${progress.kind} «${progress.target}»`),
    },
  )
  say(
    `registro della corsa: ${run.register.map(({ document, pages }) => `${document}${pages ? ` p. ${pages.from}` : ''}`).join(', ')}`,
  )
  ok(
    !run.register.some(({ document }) => document === 'mail:posta/interna.md'),
    'la mail interna non è stata data',
  )

  step('Le citazioni controllate sul registro')
  const statuses = answer.citations.map(
    (citation) => checkDocumentCitation(citation, run.register).status,
  )
  for (const [at, citation] of answer.citations.entries()) {
    say(`[${citation.n}] ${citation.document} → ${statuses[at]}`)
  }
  ok(
    statuses[0] === 'verified' && statuses[1] === 'verified',
    'verbale e pagina 4 del contratto riscontrati',
  )
  ok(statuses[2] === 'document_not_read', 'la mail interna non si può citare')
  console.log('\nDemo 114 riuscita.')
} finally {
  await fake.close()
  await database.drop()
}
