// The real Brainy and Galley against a server of Octo on this computer (verification A13.7 of
// docs/esiti-brainy-galley.md). Starts a server on a database and a folder of its own, with a
// fake sign-in of the organization and one empty shared project given to who signs in, and
// keeps it running until Ctrl-C. Its database, its folder and its key stay from one start to the
// next (as long as the test Postgres of `pnpm db:setup` does): the model chosen, the classes,
// the links to Brainy and Galley are found again. `--fresh` starts from nothing. What is real is only what the person links from «Fonti»: the
// sign-in to Brainy and Galley, and what Octo then reads, creates and moves there.
// With `--worker` the worker starts too, so that «Chiedi» answers: every question is then a run
// of the model, asked of the OpenAI-compatible provider of OCTO_LLM_BASE_URL with the bearer of
// OCTO_LLM_API_KEY (a key paid by use) or OCTO_LLM_OAUTH_TOKEN (the token of a subscription, for a
// gateway that runs the official CLI with it: llm-api with CREDENTIAL_PER_REQUEST=1), from the
// environment or .env.local, with the models chosen on «Modello del server». Its scheduled
// readings stay off: here a reading, and the sorting it starts, happens only when asked.
// Without `--worker` no model is called and «Chiedi» does not answer.
// Needs `pnpm db:setup` and `pnpm --filter @octo/web build`.
// With `--import <folder>` the folder of a project of this computer is brought into the database
// of the trial first (its mails, meetings and texts; the folder is only read), so that the desk
// has real data to answer on. What its Jira, Azure DevOps and Confluence feeds read comes
// with it, so that a credential can be given from «Impostazioni»: giving one reads the real system. Who signs in may set the models on «Modello del server».
// Usage: node deploy/prove/brainy-galley.ts [--worker] [--fresh] [--import <folder>] [--originals]
//        [--entra <tenant>/<client>] [--owner <e-mail>] [name of the project]
//        OCTO_PORT, OCTO_BRAINY_URL and OCTO_GALLEY_URL change the defaults below.
import { type ChildProcess, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, parseEnv } from 'node:util'
import { importFolderInto, reportLines } from '../../apps/server/src/import-folder.ts'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import { SETTINGS_FOLDER } from '../../packages/domain/src/extracted-document.ts'
import { SERVER_FEEDS } from '../../packages/domain/src/server-readings.ts'
import { createS3OriginalStore } from '../../packages/infrastructure/src/storage/s3-originals.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import {
  dropKeptDatabase,
  keptTestDatabase,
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
/** What stays from one start to the next: the database, and the folder with the key beside it. */
const KEPT_DATABASE = 'octo_prova_brainy_galley'
const KEPT_FOLDER = '.tmp/prova-brainy-galley'
const MAIN_KEY_FILE = 'main-key'
const OWNER_ONLY = 0o600
/** The file of a project that says what each of its sources reads. */
const SOURCES_FILE = 'sources.json'
const WORKER_FLAG = '--worker'
/** What who tries may spend on the model in the month of the trial, in dollars. */
const TRIAL_CAP_USD = '20'
/** Once a year: the worker of the trial reads nothing on its own. */
const NO_SCHEDULED_READINGS = '0 0 1 1 *'

const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const port = Number(process.env.OCTO_PORT ?? DEFAULT_PORT)
const origin = `http://localhost:${port}`
const args = parseArgs({
  options: {
    worker: { type: 'boolean', default: false },
    fresh: { type: 'boolean', default: false },
    import: { type: 'string' },
    originals: { type: 'boolean', default: false },
    entra: { type: 'string' },
    owner: { type: 'string', multiple: true, default: [] },
  },
  allowPositionals: true,
})
const withWorker = args.values.worker
const importedFolder = args.values.import
const projectName = args.positionals[0] ?? 'Prova'

/**
 * `--originals`: the originals kept in the S3 storage of the tests (`docker compose up test-s3`),
 * so that «Apri la fonte» gives the file. Only on this computer; the container keeps them in
 * memory, so they go when it stops.
 */
const TEST_S3 = {
  endpoint: 'http://127.0.0.1:5461',
  region: 'us-east-1',
  bucket: 'octo-prova',
  accessKey: 'octo-test',
  secretKey: 'octo-test-only',
}
const originalsAccess = args.values.originals ? TEST_S3 : null

/**
 * `--entra <tenant>/<client>`: the sign-in of the organization for real, with a registration
 * that exposes the API `api://<client>` with the permission `octo.access` and sends a single page
 * app back to this address. `--owner <e-mail>` makes who signs in an owner of the project.
 */
