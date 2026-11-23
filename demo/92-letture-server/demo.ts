// Demo 92: the server reads a tracker by itself. Nobody has Octo open: a server and its worker,
// a fake Jira, a database of its own, the synthetic project «Aurora». The credential a person
// gives is checked and kept sealed; the worker reads at its hours (here, when asked); what it
// reads enters the folder of the project and the register of the evidence; a credential refused
// is not a reading with nothing new; the state of a ticket changes only once confirmed.
// Usage: node demo/92-letture-server/demo.ts <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import type { ServerFeedView } from '../../packages/application/src/index.ts'
import { jiraIssue, startFakeJira } from '../../packages/connectors/test/support/fake-jira.ts'
import { NO_SOURCES } from '../../packages/domain/src/index.ts'
import { createFsSourceSettings } from '../../packages/infrastructure/src/index.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import { createPgAcquisitions, openRunQueue } from '../../packages/persistence/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'demo-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
const TOKEN = 'demo-token-di-jira'
const AURORA = { id: '10000', key: 'AUR', name: 'Aurora' }
const FOLDER = '_octo/fonti/Jira'
const SEARCH = '/rest/api/3/search/jql'
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const WITHIN_MS = 30_000

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as { port: number }
  await new Promise((resolve) => probe.close(resolve))
  return port
}

/** Waits for something to be true, looked at a few times a second. */
async function until<T>(what: string, look: () => Promise<T | null>): Promise<T> {
  const deadline = Date.now() + WITHIN_MS
  while (Date.now() < deadline) {
    const found = await look()
    if (found !== null) return found
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`${what}: not in time`)
}

const port = await freePort()
const origin = `http://127.0.0.1:${port}`
const dataFolder = join(work, 'server')
const projectFolder = projectFolderOf(dataFolder, 'aurora')

const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: 'octo-web-demo',
  person: PAOLA,
  others: [LUCIA],
  api: API,
})
const jira = await startFakeJira({
  email: PAOLA.email,
  token: TOKEN,
  projects: [AURORA],
  issues: [
    jiraIssue(1, 'AUR-1', AURORA, {
      updated: '2026-11-20T10:00:00.000+0000',
      summary: 'Integrazione con il magazzino',
    }),
    jiraIssue(2, 'AUR-2', AURORA, {
      updated: '2026-11-20T11:00:00.000+0000',
      summary: 'Collaudo del modulo ordini',
    }),
  ],
})
const database = await createTestDatabase()
await seedProject(database.db, {
  id: 'aurora',
  name: 'Aurora',
  codes: ['PRJ000101'],
  owners: [PAOLA.email, LUCIA.email],
})
// The settings of the feed are of the project: they arrive with its import (demo 89).
await createFsSourceSettings().save(projectFolder, {
  ...NO_SOURCES,
  jira: {
    since: '2026-01-01',
    targetFolder: FOLDER,
    site: 'demo',
    email: 'chi-ha-collegato@example.test',
    projects: [AURORA.key],
  },
})

const common = {
  PATH: process.env.PATH,
  OCTO_DATABASE_URL: database.url,
  OCTO_DATA_FOLDER: dataFolder,
  // Made here and gone with the demo: on a real host it comes from its secret store.
  OCTO_MASTER_KEY: randomBytes(32).toString('base64'),
  OCTO_DEV_JIRA_URL: jira.server.origin,
}
/** Starts a program of the server; what the server logs of each request is left out. */
const started = (
  file: string,
  env: Record<string, string | undefined>,
  says = true,
): ChildProcess =>
  spawn(process.execPath, [root(file)], {
    env,
    stdio: ['ignore', says ? 'inherit' : 'ignore', 'inherit'],
  })
const server = started(
  'apps/server/src/main.ts',
  {
    ...common,
    OCTO_ENTRA_AUTHORITY: entra.authority,
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: API.audience,
    OCTO_HOST: '127.0.0.1',
    OCTO_PORT: String(port),
    OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
  },
  false,
)
const worker = started('apps/server/src/worker.ts', {
  ...common,
  // Not a credential: the fake Claude of the demos calls no provider.
  OCTO_LLM_API_KEY: 'demo-nessun-provider',
  OCTO_CLAUDE_PATH: root('demo/lib/fake-claude'),
  // Once a night: in the demo a reading is asked when the story needs one.
  OCTO_READINGS_CRON: '0 3 * * *',
})
const queue = await openRunQueue(database.url)

