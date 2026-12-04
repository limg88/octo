// Demo 105: while a question is answered, the agent asks the desk of the worker to search the
// documents of the project in Galley. The search is made as who asked, closed on the collection
// of the project; what it finds is a file of the view, quoted and checked as any other, and the
// citation keeps the address of the passage in Galley.
// Usage: node demo/105-ricerca-nei-documenti/demo.ts <work folder>
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CONSULTATIONS_FOLDER, withOrigins } from '../../packages/application/src/index.ts'
import {
  type CheckedAnswer,
  checkCitation,
  type PassageOrigin,
} from '../../packages/domain/src/index.ts'
import {
  createFsEvidenceReader,
  createFsRunViews,
  startDeskServer,
} from '../../packages/infrastructure/src/index.ts'
import { asked, namesOf, textOf } from '../lib/desk-client.ts'
import { LUCIA, ok, openStage, PAOLA, SHARED, say, step } from '../lib/linked-stage.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const stage = await openStage(work)
const { galley, linked, questionTools } = stage
const desk = await startDeskServer()
const PENALTIES = 'Le penali sono dello 0,5% del valore per ogni settimana di ritardo.'

try {
  step('Paola collega Galley; il contratto di Aurora è nella collection del progetto')
  await stage.signIn('galley', PAOLA)
  await linked.saveGalley(SHARED, PAOLA, { collectionId: galley.collectionId })
  galley.put({
    path: 'Contratto/Contratto quadro.pdf',
    pages: [
      { page: 1, text: 'Contratto quadro fra il cliente e il fornitore.' },
      { page: 7, text: PENALTIES },
    ],
  })
  galley.put({
    path: 'Borea/Riservato.pdf',
    collectionId: '99999999-9999-7999-8999-999999999999',
    pages: [{ page: 1, text: 'Penali del progetto Borea: riservate.' }],
  })
  say('nel Galley finto c’è anche un documento di un’altra collection, che parla di penali')

  step('Una domanda di Paola: la sua vista, i suoi strumenti, lo sportello aperto per lei')
  const view = await createFsRunViews(join(work, 'viste')).open(
    stage.aurora.folder,
    'domanda-1',
    () => false,
  )
  const outside = new Map<string, PassageOrigin>()
  const { tools } = await questionTools.for(SHARED.id, PAOLA.id, {
    folder: view.folder,
    project: stage.aurora.folder,
    forClient: false,
    outside,
    trace: [],
  })
  const opened = desk.open(tools)
  const listed = namesOf((await asked(opened.access, 'tools/list')).result)
  say(`strumenti: ${listed.join(', ')}`)
  ok(listed.join() === 'search_documents', 'lo sportello le offre la ricerca nei documenti')

  step('L’agente chiede allo sportello: «quali penali per il ritardo?»')
  const found = textOf(
    (
      await asked(opened.access, 'tools/call', {
        name: 'search_documents',
        arguments: { question: 'quali penali per il ritardo?' },
      })
    ).result,
  )
  for (const line of found.split('\n').filter(Boolean)) say(line)
  const [search] = galley.searches
  ok(
    search?.collectionId === galley.collectionId,
    'a Galley la ricerca è arrivata chiusa sulla collection del progetto',
  )
  ok(!found.includes('Borea'), 'il passaggio dell’altra collection non arriva all’agente')
  const path = `${CONSULTATIONS_FOLDER}/documenti-1-1.md`
  const written = await readFile(join(view.folder, path), 'utf8')
  ok(written.includes(PENALTIES), `il passaggio è un file della vista: ${path}`)
  ok(
    (await stage.under(CONSULTATIONS_FOLDER)).length === 0,
    'nella cartella del progetto non è stato scritto nulla',
  )

  step('La risposta cita quel file: la frase si controlla, e resta l’indirizzo in Galley')
  const evidence = createFsEvidenceReader()
  const checked: CheckedAnswer = {
    text: 'Le penali sono dello 0,5% a settimana [1].',
    citations: [
      checkCitation({ n: 1, path, quote: PENALTIES }, await evidence.read(view.folder, path)),
    ],
    missing: [],
    markersWithoutCitation: [],
  }
  const [cited] = withOrigins(checked, outside).citations
  say(`[1] ${cited?.status} · ${cited?.origin?.name}: ${cited?.origin?.url}`)
  ok(cited?.status === 'verified', 'la frase citata è riscontrata nel passaggio')
  ok(cited?.origin?.name === 'Galley', 'la citazione manda al documento in Galley')
  opened.close()
  await view.close()
  ok(
    (await asked(opened.access, 'tools/list')).status === 401,
    'finita la domanda, la sua credenziale non vale più',
  )

  step('Lucia non ha collegato Galley: per le sue domande lo strumento non c’è')
  const { tools: none, unlinked } = await questionTools.for(SHARED.id, LUCIA.id, {
    folder: view.folder,
    project: stage.aurora.folder,
    forClient: false,
    outside,
    trace: [],
  })
  ok(none.length === 0, 'nessuno legge Galley con l’accesso di una collega')
  ok(unlinked.includes('galley'), 'e la risposta potrà dire che cosa non ha potuto consultare')
  ok(galley.searches.length === 1, 'e a Galley non è arrivata nessun’altra ricerca')
  console.log('\nDemo 105 riuscita.')
} finally {
  await desk.close()
  await stage.close()
}