const realEntra = (() => {
  if (args.values.entra === undefined) return null
  const [tenant, client] = args.values.entra.split('/')
  if (!tenant || !client) throw new Error('--entra needs <tenant>/<client>')
  return {
    authority: `https://login.microsoftonline.com/${tenant}/v2.0`,
    tenant,
    client,
    audience: client,
    scope: `api://${client}/octo.access`,
  }
})()

const PROVIDER_VARIABLES = [
  'OCTO_LLM_BASE_URL',
  'OCTO_LLM_API_KEY',
  'OCTO_LLM_OAUTH_TOKEN',
] as const

/** The provider the runs of the worker are asked of; null with no address. */
async function modelAccess(): Promise<{ paidBy: string; env: Record<string, string> } | null> {
  const local = await readFile(root('.env.local'), 'utf8').then(parseEnv, () => ({}))
  const env: Record<string, string> = {}
  for (const name of PROVIDER_VARIABLES) {
    const value = process.env[name] || local[name]
    if (value) env[name] = value
  }
  if (!env.OCTO_LLM_BASE_URL) return null
  const paidBy = env.OCTO_LLM_API_KEY
    ? 'il provider, a consumo (OCTO_LLM_API_KEY)'
    : env.OCTO_LLM_OAUTH_TOKEN
      ? 'l’abbonamento di OCTO_LLM_OAUTH_TOKEN, attraverso il gateway'
      : 'il gateway, senza credenziale'
  return { paidBy, env }
}

const model = withWorker ? await modelAccess() : null
if (withWorker && model === null) {
  throw new Error(`${WORKER_FLAG} needs OCTO_LLM_BASE_URL`)
}

/**
 * What the feeds of the server read (site, project, spaces) is said in the settings of the
 * project, which the import does not bring: here they are copied from the folder, for the feeds
 * the server reads and nothing else. The folder is only read.
 */
async function bringFeedSettings(from: string, to: string): Promise<string[]> {
  const read = await readFile(join(from, SETTINGS_FOLDER, SOURCES_FILE), 'utf8').catch(() => null)
  if (read === null) return []
  const settings = JSON.parse(read) as Record<string, unknown>
  const kept = Object.fromEntries(
    SERVER_FEEDS.filter((feed) => settings[feed] != null).map((feed) => [feed, settings[feed]]),
  )
  await mkdir(join(to, SETTINGS_FOLDER), { recursive: true })
  await writeFile(join(to, SETTINGS_FOLDER, SOURCES_FILE), JSON.stringify(kept, null, 2))
  return Object.keys(kept)
}

const keptFolder = root(KEPT_FOLDER)
if (args.values.fresh) {
  await dropKeptDatabase(KEPT_DATABASE)
  await rm(keptFolder, { recursive: true, force: true })
}
const dataFolder = join(keptFolder, 'data')
await mkdir(projectFolderOf(dataFolder, PROJECT_ID), { recursive: true })

/** The key the credentials are sealed with: the same at every start, or none could be opened. */
async function keptMainKey(): Promise<string> {
  const file = join(keptFolder, MAIN_KEY_FILE)
  const kept = await readFile(file, 'utf8').catch(() => null)
  if (kept !== null) return kept.trim()
  const made = randomBytes(MAIN_KEY_BYTES).toString('base64')
  await writeFile(file, made, { mode: OWNER_ONLY })
  return made
}

const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: WEB_CLIENT,
  person: PERSON,
  api: API,
  webRedirects: [`${origin}/`],
})
const database = await keptTestDatabase(KEPT_DATABASE)
const found = await database.db
  .selectFrom('shared_project')
  .select('id')
  .where('id', '=', PROJECT_ID)
  .executeTakeFirst()
if (!found) {
  await seedProject(database.db, {
    id: PROJECT_ID,
    name: projectName,
    codes: ['PRJ000000'],
    owners: [PERSON.email],
  })
}
for (const email of args.values.owner ?? []) {
  await database.db
    .insertInto('project_owner')
    .values({ project_id: PROJECT_ID, email })
    .onConflict((conflict) => conflict.doNothing())
    .execute()
}
if (importedFolder !== undefined) {
  const report = await importFolderInto(
    database.db,
    { project: PROJECT_ID, folder: importedFolder, dryRun: false },
    originalsAccess === null ? null : createS3OriginalStore(originalsAccess),
  )
  console.log(reportLines(report).slice(0, 5).join('\n'))
  const feeds = await bringFeedSettings(importedFolder, projectFolderOf(dataFolder, PROJECT_ID))
  console.log(`fonti del server configurate dalla cartella: ${feeds.join(', ') || 'nessuna'}`)
}

