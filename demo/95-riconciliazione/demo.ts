// Demo 95: one ticket from three sources. What the tracker says (the file its feed wrote), an
// export a person uploads with the columns they name, and a notification mail of the tracker
// become events of the same ticket; the server reconciles them field by field, explains each
// field, and shows what the dates cannot settle.
// Fake sign-in, database of its own, synthetic project «Aurora». No model is asked anything.
// Usage: node demo/95-riconciliazione/demo.ts <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const WITHIN_MS = 20_000
const RECORD_FILE = '_octo/fonti/Jira/aur-1-340ca71c.md'
const NOTIFICATION = '_octo/posta/2026-11/2026-11-20_1800_ticket-aggiornato_aaaa1111.md'
const record = (status: string, at: string): string => `---
octobrief: 1
system: "jira"
type: "record"
externalId: "1"
title: "Integrazione con il magazzino"
originAt: "${at}"
record: {"key":"AUR-1","type":"Story","status":"${status}","assignee":null,"priority":"Medium","dueDate":null,"updatedAt":"${at}"}
---
# AUR-1 — Integrazione con il magazzino
`
const MAIL = `---
oggetto: "Ticket aggiornato [#AUR-1] Integrazione con il magazzino"
da: "Service Desk <noreply@freshservice.example>"
a: "pm@example.test"
cc: ""
data: "2026-11-20T18:00:00.000Z"
cartella: "Posta in arrivo/Ticket"
id: "<m-1@freshservice.example>"
---

Il ticket è stato aggiornato.

Stato: In Review
Agente: Marta Riva
`
const EXPORT = [
  'Chiave;Modificato;Stato;Assegnatario',
  'AUR-1;2026-11-21T08:00:00Z;Done;Luca Neri',
  'AUR-2;2026-11-21T08:05:00Z;Open;',
  ';2026-11-21T08:10:00Z;Open;',
].join('\n')
const MAPPING = {
  key: 'Chiave',
  at: 'Modificato',
  fields: { state: 'Stato', assignee: 'Assegnatario' },
}
const REASONS: Record<string, string> = {
  agreed: 'le fonti che lo nominano concordano',
  latest: 'è l’ultima cosa detta dal tracker',
  precedence: 'le date non decidono: vale la fonte a cui il progetto crede di più',
}

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as { port: number }
  await new Promise((resolve) => probe.close(resolve))
  return port
}

const port = await freePort()
const origin = `http://127.0.0.1:${port}`
const dataFolder = join(work, 'server')
const folder = projectFolderOf(dataFolder, 'aurora')
const put = async (path: string, text: string): Promise<void> => {
  await mkdir(dirname(join(folder, path)), { recursive: true })
  await writeFile(join(folder, path), text)
}
// What the readings of the server and the sharing from a computer left in the project (A7, A9).
await put(RECORD_FILE, record('In Progress', '2026-11-20T12:00:00.000Z'))
await put(NOTIFICATION, MAIL)

