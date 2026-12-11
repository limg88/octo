// A stage to try the web app of the server as a person would, on this computer and with nothing
// real: the server and the worker of Octo with a fake sign-in that lets one choose among five
// synthetic people, a fake provider that answers without a model, a fake Jira that can be slowed,
// a worker that can be stopped and started again, a fake Brainy, a fake Galley and a fake company
// warehouse read by the remote reader. The project is «Aurora» (deploy/prove/aurora.ts). It runs
// until Ctrl-C and starts from nothing every time: its database is dropped and its folder emptied.
// Needs `pnpm db:setup` and `pnpm --filter @octo/web build`.
// Usage: node deploy/prove/scena.ts
//        OCTO_PORT changes the port of the web app (default 18190); the door of who runs the
//        trial listens on OCTO_SCENE_CONTROL_PORT (default: that port plus 5).
//        OCTO_SIM_DELAY_MS and OCTO_SIM_SLOW_MS change how long the fake provider takes.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { importFolderInto, reportLines } from '../../apps/server/src/import-folder.ts'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import { startFakeBrainy } from '../../packages/connectors/test/support/fake-brainy.ts'
import { startFakeDwsi } from '../../packages/connectors/test/support/fake-dwsi.ts'
import { startFakeGalley } from '../../packages/connectors/test/support/fake-galley.ts'
import {
  jiraChange,
  jiraComment,
  jiraIssue,
  startFakeJira,
} from '../../packages/connectors/test/support/fake-jira.ts'
import {
  type FakeEntraPerson,
  startFakeEntra,
} from '../../packages/infrastructure/test/support/fake-entra.ts'
import { startFakeProvider } from '../../packages/infrastructure/test/support/fake-provider.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'
import { writeAurora } from './aurora.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const WEB_CLIENT = 'octo-web-scena'
const API = { audience: 'octo-api-scena', scope: 'api://octo-api-scena/octo.access' }
const UNIT = 'Digital'
/** The five people of the stage, by what each may do. */
const PAOLA = { id: 'sim-pm', name: 'Paola Verdi', email: 'pm@example.test' }
const DARIO = { id: 'sim-delegato', name: 'Dario Delegato', email: 'delegato@example.test' }
const BRUNA = {
  id: 'sim-unita',
  name: 'Bruna Unità',
  email: 'unita@example.test',
  roles: [`Octo.Bu.${UNIT}`],
}
const NINO = { id: 'sim-nessuno', name: 'Nino Nessuno', email: 'nessuno@example.test' }
const ADA = { id: 'sim-admin', name: 'Ada Admin', email: 'admin@example.test' }
const PEOPLE: readonly [FakeEntraPerson, ...FakeEntraPerson[]] = [PAOLA, DARIO, BRUNA, NINO, ADA]
const WHO = [
  `${PAOLA.name}: titolare di Aurora, gestisce il modello`,
  `${DARIO.name}: delegato`,
  `${BRUNA.name}: responsabile dell'unità ${UNIT}`,
  `${NINO.name}: nessun ruolo`,
  `${ADA.name}: gestisce il modello, nessun progetto`,
]

const DEFAULT_PORT = 18190
const CONTROL_PORT_AFTER = 5
const PROJECT = { id: 'aurora', name: 'Aurora', code: 'PRJ000101' }
const WAREHOUSE = 'netsuite.demo.test'
const WAREHOUSE_SINCE = '2026-01-01'
const DEFAULT_PERIOD = '2026-11'
const KEPT_FOLDER = '.tmp/prova-scena'
const MAIN_KEY_BYTES = 32
const PUBLISHER_KEY_BYTES = 24
const STARTS_WITHIN_MS = 30_000
const TRIAL_CAP_USD = '20'
/** Once a year: the worker of the stage reads nothing on its own. */
const NO_SCHEDULED_READINGS = '0 0 1 1 *'
const DAY_MS = 24 * 60 * 60 * 1000
const SECONDS_PER_HOUR = 3600
const BAD_GATEWAY = 502

