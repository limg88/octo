// Demo 91: «Chiedi» on a shared project, from a phone. The server takes the question and puts
// it in line; its worker answers on a view of the folder; the citation is checked at a revision
// and its passage opens on that revision, whatever the file became since. Over the cap of the
// month the question is refused; once the role is taken back nothing opens any more.
// Fake sign-in, fake Claude, database of its own, synthetic project «Aurora».
// Usage: node demo/91-motore-server/demo.ts <folder of Aurora> <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { viewsFolderOf } from '../../apps/server/src/asking.ts'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import {
  createHttpIngestionClient,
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
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const STARTS_WITHIN_MS = 20_000
const PHONE = { width: 390, height: 844 }
const STATE = 'wiki/stato.md'
const QUOTED = 'fissata al 12 dicembre 2026'
/**
 * The fake Claude says its first run cost 0.0123 dollars and does not say what the second cost,
 * which is then counted for what was set aside: two questions fit, the third does not.
 */
const BUDGET = { OCTO_LLM_MONTHLY_CAP_USD: '0.04', OCTO_LLM_RESERVATION_USD: '0.02' }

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

const port = await freePort()
const origin = `http://localhost:${port}`
const dataFolder = join(work, 'server')
await mkdir(dataFolder, { recursive: true })

const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: 'octo-web-demo',
  person: PAOLA,
  api: API,
  webRedirects: [`${origin}/`],
})
const database = await createTestDatabase()
await seedProject(database.db, {
  id: 'aurora',
  name: 'Aurora',
  codes: ['PRJ000101'],
  owners: [PAOLA.email],
})
const common = {
  PATH: process.env.PATH,
  OCTO_DATABASE_URL: database.url,
  OCTO_DATA_FOLDER: dataFolder,
  ...BUDGET,
}
const server = spawn(process.execPath, [root('apps/server/src/main.ts')], {
  env: {
    ...common,
    OCTO_ENTRA_AUTHORITY: entra.authority,
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: API.audience,
    OCTO_WEB_CLIENT_ID: 'octo-web-demo',
    OCTO_WEB_API_SCOPE: API.scope,
    OCTO_WEB_FOLDER: root('apps/web/dist'),
    OCTO_HOST: '127.0.0.1',
    OCTO_PORT: String(port),
    OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
  },
  stdio: ['ignore', 'ignore', 'inherit'],
})
let worker: ChildProcess | null = null

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}
const asPaola = (path: string) =>
  fetch(`${origin}/api/projects/aurora/${path}`, {
    headers: { authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}` },
  })
const importAurora = () =>
  importProject({
    folder: aurora,
    client: createHttpIngestionClient({
      origin,
      projectId: 'aurora',
      token: () => entra.accessTokenOf(PAOLA.email),
    }),
  })

const browser = await chromium.launch()
try {
  await up(origin, server)
  console.log('== 1. «Aurora» entra nel server dal contratto di ingestione')
  const report = await importAurora()
  check(
    'i file sono nel registro, ciascuno alla revisione 1',
    report.outcome.added > 0,
    `${report.outcome.added} file`,
  )

  // The worker is the only process that runs the model: here, the fake Claude of the demos.
  worker = spawn(process.execPath, [root('apps/server/src/worker.ts')], {
    env: {
      ...common,
      // Not a credential: the fake Claude calls no provider.
      OCTO_LLM_API_KEY: 'demo-nessun-provider',
      OCTO_CLAUDE_PATH: root('demo/lib/fake-claude'),
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  })

  console.log(`\n== 2. Una domanda dal telefono, ${PHONE.width}×${PHONE.height}`)
  const context = await browser.newContext({ viewport: PHONE, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(origin)
  await page.getByRole('button', { name: 'Entra con l’utente aziendale' }).click()
  await page.getByRole('heading', { name: 'Aurora' }).waitFor()
  await page.getByRole('tab', { name: 'Chiedi' }).click()
  const field = page.getByRole('textbox', { name: 'Chiedi qualcosa su questo progetto…' })
  const ask = async (question: string) => {
    await field.fill(question)
    await page.getByRole('button', { name: 'Chiedi', exact: true }).click()
  }
  await ask('Quando è fissata la consegna del modulo ordini?')
  const panel = page.getByRole('complementary', { name: 'Fonte citata' })
  await panel.getByText('Frase riscontrata nel file').waitFor()
  check(
    'la risposta arriva con la citazione verificata',
    (await panel.getByText(STATE).count()) > 0,
    STATE,
  )
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  check('nessuno scorrimento orizzontale', overflow <= 0, `${overflow} punti fuori`)
  await page.screenshot({ path: join(work, 'chiedi-telefono.png'), fullPage: true })

  const history = (await (await asPaola('questions')).json()) as Array<{
    answer: { citations: Array<{ path: string; status: string; evidence?: { revision: number } }> }
  }>
  const cited = history[0]?.answer.citations[0]
  check(
    'la citazione porta la revisione su cui è stata verificata',
    cited?.evidence?.revision === 1,
    `revisione ${cited?.evidence?.revision}`,
  )
  const views = await readdir(viewsFolderOf(dataFolder))
  check(
    'la vista della corsa è stata tolta a corsa finita',
    views.length === 0,
    `${views.length} viste`,
  )

  console.log('\n== 3. Il passaggio citato si apre')
  await panel.getByRole('button', { name: 'Apri la fonte' }).click()
  const reader = page.getByRole('dialog', { name: STATE })
  await reader.locator('.source-quoted').waitFor()
  const quoted = (await reader.locator('.source-quoted').textContent()) ?? ''
  check('il lettore si apre sulla frase citata', quoted.includes(QUOTED))
  check(
    'il file è ancora a quella revisione: nessun avviso',
    (await reader.getByText(/Stai leggendo la revisione/).count()) === 0,
  )
  await page.screenshot({ path: join(work, 'passaggio-telefono.png') })
  await reader.getByRole('button', { name: 'Chiudi' }).first().click()

  console.log('\n== 4. Il file cambia: la citazione apre ancora la revisione verificata')
  const before = await readFile(join(aurora, STATE), 'utf8')
  await writeFile(join(aurora, STATE), before.replace(QUOTED, 'rinviata a gennaio 2027'))
  const second = await importAurora()
  check(
    'l’import porta una revisione nuova del solo file cambiato',
    second.outcome.changed === 1,
    `${second.outcome.changed} cambiato`,
  )
  await panel.getByRole('button', { name: 'Apri la fonte' }).click()
  await reader.locator('.source-quoted').waitFor()
  check(
    'si legge il testo di allora',
    ((await reader.locator('.source-quoted').textContent()) ?? '').includes(QUOTED),
  )
  const warned = await reader
    .getByText(/Stai leggendo la revisione 1.*ora è alla revisione 2/)
    .count()
  check('e dice che il file è poi cambiato', warned === 1)
  await page.screenshot({ path: join(work, 'revisione-superata.png') })
  await reader.getByRole('button', { name: 'Chiudi' }).first().click()
  const now = await readFile(join(projectFolderOf(dataFolder, 'aurora'), STATE), 'utf8')
  check('nella cartella del server c’è il file di adesso', now.includes('rinviata a gennaio 2027'))

  console.log('\n== 5. Il registro d’uso e il tetto del mese')
  await ask('E il budget residuo?')
  const waitDone = async (count: number) => {
    const deadline = Date.now() + STARTS_WITHIN_MS
    while (Date.now() < deadline) {
      const done = (await (await asPaola('questions')).json()) as unknown[]
      if (done.length >= count) return
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    throw new Error('the question was not answered in time')
  }
  await waitDone(2)
  const usage = await database.db.selectFrom('llm_usage').selectAll().orderBy('at').execute()
  for (const row of usage) {
    console.log(
      `   ${row.person_id}  ${row.project_id}  ${row.purpose}  ${row.model}  ${row.input_tokens} in  ${row.output_tokens} out  $${Number(row.cost_usd)}`,
    )
  }
  const [said, silent] = usage
  check(
    'due corse nel registro, con persona, progetto, scopo e modello',
    usage.length === 2 &&
      usage.every((row) => !row.reserved && row.person_id === PAOLA.id && row.model !== null),
  )
  check(
    'la prima è contata per i token e il costo che la corsa dichiara',
    Number(said?.input_tokens) === 1200 && Number(said?.cost_usd) === 0.0123,
  )
  check(
    'la seconda non li dichiara: è contata per la quota riservata, mai per zero',
    Number(silent?.cost_usd) === Number(BUDGET.OCTO_LLM_RESERVATION_USD),
  )
  await ask('E la terza domanda?')
  await page.getByText(/limite d’uso di questo mese/).waitFor()
  check(
    'la terza domanda è rifiutata: oltre il tetto del mese',
    (await page.getByText(/limite d’uso di questo mese/).count()) === 1,
  )
  check(
    'e non ha lasciato nulla nel registro',
    (await database.db.selectFrom('llm_usage').select('run_id').execute()).length === 2,
  )
  await page.screenshot({ path: join(work, 'tetto-telefono.png') })

  console.log('\n== 6. La revoca vale subito')
  check('prima: la cronologia si legge', (await asPaola('questions')).status === 200)
  await database.db.deleteFrom('project_owner').where('email', '=', PAOLA.email).execute()
  const closed = await Promise.all([
    asPaola('questions'),
    asPaola(`sources?path=${encodeURIComponent(STATE)}&revision=1`),
    asPaola(`sources?path=${encodeURIComponent(STATE)}`),
  ])
  check(
    'dopo: cronologia, passaggio citato e file rispondono 403',
    closed.every((response) => response.status === 403),
    closed.map((response) => response.status).join(', '),
  )
  await page.reload()
  await page.getByText('Paola Verdi').first().waitFor()
  check(
    'e la pagina non mostra più il progetto',
    (await page.getByRole('heading', { name: 'Aurora' }).count()) === 0,
  )
  await context.close()
} finally {
  await browser.close()
  for (const child of [worker, server]) {
    if (!child) continue
    child.kill('SIGTERM')
    await new Promise((resolve) => child.once('exit', resolve))
  }
  await database.drop()
  await entra.close()
}

console.log(
  failed === 0 ? '\nDemo 91: tutto come atteso.' : `\nDemo 91: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
