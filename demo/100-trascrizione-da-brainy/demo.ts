// Demo 100: the transcript of a meeting is never kept in the project. A question gets the
// transcripts of the latest meetings in its temporary view, read from Brainy as who the server
// reads the project as; when the view closes they are gone.
// Usage: node demo/100-trascrizione-da-brainy/demo.ts <work folder>
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  createFsRunViews,
  createTranscriptViews,
  MAX_TRANSCRIPTS_PER_VIEW,
} from '../../packages/infrastructure/src/index.ts'
import {
  KICKOFF_FOLDER,
  KICKOFF_ID,
  ok,
  openStage,
  SHARED,
  say,
  step,
} from '../lib/linked-stage.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const stage = await openStage(work)
const { brainy, linked } = stage
const missing = (path: string): Promise<boolean> =>
  readFile(path, 'utf8').then(
    () => false,
    () => true,
  )

try {
  step('Una riunione di Aurora con resoconto e trascrizione, letta dal server')
  await stage.spaceOfAurora()
  brainy.addMeeting(brainy.archiveId, {
    id: KICKOFF_ID,
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    project: 'Aurora',
    body: '## Decisioni\n\nSi parte il 24 novembre.',
    transcript: 'Paola · 00:10\nPartiamo il 24, se il cliente firma entro venerdì.',
  })
  await linked.read(SHARED)
  const held = await stage.under('_octo/riunioni')
  for (const path of held) say(`nel progetto: _octo/riunioni/${path}`)
  ok(!held.join().includes('transcript.md'), 'nella cartella del progetto la trascrizione non c’è')
  ok(
    !stage.published.some(({ paths }) => paths.some((path) => path.endsWith('transcript.md'))),
    'e non è entrata nel registro delle evidenze',
  )

  step('Una domanda apre la sua vista temporanea: lì la trascrizione c’è')
  const fetched = () => brainy.calls.filter(({ tool }) => tool === 'fetch_page').length
  const before = fetched()
  const views = createTranscriptViews(createFsRunViews(join(work, 'viste')), {
    projectIdOf: () => SHARED.id,
    transcripts: linked.transcripts,
  })
  const view = await views.open(stage.aurora.folder, 'domanda-1', () => false)
  const inView = join(view.folder, KICKOFF_FOLDER, 'transcript.md')
  const text = await readFile(inView, 'utf8')
  say(`nella vista: ${KICKOFF_FOLDER}/transcript.md`)
  say(`«${text.trim().split('\n').at(-1)}»`)
  ok(text.includes('se il cliente firma entro venerdì'), 'è il testo che ha Brainy adesso')
  ok(
    fetched() === before + 2,
    'chiesta a Brainy per questa domanda: la riunione, poi la sua trascrizione',
  )
  say(
    `al più ${MAX_TRANSCRIPTS_PER_VIEW} trascrizioni per vista, quelle delle riunioni più recenti`,
  )

  step('Chiusa la vista, della trascrizione non resta nulla')
  await view.close()
  ok(await missing(inView), 'la vista è stata cancellata con la sua trascrizione')
  ok(
    !(await stage.under('_octo/riunioni')).join().includes('transcript.md'),
    'il progetto è com’era',
  )

  step('Una riunione che chi chiede non può leggere non porta la trascrizione')
  const asked = fetched()
  const hidden = await views.open(stage.aurora.folder, 'domanda-2', (path) =>
    path.startsWith(KICKOFF_FOLDER),
  )
  const absent = await missing(join(hidden.folder, KICKOFF_FOLDER, 'transcript.md'))
  await hidden.close()
  ok(absent, 'esclusa la riunione dalla vista, la sua trascrizione non c’è')
  ok(fetched() === asked, 'e a Brainy non è stata nemmeno chiesta')
  console.log('\nDemo 100 riuscita.')
} finally {
  await stage.close()
}
