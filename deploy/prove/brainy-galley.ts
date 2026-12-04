// The real Brainy and Galley against a server of Octo on this computer (verification A13.7 of
// docs/esiti-brainy-galley.md). Starts a server on a database and a folder of its own, with a
// fake sign-in of the organization and one empty shared project given to who signs in, and
// keeps it running until Ctrl-C. What is real is only what the person links from «Fonti»: the
// sign-in to Brainy and Galley, and what Octo then reads, creates and moves there.
// The worker is not started: nothing is read on a schedule, and no model is called.
// Needs `pnpm db:setup` and `pnpm --filter @octo/web build`.
// Usage: node deploy/prove/brainy-galley.ts [name of the project]
//        OCTO_PORT, OCTO_BRAINY_URL and OCTO_GALLEY_URL change the defaults below.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp } from 'node:fs/promises'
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
const WEB_CLIENT = 'octo-web-prova'
const API = { audience: 'octo-api-prova', scope: 'api://octo-api-prova/octo.access' }
const PERSON = { id: 'prova-pm', name: 'PM di prova', email: 'pm@example.test' }
/** Fixed, so that the address the services send the sign-in back to stays the same. */
const DEFAULT_PORT = 8090
const DEFAULT_BRAINY = 'https://brainy.self-en.uk/api/mcp'
const DEFAULT_GALLEY = 'https://galley.self-en.uk/mcp'
const MAIN_KEY_BYTES = 32
const STARTS_WITHIN_MS = 20_000
const PROJECT_ID = 'prova'

const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const port = Number(process.env.OCTO_PORT ?? DEFAULT_PORT)
const origin = `http://localhost:${port}`
const projectName = process.argv[2] ?? 'Prova'

const dataFolder = await mkdtemp(join(tmpdir(), 'octo-prova-brainy-galley-'))
await mkdir(projectFolderOf(dataFolder, PROJECT_ID), { recursive: true })

const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: WEB_CLIENT,
  person: PERSON,
  api: API,
  webRedirects: [`${origin}/`],
})
const database = await createTestDatabase()
await seedProject(database.db, {
  id: PROJECT_ID,
  name: projectName,
  codes: ['PRJ000000'],
  owners: [PERSON.email],
})

const server = spawn(process.execPath, [root('apps/server/src/main.ts')], {
  env: {
    PATH: process.env.PATH,
    OCTO_DATABASE_URL: database.url,
    OCTO_ENTRA_AUTHORITY: entra.authority,
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: API.audience,
    OCTO_DATA_FOLDER: dataFolder,
    OCTO_WEB_CLIENT_ID: WEB_CLIENT,
    OCTO_WEB_API_SCOPE: API.scope,
    OCTO_WEB_FOLDER: root('apps/web/dist'),
    OCTO_HOST: '127.0.0.1',
    OCTO_PORT: String(port),
    OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
    OCTO_MASTER_KEY: randomBytes(MAIN_KEY_BYTES).toString('base64'),
    OCTO_BRAINY_URL: process.env.OCTO_BRAINY_URL ?? DEFAULT_BRAINY,
    OCTO_GALLEY_URL: process.env.OCTO_GALLEY_URL ?? DEFAULT_GALLEY,
    OCTO_PUBLIC_URL: origin,
  },
  stdio: ['ignore', 'inherit', 'inherit'],
})

async function close(): Promise<void> {
  if (server.exitCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve))
    server.kill('SIGTERM')
    await stopped
  }
  await entra.close()
  await database.drop()
}

let closing = false
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return
    closing = true
    void close().then(() => process.exit(0))
  })
}
server.on('exit', (code) => {
  if (closing) return
  closing = true
  console.error(`the server stopped (exit ${code})`)
  void close().then(() => process.exit(1))
})

const deadline = Date.now() + STARTS_WITHIN_MS
while (
  !(await fetch(`${origin}/health`).then(
    (response) => response.ok,
    () => false,
  ))
) {
  if (Date.now() > deadline) {
    closing = true
    await close()
    throw new Error('the server did not start in time')
  }
  await new Promise((resolve) => setTimeout(resolve, 200))
}

console.log(`
Octo è su ${origin}
  progetto condiviso: «${projectName}» (id ${PROJECT_ID}), vuoto
  cartella del server: ${dataFolder}
  ritorno del login:   ${origin}/links/<brainy|galley>/callback
Apri l'indirizzo, entra, vai su «Fonti» del progetto. Ctrl-C per chiudere:
il database è di questa prova e i collegamenti vanno rifatti a ogni avvio.`)
