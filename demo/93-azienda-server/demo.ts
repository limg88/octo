// Demo 93: what the company system says of a shared project reaches the server from a remote
// reader, outbound only and with a key of its own. A connection that breaks half way leaves what
// was published before; the next attempt publishes the period whole and a further one doubles
// nothing. Who owns a project is who the warehouse says manages its code; an owner delegates;
// who is responsible for a business unit sees the indicators and no document.
// Fake sign-in, fake warehouse, database of its own, synthetic project «Aurora».
// Usage: node demo/93-azienda-server/demo.ts <work folder>
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHttpPublishingServer, publishCompany } from '../../apps/server/src/remote-reading.ts'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import { startFakeDwsi } from '../../packages/connectors/test/support/fake-dwsi.ts'
import { createWarehouseCompanyReader } from '../../packages/infrastructure/src/index.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import { createPgAcquisitions } from '../../packages/persistence/src/index.ts'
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
const BRUNO = {
  id: 'demo-bruno',
  name: 'Bruno Costa',
  email: 'bruno@example.test',
  roles: ['Octo.Bu.Delivery Nord'],
}
const CODE = 'PRJ000101'
const PERIOD = '2026-11'
const FOLDER = '_octo/fonti/NetSuite'
const KEY = randomBytes(24).toString('hex')
/** Any name of a private host: in a demo every warehouse is the one on this computer. */
const WAREHOUSE = 'netsuite.demo.test'
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const WITHIN_MS = 20_000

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

const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: 'octo-web-demo',
  person: PAOLA,
  others: [LUCIA, BRUNO],
  api: API,
})
const dwsi = await startFakeDwsi()
await dwsi.exec(`
  INSERT INTO dwsi.base_employee VALUES
    (90, '${PAOLA.name}', '${PAOLA.email}', NULL, '1980-01-01', '+39 009', 50.0000, 'PM');
  UPDATE dwsi.base_project SET "name" = 'Aurora', projectmanager = '${PAOLA.name}'
    WHERE projectid = '${CODE}';
`)
const database = await createTestDatabase()
// The project exists and nobody owns it yet: the remote reader says who does.
await seedProject(database.db, { id: 'aurora', name: 'Aurora', codes: [CODE], owners: [] })

