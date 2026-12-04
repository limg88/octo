// Demo 107: what a question asks of Brainy and Galley is noted, asking by asking, and counted
// against what one question may ask. Past the limit the tools read nothing and say so; a service
// who asked did not link is named, so that the answer can say what it could not consult.
// Usage: node demo/107-traccia-delle-consultazioni/demo.ts <work folder>
import { join } from 'node:path'
import {
  type Consultation,
  MAX_CONSULTATIONS_PER_QUESTION,
} from '../../packages/domain/src/index.ts'
import { createFsRunViews } from '../../packages/infrastructure/src/index.ts'
import { messages } from '../../packages/ui/src/messages.ts'
import {
  KICKOFF_FOLDER,
  KICKOFF_ID,
  LUCIA,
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

try {
  step('Aurora ha una riunione in Brainy e un contratto in Galley; Paola ha collegato entrambi')
  await stage.spaceOfAurora()
  await stage.signIn('galley', PAOLA)
  await linked.saveGalley(SHARED, PAOLA, { collectionId: galley.collectionId })
  brainy.addMeeting(brainy.archiveId, {
    id: KICKOFF_ID,
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    project: 'Aurora',
    body: 'Si parte il 24 novembre, con la firma del cliente.',
    transcript: 'Paola · 00:10\nPartiamo il 24.',
  })
  galley.put({
    path: 'Contratto.pdf',
    pages: [{ page: 7, text: 'Le penali sono dello 0,5% per settimana di ritardo.' }],
  })
  await linked.read(SHARED)

  step('Una domanda di Paola consulta tre volte: ogni consultazione resta scritta')
  const view = await views.open(stage.aurora.folder, 'domanda-1', () => false)
  const trace: Consultation[] = []
  const { tools, unlinked } = await questionTools.for(SHARED.id, PAOLA.id, {
    folder: view.folder,
    project: stage.aurora.folder,
    forClient: false,
    outside: new Map(),
    trace,
  })
  const call = (name: string, input: Record<string, unknown>) => {
    const tool = tools.find((candidate) => candidate.name === name)
    if (!tool) throw new Error(`the tool ${name} is not there`)
    return tool.call(input)
  }
  await call('search_documents', { question: 'penali per ritardo' })
  await call('search_meetings', { question: 'argomento inesistente' })
  await call('read_transcript', { meeting: KICKOFF_FOLDER })
  for (const made of trace) {
    say(`${made.tool} «${made.asked}» → ${made.outcome}, ${made.found}`)
  }
  ok(trace.length === 3, 'tre consultazioni, nell’ordine in cui sono state fatte')
  ok(trace[0]?.outcome === 'found' && trace[0].found === 1, 'la ricerca nei documenti: 1 passaggio')
  ok(trace[1]?.outcome === 'nothing', 'la ricerca fra le riunioni: nessun risultato, e lo dice')
  ok(trace[2]?.found === 1, 'la trascrizione letta')
  ok(unlinked.length === 0, 'Paola ha collegato tutto: nulla da segnalare')
  ok(
    !JSON.stringify(trace).includes('Partiamo il 24'),
    'nella traccia c’è che cosa è stato chiesto, non il testo letto',
  )

  step(`Il tetto: ${MAX_CONSULTATIONS_PER_QUESTION} consultazioni per domanda`)
  const searchesBefore = galley.searches.length
  while (trace.length < MAX_CONSULTATIONS_PER_QUESTION) {
    await call('search_documents', { question: `penali ${trace.length}` })
  }
  const told = await call('search_documents', { question: 'penali, ancora una' })
  say(told)
  ok(
    told.includes('nothing more is read'),
    'oltre il tetto lo strumento rifiuta e lo dice al modello',
  )
  ok(
    galley.searches.length === searchesBefore + MAX_CONSULTATIONS_PER_QUESTION - 3,
    'e a Galley la ricerca in più non è arrivata',
  )
  ok(trace.at(-1)?.outcome === 'refused', 'il rifiuto resta scritto nella traccia')
  say(messages.consulted.refused(MAX_CONSULTATIONS_PER_QUESTION))
  await view.close()

  step('Lucia non ha collegato né Brainy né Galley')
  const hers = await views.open(stage.aurora.folder, 'domanda-2', () => false)
  const none = await questionTools.for(SHARED.id, LUCIA.id, {
    folder: hers.folder,
    project: stage.aurora.folder,
    forClient: false,
    outside: new Map(),
    trace: [],
  })
  await hers.close()
  ok(none.tools.length === 0, 'per la sua domanda non ci sono strumenti')
  ok(
    none.unlinked.join() === 'galley,brainy',
    'e la risposta saprà dire che cosa non ha consultato',
  )
  for (const service of none.unlinked) {
    say(messages.consulted.unlinked(messages.serverSources.linked.names[service] ?? service))
  }
  console.log('\nDemo 107 riuscita.')
} finally {
  await stage.close()
}