const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const port = Number(process.env.OCTO_PORT ?? DEFAULT_PORT)
const controlPort = Number(process.env.OCTO_SCENE_CONTROL_PORT ?? port + CONTROL_PORT_AFTER)
const origin = `http://localhost:${port}`
const publisherKey = randomBytes(PUBLISHER_KEY_BYTES).toString('hex')
const millis = (name: string): number | undefined =>
  process.env[name] ? Number(process.env[name]) : undefined

const listening = (server: Server, on = 0): Promise<number> =>
  new Promise((resolve) =>
    server.listen(on, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  )

// --- the folder and the database: new at every start
// One folder for each port, so that two stages on this computer do not empty each other's.
const work = root(`${KEPT_FOLDER}-${port}`)
await rm(work, { recursive: true, force: true })
const dataFolder = join(work, 'data')
const auroraFolder = join(work, 'Aurora')
await mkdir(projectFolderOf(dataFolder, PROJECT.id), { recursive: true })
await writeAurora(auroraFolder)

const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: WEB_CLIENT,
  person: PEOPLE[0],
  others: PEOPLE.slice(1),
  interactive: true,
  api: API,
  webRedirects: [`${origin}/`],
})
const database = await createTestDatabase()
await seedProject(database.db, {
  id: PROJECT.id,
  name: PROJECT.name,
  codes: [PROJECT.code],
  owners: [PAOLA.email],
})
const report = await importFolderInto(database.db, {
  project: PROJECT.id,
  folder: auroraFolder,
  dryRun: false,
})
console.log(reportLines(report).slice(0, 3).join(' | '))

// --- the company warehouse, with Paola as the project manager of Aurora
const dwsi = await startFakeDwsi()
await dwsi.exec(`
  INSERT INTO dwsi.base_employee VALUES
    (90, '${PAOLA.name}', '${PAOLA.email}', NULL, '1980-01-01', '+39 009', 50.0000, 'PM');
  UPDATE dwsi.base_project SET "name" = '${PROJECT.name}', projectmanager = '${PAOLA.name}'
    WHERE projectid = '${PROJECT.code}';
`)