const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: 'octo-web-demo',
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
const server: ChildProcess = spawn(process.execPath, [root('apps/server/src/main.ts')], {
  env: {
    PATH: process.env.PATH,
    OCTO_DATABASE_URL: database.url,
    OCTO_DATA_FOLDER: dataFolder,
    OCTO_ENTRA_AUTHORITY: entra.authority,
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: API.audience,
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
const call = async (method: string, path: string, body?: object) => {
  const response = await fetch(`${origin}/api/projects/aurora/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the demo expects it.
  return (await response.json()) as any
}
type Field = { value: string | null; origin: string; reason: string }
const explain = (ticket: { key: string; fields: Record<string, Field> }): void => {
  for (const [field, said] of Object.entries(ticket.fields)) {
    console.log(
      `   ${ticket.key}  ${field}: «${said.value ?? 'vuoto'}», da ${said.origin}: ${REASONS[said.reason]}`,
    )
  }
}

try {
  const deadline = Date.now() + WITHIN_MS
  for (;;) {
    const up = await fetch(`${origin}/health`).then(
      (response) => response.ok,
      () => false,
    )
    if (up) break
    if (Date.now() > deadline) throw new Error('the server did not start in time')
    await new Promise((resolve) => setTimeout(resolve, 200))
  }

  console.log('== 1. Un export caricato: prima l’anteprima, poi la mappatura delle colonne')
  const columns = await call('POST', 'ticket-exports/preview', { text: EXPORT })
  check(
    'il server dice le colonne che trova, e non tiene nulla',
    columns.events === null,
    columns.columns.join(', '),
  )
  const preview = await call('POST', 'ticket-exports/preview', { text: EXPORT, mapping: MAPPING })
  check(
    'con la mappatura dice quante righe leggerebbe e quali scarta, e perché',
    preview.events === 2 && preview.rejects[0]?.reason === 'no_key',
    `${preview.events} righe lette, riga ${preview.rejects[0]?.row} scartata: senza chiave`,
  )
  check('ancora nessun ticket', (await call('GET', 'tickets')).length === 0)

  console.log(
    '\n== 2. Arrivano l’export, la mail di notifica e ciò che dice il tracker: in quest’ordine',
  )
  const exported = await call('POST', 'ticket-exports', { text: EXPORT, mapping: MAPPING })
  const unknown = await call('POST', 'ticket-notifications', { path: NOTIFICATION })
  check(
    'una mail è una notifica solo da un mittente che il progetto ha nominato',
    unknown.error === 'notification_sender_unknown',
  )
  await call('PUT', 'ticket-notifiers', { notifiers: ['@freshservice.example'] })
  const mailed = await call('POST', 'ticket-notifications', { path: NOTIFICATION })
  const read = await call('POST', 'ticket-records')
  check(
    'ognuno diventa un evento del suo ticket',
    exported.added === 2 && mailed.ticket === 'AUR-1' && read.added === 1,
    `export ${exported.added}, mail ${mailed.added} (${mailed.ticket}), tracker ${read.added}`,
  )

  console.log('\n== 3. Un solo ticket, con la ragione di ogni campo')
  const tickets = await call('GET', 'tickets')
  const [one] = tickets
  explain(one)
  check(
    'AUR-1 è un ticket solo, da tre fonti',
    tickets.filter((ticket: { key: string }) => ticket.key === 'AUR-1').length === 1,
  )
  check(
    'lo stato è quello dell’export, l’ultimo detto dal tracker, anche se è arrivato per primo',
    one.fields.state.value === 'Done' && one.fields.state.reason === 'latest',
  )
  check(
    'ciò che la mail non nomina non è stato tolto',
    one.fields.title.value === 'Integrazione con il magazzino' &&
      one.fields.priority.value === 'Medium',
  )

  console.log('\n== 4. Lo storico, com’è andata nel tracker e non com’è arrivato')
  const history = await call('GET', 'tickets/AUR-1/history')
  for (const event of history.events) {
    const said = Object.entries(event.fields as Record<string, { set?: string }>)
      .map(([field, value]) => `${field} ${value.set ?? 'vuoto'}`)
      .join(', ')
    console.log(`   ${event.at}  ${event.origin}: ${said}`)
  }
  check(
    'tracker, poi mail, poi export',
    history.events.map((event: { origin: string }) => event.origin).join() === 'api,mail,export',
  )

  console.log('\n== 5. Rimandati, non si duplicano')
  const again = await call('POST', 'ticket-exports', { text: EXPORT, mapping: MAPPING })
  check(
    'lo stesso export non aggiunge eventi',
    again.added === 0 &&
      (await call('POST', 'ticket-notifications', { path: NOTIFICATION })).added === 0,
  )

  console.log('\n== 6. Due fonti dicono cose diverse dello stesso istante')
  await put(RECORD_FILE, record('Closed', '2026-11-21T08:00:00.000Z'))
  await call('POST', 'ticket-records')
  const [clash] = await call('GET', 'tickets')
  explain({ key: clash.key, fields: { state: clash.fields.state } })
  const shown = clash.discrepancies.find((one: { field: string }) => one.field === 'state')
  check(
    'la discrepanza è mostrata, con ciò che dice ciascuna fonte',
    shown?.kind === 'same_moment',
    shown?.said
      .map((said: { origin: string; value: string }) => `${said.origin}: ${said.value}`)
      .join(' / '),
  )
  check(
    'vale il tracker, a cui il progetto crede di più',
    clash.fields.state.value === 'Closed' && clash.fields.state.reason === 'precedence',
  )
  const forExports = {
    title: ['api', 'export', 'mail'],
    state: ['export', 'api', 'mail'],
    assignee: ['api', 'export', 'mail'],
    priority: ['api', 'export', 'mail'],
    due: ['api', 'export', 'mail'],
  }
  await call('PUT', 'ticket-precedence', forExports)
  const [after] = await call('GET', 'tickets')
  check(
    'se il titolare dice di credere agli export per lo stato, vale l’export',
    after.fields.state.value === 'Done' && after.fields.state.origin === 'export',
  )
} finally {
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  await database.drop()
  await entra.close()
}

console.log(
  failed === 0 ? '\nDemo 95: tutto come atteso.' : `\nDemo 95: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
