// Demo 122: the web app as a person uses it in a browser. Every place has an address that a
// reload, the back button and a link sent to a colleague open again; a sign-in that ended leads
// back to where the person was; on a phone every section is in sight; the settings of a shared
// project are in parts. Fake sign-in, database of its own, synthetic project «Aurora», no worker.
// Usage: node demo/122-usabilita-web/demo.ts <folder of Aurora> <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright'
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
const DESK = { width: 1440, height: 900 }
const PHONE = { width: 375, height: 812 }
const RULES = '/progetti/aurora/impostazioni/regole'
const ASK = '/progetti/aurora/chiedi'
const DRAFT = 'Quando è fissata la consegna del modulo ordini'
const SIGN_IN = 'Entra con l’utente aziendale'
const SECTIONS = ['Oggi', 'Chiedi', 'Deliverable', 'Cruscotto', 'Commessa', 'Impostazioni']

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
const server = spawn(process.execPath, [root('apps/server/src/main.ts')], {
  env: {
    PATH: process.env.PATH,
    OCTO_DATABASE_URL: database.url,
    OCTO_DATA_FOLDER: dataFolder,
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

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}
const pathOf = (page: Page): string => decodeURIComponent(new URL(page.url()).pathname)
const composer = (page: Page) =>
  page.getByRole('textbox', { name: 'Chiedi qualcosa su questo progetto…' })
const selectedPart = (page: Page, name: string) =>
  page.getByRole('tab', { name, exact: true }).getAttribute('aria-selected')

const browser = await chromium.launch()
try {
  await up(origin, server)
  const report = await importProject({
    folder: aurora,
    client: createHttpIngestionClient({
      origin,
      projectId: 'aurora',
      token: () => entra.accessTokenOf(PAOLA.email),
    }),
  })
  console.log(
    `== 0. «Aurora» è nel server (${report.outcome.added} file); nessun worker: nessun modello`,
  )

  console.log('\n== 1. Un link incollato: si entra e si arriva dove porta')
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(`${origin}${RULES}`)
  await page.getByRole('button', { name: SIGN_IN }).click()
  await page.getByRole('heading', { name: 'Regole del progetto' }).waitFor()
  check('dopo l’accesso l’indirizzo è quello del link', pathOf(page) === RULES, pathOf(page))
  check(
    'la parte «Regole» di «Impostazioni» è aperta',
    (await selectedPart(page, 'Regole')) === 'true',
  )
  check(
    'il titolo della scheda dice dove sei',
    (await page.title()) === 'Impostazioni · Aurora · Octo',
    await page.title(),
  )
  await page.screenshot({ path: join(work, 'impostazioni-regole.png') })

  console.log('\n== 2. Indietro, avanti e ricarica restano in Octo')
  await page.getByRole('tab', { name: 'Chiedi', exact: true }).click()
  await composer(page).fill(DRAFT)
  check('«Chiedi» ha il suo indirizzo', pathOf(page) === ASK, pathOf(page))
  await page.goBack()
  await page.getByRole('heading', { name: 'Regole del progetto' }).waitFor()
  check('indietro torna a «Impostazioni» › «Regole»', pathOf(page) === RULES, pathOf(page))
  await page.goForward()
  await composer(page).waitFor()
  check('avanti torna a «Chiedi»', pathOf(page) === ASK, pathOf(page))
  await page.reload()
  await composer(page).waitFor()
  check('la ricarica resta su «Chiedi»', pathOf(page) === ASK, pathOf(page))
  check(
    'e la domanda che si stava scrivendo è ancora lì',
    (await composer(page).inputValue()) === DRAFT,
  )

  console.log('\n== 3. La sessione finisce: si rientra e si è dove si era')
  await page.evaluate(() => window.sessionStorage.setItem('octo.token', 'scaduto'))
  await page.reload()
  await page.getByText('La sessione è finita: entra di nuovo e torni dove eri.').waitFor()
  check('la pagina di accesso dice che la sessione è finita', true)
  await page.screenshot({ path: join(work, 'sessione-finita.png') })
  await page.getByRole('button', { name: SIGN_IN }).click()
  await composer(page).waitFor()
  check('dopo l’accesso si è di nuovo su «Chiedi»', pathOf(page) === ASK, pathOf(page))
  check('con la domanda che si stava scrivendo', (await composer(page).inputValue()) === DRAFT)

  console.log('\n== 4. Sul web non si offre ciò che si fa dal computer')
  // «Oggi» may carry beside its name how many things wait.
  await page.getByRole('tab', { name: /^Oggi/ }).click()
  await page.getByRole('heading', { level: 3 }).first().waitFor()
  check(
    '«Oggi» non offre «Leggi ora», che il server non serve',
    (await page.getByRole('button', { name: 'Leggi ora' }).count()) === 0,
  )
  const today = (await page.locator('main').innerText()).replaceAll('Claude Code', '')
  check('e non nomina Claude: chi valuta è il modello del server', !today.includes('Claude'))

  console.log('\n== 5. «Impostazioni» è a parti, e le evidenze si trovano per titolo')
  await page.goto(`${origin}/progetti/aurora/impostazioni/evidenze`)
  await page.getByRole('heading', { name: 'Evidenze per il cliente' }).waitFor()
  const parts = await page
    .getByRole('tablist', { name: 'Parti delle impostazioni del progetto' })
    .getByRole('tab')
    .allInnerTexts()
  check('le parti sono in una riga di schede', parts.length === 5, parts.join(' · '))
  const count = await page.getByRole('status').filter({ hasText: /file/ }).first().innerText()
  check('quanti file ci sono è detto prima dell’elenco', /\d+ file/.test(count), count)
  await page.getByRole('tab', { name: 'Server', exact: true }).click()
  await page.getByRole('heading', { name: 'Modello del server' }).waitFor()
  check(
    '«Modello del server» sta nella parte «Server», detta di tutti i progetti',
    (await page.getByText('vale per tutti i progetti di questo server').count()) === 1,
  )

  console.log(`\n== 6. Dal telefono, ${PHONE.width}×${PHONE.height}`)
  await page.setViewportSize(PHONE)
  await page.goto(`${origin}${ASK}`)
  await composer(page).waitFor()
  const inSight = await Promise.all(
    SECTIONS.map(async (name) => {
      const box = await page
        .getByRole('tab', { name: new RegExp(`^${name}`) })
        .first()
        .boundingBox()
      return box !== null && box.x >= 0 && box.x + box.width <= PHONE.width
    }),
  )
  check('tutte le sezioni sono a vista, nessuna tagliata', inSight.every(Boolean))
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  check('nessuno scorrimento orizzontale', overflow <= 0, `${overflow} punti fuori`)
  await page.screenshot({ path: join(work, 'chiedi-telefono.png') })

  console.log('\n== 7. Per chi usa la tastiera, e prima di scrivere una bozza')
  await page.setViewportSize(DESK)
  await page.goto(`${origin}${ASK.replace(/[^/]+$/, 'deliverable')}`)
  await page.getByRole('button', { name: 'Email al cliente' }).waitFor()
  check(
    'un link porta oltre il menu, al contenuto',
    (await page.getByRole('link', { name: 'Salta al contenuto' }).count()) === 1,
  )
  check(
    'la pagina è il pannello della sezione in uso',
    (await page.getByRole('tabpanel', { name: 'Deliverable' }).count()) === 1,
  )
  await page.getByRole('button', { name: 'Email al cliente' }).click()
  const missing = await page.getByText(/^Per scrivere manca/).textContent()
  check('il modulo dice quali risposte mancano', missing !== null, missing ?? '')

  console.log('\n== 8. Il ritorno da un servizio collegato porta a Octo')
  const back = await fetch(`${origin}/links/brainy/callback?state=nessuno&code=c`)
  check('la pagina offre «Torna a Octo»', (await back.text()).includes('Torna a Octo'))
  await context.close()
} finally {
  await browser.close()
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  await database.drop()
  await entra.close()
}

console.log(failed === 0 ? '\nTutto come atteso.' : `\n${failed} controlli non attesi.`)
process.exitCode = failed === 0 ? 0 : 1
