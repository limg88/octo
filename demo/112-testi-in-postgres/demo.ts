// Demo 112: the folder of a synthetic project brought into Postgres once, by the command of the
// server, then searched by its words and read again from the database, without the folder.
// Database of its own, synthetic project «Aurora»: nothing real is read or written.
// Usage: node demo/112-testi-in-postgres/demo.ts <work folder>
import { execFileSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPgProjectRules, createPgProjectTexts } from '../../packages/persistence/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'
import { ok, say, step } from '../lib/steps.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const COMMAND = fileURLToPath(new URL('../../apps/server/src/import-folder.ts', import.meta.url))

const FILES: Record<string, string> = {
  'CLAUDE.md': 'Scrivi al cliente dando del lei. Le date in formato italiano.',
  'posta/2026-11/penali.md': `---
tipo: "email"
oggetto: "Penali di consegna"
da: "marco@cliente.example"
a: "pm@example.test"
cc: ""
data: "2026-11-20T09:30:00.000Z"
cartella: "INBOX"
allegati: ""
id: "<m-1@cliente.example>"
---

# Penali di consegna

Vi ricordiamo che le penali per ritardo sono dello 0,5% a settimana.
`,
  '_octo/riunioni/2026-11-10_kickoff_1a2b/report.md':
    '# Kickoff Aurora\n\nIl collaudo parte il 12 gennaio. Il rilascio è a marzo.',
  '_octo/riunioni/2026-11-10_kickoff_1a2b/_meta.md': 'id: "kickoff"',
  '_octo/testo/contratti/aurora.pdf.md':
    '## Pagina 3\n\nOggetto della fornitura.\n\n## Pagina 4\n\nArt. 9 — Penale per ritardata consegna.',
  '_octo/.riservato/costi.md': 'Tariffe interne.',
  'contratti/aurora.pdf': '%PDF-1.7',
}

const indented = (output: string): string => output.trimEnd().split('\n').join('\n   ')

const folder = join(work, 'Aurora')
await rm(folder, { recursive: true, force: true })
for (const [path, content] of Object.entries(FILES)) {
  await mkdir(dirname(join(folder, path)), { recursive: true })
  await writeFile(join(folder, path), content)
}
const database = await createTestDatabase()
try {
  await seedProject(database.db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
  const run = (...more: string[]) =>
    indented(
      execFileSync('node', [COMMAND, '--project', 'aurora', '--folder', folder, ...more], {
        env: { ...process.env, OCTO_DATABASE_URL: database.url },
        encoding: 'utf8',
      }),
    )

  step('Prova a secco: legge tutto, non scrive niente')
  say(run('--dry-run'))
  const texts = createPgProjectTexts(database.db)
  ok((await texts.list('aurora', 'mail')).length === 0, 'nessun testo in Postgres')

  step('Import vero')
  say(run())
  ok(
    (await createPgProjectRules(database.db).load('aurora')).includes('del lei'),
    'regole nel progetto',
  )

  step('Di nuovo: niente cambia')
  const again = run()
  say(again)
  ok(again.includes('Nuovi 0, cambiati 0, invariati 3.'), 'import idempotente')

  step('Ricerca per parole, senza la cartella')
  await rm(folder, { recursive: true, force: true })
  for (const hit of await texts.search(
    'aurora',
    ['mail', 'meeting', 'document'],
    'penale ritardo',
  )) {
    const where = hit.passage.pages ? `, p. ${hit.passage.pages.from}` : ''
    say(
      `${hit.text.kind} «${hit.text.title}»${where}: ${hit.passage.text.replace(/\s+/g, ' ').slice(0, 70)}`,
    )
  }
  const [contract] = await texts.search('aurora', ['document'], 'penale')
  ok(contract?.passage.pages?.from === 4, 'il contratto si trova alla pagina 4')
  const kickoff = await texts.read('aurora', 'meeting', '2026-11-10_kickoff_1a2b')
  ok(
    kickoff?.passages[0]?.text.includes('12 gennaio') === true,
    'il kickoff si rilegge da Postgres',
  )
  ok(
    (await texts.search('aurora', ['document'], 'penale', { classes: ['cliente'] })).length === 0,
    'un risultato per il cliente non legge testi interni',
  )
  say('\nDemo 112 riuscita.')
} finally {
  await database.drop()
}
