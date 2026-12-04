// The real Brainy and Galley against a server of Octo on this computer (verification A13.7 of
// docs/esiti-brainy-galley.md). Starts a server on a database and a folder of its own, with a
// fake sign-in of the organization and one empty shared project given to who signs in, and
// keeps it running until Ctrl-C. What is real is only what the person links from «Fonti»: the
// sign-in to Brainy and Galley, and what Octo then reads, creates and moves there.
// With `--worker` the worker starts too, so that «Chiedi» answers: every question is then a run
// of the model, paid to the provider (OCTO_LLM_API_KEY) or, without it, by the subscription of
// who runs this (OCTO_LLM_OAUTH_TOKEN, from the environment or .env.local). Its scheduled
// readings stay off: here a reading, and the sorting it starts, happens only when asked.
// Without `--worker` no model is called and «Chiedi» does not answer.
// Needs `pnpm db:setup` and `pnpm --filter @octo/web build`.
// Usage: node deploy/prove/brainy-galley.ts [--worker] [name of the project]
//        OCTO_PORT, OCTO_BRAINY_URL and OCTO_GALLEY_URL change the defaults below.
import { type ChildProcess, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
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
const WORKER_FLAG = '--worker'
/** Once a year: the worker of the trial reads nothing on its own. */
const NO_SCHEDULED_READINGS = '0 0 1 1 *'

const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const port = Number(process.env.OCTO_PORT ?? DEFAULT_PORT)
const origin = `http://localhost:${port}`
const args = process.argv.slice(2)
const withWorker = args.includes(WORKER_FLAG)
const projectName = args.find((arg) => arg !== WORKER_FLAG) ?? 'Prova'

/** Who pays the runs of the worker, as deploy/prove/run.sh decides it; null with no credential. */
async function modelAccess(): Promise<{ paidBy: string; env: Record<string, string> } | null> {
  const local = await readFile(root('.env.local'), 'utf8').then(parseEnv, () => ({}))
  const found = (name: string): string | undefined => process.env[name] || local[name]
  const apiKey = found('OCTO_LLM_API_KEY')
  if (apiKey) {
    const baseUrl = found('OCTO_LLM_BASE_URL')
    return {
      paidBy: 'il provider, a consumo (OCTO_LLM_API_KEY)',
      env: { OCTO_LLM_API_KEY: apiKey, ...(baseUrl ? { OCTO_LLM_BASE_URL: baseUrl } : {}) },
    }
  }
  const token = found('OCTO_LLM_OAUTH_TOKEN')
  if (!token) return null
  return {
    paidBy: 'il tuo abbonamento (OCTO_LLM_OAUTH_TOKEN)',
    // A run is given the key of the provider and nothing else of the worker: the token travels
    // as that key, and the wrapper hands it to Claude Code as the sign-in of the subscription.
    env: {
      OCTO_LLM_API_KEY: token,
      OCTO_CLAUDE_PATH: root('deploy/prove/claude-subscription-worker.sh'),
    },
  }
}

const model = withWorker ? await modelAccess() : null
if (withWorker && model === null) {
  throw new Error(`${WORKER_FLAG} needs OCTO_LLM_API_KEY or OCTO_LLM_OAUTH_TOKEN: neither is set`)
}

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

/** What the server and the worker both read: the same database, folder, key and services. */
const shared = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  OCTO_DATABASE_URL: database.url,
  OCTO_DATA_FOLDER: dataFolder,
  OCTO_MASTER_KEY: randomBytes(MAIN_KEY_BYTES).toString('base64'),
  OCTO_BRAINY_URL: process.env.OCTO_BRAINY_URL ?? DEFAULT_BRAINY,
  OCTO_GALLEY_URL: process.env.OCTO_GALLEY_URL ?? DEFAULT_GALLEY,
  OCTO_PUBLIC_URL: origin,
}
const started = (entry: string, env: Record<string, string | undefined>): ChildProcess =>
  spawn(process.execPath, [root(entry)], {
    env: { ...shared, ...env },
    stdio: ['ignore', 'inherit', 'inherit'],
  })

const server = started('apps/server/src/main.ts', {
  OCTO_ENTRA_AUTHORITY: entra.authority,
  OCTO_ENTRA_TENANT_ID: TENANT,
  OCTO_API_AUDIENCE: API.audience,
  OCTO_WEB_CLIENT_ID: WEB_CLIENT,
  OCTO_WEB_API_SCOPE: API.scope,
  OCTO_WEB_FOLDER: root('apps/web/dist'),
  OCTO_HOST: '127.0.0.1',
  OCTO_PORT: String(port),
  OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
})
const worker = model
  ? started('apps/server/src/worker.ts', {
      ...model.env,
      OCTO_READINGS_CRON: NO_SCHEDULED_READINGS,
    })
  : null
const processes = worker ? [server, worker] : [server]

async function stopped(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  await exited
}

async function close(): Promise<void> {
  await Promise.all(processes.map(stopped))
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
for (const child of processes) {
  child.on('exit', (code) => {
    if (closing) return
    closing = true
    console.error(`${child === server ? 'the server' : 'the worker'} stopped (exit ${code})`)
    void close().then(() => process.exit(1))
  })
}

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
  «Chiedi»:            ${model ? `risponde, e ogni domanda la paga ${model.paidBy}` : `non risponde: riavvia con ${WORKER_FLAG}`}
Apri l'indirizzo, entra, vai su «Fonti» del progetto. Ctrl-C per chiudere:
il database è di questa prova e i collegamenti vanno rifatti a ogni avvio.`)
