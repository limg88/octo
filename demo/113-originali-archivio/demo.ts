// Demo 113: the originals of a synthetic project (a spreadsheet, a PDF) kept in the S3-compatible
// storage of the tests (SeaweedFS), by project, id and revision: by the import, then by a reading.
// Database and storage of the tests: nothing real is read or written.
// Usage: node demo/113-originali-archivio/demo.ts <work folder>
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTextMirror } from '../../packages/application/src/index.ts'
import { createMemoryTexts } from '../../packages/application/test/support/memory-texts.ts'
import { createS3OriginalStore } from '../../packages/infrastructure/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'
import { ok, say, step } from '../lib/steps.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
if (existsSync(root('.env.local'))) process.loadEnvFile(root('.env.local'))
const endpoint = process.env.OCTO_TEST_S3_URL
if (!endpoint) throw new Error('OCTO_TEST_S3_URL is not set: run `pnpm db:setup`')
const STORAGE = {
  OCTO_S3_URL: endpoint,
  OCTO_S3_BUCKET: 'octo-test',
  OCTO_S3_ACCESS_KEY: 'octo-test',
  OCTO_S3_SECRET_KEY: 'octo-test-only',
}
const originals = createS3OriginalStore({
  endpoint,
  region: 'us-east-1',
  bucket: STORAGE.OCTO_S3_BUCKET,
  accessKey: STORAGE.OCTO_S3_ACCESS_KEY,
  secretKey: STORAGE.OCTO_S3_SECRET_KEY,
})
// The storage of the tests outlives the demo: a project of its own each time.
const project = `aurora-${randomBytes(3).toString('hex')}`
const SAL = 'allegati/sal-novembre.xlsx'
const indented = (output: string): string => output.trimEnd().split('\n').join('\n   ')
const textOf = (data: Uint8Array | null): string =>
  new TextDecoder().decode(data ?? new Uint8Array())

const folder = join(work, 'Aurora')
const write = async (path: string, content: string) => {
  await mkdir(dirname(join(folder, path)), { recursive: true })
  await writeFile(join(folder, path), content)
}
await rm(folder, { recursive: true, force: true })
await write(SAL, 'SAL novembre: 62%')
await write('contratti/aurora.pdf', '%PDF-1.7 contratto')
await write('_octo/testo/contratti/aurora.pdf.md', '## Pagina 4\n\nArt. 9 — Penale.')
await write('_octo/.riservato/costi.xlsx', 'tariffe interne')

const database = await createTestDatabase()
try {
  await seedProject(database.db, { id: project, name: 'Aurora', codes: [], owners: [] })
  const run = (...more: string[]) =>
    indented(
      execFileSync(
        'node',
        [
          root('apps/server/src/import-folder.ts'),
          '--project',
          project,
          '--folder',
          folder,
          ...more,
        ],
        { env: { ...process.env, OCTO_DATABASE_URL: database.url, ...STORAGE }, encoding: 'utf8' },
      ),
    )

  step('Prova a secco: due originali da tenere, nessuno scritto')
  say(run('--dry-run'))
  ok((await originals.list(project)).length === 0, "l'archivio è vuoto")

  step("Import: gli originali vanno nell'archivio, il testo del PDF in Postgres")
  say(run())
  const kept = await originals.list(project)
  for (const original of kept)
    say(`${original.id} rev. ${original.revision} (${original.size} byte)`)
  ok(kept.length === 2, 'foglio e PDF archiviati')
  ok(!kept.some(({ id }) => id.includes('.riservato')), 'la cartella riservata resta fuori')

  step('Il foglio cambia: una nuova revisione, la vecchia resta')
  await write(SAL, 'SAL novembre: 70%')
  say(run())
  ok(textOf(await originals.get(project, SAL)) === 'SAL novembre: 70%', 'la revisione 2 è la nuova')
  ok(
    textOf(await originals.get(project, SAL, 1)) === 'SAL novembre: 62%',
    'la revisione 1 si rilegge',
  )

  step("Una lettura del server scrive un allegato: va anche nell'archivio")
  const writer = createTextMirror({
    texts: createMemoryTexts(),
    projectOf: (where) => (where === folder ? project : null),
    classesOf: async () => new Map(),
    originals,
  }).writer({ write: async () => 'written', writeBytes: async () => {}, claim: async () => {} })
  await writer.writeBytes(folder, 'posta/allegati/verbale.docx', new TextEncoder().encode('docx'))
  ok(
    (await originals.list(project)).some(({ id }) => id === 'posta/allegati/verbale.docx'),
    "l'allegato letto è nell'archivio",
  )
  say('\nDemo 113 riuscita.')
} finally {
  await database.drop()
}