// --- a fake Jira, with hours logged this month, behind a door that can be slowed
type IssueSpec = {
  type: 'Bug' | 'Story'
  summary: string
  createdDaysAgo: number
  /** Each change of state: how many days ago, and the state it went to. */
  steps: Array<[daysAgo: number, state: string]>
  priority?: string
  comment?: { daysAgo: number; author: string; body: string }
  hours: Array<[daysAgo: number, who: string, hours: number]>
}
const JIRA_PROJECT = { id: '10000', key: 'AUR', name: 'Aurora' }
const FIRST_STATE = 'Da completare'
const daysAgo = (days: number): string => new Date(Date.now() - days * DAY_MS).toISOString()
const jiraTime = (days: number): string => daysAgo(days).replace('Z', '+0000')
const ISSUES: IssueSpec[] = [
  {
    type: 'Bug',
    summary: 'Il flusso ordini si ferma senza avviso',
    createdDaysAgo: 40,
    steps: [[35, 'In corso']],
    priority: 'High',
    comment: { daysAgo: 3, author: 'Carla Bianchi', body: 'Avete una data per la correzione?' },
    hours: [
      [2, 'Marco Neri', 6],
      [1, 'Paola Verdi', 2],
    ],
  },
  {
    type: 'Bug',
    summary: 'File CSV con separatore sbagliato',
    createdDaysAgo: 30,
    steps: [
      [25, 'In corso'],
      [10, 'In test'],
    ],
    hours: [[3, 'Marco Neri', 4]],
  },
  {
    type: 'Bug',
    summary: 'Certificato scaduto sul gateway',
    createdDaysAgo: 28,
    steps: [
      [27, 'In corso'],
      [20, 'Completata'],
    ],
    priority: 'Highest',
    hours: [],
  },
  {
    type: 'Story',
    summary: 'Catalogo dei flussi di integrazione',
    createdDaysAgo: 45,
    steps: [
      [40, 'In corso'],
      [12, 'Completata'],
    ],
    hours: [[4, 'Anna Riva', 8]],
  },
  { type: 'Story', summary: 'Stima della migrazione', createdDaysAgo: 20, steps: [], hours: [] },
]
const issues = ISSUES.map((spec, index) => {
  const states = [FIRST_STATE, ...spec.steps.map(([, state]) => state)]
  const changed = spec.steps.at(-1)?.[0] ?? spec.createdDaysAgo
  const issue = jiraIssue(index + 1, `${JIRA_PROJECT.key}-${index + 1}`, JIRA_PROJECT, {
    type: spec.type,
    summary: spec.summary,
    status: states.at(-1) ?? FIRST_STATE,
    priority: spec.priority ?? 'Medium',
    created: daysAgo(spec.createdDaysAgo),
    updated: daysAgo(Math.min(changed, 1)),
    stateChanged: daysAgo(changed),
    comments: spec.comment
      ? [jiraComment(1, daysAgo(spec.comment.daysAgo), spec.comment.body, spec.comment.author)]
      : [],
    changelog: spec.steps.map(([when, state], step) =>
      jiraChange(daysAgo(when), { field: 'status', from: states[step] ?? null, to: state }),
    ),
  })
  Object.assign(issue.fields, {
    worklog: {
      worklogs: spec.hours.map(([days, who, hours]) => ({
        started: jiraTime(days),
        timeSpentSeconds: hours * SECONDS_PER_HOUR,
        author: { displayName: who },
      })),
    },
  })
  return issue
})
const jira = await startFakeJira({
  email: PAOLA.email,
  token: 'demo-token',
  projects: [JIRA_PROJECT],
  issues,
})
let slowMs = 0
const jiraDoor = createServer((asked, answer) => {
  const target = new URL(asked.url ?? '/', jira.server.origin)
  setTimeout(() => {
    const forward = request(
      target,
      { method: asked.method, headers: { ...asked.headers, host: target.host } },
      (given) => {
        answer.writeHead(given.statusCode ?? BAD_GATEWAY, given.headers)
        given.pipe(answer)
      },
    )
    forward.on('error', () => answer.writeHead(BAD_GATEWAY).end())
    asked.pipe(forward)
  }, slowMs)
})
const jiraPort = await listening(jiraDoor)

// --- a fake Brainy and a fake Galley with something of Aurora in them
const brainy = await startFakeBrainy({ projects: ['Aurora', 'Borea'] })
brainy.groups.add('Aurora')
brainy.addMeeting(brainy.archiveId, {
  title: 'Comitato guida di dicembre',
  day: '2026-12-09',
  time: '10:00',
  minutes: 45,
  project: 'Aurora',
  people: 'Paola Verdi, Carla Bianchi',
  summary: 'Boreale conferma il collaudo a Bari e chiede un referente unico.',
  body: '# Comitato guida di dicembre\n\nBoreale Logistica conferma il collaudo a Bari dal 12 gennaio 2027.\nDecisione: il referente unico di Boreale è Carla Bianchi.\n',
  transcript:
    '[00:02:10] Carla Bianchi: Confermiamo Bari dal 12 gennaio.\n[00:05:30] Paola Verdi: Ci serve un referente unico.\n',
})
brainy.addMeeting(brainy.archiveId, {
  title: 'Allineamento con Borea',
  day: '2026-12-08',
  project: 'Borea',
  summary: 'Di un altro progetto: non deve entrare in Aurora.',
  body: '# Allineamento con Borea\n\nNulla che riguardi Aurora.\n',
})
const galley = await startFakeGalley({ collection: 'Aurora' })
galley.put({
  path: 'Contratti/Capitolato tecnico Aurora.pdf',
  kind: 'pdf',
  pages: [
    { page: 1, text: 'Capitolato tecnico della piattaforma Aurora per Boreale Logistica.' },
    { page: 2, text: 'I lettori di codici a barre devono leggere il formato GS1-128 a due metri.' },
  ],
})
galley.put({
  path: 'Verbali/Verbale di collaudo.docx',
  kind: 'docx',
  pages: [{ page: null, text: 'Il collaudo richiede due operatori di magazzino per tre giorni.' }],
})

