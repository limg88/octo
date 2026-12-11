// Demo 90: two people of a shared project change the same open point. Who writes on a version
// somebody else replaced is shown both versions and chooses; the history says who chose what.
// Fake sign-in, database of its own, synthetic people: nothing real is read or written.
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'demo-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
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

const dataFolder = await mkdtemp(join(tmpdir(), 'octo-demo-90-'))
const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: 'octo-demo',
  person: PAOLA,
  others: [LUCIA],
  api: API,
})
const database = await createTestDatabase()
await seedProject(database.db, {
  id: 'aurora',
  name: 'Aurora',
  codes: ['PRJ000101'],
  owners: [PAOLA.email, LUCIA.email],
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

type Point = { title: string; owner: string; state: string }
type Answer = {
  status: number
  body: {
    pointVersions?: Record<string, number>
    conflict?: { theirs: { version: number; author: { name: string }; value: Point }; mine: Point }
  }
}
type Line = {
  version: number
  author: { name: string }
  how: string
  over: { name: string } | null
}

const as = (person: typeof PAOLA) => async (method: string, path: string, body?: object) => {
  const response = await fetch(`${origin}/api/projects/aurora/open-points${path}`, {
    method,
    headers: {
      authorization: `Bearer ${entra.accessTokenOf(person.email)}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: response.status, body: await response.json() } as Answer
}
const paola = as(PAOLA)
const lucia = as(LUCIA)

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}
const HOW: Record<string, string> = {
  written: 'ha scritto',
  chose_mine: 'ha tenuto la propria versione al posto di quella di',
  chose_theirs: 'ha tenuto, al posto della propria, la versione di',
}

try {
  await up(origin, server)

  console.log('1. Paola apre un punto; lei e Lucia lo leggono alla versione 1')
  const opened = await paola('POST', '', {
    title: 'Chiedere al cliente le credenziali del magazzino',
  })
  const id = Object.keys(opened.body.pointVersions ?? {})[0] ?? ''
  check('il punto è alla versione 1', opened.body.pointVersions?.[id] === 1)

  console.log('2. Paola lo assegna a Rossi (versione 2). Lucia, che ha ancora la 1, lo chiude')
  await paola('PATCH', `/${id}`, { change: { owner: 'Rossi' }, expected: 1 })
  const clash = await lucia('PATCH', `/${id}`, { change: { state: 'resolved' }, expected: 1 })
  const { theirs, mine } = clash.body.conflict ?? {}
  check(
    'Lucia vede il conflitto, e nulla di suo è stato scritto',
    clash.status === 409 && theirs?.value.state === 'open',
  )
  console.log(
    `      quella di ${theirs?.author.name}: di ${theirs?.value.owner}, ${theirs?.value.state}`,
  )
  console.log(`      la sua:                 di ${mine?.owner}, ${mine?.state}`)

  console.log('3. Lucia tiene la sua (versione 3). Paola, che ha ancora la 2, cambia di nuovo')
  const kept = await lucia('PATCH', `/${id}`, {
    change: { state: 'resolved' },
    expected: 2,
    resolving: true,
  })
  check('la scelta di Lucia è scritta', kept.body.pointVersions?.[id] === 3)
  const second = await paola('PATCH', `/${id}`, { change: { owner: 'Bianchi' }, expected: 2 })
  check(
    'anche Paola vede il conflitto',
    second.status === 409 && second.body.conflict?.theirs.author.name === LUCIA.name,
  )

  console.log('4. Paola tiene la versione di Lucia: nulla cambia, ma la scelta resta scritta')
  const theirsKept = await paola('POST', `/${id}/kept`, { version: 3 })
  check('il punto resta alla versione 3', theirsKept.body.pointVersions?.[id] === 3)

  console.log('5. Lo storico del punto')
  const history = (await paola('GET', `/${id}/history`)).body as unknown as Line[]
  for (const line of history) {
    console.log(
      `      v${line.version}  ${line.author.name} ${HOW[line.how]}${line.over ? ` ${line.over.name}` : ''}`,
    )
  }
  check(
    'dice chi ha scelto: Lucia la propria, Paola quella di Lucia',
    history.map((line) => `${line.author.name}:${line.how}`).join(' ') ===
      'Paola Verdi:written Paola Verdi:written Lucia Bruno:chose_mine Paola Verdi:chose_theirs',
  )

  console.log('6. Il testo che l’agente legge nella cartella del progetto')
  const text = await readFile(
    join(projectFolderOf(dataFolder, 'aurora'), '_octo/progetto/open-point.md'),
    'utf8',
  )
  check(
    'riporta il punto com’è ora, chiuso',
    text.includes('credenziali del magazzino') && !text.includes('Bianchi'),
  )
} finally {
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  await database.drop()
  await entra.close()
  await rm(dataFolder, { recursive: true, force: true })
}

console.log(
  failed === 0 ? '\nDemo 90: tutto come atteso.' : `\nDemo 90: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
