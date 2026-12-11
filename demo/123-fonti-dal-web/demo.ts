// Demo 123: what a feed of the server reads is set from the web. On a shared project with no
// settings at all, a person links Jira from «Impostazioni» › «Fonti e deleghe» with the form of
// the desktop (site, token, projects picked from what the token sees), and a reading brings the
// tickets into the project. No credential is offered for a feed nobody set. Fake sign-in, fake
// Jira on this computer, database of its own, no worker: no model is called.
// Usage: node demo/123-fonti-dal-web/demo.ts <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { access, mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import { jiraIssue, startFakeJira } from '../../packages/connectors/test/support/fake-jira.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import { createPgAcquisitions } from '../../packages/persistence/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'

/** What the page says on a server whose model nobody has chosen yet. */
const NO_MODEL = 'Il modello del server non è ancora impostato.'
const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const TOKEN = 'token-di-jira-della-demo'
const BOREALE = { id: '10000', key: 'BOR', name: 'Boreale' }
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const STARTS_WITHIN_MS = 20_000
const MAIN_KEY_BYTES = 32
const DESK = { width: 1440, height: 900 }
const PHONE = { width: 375, height: 812 }
const SETTINGS = '/progetti/boreale/impostazioni'
const SIGN_IN = 'Entra con l’utente aziendale'
const SETTINGS_FILE = '_octo/.impostazioni/sources.json'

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
const jira = await startFakeJira({
  email: PAOLA.email,
  token: TOKEN,
  projects: [BOREALE],
  issues: [
    jiraIssue(1, 'BOR-1', BOREALE, {
      updated: '2026-11-20T10:00:00.000+0000',
      summary: 'Migrazione del magazzino',
    }),
    jiraIssue(2, 'BOR-2', BOREALE, {
      updated: '2026-11-20T11:00:00.000+0000',
      summary: 'Collaudo degli ordini',
    }),
  ],
})
const database = await createTestDatabase()
await seedProject(database.db, {
  id: 'boreale',
  name: 'Boreale',
  codes: ['PRJ000123'],
  owners: [PAOLA.email],
})
const hostEnv = {
  PATH: process.env.PATH,
  OCTO_DATABASE_URL: database.url,
  OCTO_DATA_FOLDER: dataFolder,
  OCTO_MASTER_KEY: randomBytes(MAIN_KEY_BYTES).toString('base64'),
  OCTO_DEV_JIRA_URL: jira.server.origin,
  OCTO_ENTRA_AUTHORITY: entra.authority,
  OCTO_ENTRA_TENANT_ID: TENANT,
  OCTO_API_AUDIENCE: API.audience,
  OCTO_WEB_CLIENT_ID: 'octo-web-demo',
  OCTO_WEB_API_SCOPE: API.scope,
  OCTO_WEB_FOLDER: root('apps/web/dist'),
  OCTO_HOST: '127.0.0.1',
  OCTO_PORT: String(port),
  OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
}
const server = spawn(process.execPath, [root('apps/server/src/main.ts')], {
  env: hostEnv,
  stdio: ['ignore', 'ignore', 'inherit'],
})
// What a page asks to read is put in line and made by a worker: without one nothing is read.
const worker = spawn(process.execPath, [root('apps/server/src/worker.ts')], {
  env: hostEnv,
  stdio: ['ignore', 'ignore', 'inherit'],
})

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}
const settingsFile = join(projectFolderOf(dataFolder, 'boreale'), SETTINGS_FILE)
const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false,
  )