/** How long the story waits for what the worker does after a reading: three seconds. */
const AFTER_READING_TRIES = 30
let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}
const call = async (person: { email: string }, method: string, path: string, body?: object) => {
  const response = await fetch(`${origin}/api/projects/aurora/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${entra.accessTokenOf(person.email)}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the demo expects it.
  return { status: response.status, body: (await response.json()) as any }
}
const jiraOf = async (): Promise<ServerFeedView> => {
  const views: ServerFeedView[] = (await call(PAOLA, 'GET', 'feeds')).body
  const view = views.find((one) => one.feed === 'jira')
  if (!view) throw new Error('the server shows no Jira')
  return view
}
/** Asks the worker for a reading, as its schedule does at its hour, and waits for its outcome. */
async function reading() {
  const before = (await jiraOf()).last?.at ?? null
  const asked = Date.now()
  await queue.readNow()
  const outcome = await until('the reading', async () => {
    const { last } = await jiraOf()
    return last !== null && last.at !== before ? last : null
  })
  // After a reading the worker still takes the picture of the tracker and its hours: the story
  // goes on when it is done, so what it asks Jira is not taken for the next reading.
  const hours = join(projectFolder, '_octo/ore/jira')
  for (let tries = 0; tries < AFTER_READING_TRIES; tries++) {
    const names = await readdir(hours).catch(() => [])
    const written = await Promise.all(names.map((name) => stat(join(hours, name))))
    if (written.length > 0 && written.every((file) => file.mtimeMs >= asked)) break
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return outcome
}
const fileOf = async (key: string): Promise<string> => {
  const names = await readdir(join(projectFolder, FOLDER))
  return `${FOLDER}/${names.find((name) => name.startsWith(key)) ?? ''}`
}
const revisionOf = async (path: string) =>
  (await createPgAcquisitions(database.db).register('aurora')).find(
    (evidence) => evidence.path === path,
  )?.revision

try {
  await until('the server', async () =>
    (await fetch(`${origin}/health`).then(
      (response) => response.ok,
      () => false,
    ))
      ? true
      : null,
  )

  console.log('== 1. Paola dà la sua credenziale di Jira: verificata, poi custodita cifrata')
  const wrong = await call(PAOLA, 'PUT', 'feeds/jira/credential', { secret: 'token-sbagliato' })
  check(
    'una credenziale che Jira rifiuta non è custodita',
    wrong.body.error === 'feed_credential_refused',
    wrong.body.error,
  )
  const kept = await call(PAOLA, 'PUT', 'feeds/jira/credential', { secret: TOKEN })
  check(
    'quella giusta sì, e la risposta non la contiene',
    kept.status === 200 && !JSON.stringify(kept.body).includes(TOKEN),
  )
  const [row] = await database.db.selectFrom('source_credential').selectAll().execute()
  check(
    'nel database c’è solo il sigillo',
    row !== undefined && !JSON.stringify(row).includes(TOKEN),
    `${row?.sealed.slice(0, 24)}…`,
  )

  console.log('\n== 2. Nessun desktop acceso: il worker legge Jira')
  const first = await reading()
  check(
    'la lettura ha scritto i ticket nella cartella del progetto sul server',
    first.outcome === 'read',
    `${first.outcome}, ${first.written} file, come ${first.by.name}`,
  )
  const one = await fileOf('aur-1-')
  check('e sono nel registro delle evidenze, alla revisione 1', (await revisionOf(one)) === 1, one)

  const board = (
    await call(PAOLA, 'GET', 'dashboard?from=2026-10-01&to=2026-11-30&granularity=week')
  ).body
  check(
    'con la lettura il worker ha preso la fotografia del tracker: il cruscotto si calcola dal server',
    typeof board.exportedAt === 'string',
    `tracker letto il ${String(board.exportedAt).slice(0, 10)}`,
  )

  const hoursAt = (await call(PAOLA, 'GET', 'hours/settings')).body.worklogPath
  check(
    'e ha letto le ore registrate su Jira, a mesi interi, per «Ore» di «Commessa»',
    hoursAt === '_octo/ore/jira',
    hoursAt,
  )

  console.log('\n== 2b. Il commento del cruscotto, chiesto a Claude in coda')
  const range = { from: '2026-10-01', to: '2026-11-30', granularity: 'week' }
  const asked = await call(PAOLA, 'POST', 'dashboard/comments', range)
  let advice = (await call(PAOLA, 'GET', `advice/${asked.body.id}`)).body
  for (let tries = 0; advice.status !== 'done' && tries < 100; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 200))
    advice = (await call(PAOLA, 'GET', `advice/${asked.body.id}`)).body
  }
  for (const sentence of advice.result?.sentences ?? []) console.log(`   «${sentence.text}»`)
  check(
    'il worker ha risposto, e la frase con un numero non del cruscotto è stata scartata dal codice',
    advice.error === null && advice.result.sentences.length > 0 && advice.result.dropped === 1,
    `${advice.result?.sentences.length} frasi tenute, ${advice.result?.dropped} scartata`,
  )
  check(
    'la richiesta è di chi l’ha fatta: Lucia non la legge',
    (await call(LUCIA, 'GET', `advice/${asked.body.id}`)).status !== 200,
  )

  console.log('\n== 2c. «Oggi» valutata da Claude, solo su richiesta')
  const judgedAt = async (person: { email: string }) =>
    (await call(person, 'GET', 'today')).body.evaluation.at
  check('aprire «Oggi» non chiede nulla a Claude', (await judgedAt(PAOLA)) === null)
  const weighing = await call(PAOLA, 'POST', 'today/evaluations', { all: false })
  let weighed = (await call(PAOLA, 'GET', `advice/${weighing.body.id}`)).body
  for (let tries = 0; weighed.status !== 'done' && tries < 100; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 200))
    weighed = (await call(PAOLA, 'GET', `advice/${weighing.body.id}`)).body
  }
  check(
    'chiesta da Paola, la valutazione è sulla sua pagina e non su quella di Lucia',
    weighed.error === null && (await judgedAt(PAOLA)) !== null && (await judgedAt(LUCIA)) === null,
    weighed.error ?? 'valutata',
  )

  console.log('\n== 2d. Il registro dei rischi: uno per il progetto')
  await call(PAOLA, 'POST', 'risks', { title: 'Il fornitore può tardare' })
  check(
    'il rischio scritto da Paola lo legge anche Lucia',
    (await call(LUCIA, 'GET', 'risks')).body.risks[0]?.title === 'Il fornitore può tardare',
  )
  const proposing = await call(LUCIA, 'POST', 'risks/proposals')
  let proposed = (await call(LUCIA, 'GET', `advice/${proposing.body.id}`)).body
  for (let tries = 0; proposed.status !== 'done' && tries < 100; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 200))
    proposed = (await call(LUCIA, 'GET', `advice/${proposing.body.id}`)).body
  }
  const register = (await call(PAOLA, 'GET', 'risks')).body
  for (const candidate of register.candidates) console.log(`   candidato: «${candidate.title}»`)
  check(
    'Claude, chiesto da Lucia in coda, ha guardato: ciò che propone resta candidato finché una persona non decide',
    proposed.error === null && register.proposedAt !== null && register.risks.length === 1,
    `${register.candidates.length} candidati, ${register.risks.length} rischio accettato`,
  )

  console.log('\n== 2e. La chiusura della giornata sulle riunioni registrate')
  await call(PAOLA, 'POST', 'open-points', { title: 'Ambiente di collaudo' })
  // Una riunione di ieri, come la condivide un computer con Verbale: nella cartella del progetto.
  const meeting = join(projectFolder, '_octo/riunioni/sal-di-ieri')
  await mkdir(meeting, { recursive: true })
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  await writeFile(
    join(meeting, '_meta.md'),
    `---\ntipo: "riunione"\nid: "sal-1"\ntitolo: "SAL di ieri"\ndata: "${yesterday}"\ndurata-minuti: "30"\npartecipanti: "Luca, Marta"\n---\n`,
  )
  await writeFile(
    join(meeting, 'report.md'),
    '# SAL\n\nAmbiente di collaudo: fatto, pronto da stamattina.\n\nAzione: Mandare il piano di rilascio (Paola).\n',
  )
  const waits = (await call(PAOLA, 'GET', 'today')).body.closing.unread
  check('la registrazione aspetta di essere letta, e nessuno l’ha letta da solo', waits === 1)
  const closing = await call(LUCIA, 'POST', 'today/closings')
  check(
    'una chiusura alla volta per progetto',
    (await call(PAOLA, 'POST', 'today/closings')).body.error === 'source_busy',
  )
  let closed = (await call(LUCIA, 'GET', `advice/${closing.body.id}`)).body
  for (let tries = 0; closed.status !== 'done' && tries < 100; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 200))
    closed = (await call(LUCIA, 'GET', `advice/${closing.body.id}`)).body
  }
  const after = (await call(PAOLA, 'GET', 'today')).body
  const closedTitles = after.points.closed.map((point: { title: string }) => point.title)
  const openTitles = [...after.points.queued, ...after.points.others].map(
    (brief: { point: { title: string } }) => brief.point.title,
  )
  console.log(`   chiusi: ${closedTitles.join(', ')} · aperti: ${openTitles.join(', ')}`)
  check(
    'chiesta da Lucia: il punto è chiuso sulle parole del verbale, quello nuovo è aperto, per tutti',
    closed.error === null &&
      closedTitles.includes('Ambiente di collaudo') &&
      openTitles.includes('Mandare il piano di rilascio') &&
      after.closing.unread === 0,
  )

  console.log('\n== 3. Nulla è cambiato in Jira: «nessuna novità»')
  const quiet = await reading()
  check('la lettura è riuscita e non ha trovato novità', quiet.outcome === 'no_news', quiet.outcome)

  console.log('\n== 4. Un ticket cambia in Jira: il file si aggiorna da solo')
  const issue = jira.options.issues[0]
  if (!issue) throw new Error('the fake Jira has no issue')
  issue.fields.summary = 'Integrazione con il magazzino, sbloccata'
  issue.fields.updated = '2026-11-20T12:00:00.000+0000'
  const changed = await reading()
  check(
    'la lettura ha riscritto il ticket cambiato',
    changed.outcome === 'read',
    `${changed.written} file`,
  )
  const text = await readFile(join(projectFolder, await fileOf('aur-1-')), 'utf8')
  check('il file sul server dice il nuovo titolo', text.includes('sbloccata'))
  check('ed è alla revisione 2 nel registro', (await revisionOf(await fileOf('aur-1-'))) === 2)

  console.log('\n== 5. Jira rifiuta la credenziale: non è «nessuna novità»')
  jira.failNext.set(SEARCH, 401)
  const refused = await reading()
  check(
    'lo stato dice che la credenziale è da rinnovare, e di chi è',
    refused.outcome === 'credential_expired' && refused.by.name === PAOLA.name,
    `${refused.outcome}: ${refused.by.name}`,
  )

  console.log('\n== 6. Lucia dà la sua: chi arriva dopo prosegue')
  await call(LUCIA, 'PUT', 'feeds/jira/credential', { secret: TOKEN, account: PAOLA.email })
  jira.failNext.set(SEARCH, 401)
  const next = await reading()
  check(
    'rifiutata quella di Paola, la lettura prosegue come Lucia',
    next.by.name === LUCIA.name && next.outcome === 'no_news',
    `${next.outcome}, come ${next.by.name}`,
  )

  console.log('\n== 7. Il cambio di stato di un ticket: proposto, confermato, riletto')
  const proposal = await call(PAOLA, 'POST', 'tickets/AUR-2/state/proposal', { to: 'done' })
  check(
    'la proposta dice da dove a dove, e non scrive nulla',
    proposal.body.from === 'In Progress' && jira.moved.length === 0,
    `${proposal.body.from} → ${proposal.body.to}`,
  )
  const change = await call(PAOLA, 'POST', 'tickets/AUR-2/state', {
    from: proposal.body.from,
    to: proposal.body.to,
  })
  check(
    'confermato: Jira, riletto, dice che il ticket è «Done»',
    change.body.outcome === 'done' && change.body.now === 'Done',
    `${change.body.outcome}, ora ${change.body.now}`,
  )
  const stale = await call(PAOLA, 'POST', 'tickets/AUR-1/state', { from: 'To Do', to: 'Done' })
  check(
    'un ticket che non è più dove lo si era visto non viene toccato',
    stale.body.outcome === 'changed_meanwhile' && jira.moved.length === 1,
    stale.body.outcome,
  )
  const history = (await call(LUCIA, 'GET', 'ticket-changes')).body as Array<{
    key: string
    outcome: string
    by: { name: string }
  }>
  for (const entry of history) console.log(`   ${entry.key}  ${entry.outcome}  ${entry.by.name}`)
  check('ogni conferma resta scritta con il suo esito e chi l’ha data', history.length === 2)
} finally {
  await queue.stop()
  for (const child of [worker, server]) {
    child.kill('SIGTERM')
    await new Promise((resolve) => child.once('exit', resolve))
  }
  await database.drop()
  await jira.server.close()
  await entra.close()
}

console.log(
  failed === 0 ? '\nDemo 92: tutto come atteso.' : `\nDemo 92: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
