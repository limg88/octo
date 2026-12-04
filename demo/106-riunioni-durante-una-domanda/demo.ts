// Demo 106: while a question is answered, the agent asks the desk of the worker which meetings
// of the project speak of something, then for the transcript of the one it needs. Both are
// asked to Brainy as who asked the question, and only for what is of the project.
// Usage: node demo/106-riunioni-durante-una-domanda/demo.ts <work folder>
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PassageOrigin } from '../../packages/domain/src/index.ts'
import { createFsRunViews, startDeskServer } from '../../packages/infrastructure/src/index.ts'
import { asked, namesOf, textOf } from '../lib/desk-client.ts'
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
const { brainy, linked, questionTools } = stage
const desk = await startDeskServer()
const SAID = 'Partiamo il 24, se il cliente firma entro venerdì.'
const callsOf = (tool: string): number => brainy.calls.filter((call) => call.tool === tool).length

try {
  step('Due riunioni di Aurora lette dal server, e una di un altro cliente nell’archivio')
  await stage.spaceOfAurora()
  brainy.addMeeting(brainy.archiveId, {
    id: KICKOFF_ID,
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    project: 'Aurora',
    body: '## Decisioni\n\nSi parte il 24 novembre, con la firma del cliente.',
    transcript: `Paola · 00:10\n${SAID}`,
  })
  brainy.addMeeting(brainy.archiveId, {
    title: 'Stato avanzamento',
    day: '2026-11-12',
    project: 'Aurora',
    body: '## Riepilogo\n\nIl collaudo slitta di una settimana.',
  })
  brainy.addMeeting(brainy.archiveId, {
    title: 'Firma di Borea',
    day: '2026-11-11',
    project: 'Borea',
    body: 'La firma del cliente Borea è attesa lunedì.',
    transcript: 'Riservato di Borea.',
  })
  await linked.read(SHARED)
  for (const path of await stage.under('_octo/riunioni'))
    say(`nel progetto: _octo/riunioni/${path}`)

  step('Una domanda di Paola: lo sportello le offre le riunioni')
  const view = await createFsRunViews(join(work, 'viste')).open(
    stage.aurora.folder,
    'domanda-1',
    () => false,
  )
  const outside = new Map<string, PassageOrigin>()
  const opened = desk.open(
    (
      await questionTools.for(SHARED.id, PAOLA.id, {
        folder: view.folder,
        project: stage.aurora.folder,
        forClient: false,
        outside,
        trace: [],
      })
    ).tools,
  )
  const listed = namesOf((await asked(opened.access, 'tools/list')).result)
  say(`strumenti: ${listed.join(', ')}`)
  ok(listed.join() === 'search_meetings,read_transcript', 'ricerca fra le riunioni e trascrizione')

  step('L’agente cerca: «la firma del cliente»')
  const found = textOf(
    (
      await asked(opened.access, 'tools/call', {
        name: 'search_meetings',
        arguments: { question: 'la firma del cliente' },
      })
    ).result,
  )
  for (const line of found.split('\n').filter(Boolean)) say(line)
  ok(
    found.includes(`${KICKOFF_FOLDER}/report.md`),
    'trova il kickoff e ne dà il resoconto da leggere',
  )
  ok(!found.includes('Borea'), 'la riunione dell’altro cliente non arriva all’agente')
  ok(!found.includes('Stato avanzamento'), 'né quella di Aurora che non ne parla')

  step('Il resoconto non basta: l’agente chiede la trascrizione di quella riunione')
  const inView = join(view.folder, KICKOFF_FOLDER, 'transcript.md')
  const before = callsOf('fetch_page')
  const told = textOf(
    (
      await asked(opened.access, 'tools/call', {
        name: 'read_transcript',
        arguments: { meeting: KICKOFF_FOLDER },
      })
    ).result,
  )
  say(told)
  ok((await readFile(inView, 'utf8')).includes(SAID), 'la trascrizione è un file della vista')
  ok(callsOf('fetch_page') === before + 2, 'letta da Brainy adesso: una sola, quella chiesta')
  ok(
    outside.get(`${KICKOFF_FOLDER}/transcript.md`)?.name === 'Brainy',
    'chi la cita manderà alla pagina in Brainy',
  )
  ok(
    !(await stage.under('_octo/riunioni')).join().includes('transcript.md'),
    'nella cartella del progetto non è stata scritta',
  )
  ok(callsOf('query_collection') >= 1, 'che la riunione sia del progetto lo ha detto Brainy')
  opened.close()
  await view.close()

  step('Lucia non ha collegato Brainy: per le sue domande questi strumenti non ci sono')
  const { tools: none, unlinked } = await questionTools.for(SHARED.id, LUCIA.id, {
    folder: view.folder,
    project: stage.aurora.folder,
    forClient: false,
    outside,
    trace: [],
  })
  ok(none.length === 0, 'nessuno legge Brainy con l’accesso di una collega')
  ok(unlinked.includes('brainy'), 'e la risposta potrà dire che cosa non ha potuto consultare')
  console.log('\nDemo 106 riuscita.')
} finally {
  await desk.close()
  await stage.close()
}
