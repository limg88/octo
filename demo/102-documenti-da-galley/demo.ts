// Demo 102: the documents of a project are read from Galley. Their text enters the project
// divided where the pages start; a document is told by its id, so a move is a rename and not a
// download; what is deleted leaves; when Galley no longer knows what changed, everything is
// listed again.
// Usage: node demo/102-documenti-da-galley/demo.ts <work folder>
import { GALLEY_TEXT_FOLDER } from '../../packages/domain/src/index.ts'
import { ok, openStage, PAOLA, SHARED, say, step } from '../lib/linked-stage.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const stage = await openStage(work)
const { galley, linked } = stage
const fetched = () => galley.calls.filter(({ tool }) => tool === 'fetch_document').length
const galleyOf = (readings: Awaited<ReturnType<typeof linked.read>>) =>
  readings.find(({ feed }) => feed === 'galley')
const OFFER = `${GALLEY_TEXT_FOLDER}/Contratto/Firmati/Offerta firmata.pdf.md`

try {
  step('Paola entra in Galley e sceglie la collection del progetto da un elenco')
  await stage.signIn('galley', PAOLA)
  const [collection] = await linked.choices(PAOLA, { kind: 'galley' })
  say(`collection: ${collection?.name}`)
  await linked.saveGalley(SHARED, PAOLA, { collectionId: collection?.id ?? '' })
  const offer = galley.put({
    path: 'Contratto/Offerta.pdf',
    pages: [
      { page: 1, text: 'Offerta economica per il progetto Aurora.' },
      { page: 3, text: 'Importo complessivo: 120.000 euro.' },
    ],
    warnings: ['Scanned pages read with OCR'],
  })
  const notes = galley.put({
    path: 'Note di avvio.docx',
    kind: 'docx',
    pages: [{ page: null, text: 'Appunti della riunione di avvio.' }],
  })
  galley.put({
    path: 'Presentazione.pptx',
    kind: 'pptx',
    pages: [{ page: 2, text: 'Piano di rilascio in tre fasi.' }],
  })
  galley.put({ path: 'In coda.pdf', status: 'queued', pages: [] })
  galley.put({ path: '../../fuori dal progetto.pdf', pages: [{ page: 1, text: 'Fuori.' }] })

  step('Il server legge: il testo entra nel progetto, diviso dove iniziano le pagine')
  const first = galleyOf(await linked.read(SHARED))
  for (const path of await stage.under(GALLEY_TEXT_FOLDER)) say(`${GALLEY_TEXT_FOLDER}/${path}`)
  const text = await stage.text(`${GALLEY_TEXT_FOLDER}/Contratto/Offerta.pdf.md`)
  for (const line of text.split('\n').slice(0, 9)) say(line)
  ok(first?.outcome === 'read' && first.written === 3, 'tre documenti indicizzati, tre testi')
  ok(text.includes('estrattore: "galley"'), 'l’estrattore dichiarato è Galley')
  ok(text.includes('# Offerta.pdf'), 'il titolo è il nome del file')
  ok(text.includes('## Pagina 3\n\nImporto complessivo: 120.000 euro.'), 'citabile «da pagina 3»')
  ok(text.includes('Scanned pages read with OCR'), 'l’avviso di Galley è riportato com’è')
  ok(
    (await stage.text(`${GALLEY_TEXT_FOLDER}/Presentazione.pptx.md`)).includes('## Slide 2'),
    'una presentazione si cita per diapositiva',
  )
  ok(
    !(await stage.text(`${GALLEY_TEXT_FOLDER}/Note di avvio.docx.md`)).includes('## Pagina'),
    'un Word si cita per documento: Galley non ne dà le pagine',
  )
  const held = (await stage.under(GALLEY_TEXT_FOLDER)).join()
  ok(!held.includes('In coda'), 'un documento non ancora indicizzato non ha testo, e non entra')
  ok(!held.includes('fuori'), 'un percorso che uscirebbe dalla cartella dei testi è ignorato')
  ok(stage.published[0]?.source === 'galley', 'i testi sono nel registro delle evidenze')

  step('Niente è cambiato: nessun documento viene riscaricato')
  const before = fetched()
  const second = galleyOf(await linked.read(SHARED))
  ok(second?.outcome === 'no_news' && fetched() === before, 'nessuna novità, nessuna chiamata')

  step('Un documento spostato e rinominato cambia nome, non viene riscaricato')
  galley.move(offer, 'Contratto/Firmati/Offerta firmata.pdf')
  galley.remove(notes)
  await linked.read(SHARED)
  const after = await stage.under(GALLEY_TEXT_FOLDER)
  for (const path of after) say(`${GALLEY_TEXT_FOLDER}/${path}`)
  ok(after.includes('Contratto/Firmati/Offerta firmata.pdf.md'), 'il testo ha il nuovo nome')
  ok(!after.includes('Contratto/Offerta.pdf.md'), 'quello vecchio non c’è più')
  ok(fetched() === before, 'e a Galley non è stato chiesto di nuovo')
  ok(!after.includes('Note di avvio.docx.md'), 'il documento cancellato è uscito dal progetto')
  const moved = await stage.text(OFFER)
  ok(moved.includes('# Offerta firmata.pdf') && moved.includes('## Pagina 3'), 'stesso testo')

  step('Un contenuto nuovo viene riscaricato')
  galley.put({
    id: offer,
    path: 'Contratto/Firmati/Offerta firmata.pdf',
    pages: [{ page: 1, text: 'Offerta economica, revisione B: 135.000 euro.' }],
  })
  await linked.read(SHARED)
  ok(fetched() === before + 1, 'una sola chiamata, per il documento cambiato')
  ok((await stage.text(OFFER)).includes('135.000'), 'il testo è quello nuovo')

  step('Galley non sa più che cosa è cambiato: l’elenco si rifà per intero')
  galley.put({ path: 'Verbale di collaudo.pdf', pages: [{ page: 1, text: 'Collaudo superato.' }] })
  galley.forgetChanges()
  const whole = galleyOf(await linked.read(SHARED))
  ok(whole?.written === 1, 'trovato il documento nuovo')
  ok(fetched() === before + 2, 'una chiamata in più: gli altri sono riconosciuti dal loro id')
  console.log('\nDemo 102 riuscita.')
} finally {
  await stage.close()
}