const server: ChildProcess = spawn(process.execPath, [root('apps/server/src/main.ts')], {
  env: {
    PATH: process.env.PATH,
    OCTO_DATABASE_URL: database.url,
    OCTO_DATA_FOLDER: dataFolder,
    OCTO_ENTRA_AUTHORITY: entra.authority,
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: API.audience,
    OCTO_PUBLISHER_KEY: KEY,
    OCTO_HOST: '127.0.0.1',
    OCTO_PORT: String(port),
    OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
  },
  stdio: ['ignore', 'ignore', 'inherit'],
})
/** What the remote reader is given on its host: where the server is, its key, the warehouse. */
const remoteEnv = {
  PATH: process.env.PATH,
  OCTO_SERVER_URL: origin,
  OCTO_PUBLISHER_KEY: KEY,
  // The warehouse is named, never addressed: here the name leads to this computer.
  OCTO_DWSI_HOST: WAREHOUSE,
  OCTO_DWSI_PORT: String(dwsi.port),
  OCTO_DWSI_DATABASE: dwsi.database,
  OCTO_DWSI_USER: dwsi.reader.user,
  OCTO_DWSI_PASSWORD: dwsi.reader.password,
  OCTO_DWSI_TLS: 'plaintext',
  OCTO_DWSI_SINCE: '2026-01-01',
  OCTO_DWSI_ALLOW_LOOPBACK: 'true',
}
/** Runs the remote reader as its host would, and gives back what it printed. */
const remoteReader = (): string => {
  const run = spawnSync(process.execPath, [root('apps/server/src/remote.ts'), PERIOD], {
    env: remoteEnv,
    encoding: 'utf8',
  })
  return `${run.stdout}${run.stderr}`.trim()
}

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}
const call = async (person: { email: string }, method: string, path: string, body?: object) => {
  const response = await fetch(`${origin}/api/${path}`, {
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
const projectsOf = async (person: { email: string }): Promise<string[]> =>
  (await call(person, 'GET', 'projects')).body.map(
    (project: { name: string; role: string }) => `${project.name} (${project.role})`,
  )
const register = () => createPgAcquisitions(database.db).register('aurora')
const filesOnServer = (): Promise<string[]> =>
  readdir(join(projectFolderOf(dataFolder, 'aurora'), FOLDER), { recursive: true }).catch(() => [])
const euro = (amount: number | null): string =>
  amount === null ? 'non noto' : `${amount.toLocaleString('it-IT')} €`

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

  console.log('== 1. Prima del lettore remoto: «Aurora» esiste e non è di nessuno')
  check('Paola non vede alcun progetto', (await projectsOf(PAOLA)).length === 0)

  console.log('\n== 2. La connessione cade a metà della pubblicazione del periodo')
  const published = createHttpPublishingServer(origin, KEY)
  const warehouse = createWarehouseCompanyReader(
    {
      host: WAREHOUSE,
      port: dwsi.port,
      database: dwsi.database,
      user: dwsi.reader.user,
      secret: dwsi.reader.password,
      tls: 'plaintext',
      since: '2026-01-01',
      targetFolder: FOLDER,
    },
    { allowLoopback: true, resolveHost: async () => [{ address: '127.0.0.1', family: 4 }] },
  )
  let sent = 0
  const [broken] = await publishCompany(
    {
      ...published,
      upload: async (...part) => {
        sent += 1
        if (sent > 3) throw new Error('la connessione è caduta')
        return published.upload(...part)
      },
    },
    warehouse,
    PERIOD,
  )
  check(
    'il lettore dice che non è riuscito, e perché',
    broken?.outcome === 'failed',
    `${broken?.error}, dopo ${sent - 1} file inviati`,
  )
  check(
    'nulla del periodo è in vista: né file né evidenze né cifre',
    (await filesOnServer()).length === 0 && (await register()).length === 0,
  )

  console.log('\n== 3. Il nuovo tentativo, dal programma del lettore remoto')
  console.log(`   ${remoteReader()}`)
  const first = await register()
  check(
    'il periodo è pubblicato intero',
    first.length > 0 && (await filesOnServer()).length > 0,
    `${first.length} file nel registro, revisione 1`,
  )
  console.log(`   ${remoteReader()}`)
  const again = await register()
  check('rilanciato, non duplica nulla', JSON.stringify(again) === JSON.stringify(first))
  const acquisitions = await database.db
    .selectFrom('acquisition')
    .select('id')
    .where('project_id', '=', 'aurora')
    .execute()
  check(
    'il tentativo caduto e quelli riusciti sono la stessa acquisizione',
    acquisitions.length === 1,
    acquisitions[0]?.id,
  )

  console.log('\n== 4. Chi è titolare lo dice il sistema aziendale')
  check(
    'Paola, project manager della commessa, ora vede «Aurora» da titolare',
    (await projectsOf(PAOLA)).join() === 'Aurora (owner)',
  )
  check('Lucia no', (await projectsOf(LUCIA)).length === 0)

  console.log('\n== 5. Gli indicatori, calcolati dal codice')
  const { body: indicators } = await call(PAOLA, 'GET', 'projects/aurora/indicators')
  const [code] = indicators.codes
  console.log(
    `   ${code.code} ${code.name}: ordinato ${euro(code.ordered)}, fatturato ${euro(code.invoiced)}, da fatturare ${euro(code.toInvoice)}, ricavo riconosciuto ${euro(code.recognized)}`,
  )
  check(
    'una riga per commessa, del periodo pubblicato',
    indicators.period === PERIOD && indicators.codes.length === 1,
  )
  check(
    '«da fatturare» è ordinato meno fatturato',
    code.ordered === null ||
      code.invoiced === null ||
      code.toInvoice === Math.round((code.ordered - code.invoiced) * 100) / 100,
  )

  console.log('\n== 5b. «Commessa» calcolata dal server, e i costi delle persone')
  const { status: sheetStatus, body: sheets } = await call(PAOLA, 'GET', 'projects/aurora/sheets')
  const [sheet] = sheets
  console.log(
    `   ${sheet?.code}: ordinato ${euro(sheet?.ordered ?? null)}, costi ${euro(sheet?.costs ?? null)}, fino a ${sheet?.through}`,
  )
  check(
    'la scheda della commessa è calcolata dalle ore e dagli ordini pubblicati',
    sheetStatus === 200 && sheets.length === 1 && sheet.code === CODE,
  )
  const folder = join(projectFolderOf(dataFolder, 'aurora'), FOLDER)
  const readable = await Promise.all(
    (await filesOnServer())
      .filter((name) => name.endsWith('.md'))
      .map((name) => readFile(join(folder, name), 'utf8')),
  )
  check(
    'nella cartella che il modello legge non c’è il costo di alcuna persona',
    readable.length > 0 && readable.every((content) => !/laborcost/i.test(content)),
    `${readable.length} file`,
  )

  console.log('\n== 5c. «Previsionale» e budget dal server')
  const month = '2026-10'
  const forecast = await call(PAOLA, 'GET', `projects/aurora/forecast?month=${month}`)
  check(
    'il previsionale del mese è calcolato dal server sulle ore e sugli ordini pubblicati',
    forecast.status === 200 && forecast.body.forecast.rows.length === 1,
    `${forecast.body.forecast?.rows.length} commessa`,
  )
  const kept = (await call(PAOLA, 'GET', 'projects/aurora/forecast/settings')).body
  const saved = await call(PAOLA, 'PUT', 'projects/aurora/forecast/settings', {
    ...kept,
    months: { [month]: { [CODE]: { budgetCosts: 60000 } } },
  })
  const budget = (await call(PAOLA, 'GET', 'projects/aurora/sheets')).body[0]?.budgetCosts
  check(
    'il budget dei costi che Paola tiene entra nella scheda della commessa',
    saved.status === 200 && budget === 60000,
    euro(budget ?? null),
  )

  console.log('\n== 6. La delega')
  await call(PAOLA, 'POST', 'projects/aurora/delegations', { delegate: LUCIA.email })
  check(
    'Lucia, delegata da Paola, lavora su «Aurora»',
    (await projectsOf(LUCIA)).join() === 'Aurora (delegate)' &&
      (await call(LUCIA, 'GET', 'projects/aurora/evidence')).status === 200,
  )
  check(
    'ma non può delegare a sua volta',
    (await call(LUCIA, 'POST', 'projects/aurora/delegations', { delegate: BRUNO.email })).status ===
      403,
  )

  console.log('\n== 7. Il responsabile di BU')
  check(
    'prima che il progetto abbia una BU, Bruno non lo vede',
    (await projectsOf(BRUNO)).length === 0,
  )
  await call(PAOLA, 'PUT', 'projects/aurora/unit', { unit: 'Delivery Nord' })
  check(
    'poi sì, come responsabile della sua BU',
    (await projectsOf(BRUNO)).join() === 'Aurora (bu_manager)',
  )
  check(
    'vede gli indicatori',
    (await call(BRUNO, 'GET', 'projects/aurora/indicators')).status === 200,
  )
  const closed = await Promise.all(
    ['evidence', 'questions', 'today', 'delegations', 'sheets', 'forecast/settings'].map((path) =>
      call(BRUNO, 'GET', `projects/aurora/${path}`),
    ),
  )
  check(
    'e non i documenti, «Chiedi», «Oggi», le deleghe né la scheda con i costi',
    closed.every((answer) => answer.status === 403),
    closed.map((answer) => answer.status).join(', '),
  )

  console.log('\n== 8. La titolarità cambia nel sistema aziendale: la delega cade')
  await dwsi.exec(
    `UPDATE dwsi.base_project SET projectmanager = 'Luca Bassi' WHERE projectid = '${CODE}'`,
  )
  console.log(`   ${remoteReader()}`)
  check(
    'Paola non è più titolare, e Lucia non è più delegata',
    (await projectsOf(PAOLA)).length === 0 && (await projectsOf(LUCIA)).length === 0,
  )
} finally {
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  await database.drop()
  await dwsi.drop()
  await entra.close()
}

console.log(
  failed === 0 ? '\nDemo 93: tutto come atteso.' : `\nDemo 93: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
