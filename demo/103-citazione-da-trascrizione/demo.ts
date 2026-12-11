// Demo 103: a sentence quoted from a transcript is checked on the view of the question, and the
// answer keeps where that passage is in Brainy, since its file goes with the view.
// Usage: node demo/103-citazione-da-trascrizione/demo.ts <work folder>
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { READ_TRANSCRIPT_TOOL, withOrigins } from '../../packages/application/src/index.ts'
import {
  type CheckedAnswer,
  checkCitation,
  type PassageOrigin,
} from '../../packages/domain/src/index.ts'
import {
  createFsEvidenceReader,
  createFsRunViews,
} from '../../packages/infrastructure/src/index.ts'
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
const { brainy, linked, questionTools } = stage
const TRANSCRIPT = `${KICKOFF_FOLDER}/transcript.md`
const REPORT = `${KICKOFF_FOLDER}/report.md`
const SAID = { n: 1, path: TRANSCRIPT, quote: 'Partiamo il 24, se il cliente firma entro venerdì.' }
const DECIDED = { n: 2, path: REPORT, quote: 'Si parte il 24 novembre.' }
/** Where the fake Brainy says its pages are. */
const BRAINY_PAGES = 'https://brainy.example/w/'
const INVENTED = { n: 3, path: TRANSCRIPT, quote: 'Il cliente ha già firmato ieri.' }

try {
  step('Una riunione di Aurora con resoconto e trascrizione, letta dal server')
  await stage.spaceOfAurora()
  brainy.addMeeting(brainy.archiveId, {
    id: KICKOFF_ID,
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    project: 'Aurora',
    body: '## Decisioni\n\nSi parte il 24 novembre.',
    transcript: `Paola · 00:10\n${SAID.quote}`,
  })
  await linked.read(SHARED)
  ok(
    !(await stage.under('_octo/riunioni')).join().includes('transcript.md'),
    'nella cartella del progetto la trascrizione non c’è',
  )

  step('La risposta cita la trascrizione: la frase si controlla sulla vista della domanda')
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
  // The agent asks the desk for the transcript: it becomes a file of the view.
  await tools.find(({ name }) => name === READ_TRANSCRIPT_TOOL)?.call({ meeting: KICKOFF_FOLDER })
  const evidence = createFsEvidenceReader()
  const checked: CheckedAnswer = {
    text: 'Si parte il 24 [2], se il cliente firma [1]; ha già firmato [3].',
    citations: await Promise.all(
      [SAID, DECIDED, INVENTED].map(async (citation) =>
        checkCitation(citation, await evidence.read(view.folder, citation.path)),
      ),
    ),
    missing: [],
    markersWithoutCitation: [],
  }
  const answer = withOrigins(checked, outside)
  const [said, decided, invented] = answer.citations
  say(`[1] ${said?.path} → ${said?.status}`)
  ok(said?.status === 'verified', 'la frase detta in riunione è riscontrata nella trascrizione')
  ok(
    invented?.status !== 'verified',
    'una frase che la trascrizione non contiene non passa il controllo',
  )

  step('La risposta tiene dove sta il passaggio in Brainy')
  say(`[1] ${said?.origin?.name}: ${said?.origin?.url}`)
  ok(said?.origin?.name === 'Brainy', 'la citazione dice che il testo viene da Brainy')
  ok(
    said?.origin?.url.startsWith(BRAINY_PAGES) === true,
    'con l’indirizzo della pagina, dato da Brainy e non da un file del progetto',
  )
  ok(decided?.origin === undefined, 'il resoconto, che sta nel progetto, si apre come prima')
  ok(invented?.origin === undefined, 'una citazione che non regge non manda da nessuna parte')

  step('Chiusa la vista, il file non c’è più ma la citazione sa dove mandare')
  await view.close()
  const gone = await readFile(join(view.folder, TRANSCRIPT), 'utf8').then(
    () => false,
    () => true,
  )
  ok(gone, 'la trascrizione è andata via con la vista')
  ok(said?.origin !== undefined, 'nella risposta resta «Apri in Brainy»')
  console.log('\nDemo 103 riuscita.')
} finally {
  await stage.close()
}
