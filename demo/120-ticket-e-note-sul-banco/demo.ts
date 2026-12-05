// Demo 120: the folder of a synthetic project with what a real one holds besides mails and
// meetings: tickets of a tracker, an export of it, a wiki page, figures of the company system, a
// note of the PM and a long transcript. The import brings in what is a text of a run, and the
// tools of the desk find a ticket by its number and read the transcript to its end.
// Database of its own, synthetic project «Aurora»: nothing real is read or written.
// Usage: node demo/120-ticket-e-note-sul-banco/demo.ts <work folder>
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { importFolderInto, reportLines } from '../../apps/server/src/import-folder.ts'
import {
  createDeskTools,
  type DeskRun,
  READ_DOCUMENT_TOOL,
  SEARCH_RECORDS_TOOL,
  SEARCH_TEXTS_TOOL,
} from '../../packages/application/src/index.ts'
import {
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

const TRANSCRIPT_PARTS = 25
const card = (system: string, type: string, id: string, title: string): string => `---
octobrief: 1
system: "${system}"
type: "${type}"
externalId: "${id}"
version: "1"
title: "${title}"
originAt: "2026-11-23T14:32:20.913Z"
url: "https://tracker.example/${id}"
people: []
---
# ${title}
`

const FILES: Record<string, string> = {
  '_octo/fonti/ADO/45235.md': `${card('ado', 'record', '45235', 'US 45102 | Curva di regressione')}\n- state: Design\n- assignedTo: Anna Bianchi\n`,
  '_octo/fonti/ADO/export.md': `${card('ado', 'document', 'export:1', 'Export ADO del 20/11')}\n45235,User Story,Curva di regressione,New\n`,
  '_octo/fonti/Wiki/certificati.md': `${card('confluence', 'document', 'page:7', 'Certificati PFX')}\nIl certificato scade il 31 gennaio.\n`,
  '_octo/fonti/NetSuite/ore.md': `${card('dwsi', 'document', 'dwsi:ore', 'Ore')}\nLuca 8 ore, costo 400.\n`,
  'Riunioni mie/2026-10-26 sprint planning.md':
    '# Sprint Planning S28\n\nSi parte lunedì con la curva di regressione.',
  '_octo/riunioni/2026-11-10_sal_1a2b/transcript.md': Array.from(
    { length: TRANSCRIPT_PARTS },
    (_, part) => `Battuta ${part + 1}. ${'parole '.repeat(300)}`,
  ).join('\n\n'),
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

  step('Import: ticket, pagina wiki e nota entrano; export e dati aziendali no')
  const report = await importFolderInto(database.db, {
    project: 'aurora',
    folder,
    dryRun: false,
  })
  say(reportLines(report).join('\n   '))
  ok(report.byKind.record === 2 && report.byKind.document === 1, 'due record e una nota')
  const reasons = report.skipped.map(({ reason }) => reason).sort()
  ok(
    reasons.join() === 'company_data,tracker_export',
    'fuori l’export del tracker e i dati del sistema aziendale',
  )

  const run: DeskRun = {
    projectId: 'aurora',
    reach: { role: 'owner', destination: 'interna' },
    register: [],
    trace: [],
  }
  const tools = createDeskTools({
    texts: createPgProjectTexts(database.db),
    company: createPgCompanyRecords(database.db),
    tickets: createPgTicketChangeLog(database.db),
    records: createPgSharedRecords(database.db),
  }).for(run)
  const call = async (name: string, input: Record<string, unknown>): Promise<string> => {
    const tool = tools.find((candidate) => candidate.name === name)
    if (!tool) throw new Error(`no tool ${name}`)
    return tool.call(input)
  }
  const shown = (text: string): string => text.replace(/\s+/g, ' ').slice(0, 110)

  step('Il banco trova il ticket dal suo numero')
  const ticket = await call(SEARCH_RECORDS_TOOL, { question: '45235' })
  say(shown(ticket))
  ok(ticket.includes('state: Design'), 'il ticket 45235 con il suo stato')

  step('Il banco trova la pagina della wiki e la nota del PM')
  ok(
    (await call(SEARCH_RECORDS_TOOL, { question: 'certificato scade' })).includes('31 gennaio'),
    'la pagina dei certificati',
  )
  const note = await call(SEARCH_TEXTS_TOOL, { question: 'sprint planning lunedì' })
  say(shown(note))
  ok(note.includes('document:Riunioni mie/2026-10-26 sprint planning.md'), 'la nota del PM')

  step('Una trascrizione lunga si legge fino in fondo, a parti')
  const id = 'transcript:2026-11-10_sal_1a2b'
  const start = await call(READ_DOCUMENT_TOOL, { document: id })
  say(shown(start))
  const end = await call(READ_DOCUMENT_TOOL, { document: id, from: 21 })
  say(shown(end))
  ok(start.includes(`parts 1-10 of ${TRANSCRIPT_PARTS}`), 'le prime dieci parti')
  ok(end.includes(`Battuta ${TRANSCRIPT_PARTS}.`), 'l’ultima battuta')
  say('\nDemo 120 riuscita.')
} finally {
  await database.drop()
}
