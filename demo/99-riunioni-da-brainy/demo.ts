// Demo 99: the meetings of a project are read from Brainy, by the server, as a person of the
// project. A meeting enters only from the collection of the space and only with the option of
// the project; its hour is read as a clock in Italy; made-up speakers are left out; a second
// reading asks only for what changed.
// Usage: node demo/99-riunioni-da-brainy/demo.ts <work folder>
import { MEETINGS_READING_PATH } from '../../packages/domain/src/index.ts'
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
const { brainy, linked } = stage
const MEETINGS = '_octo/riunioni'
const heldMeetings = async (): Promise<string[]> =>
  (await stage.under(MEETINGS)).filter((path) => path.includes('/'))

try {
  step('Lo spazio di Aurora, e le riunioni che il registratore ha pubblicato nell’archivio')
  const collection = await stage.spaceOfAurora()
  brainy.addMeeting(brainy.archiveId, {
    id: KICKOFF_ID,
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    time: '10:00',
    minutes: 45,
    project: 'Aurora',
    people: 'Paola Verdi, Speaker 2, Unknown speaker',
    summary: 'Si parte il 24 novembre.',
    body: '## Decisioni\n\nSi parte il 24 novembre.',
    transcript: 'Paola · 00:10\nPartiamo il 24.',
  })
  brainy.addMeeting(brainy.archiveId, {
    title: 'Colloquio con un candidato',
    day: '2026-11-11',
    project: 'Colloqui',
    people: 'Paola Verdi',
  })
  // Put by hand in the collection of the space with the option of another project.
  const stray = brainy.addMeeting(collection, {
    title: 'SAL Borea',
    day: '2026-11-12',
    project: 'Borea',
  })
  const undated = brainy.addMeeting(collection, { title: 'Senza data', day: '', project: 'Aurora' })

  step('Il server legge: prima smista, poi porta dentro solo ciò che è del progetto')
  const [first] = await linked.read(SHARED)
  say(`lettura: ${first?.outcome}, come ${first?.by.name}, ${first?.written} riunione scritta`)
  const held = await heldMeetings()
  for (const path of held) say(`${MEETINGS}/${path}`)
  ok(
    first?.outcome === 'read' && first.by.id === PAOLA.id,
    'letta come Paola, che lavora sul progetto',
  )
  ok(
    held.some((path) => `${MEETINGS}/${path}` === `${KICKOFF_FOLDER}/report.md`),
    'il kickoff è nel progetto',
  )
  ok(!/colloquio|borea|senza-data/.test(held.join()), 'colloquio, Borea e riunione senza data no')
  ok(!held.join().includes('transcript.md'), 'la trascrizione resta in Brainy')
  ok(
    stage.published[0]?.paths.includes(`${KICKOFF_FOLDER}/report.md`) === true,
    'il resoconto è entrato nel registro delle evidenze',
  )

  step('Com’è scritta la riunione nel progetto')
  const meta = await stage.text(`${KICKOFF_FOLDER}/_meta.md`)
  for (const line of meta.split('\n').slice(0, 13)) say(line)
  ok(meta.includes('2026-11-10T09:00:00.000Z'), 'le 10:00 di Roma sono le 09:00 UTC')
  ok(meta.includes('Brainy · Aurora'), 'l’origine è Brainy, con la collection')
  ok(!/Speaker 2|Unknown speaker/.test(meta), 'le voci senza nome non sono partecipanti')
  ok(/trascrizione: "[0-9a-f-]{36}"/.test(meta), 'della trascrizione c’è solo l’id della pagina')

  step('Che cosa non è entrato, e perché')
  const note = await stage.text(MEETINGS_READING_PATH)
  for (const line of note.split('\n').filter((row) => row.startsWith('- '))) say(line)
  ok(note.includes('SAL Borea') && note.includes('Senza data'), 'ogni scarto ha la sua ragione')
  ok(
    brainy.collectionOf(stray) === collection && brainy.collectionOf(undated) === collection,
    'e in Brainy Octo non le ha toccate',
  )

  step('La lettura dopo chiede solo ciò che è cambiato')
  stage.setClock('2026-11-14T10:15:00.000Z')
  const before = brainy.calls.length
  const [second] = await linked.read(SHARED)
  const asked = brainy.calls.slice(before)
  const incremental = asked.filter(
    ({ tool, args }) =>
      tool === 'query_collection' && args.collection_id === collection && args.edited_after,
  )
  ok(second?.outcome === 'no_news', 'nessuna novità')
  ok(incremental.length > 0, 'la collection è chiesta «da» l’ultima lettura (edited_after)')
  ok(!asked.some(({ tool }) => tool === 'fetch_page'), 'nessun resoconto è stato riscaricato')

  step('Una riunione tolta da Brainy esce dal progetto alla lettura completa del giorno dopo')
  brainy.trash(KICKOFF_ID)
  stage.setClock('2026-11-15T10:31:00.000Z')
  await linked.read(SHARED)
  ok((await heldMeetings()).length === 0, 'il kickoff non è più nel progetto')
  console.log('\nDemo 99 riuscita.')
} finally {
  await stage.close()
}
