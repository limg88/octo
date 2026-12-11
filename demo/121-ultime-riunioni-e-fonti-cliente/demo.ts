// Demo 121: the folder of a synthetic project with four stand-ups that say the same words on
// four days, and a statement of work. The import dates each meeting by its folder; the desk
// lists the latest by date, which a search by words cannot tell; and the statement of work,
// which has no evidence in the register, is said for the client and read by a run for the client.
// Database of its own, synthetic project «Aurora»: nothing real is read or written.
// Usage: node demo/121-ultime-riunioni-e-fonti-cliente/demo.ts <work folder>
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { importFolderInto, reportLines } from '../../apps/server/src/import-folder.ts'
import {
  createDeskTools,
  type DeskRun,
  LIST_RECENT_TOOL,
  SEARCH_TEXTS_TOOL,
} from '../../packages/application/src/index.ts'
import {
  createPgAcquisitions,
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

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const DAYS = ['2026-11-25', '2026-11-27', '2026-11-30', '2026-12-01']
const SOW = 'SOW/sow-pi7.md'
const FILES: Record<string, string> = {
  ...Object.fromEntries(
    DAYS.map((day) => [
      `_octo/riunioni/${day}_daily-standup_${day.slice(-2)}ab/report.md`,
      `# Daily standup\n\nBlocco emerso il ${day}: il rilascio è fermo.`,
    ]),
  ),
  [SOW]: '# SoW PI7\n\nIl PI7 va dal 26 ottobre al 29 gennaio.',
}

const folder = join(work, 'Aurora')
await rm(folder, { recursive: true, force: true })
for (const [path, content] of Object.entries(FILES)) {
  await mkdir(dirname(join(folder, path)), { recursive: true })
  await writeFile(join(folder, path), content)
}
const database = await createTestDatabase()
try {
  await seedProject(database.db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
  const texts = createPgProjectTexts(database.db)

  step('Import: ogni riunione prende la data dal nome della sua cartella')
  const report = await importFolderInto(database.db, { project: 'aurora', folder, dryRun: false })
  say(reportLines(report).slice(0, 2).join('\n   '))
  const meetings = await texts.list('aurora', 'meeting')
  say(meetings.map(({ id, at }) => `${at?.slice(0, 10)} ${id}`).join('\n   '))
  ok(meetings.length === DAYS.length, 'quattro riunioni')
  ok(
    meetings.every(({ id, at }) => at?.startsWith(id.slice(0, 10))),
    'ciascuna con il giorno della sua cartella',
  )

  const toolsFor = (destination: 'interna' | 'cliente') => {
    const run: DeskRun = {
      projectId: 'aurora',
      reach: { role: 'owner', destination },
      register: [],
      trace: [],
    }
    const tools = createDeskTools({
      texts,
      company: createPgCompanyRecords(database.db),
      tickets: createPgTicketChangeLog(database.db),
      records: createPgSharedRecords(database.db),
    }).for(run)
    return async (name: string, input: Record<string, unknown>): Promise<string> => {
      const tool = tools.find((candidate) => candidate.name === name)
      if (!tool) throw new Error(`no tool ${name}`)
      return tool.call(input)
    }
  }
  const internal = toolsFor('interna')

  step('Il banco elenca le ultime riunioni per data, la più recente per prima')
  const latest = await internal(LIST_RECENT_TOOL, { kind: 'meeting', limit: 3 })
  say(latest.split('\n').join('\n   '))
  const listed = latest.split('\n').map((line) => line.slice(0, 10))
  ok(
    listed.join() === [...DAYS].reverse().slice(0, 3).join(),
    'primo dicembre, poi 30 e 27 novembre',
  )
  ok(
    (await internal(LIST_RECENT_TOOL, { kind: 'mail' })) === 'This project has no mail.',
    'nessuna mail in questo progetto, e lo dice',
  )

  step('Una corsa per il cliente non vede nulla finché nessun file è «per il cliente»')
  const forClient = toolsFor('cliente')
  ok(
    (await forClient(LIST_RECENT_TOOL, { kind: 'meeting' })) === 'This project has no meeting.',
    'nessuna riunione',
  )
  ok(
    (await forClient(SEARCH_TEXTS_TOOL, { question: 'PI7 gennaio' })).startsWith('No document'),
    'nessun documento',
  )

  step('Il SoW, portato dalla cartella e senza evidenza nel registro, si segna «per il cliente»')
  const acquisitions = createPgAcquisitions(database.db)
  ok((await acquisitions.register('aurora')).length === 0, 'il registro delle acquisizioni è vuoto')
  ok(await acquisitions.classify('aurora', SOW, 'cliente'), 'il file è riconosciuto e classificato')
  ok(
    !(await acquisitions.classify('aurora', 'non/esiste.md', 'cliente')),
    'un file che non c’è resta sconosciuto',
  )
  const files = await texts.files('aurora')
  say(files.map((file) => `${file.class} ${file.path}`).join('\n   '))
  ok(files.filter((file) => file.class === 'cliente').length === 1, 'un solo file per il cliente')

  step('Ora la corsa per il cliente legge il SoW, e le riunioni interne restano fuori')
  const found = await forClient(SEARCH_TEXTS_TOOL, { question: 'PI7 gennaio' })
  say(found.replace(/\s+/g, ' ').slice(0, 110))
  ok(found.includes(`document:${SOW}`), 'il SoW')
  ok(
    (await forClient(SEARCH_TEXTS_TOOL, { question: 'blocco rilascio fermo' })).startsWith(
      'No document',
    ),
    'nessuna riunione interna',
  )
  say('\nDemo 121 riuscita.')
} finally {
  await database.drop()
}
