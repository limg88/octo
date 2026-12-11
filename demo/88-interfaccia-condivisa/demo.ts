// Demo 88 and `pnpm e2e:web`: «Oggi» of a shared project read in a real browser, at the size of
// a phone and at the size of the desktop window, from the server that holds the project.
// Fake sign-in, database of its own, synthetic project «Aurora»: nothing real is read or written.
// Usage: node demo/88-interfaccia-condivisa/demo.ts <folder of Aurora> <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { cp, mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { projectFolderOf } from '../../apps/server/src/today.ts'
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
/** The phone the plan names and the window of the desktop app. */
const SIZES = [
  { name: 'telefono', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 860 },
] as const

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
await mkdir(join(dataFolder, 'projects'), { recursive: true })
await cp(aurora, projectFolderOf(dataFolder, 'aurora'), { recursive: true })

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
    OCTO_ENTRA_AUTHORITY: entra.authority,
    OCTO_ENTRA_TENANT_ID: TENANT,
    OCTO_API_AUDIENCE: API.audience,
    OCTO_DATA_FOLDER: dataFolder,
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

const browser = await chromium.launch()
try {
  await up(origin, server)
  const signals: string[][] = []
  for (const size of SIZES) {
    console.log(`\n== ${size.name}, ${size.width}×${size.height}`)
    const context = await browser.newContext({ viewport: size, locale: 'it-IT' })
    const page = await context.newPage()
    // What the page says when something goes wrong is part of what the demo shows.
    page.on('console', (message) => {
      if (message.type() === 'error') console.log(`   [pagina] ${message.text()}`)
    })
    page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
    await page.goto(origin)
    await page.getByRole('button', { name: 'Entra con l’utente aziendale' }).click()
    await page.getByRole('heading', { name: 'Aurora' }).waitFor()
    await page.getByRole('tab', { name: /Oggi/ }).waitFor()
    // The page of the day is there when its first signal is.
    const items = page.locator('main li')
    await items.first().waitFor()
    const titles = await items.allTextContents()
    signals.push(titles)
    check('«Oggi» di Aurora mostra i suoi segnali', titles.length > 0, `${titles.length} segnali`)
    check('dice chi è entrato', (await page.getByText('Paola Verdi').count()) > 0)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    check('nessuno scorrimento orizzontale', overflow <= 0, `${overflow} punti fuori`)
    const sections = await page.getByRole('tab').allTextContents()
    check(
      'solo le sezioni servite dal server',
      // «Oggi» carries the count of its signals beside its name.
      /^Oggi/.test(sections[0] ?? '') &&
        sections.slice(1).join(', ') === 'Chiedi, Deliverable, Cruscotto, Commessa, Impostazioni',
      sections.join(', '),
    )
    // The sheet and the sources of a shared project are the server's own, also on a phone.
    // No tracker was read for this project yet: the dashboard says how it will come.
    await page.getByRole('tab', { name: 'Cruscotto' }).click()
    await page.getByText(/si calcola da ciò che il server legge dal tracker/).waitFor()
    await page.getByRole('tab', { name: 'Commessa' }).click()
    await page
      .getByText(/sistema aziendale/)
      .first()
      .waitFor()
    await page.getByRole('tab', { name: 'Impostazioni' }).click()
    await page.getByRole('heading', { name: 'Deleghe' }).waitFor()
    // Beside the feeds: the tickets as the server reconciles them, and who a file is for.
    await page.getByRole('heading', { name: 'Ticket: export e discrepanze' }).waitFor()
    await page.getByRole('heading', { name: 'Evidenze per il cliente' }).waitFor()
    // This server was given no key for the credentials: it says so, and lists no feed.
    await page.getByText(/letture automatiche non sono attive/).waitFor()
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    check(
      'scheda e impostazioni del progetto condiviso si aprono',
      wide <= 0,
      `${wide} punti fuori`,
    )
    await page.screenshot({ path: join(work, `impostazioni-${size.name}.png`), fullPage: true })
    const installable = await page.evaluate(async () => {
      const manifest = document.querySelector('link[rel=manifest]')?.getAttribute('href')
      const registration = await navigator.serviceWorker.getRegistration()
      return manifest !== null && manifest !== undefined && registration !== undefined
    })
    check('installabile: manifesto e service worker', installable)
    const shot = join(work, `oggi-${size.name}.png`)
    await page.screenshot({ path: shot, fullPage: true })
    console.log(`   schermata: ${shot}`)
    await context.close()
  }
  check(
    'gli stessi segnali dal telefono e dal desktop',
    JSON.stringify(signals[0]) === JSON.stringify(signals[1]),
  )
} finally {
  await browser.close()
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  await database.drop()
  await entra.close()
}

console.log(
  failed === 0 ? '\nDemo 88: tutto come atteso.' : `\nDemo 88: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