/** What the server and the worker both read: the same database, folder, key and services. */
const shared = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  OCTO_DATABASE_URL: database.url,
  OCTO_DATA_FOLDER: dataFolder,
  OCTO_MASTER_KEY: await keptMainKey(),
  OCTO_BRAINY_URL: process.env.OCTO_BRAINY_URL ?? DEFAULT_BRAINY,
  OCTO_GALLEY_URL: process.env.OCTO_GALLEY_URL ?? DEFAULT_GALLEY,
  OCTO_PUBLIC_URL: origin,
  OCTO_LLM_MONTHLY_CAP_USD: TRIAL_CAP_USD,
  // The server says in «Oggi» when the worker reads next: both must read the same line.
  OCTO_READINGS_CRON: NO_SCHEDULED_READINGS,
  ...(originalsAccess === null
    ? {}
    : {
        OCTO_S3_URL: originalsAccess.endpoint,
        OCTO_S3_BUCKET: originalsAccess.bucket,
        OCTO_S3_REGION: originalsAccess.region,
        OCTO_S3_ACCESS_KEY: originalsAccess.accessKey,
        OCTO_S3_SECRET_KEY: originalsAccess.secretKey,
      }),
}
const started = (entry: string, env: Record<string, string | undefined>): ChildProcess =>
  spawn(process.execPath, [root(entry)], {
    env: { ...shared, ...env },
    stdio: ['ignore', 'inherit', 'inherit'],
  })

const server = started('apps/server/src/main.ts', {
  OCTO_ENTRA_AUTHORITY: realEntra?.authority ?? entra.authority,
  OCTO_ENTRA_TENANT_ID: realEntra?.tenant ?? TENANT,
  OCTO_API_AUDIENCE: realEntra?.audience ?? API.audience,
  OCTO_WEB_CLIENT_ID: realEntra?.client ?? WEB_CLIENT,
  OCTO_WEB_API_SCOPE: realEntra?.scope ?? API.scope,
  OCTO_WEB_FOLDER: root('apps/web/dist'),
  OCTO_HOST: '127.0.0.1',
  OCTO_PORT: String(port),
  OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
  OCTO_ENGINE_ADMINS: PERSON.id,
  ...(model?.env ?? {}),
})
const startedWorker = (): ChildProcess | null =>
  model ? started('apps/server/src/worker.ts', { ...model.env }) : null
let worker = startedWorker()
/** The worker stopped on purpose (`kill -USR2`): its exit closes nothing. */
let workerPaused = false
const processes = (): ChildProcess[] => (worker ? [server, worker] : [server])

async function stopped(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  await exited
}

async function close(): Promise<void> {
  await Promise.all(processes().map(stopped))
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
function watched(child: ChildProcess): void {
  child.on('exit', (code) => {
    if (closing || (child === worker && workerPaused)) return
    closing = true
    console.error(`${child === server ? 'the server' : 'the worker'} stopped (exit ${code})`)
    void close().then(() => process.exit(1))
  })
}
for (const child of processes()) watched(child)

// `kill -USR2 <pid of this script>` stops the worker, and starts it again the next time: a
// reading asked meanwhile waits in line, as on a server whose worker is down.
process.on('SIGUSR2', () => {
  if (!model || closing) return
  if (!workerPaused && worker) {
    workerPaused = true
    const paused = worker
    void stopped(paused).then(() => console.log(`worker stopped at ${new Date().toISOString()}`))
    return
  }
  worker = startedWorker()
  workerPaused = false
  if (worker) watched(worker)
  console.log(`worker started at ${new Date().toISOString()}`)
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
  progetto condiviso: «${projectName}» (id ${PROJECT_ID}), ${importedFolder === undefined ? 'vuoto' : `con i testi di ${importedFolder}`}
  database:           ${database.url}
  cartella del server: ${dataFolder}
  ritorno del login:   ${origin}/links/<brainy|galley>/callback
  «Chiedi»:            ${model ? `risponde, e ogni domanda la paga ${model.paidBy}` : `non risponde: riavvia con ${WORKER_FLAG}`}
Apri l'indirizzo, entra, vai su «Fonti» del progetto. Ctrl-C per chiudere:
database, cartella e chiave restano per il prossimo avvio (${'`--fresh`'} riparte da zero).`)
