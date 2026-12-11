// Demo 124: the people, the calendar and the glossary of a shared project are set from the web,
// with the sections of the desktop, and kept by the server for everyone who works on it. Fake
// sign-in, database of its own, no worker: no model is called.
// Usage: node demo/124-persone-e-glossario-dal-web/demo.ts <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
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

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const STARTS_WITHIN_MS = 20_000
const MAIN_KEY_BYTES = 32
const DESK = { width: 1440, height: 900 }
const PEOPLE = '/progetti/boreale/impostazioni/persone'
const SIGN_IN = 'Entra con l’utente aziendale'
const TEAM_TEXT = '_octo/progetto/persone-e-calendario.md'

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
  id: 'boreale',
  name: 'Boreale',
  codes: ['PRJ000123'],
  owners: [PAOLA.email],
})
const server = spawn(process.execPath, [root('apps/server/src/main.ts')], {
  env: {
    PATH: process.env.PATH,
    OCTO_DATABASE_URL: database.url,
    OCTO_DATA_FOLDER: dataFolder,
    OCTO_MASTER_KEY: randomBytes(MAIN_KEY_BYTES).toString('base64'),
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
const asServer = async (path: string): Promise<unknown> => {
  const response = await fetch(`${origin}/api/projects/boreale/${path}`, {
    headers: { authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}` },
  })
  return response.json()
}

const browser = await chromium.launch()
try {
  await up(origin, server)
  console.log(
    '== 1. «Impostazioni» › «Persone e glossario»: una parte nuova, con le sezioni del desktop',
  )
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(`${origin}${PEOPLE}`)
  await page.getByRole('button', { name: SIGN_IN }).click()
  await page.getByRole('heading', { name: 'Persone e calendario' }).waitFor()
  check(
    'la parte è aperta dal suo indirizzo',
    (await page.getByRole('tab', { name: 'Persone e glossario' }).getAttribute('aria-selected')) ===
      'true',
  )
  check(
    'non è offerto ciò che il server non fa ancora: chiedere le coppie al modello',
    (await page.getByRole('button', { name: /Chiedi a .* le coppie/ }).count()) === 0,
  )

  console.log(
    '\n== 2. Una persona del cliente: salvata dal server, scritta come testo del progetto',
  )
  await page.getByRole('button', { name: 'Aggiungi una persona' }).click()
  await page.getByLabel(/^Nome, persona \d+$/).fill('Marta Neri')
  await page.getByLabel(/^Ruolo, persona \d+$/).fill('Responsabile IT')
  await page
    .getByRole('region', { name: 'Persone e calendario' })
    .getByRole('button', { name: /^Salva/ })
    .click()
  await page
    .getByText(/1 person/)
    .first()
    .waitFor()
  const team = (await asServer('team')) as { people: Array<{ name: string }> }
  check('il server tiene la persona', team.people[0]?.name === 'Marta Neri')
  const text = await readFile(join(projectFolderOf(dataFolder, 'boreale'), TEAM_TEXT), 'utf8')
  check('ed è scritta nel testo che risposte e deliverable citano', text.includes('Marta Neri'))
  await page.screenshot({ path: join(work, '1-persone.png'), fullPage: true })

  console.log('\n== 3. Una coppia del glossario')
  await page.getByRole('button', { name: 'Glossario: sigle e nomi sentiti male' }).click()
  await page.getByRole('button', { name: 'Aggiungi una coppia' }).click()
  await page.getByLabel('Come viene scritta, coppia 1').fill('boreal')
  await page.getByLabel('Forma giusta, coppia 1').fill('Boreale')
  await page.getByRole('button', { name: 'Salva il glossario' }).click()
  await page.waitForResponse((response) => response.url().endsWith('/glossary'))
  const glossary = (await asServer('glossary')) as { entries: Array<{ right: string }> }
  check('il server tiene la coppia', glossary.entries[0]?.right === 'Boreale')

  console.log('\n== 4. Alla ricarica è tutto lì')
  await page.reload()
  await page.getByRole('heading', { name: 'Persone e calendario' }).waitFor()
  await page.getByText('Marta Neri').first().waitFor()
  check('la persona è ancora nella pagina', (await page.getByText('Marta Neri').count()) > 0)
  await page.screenshot({ path: join(work, '2-dopo-la-ricarica.png'), fullPage: true })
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
