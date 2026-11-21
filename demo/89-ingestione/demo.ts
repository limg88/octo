// Demo 89: an existing project, a folder of a computer, is imported into the server through the
// contract of ingestion. Counts, contents and links are checked; the import repeated adds
// nothing; a file that changes gets a new revision and the old content stays kept.
// Usage: node demo/89-ingestione/demo.ts <folder of Aurora> <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { appendFile, readdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contentsFolderOf, projectFolderOf } from '../../apps/server/src/today.ts'
import {
  createHttpIngestionClient,
  type ImportReport,
  importProject,
} from '../../packages/infrastructure/src/index.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'

const [aurora, work] = process.argv.slice(2)
if (!aurora || !work) throw new Error('usage: demo.ts <folder of Aurora> <work folder>')

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const SERVER = fileURLToPath(new URL('../../apps/server/src/main.ts', import.meta.url))
const STARTS_WITHIN_MS = 20_000

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as { port: number }
  await new Promise((resolve) => probe.close(resolve))
  return port
}

async function up(origin: string, server: ChildProcess): Promise<void> {
  const deadline = Date.now() + STARTS_WITHIN_MS
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('the server stopped while starting')
    const answered = await fetch(`${origin}/health`).then(
      (response) => response.ok,
      () => false,
    )
    if (answered) return
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('the server did not start in time')
}

const filesUnder = async (folder: string): Promise<number> =>
  (await readdir(folder, { withFileTypes: true, recursive: true })).filter((entry) =>
    entry.isFile(),
  ).length

const dataFolder = join(work, 'server')
const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: 'octo-demo',
  person: PAOLA,
  api: API,
})
const database = await createTestDatabase()
await seedProject(database.db, {
  id: 'aurora',
  name: 'Aurora',
  codes: ['PRJ000101'],
  owners: [PAOLA.email],
})
const port = await freePort()
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, [SERVER], {
  env: {
    PATH: process.env.PATH,
    OCTO_DATABASE_URL: database.url,
    OCTO_ENTRA_AUTHORITY: entra.authority,
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: API.audience,
    OCTO_DATA_FOLDER: dataFolder,
    OCTO_HOST: '127.0.0.1',
    OCTO_PORT: String(port),
    OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
  },
  stdio: ['ignore', 'ignore', 'inherit'],
})

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}
const said = ({ outcome }: ImportReport): string =>
  `${outcome.added} nuovi, ${outcome.changed} cambiati, ${outcome.unchanged} uguali`

try {
  await up(origin, server)
  const token = entra.accessTokenOf()
  const client = createHttpIngestionClient({ origin, projectId: 'aurora', token: () => token })
  const local = await filesUnder(aurora)

  console.log(`1. Import di «Aurora» (${local} file sul computer)`)
  const first = await importProject({ folder: aurora, client })
  const onServer = await filesUnder(projectFolderOf(dataFolder, 'aurora'))
  check(
    'conteggi uguali: computer, acquisizione, cartella sul server',
    first.files === onServer && first.outcome.added === first.files,
    `${first.files} mandati, ${onServer} sul server; ${said(first)}`,
  )
  check('ogni file ha sul server lo stesso contenuto', first.mismatched.length === 0)
  check(
    'i collegamenti fra i file portano a qualcosa',
    first.brokenLinks.length === 0,
    `${first.brokenLinks.length} rotti`,
  )
  check(
    'nulla lasciato sul computer senza dirlo',
    first.files + first.skipped.length >= local,
    `${first.skipped.length} saltati`,
  )

  console.log('2. Lo stesso import, ripetuto')
  const again = await importProject({ folder: aurora, client })
  const acquisitions = await database.db.selectFrom('acquisition').select('id').execute()
  const revisions = await database.db.selectFrom('evidence_revision').select('revision').execute()
  check(
    'è la stessa acquisizione, non una seconda',
    again.acquisitionId === first.acquisitionId && acquisitions.length === 1,
  )
  check(
    'nessun file duplicato nel registro',
    revisions.length === first.files,
    `${revisions.length} revisioni`,
  )

  console.log('3. «Oggi» letto dal server sulla cartella importata')
  const today = await fetch(`${origin}/api/projects/aurora/today`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const page = (await today.json()) as { day?: string; count?: number }
  check(
    'il server compone la pagina del giorno dai file arrivati',
    today.ok && (page.count ?? 0) > 0,
    `${page.count} cose da fare il ${page.day}`,
  )

  console.log('4. Un file cambia sul computer, poi un nuovo import')
  const changedPath = (await client.register()).find((evidence) => evidence.path.endsWith('.md'))
  if (!changedPath) throw new Error('Aurora has no Markdown file')
  await appendFile(join(aurora, changedPath.path), '\nUna riga in più.\n')
  const third = await importProject({ folder: aurora, client })
  const after = (await client.register()).find((evidence) => evidence.id === changedPath.id)
  check(
    'solo quel file ha una revisione nuova',
    third.outcome.changed === 1 && third.outcome.added === 0,
    said(third),
  )
  check(
    'stesso identificativo, revisione 2',
    after?.revision === 2,
    `${changedPath.path}: revisione ${after?.revision}`,
  )
  const kept = await readdir(contentsFolderOf(dataFolder, 'aurora'))
  check(
    'il contenuto di prima resta conservato fuori dalla cartella',
    kept.includes(changedPath.sha256),
  )
} finally {
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  await database.drop()
  await entra.close()
}

console.log(
  failed === 0 ? '\nDemo 89: tutto come atteso.' : `\nDemo 89: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