const delayMs = millis('OCTO_SIM_DELAY_MS')
const slowProviderMs = millis('OCTO_SIM_SLOW_MS')
const provider = await startFakeProvider({
  ...(delayMs === undefined ? {} : { delayMs }),
  ...(slowProviderMs === undefined ? {} : { slowMs: slowProviderMs }),
})

// --- the processes of Octo
const shared = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  OCTO_DATABASE_URL: database.url,
  OCTO_DATA_FOLDER: dataFolder,
  OCTO_MASTER_KEY: randomBytes(MAIN_KEY_BYTES).toString('base64'),
  OCTO_BRAINY_URL: brainy.url,
  OCTO_GALLEY_URL: galley.url,
  OCTO_PUBLIC_URL: origin,
  OCTO_DEV_JIRA_URL: `http://127.0.0.1:${jiraPort}`,
  OCTO_LLM_BASE_URL: provider.baseUrl,
  OCTO_LLM_MONTHLY_CAP_USD: TRIAL_CAP_USD,
  OCTO_ENGINE_ADMINS: `${PAOLA.id},${ADA.id}`,
  OCTO_READINGS_CRON: NO_SCHEDULED_READINGS,
}
const started = (entry: string, env: Record<string, string>): ChildProcess =>
  spawn(process.execPath, [root(entry)], {
    env: { ...shared, ...env },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
const startServer = (): ChildProcess =>
  started('apps/server/src/main.ts', {
    OCTO_ENTRA_AUTHORITY: entra.authority,
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: API.audience,
    OCTO_WEB_CLIENT_ID: WEB_CLIENT,
    OCTO_WEB_API_SCOPE: API.scope,
    OCTO_WEB_FOLDER: root('apps/web/dist'),
    OCTO_PUBLISHER_KEY: publisherKey,
    OCTO_HOST: '127.0.0.1',
    OCTO_PORT: String(port),
    OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
  })
const startWorker = (): ChildProcess => started('apps/server/src/worker.ts', {})
/** The processes stopped on purpose: their going is not the stage breaking. */
const halted = new Set<ChildProcess>()

/** A process of Octo that who runs the trial stops and starts again, as a restart does. */
function switchable(name: string, start: () => ChildProcess) {
  /** Null while it is kept stopped. */
  let running: ChildProcess | null = start()
  return {
    current: () => running,
    async set(on: boolean): Promise<string> {
      if (!on && running !== null) {
        const leaving = running
        running = null
        halted.add(leaving)
        const gone = new Promise((resolve) => leaving.once('exit', resolve))
        leaving.kill('SIGTERM')
        await gone
      }
      if (on && running === null) {
        running = start()
        watch(running)
      }
      return `${name} ${running === null ? 'stopped' : 'running'}`
    },
  }
}
const server = switchable('server', startServer)
/** While the worker is stopped, what is asked waits in line. */
const worker = switchable('worker', startWorker)

/** Asks the server something as one of the people of the stage. */
async function as(
  email: string,
  method: string,
  path: string,
  body?: string | null,
): Promise<string> {
  const answer = await fetch(`${origin}/api/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${entra.accessTokenOf(email)}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body } : {}),
  })
  return `${answer.status} ${await answer.text()}`
}

/** Publishes a period of the company warehouse, as the remote reader of a real server does. */
function publish(period: string): string {
  const run = spawnSync(process.execPath, [root('apps/server/src/remote.ts'), period], {
    env: {
      PATH: process.env.PATH,
      OCTO_SERVER_URL: `http://127.0.0.1:${port}`,
      OCTO_PUBLISHER_KEY: publisherKey,
      OCTO_DWSI_HOST: WAREHOUSE,
      OCTO_DWSI_PORT: String(dwsi.port),
      OCTO_DWSI_DATABASE: dwsi.database,
      OCTO_DWSI_USER: dwsi.reader.user,
      OCTO_DWSI_PASSWORD: dwsi.reader.password,
      OCTO_DWSI_TLS: 'plaintext',
      OCTO_DWSI_SINCE: WAREHOUSE_SINCE,
      OCTO_DWSI_ALLOW_LOOPBACK: 'true',
    },
    encoding: 'utf8',
  })
  return `${run.stdout}${run.stderr}`.trim()
}