const browser = await chromium.launch()
try {
  await up(origin, server)
  console.log('== 0. «Boreale» è un progetto condiviso vuoto: nessuna impostazione delle fonti')
  check('nella cartella del server non c’è sources.json', !(await exists(settingsFile)))

  console.log('\n== 1. «Impostazioni» › «Fonti e deleghe»: nessuna credenziale senza la fonte')
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(`${origin}${SETTINGS}`)
  await page.getByRole('button', { name: SIGN_IN }).click()
  const row = page.locator('.server-feeds > li').filter({ hasText: 'Jira' })
  await row.getByText('non collegata').waitFor()
  check(
    'Jira è «non collegata» e non offre «Dai la tua credenziale»',
    (await row.getByRole('button', { name: 'Dai la tua credenziale' }).count()) === 0,
  )
  await page.screenshot({ path: join(work, '1-fonti-non-collegate.png'), fullPage: true })

  console.log('\n== 2. «Collega»: il modulo del desktop, con le scelte lette dal sistema')
  await row.getByRole('button', { name: 'Collega', exact: true }).click()
  await row.getByLabel('Sito (es. contoso.atlassian.net)').fill('demo')
  const email = await row.getByLabel('La tua email su Atlassian').inputValue()
  check('l’account proposto è l’indirizzo di chi è entrato', email === PAOLA.email, email)
  await row.getByLabel('API token').fill('sbagliato')
  await row.getByRole('button', { name: 'Cerca progetti e aree' }).click()
  await row.getByRole('alert').first().waitFor()
  check(
    'un token sbagliato è rifiutato dal sistema, e nulla è salvato',
    !(await exists(settingsFile)),
  )
  await row.getByLabel('API token').fill(TOKEN)
  await row.getByRole('button', { name: 'Cerca progetti e aree' }).click()
  await row.getByRole('button', { name: /Boreale/ }).click()
  const projects = await row.getByLabel(/^Progetti/).inputValue()
  check('il progetto scelto dall’elenco entra fra quelli letti', projects === 'BOR', projects)
  await page.screenshot({ path: join(work, '2-modulo-jira.png'), fullPage: true })

  console.log('\n== 3. «Salva»: la fonte è del progetto, la credenziale di chi l’ha data')
  await row.getByRole('button', { name: 'Prova e salva', exact: true }).click()
  await row.getByText('con la credenziale di Paola Verdi').waitFor()
  check('il server ha scritto che cosa legge la fonte', await exists(settingsFile))
  check(
    'ora si può rinnovare o togliere la propria credenziale',
    (await row.getByRole('button', { name: 'Rinnova la tua credenziale' }).count()) === 1,
  )

  console.log('\n== 4. «Leggi ora»: i ticket veri del sistema entrano nel progetto')
  await row.getByRole('button', { name: 'Leggi con le impostazioni salvate' }).click()
  await row
    .getByText(/letta il/)
    .first()
    .waitFor()
  const register = await createPgAcquisitions(database.db).register('boreale')
  const tickets = register.filter((evidence) => evidence.path.includes('bor-')).length
  check('i due ticket sono nel registro delle evidenze', tickets === 2, `${tickets}`)
  await page.screenshot({ path: join(work, '3-jira-letta.png'), fullPage: true })

  console.log('\n== 5. Dal telefono il modulo resta dentro la pagina')
  await page.setViewportSize(PHONE)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  check('nessuno scorrimento orizzontale a 375 px', overflow <= 0, `${overflow} px`)
  await page.screenshot({ path: join(work, '4-telefono.png'), fullPage: true })

  console.log('\n== 6. «Oggi» › «Leggi ora»: il worker legge tutto ciò che è collegato')
  await page.setViewportSize(DESK)
  const asked: string[] = []
  page.on('response', (response) => {
    if (response.url().endsWith('/feeding') && response.request().method() === 'POST') {
      asked.push(`${response.status()}`)
    }
  })
  await page.getByRole('tab', { name: 'Oggi', exact: true }).click()
  const readNow = page.getByRole('button', { name: 'Leggi ora', exact: true })
  await readNow.click()
  // The server puts the reading in line (202) and the page follows it to its outcome.
  const fed = await page.waitForResponse(
    async (response) =>
      response.url().includes('/readings/') &&
      ((await response.json()) as { status?: string }).status === 'done',
  )
  await readNow.waitFor()
  check('«Leggi ora» è offerto e il server lo mette in coda', asked.join() === '202', asked.join())
  check(
    'il worker ha letto, senza errori',
    ((await fed.json()) as { error: string | null }).error === null,
  )
  // The server of this demo has no model: the page says so, and that is not an error of the reading.
  const errors = (await page.getByRole('alert').allInnerTexts()).filter(
    (alert) => !alert.startsWith(NO_MODEL),
  )
  check('nessun errore a schermo', errors.length === 0, errors.join(' / '))
  await page.screenshot({ path: join(work, '5-oggi-leggi-ora.png'), fullPage: true })

  console.log(
    '\n== 7. «Cruscotto» › «Leggi da Jira»: il tracker com’è ora, con la propria credenziale',
  )
  await page.getByRole('tab', { name: 'Cruscotto', exact: true }).click()
  const readTracker = page.getByRole('button', { name: 'Leggi da Jira' }).first()
  await readTracker.click()
  type Picture = { status?: string; result: { tracker?: string; items?: number } | null }
  // The reading asked with the button: the one the page asks by itself may end with nothing to do.
  const picture = await page.waitForResponse(async (response) => {
    if (!response.url().includes('/readings/')) return false
    const state = (await response.json()) as Picture
    return state.status === 'done' && state.result !== null
  })
  const read = ((await picture.json()) as Picture).result ?? {}
  check(
    'il server ha letto il tracker',
    read.tracker === 'jira' && read.items === 2,
    `${read.items}`,
  )
  // The reading points the dashboard at what it wrote: the page computes it and stops waiting.
  const computed = await page.waitForResponse(
    (response) => response.url().includes('/dashboard?') && response.request().method() === 'GET',
  )
  const waiting = page.getByText(/Non c’è ancora una lettura/)
  await waiting.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  check(
    'il cruscotto si calcola dalla lettura appena fatta',
    computed.status() === 200 && (await waiting.count()) === 0,
    `${computed.status()}`,
  )
  await page.screenshot({ path: join(work, '6-cruscotto.png'), fullPage: true })

  console.log('\n== 8. «Scollega»: la fonte torna «non collegata» per tutti')
  await page.getByRole('tab', { name: 'Impostazioni', exact: true }).click()
  await row.getByRole('button', { name: 'Che cosa legge' }).click()
  await row.getByRole('button', { name: 'Scollega', exact: true }).click()
  await row.getByRole('alert').getByRole('button', { name: 'Scollega', exact: true }).click()
  await row.getByText('non collegata').waitFor()
  check(
    'senza la fonte la credenziale non è più offerta',
    (await row.getByRole('button', { name: /credenziale/ }).count()) === 0,
  )
  await context.close()
} finally {
  await browser.close()
  for (const process of [worker, server]) {
    process.kill('SIGTERM')
    await new Promise((resolve) => process.once('exit', resolve))
  }
  await database.drop()
  await jira.server.close()
  await entra.close()
}

console.log(failed === 0 ? '\nTutto come atteso.' : `\n${failed} controlli non attesi.`)
process.exitCode = failed === 0 ? 0 : 1
