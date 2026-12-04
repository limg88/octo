// Demo 98: one space of Brainy per client. Octo makes the space (only for a group that exists)
// and its collection, and sorts into it the meetings of the archive that carry the option of
// the project: first a dry run that only lists, then the move. Nothing else leaves the archive.
// Usage: node demo/98-spazio-per-cliente/demo.ts <work folder>
import { KICKOFF_ID, ok, openStage, PAOLA, SHARED, say, step } from '../lib/linked-stage.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const stage = await openStage(work)
const { brainy, linked } = stage

try {
  step('L’archivio privato del registratore: riunioni di più progetti insieme')
  await stage.signIn('brainy', PAOLA)
  const kickoff = brainy.addMeeting(brainy.archiveId, {
    id: KICKOFF_ID,
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    project: 'Aurora',
    transcript: 'Paola · 00:10\nPartiamo il 24.',
  })
  const borea = brainy.addMeeting(brainy.archiveId, {
    title: 'SAL Borea',
    day: '2026-11-11',
    project: 'Borea',
  })
  const interview = brainy.addMeeting(brainy.archiveId, {
    title: 'Colloquio con un candidato',
    day: '2026-11-12',
    project: 'Colloqui',
    people: 'Paola Verdi',
  })
  const unmarked = brainy.addMeeting(brainy.archiveId, {
    title: 'Senza progetto',
    day: '2026-11-13',
  })
  say(`nell’archivio «Logbook 2026»: ${brainy.rowsOf(brainy.archiveId).length} riunioni`)

  step('Senza gruppo lo spazio non viene creato')
  const space = {
    workspaceId: brainy.workspaceId,
    title: 'Aurora',
    group: 'Aurora',
    archiveCollectionId: brainy.archiveId,
    project: 'Aurora',
    since: null,
  }
  const refused = await linked.createSpace(SHARED, PAOLA, space).then(
    () => false,
    () => true,
  )
  ok(refused && brainy.spaces.length === 0, 'il gruppo «Aurora» non esiste: nessuno spazio creato')
  ok((await linked.view(SHARED, PAOLA.id)).brainy === null, 'e il progetto non è stato impostato')

  step('Creato il gruppo in Brainy, Octo crea lo spazio e la sua collection')
  brainy.groups.add('Aurora')
  await linked.createSpace(SHARED, PAOLA, space)
  const config = (await linked.view(SHARED, PAOLA.id)).brainy
  const collection = config?.collectionId ?? ''
  ok(brainy.spaces[0]?.group === 'Aurora', 'lo spazio «Aurora» è del solo gruppo «Aurora»')
  ok(collection !== '' && collection !== brainy.archiveId, 'ha una collection sua, non l’archivio')
  ok(brainy.rowsOf(collection).length === 0, 'che nasce vuota, con le proprietà dell’archivio')

  step('La prova a vuoto elenca e non sposta')
  const dry = await linked.sort(SHARED, PAOLA, { dryRun: true })
  for (const row of dry.rows) say(`da spostare: ${row.day} · ${row.title}`)
  ok(dry.rows.length === 1 && dry.rows[0]?.id === kickoff, 'solo la riunione con Project «Aurora»')
  ok(brainy.rowsOf(collection).length === 0, 'nulla è stato spostato')

  step('Lo smistamento sposta solo le riunioni del progetto')
  const sorted = await linked.sort(SHARED, PAOLA, { dryRun: false })
  ok(sorted.moved === 1 && brainy.collectionOf(kickoff) === collection, 'il kickoff è nello spazio')
  ok(
    [borea, interview, unmarked].every((id) => brainy.collectionOf(id) === brainy.archiveId),
    'Borea, il colloquio e la riunione senza progetto restano nell’archivio privato',
  )
  const moves = brainy.calls.filter(({ tool }) => tool === 'move_page').length
  ok(moves === 1, 'una sola chiamata «move_page»')
  ok(
    (await linked.sort(SHARED, PAOLA, { dryRun: true })).rows.length === 0,
    'rifatto, non trova altro',
  )

  step('Chi non vede l’archivio non smista, e lo stato lo dice')
  brainy.hidden.add(brainy.archiveId)
  const unseen = await linked.sort(SHARED, PAOLA, { dryRun: false })
  ok(!unseen.archiveSeen && unseen.moved === 0, 'archivio non visibile: niente spostato')
  console.log('\nDemo 98 riuscita.')
} finally {
  await stage.close()
}