// --- a door for who runs the trial: slow Jira down, publish a period, act as another person
const CONTROL_HELP =
  'slow?ms= | worker?on=0|1 | server?on=0|1 | publish?period= | as?email=&method=&path=&body= | calls'
const control = createServer(async (asked, answer) => {
  const url = new URL(asked.url ?? '/', 'http://stage')
  const say = (text: string) =>
    answer.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end(`${text}\n`)
  const param = (name: string) => url.searchParams.get(name)
  if (url.pathname === '/slow') {
    slowMs = Number(param('ms') ?? 0)
    return say(`jira answers after ${slowMs} ms`)
  }
  if (url.pathname === '/worker') return say(await worker.set(param('on') !== '0'))
  if (url.pathname === '/server') return say(await server.set(param('on') !== '0'))
  if (url.pathname === '/publish') return say(publish(param('period') ?? DEFAULT_PERIOD))
  if (url.pathname === '/as') {
    return say(
      await as(
        param('email') ?? DARIO.email,
        param('method') ?? 'GET',
        param('path') ?? '',
        param('body'),
      ),
    )
  }
  if (url.pathname === '/calls') {
    const tools = (calls: ReadonlyArray<{ tool: string }>) => calls.map((call) => call.tool)
    return say(JSON.stringify({ brainy: tools(brainy.calls), galley: tools(galley.calls) }))
  }
  say(CONTROL_HELP)
})
await listening(control, controlPort)

let closing = false
async function close(code: number): Promise<never> {
  closing = true
  for (const child of [server, worker]) child.current()?.kill('SIGTERM')
  control.close()
  jiraDoor.close()
  jira.server.close()
  await Promise.allSettled([
    provider.close(),
    brainy.close(),
    galley.close(),
    entra.close(),
    dwsi.drop(),
  ])
  await database.drop().catch(() => undefined)
  await rm(work, { recursive: true, force: true })
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void close(0))
/** A process that stops on its own takes the stage down with it. */
function watch(child: ChildProcess): void {
  child.on('exit', (code) => {
    if (closing || halted.has(child)) return
    console.error(`a process of the stage stopped (exit ${code})`)
    void close(1)
  })
}
for (const child of [server, worker]) {
  const running = child.current()
  if (running) watch(running)
}

const deadline = Date.now() + STARTS_WITHIN_MS
const healthy = (): Promise<boolean> =>
  fetch(`${origin}/health`).then(
    (answer) => answer.ok,
    () => false,
  )
while (!(await healthy())) {
  if (Date.now() > deadline) await close(1)
  await new Promise((resolve) => setTimeout(resolve, 300))
}
// Who has which role: the delegate by a delegation of the owner, the unit by its name.
await as(
  PAOLA.email,
  'POST',
  `projects/${PROJECT.id}/delegations`,
  JSON.stringify({ delegate: DARIO.email }),
)
await as(PAOLA.email, 'PUT', `projects/${PROJECT.id}/unit`, JSON.stringify({ unit: UNIT }))

console.log(`\nScena pronta: ${origin}`)
console.log('«Entra con l’utente aziendale», poi scegli la persona:')
for (const line of WHO) console.log(`  - ${line}`)
console.log('Il modello è finto: «[lenta]» in una domanda la fa durare, «[errore]» la fa fallire.')
console.log(`Jira finto: account ${PAOLA.email}, token demo-token, progetto ${JIRA_PROJECT.key}.`)
console.log(`Porta di chi prova: http://127.0.0.1:${controlPort}/ (${CONTROL_HELP})`)
console.log('Ctrl-C ferma tutto e toglie database e cartella.')
console.log(`STAGE READY ${origin}`)
