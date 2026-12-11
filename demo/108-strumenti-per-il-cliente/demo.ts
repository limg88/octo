// Demo 108: the draft of a deliverable asks the desk of the worker too. For a deliverable for
// the client the tools give only what is marked for the client: a passage of Galley is as the
// text of its document in the project, a transcript as the report of its meeting. For one for
// the company the same tools give everything the project has.
// Usage: node demo/108-strumenti-per-il-cliente/demo.ts <work folder>
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  type DeskTool,
  READ_TRANSCRIPT_TOOL,
  SEARCH_DOCUMENTS_TOOL,
  SEARCH_MEETINGS_TOOL,
} from '../../packages/application/src/index.ts'
import {
  type Consultation,
  type EvidenceClass,
  excludedFromRun,
  galleyTextPath,
} from '../../packages/domain/src/index.ts'
import { createFsRunViews } from '../../packages/infrastructure/src/index.ts'
import {
  KICKOFF_FOLDER,
  KICKOFF_ID,
  ok,
  openStage,
  PAOLA,
  SHARED,
  say,
  step,
} from '../lib/linked-stage.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const stage = await openStage(work)
const { brainy, galley, linked, questionTools } = stage
const views = createFsRunViews(join(work, 'viste'))
const CONTRACT = 'Contratto/Contratto quadro.pdf'
const MARGINS = 'Interni/Margini di commessa.pdf'
const PENALTIES = 'Le penali sono dello 0,5% del valore per ogni settimana di ritardo.'
const MARGIN = 'Il margine atteso tiene anche con le penali massime: 31 per cento.'
const SAID = 'Al cliente non diciamo ancora che il collaudo può slittare.'

/** The view and the tools of one writing, as the worker makes them for its destination. */
async function writing(runId: string, destination: EvidenceClass, marked: readonly string[]) {
  const classes = new Map(marked.map((path) => [path, 'cliente']))
  const view = await views.open(stage.aurora.folder, runId, (path) =>
    excludedFromRun(path, classes.get(path), { role: 'owner', destination }),
  )
  const trace: Consultation[] = []
  const { tools } = await questionTools.for(SHARED.id, PAOLA.id, {
    folder: view.folder,
    project: stage.aurora.folder,
    forClient: destination === 'cliente',
    outside: new Map(),
    trace,
  })
  const call = (name: string, input: Record<string, unknown>): Promise<string> =>
    (tools.find((tool) => tool.name === name) as DeskTool).call(input)
  const files = async (): Promise<string[]> =>
    (await readdir(view.folder, { recursive: true })).map(String).filter((p) => p.endsWith('.md'))
  return { view, call, files, trace }
}

try {
  step('Aurora: due documenti in Galley e due riunioni in Brainy, letti dal server')
  await stage.spaceOfAurora()
  await stage.signIn('galley', PAOLA)
  await linked.saveGalley(SHARED, PAOLA, { collectionId: galley.collectionId })
  galley.put({ path: CONTRACT, pages: [{ page: 7, text: PENALTIES }] })
  galley.put({ path: MARGINS, pages: [{ page: 1, text: MARGIN }] })
  brainy.addMeeting(brainy.archiveId, {
    id: KICKOFF_ID,
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    project: 'Aurora',
    body: '## Decisioni\n\nIl collaudo è fissato al 12 dicembre.',
    transcript: 'Paola · 00:10\nIl collaudo è fissato al 12 dicembre, confermato dal cliente.',
  })
  brainy.addMeeting(brainy.archiveId, {
    title: 'Allineamento interno',
    day: '2026-11-12',
    project: 'Aurora',
    body: '## Riepilogo\n\nIl collaudo rischia di slittare di una settimana.',
    transcript: `Paola · 00:05\n${SAID}`,
  })
  await linked.read(SHARED)
  const reports = (await stage.under('_octo/riunioni')).filter((p) => p.endsWith('report.md'))
  const internal = reports.find((path) => !KICKOFF_FOLDER.endsWith(path.split('/')[0] ?? ''))
  const internalFolder = `_octo/riunioni/${internal?.split('/')[0]}`
  ok(reports.length === 2, 'due riunioni nel progetto, ognuna col suo resoconto')
  ok(
    (await stage.under('_octo/testo/galley')).length === 2,
    'e il testo dei due documenti di Galley',
  )

  step('Il PM segna «per il cliente» il contratto e il resoconto del kickoff, e nient’altro')
  const marked = [galleyTextPath(CONTRACT), `${KICKOFF_FOLDER}/report.md`]
  for (const path of marked) say(`per il cliente: ${path}`)

  step('La stesura di un deliverable per il cliente: la vista e gli strumenti')
  const client = await writing('sal-cliente', 'cliente', marked)
  for (const path of await client.files()) say(`nella vista: ${path}`)
  ok((await client.files()).length === 2, 'nella vista ci sono solo i due file segnati')

  const documents = await client.call(SEARCH_DOCUMENTS_TOOL, {
    question: 'penali e margine atteso della commessa',
  })
  ok(galley.searches.length === 1, 'la ricerca arriva a Galley, con l’accesso di Paola')
  ok(documents.includes(PENALTIES), 'il passaggio del contratto arriva alla stesura')
  ok(!documents.includes('31 per cento'), 'quello dei margini, non segnato, no')

  const meetings = await client.call(SEARCH_MEETINGS_TOOL, { question: 'quando è il collaudo?' })
  ok(meetings.includes(`${KICKOFF_FOLDER}/report.md`), 'fra le riunioni trova il kickoff')
  ok(!meetings.includes(internalFolder), 'e non l’allineamento interno')

  const refused = await client.call(READ_TRANSCRIPT_TOOL, { meeting: internalFolder })
  say(refused)
  ok(refused.includes('No meeting'), 'la trascrizione della riunione interna non si legge')
  const given = await client.call(READ_TRANSCRIPT_TOOL, { meeting: KICKOFF_FOLDER })
  ok(
    given.includes(`${KICKOFF_FOLDER}/transcript.md`),
    'quella del kickoff sì: è come il suo resoconto',
  )
  const written = (await client.files()).join('\n')
  ok(!written.includes(internalFolder), 'nella vista non è entrato nulla della riunione interna')
  for (const { tool, asked, found, outcome } of client.trace)
    say(`${tool} «${asked}» → ${outcome}, ${found}`)
  ok(client.trace.length === 4, 'le quattro consultazioni restano nella traccia del deliverable')
  await client.view.close()

  step('La stesura di un deliverable interno, con gli stessi strumenti')
  const company = await writing('nota-interna', 'interna', marked)
  const all = await company.call(SEARCH_DOCUMENTS_TOOL, {
    question: 'penali e margine atteso della commessa',
  })
  ok(all.includes(PENALTIES) && all.includes('31 per cento'), 'arrivano entrambi i documenti')
  const said = await company.call(READ_TRANSCRIPT_TOOL, { meeting: internalFolder })
  ok(said.includes('transcript.md'), 'e la trascrizione della riunione interna si legge')
  await company.view.close()
  console.log('\nDemo 108 riuscita.')
} finally {
  await stage.close()
}
