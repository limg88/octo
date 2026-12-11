// Demo 87: the server of Octo answers over HTTP, and only to who has a role. A fake sign-in of
// the organization, a database of its own on the test Postgres, the synthetic project «Aurora»,
// and the server started as it starts in its container. Nothing real is read or written.
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const MARCO = { id: 'demo-marco', name: 'Marco Neri', email: 'marco@example.test' }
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

const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: 'octo-demo',
  person: PAOLA,
  others: [MARCO],
  api: API,
})
const database = await createTestDatabase()
await seedProject(database.db, {
  id: 'aurora',
  name: 'Aurora',
  codes: ['AUR-2026-01'],
  owners: [PAOLA.email],
})
const dataFolder = await mkdtemp(join(tmpdir(), 'octo-demo-87-'))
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
let step = 0
/** One call to the server: what was asked, what was expected, what came back. */
async function expectCall(
  what: string,
  path: string,
  token: string | null,
  status: number,
  body: unknown,
): Promise<void> {
  const response = await fetch(`${origin}${path}`, {
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
  })
  const answer = JSON.stringify(await response.json())
  const right = response.status === status && answer === JSON.stringify(body)
  if (!right) failed += 1
  step += 1
  console.log(
    `${step}. ${what}\n   GET ${path} -> ${response.status} ${answer}  ${right ? 'OK' : 'NON ATTESO'}`,
  )
}

try {
  await up(origin, server)
  const aurora = { id: 'aurora', name: 'Aurora', codes: ['AUR-2026-01'], role: 'owner' }
  const paola = entra.accessTokenOf()
  const marco = entra.accessTokenOf(MARCO.email)

  await expectCall('Senza token', '/api/projects', null, 401, { error: 'not_signed_in' })
  await expectCall('Paola Verdi, titolare di Aurora', '/api/projects', paola, 200, [aurora])
  await expectCall(
    'Marco Neri, della stessa organizzazione ma senza ruoli',
    '/api/projects',
    marco,
    200,
    [],
  )
  await expectCall('Marco Neri apre Aurora dal suo indirizzo', '/api/projects/aurora', marco, 403, {
    error: 'access_denied',
  })
  entra.fault('access_tenant')
  await expectCall(
    'Una persona di un’altra organizzazione, con l’indirizzo di Paola',
    '/api/projects',
    entra.accessTokenOf(),
    403,
    {
      error: 'sign_in_refused',
    },
  )
  entra.fault('access_signature')
  await expectCall(
    'Un token firmato da un’altra chiave',
    '/api/projects',
    entra.accessTokenOf(),
    401,
    {
      error: 'sign_in_failed',
    },
  )
  entra.fault(null)
  await database.db.deleteFrom('project_owner').where('email', '=', PAOLA.email).execute()
  await expectCall(
    'Paola non è più titolare: lo stesso token di prima',
    '/api/projects/aurora',
    paola,
    403,
    {
      error: 'access_denied',
    },
  )

  const audit = await database.db
    .selectFrom('audit_event')
    .select(['person_name', 'action', 'project_id', 'outcome'])
    .orderBy('id')
    .execute()
  console.log('\nRegistro di audit (chi, azione, progetto, esito):')
  for (const row of audit) {
    console.log(`   ${row.person_name} | ${row.action} | ${row.project_id ?? '—'} | ${row.outcome}`)
  }
  const AUDITED = 4
  if (audit.length !== AUDITED) {
    failed += 1
    console.log(`   NON ATTESO: ${audit.length} righe invece di ${AUDITED}`)
  }
} finally {
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  await database.drop()
  await entra.close()
  await rm(dataFolder, { recursive: true, force: true })
}

console.log(
  failed === 0 ? '\nDemo 87: tutto come atteso.' : `\nDemo 87: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
