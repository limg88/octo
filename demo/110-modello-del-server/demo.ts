// Demo 110: the page «Modello del server» of the web app, against a fake OpenAI-compatible
// provider: its menu comes from GET /models, what is saved goes in Postgres, never the key.
// Fake sign-in, database of its own, synthetic project «Aurora»: nothing real is read or written.
// Usage: node demo/110-modello-del-server/demo.ts <folder of Aurora> <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { cp, mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { projectFolderOf } from '../../apps/server/src/today.ts'
import { startFakeOpenAi } from '../../packages/infrastructure/test/openai/fake-openai.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'
import { ok, say, step } from '../lib/steps.ts'

const [aurora, work] = process.argv.slice(2)
if (!aurora || !work) throw new Error('usage: demo.ts <folder of Aurora> <work folder>')

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const MODELS = ['modello-standard', 'modello-forte']
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const STARTS_WITHIN_MS = 20_000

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
const provider = await startFakeOpenAi({ script: [], models: MODELS })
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
    OCTO_LLM_BASE_URL: provider.url,
    OCTO_LLM_API_KEY: 'chiave-di-prova',
    OCTO_ENGINE_ADMINS: PAOLA.email,
  },
  stdio: ['ignore', 'ignore', 'inherit'],
})

const browser = await chromium.launch()
try {
  await up(origin, server)
  step('La pagina «Modello del server» nelle impostazioni')
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    locale: 'it-IT',
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => say(`[pagina] ${error.message}`))
  await page.goto(origin)
  await page.getByRole('button', { name: 'Entra con l’utente aziendale' }).click()
  await page.getByRole('heading', { name: 'Aurora' }).waitFor()
  await page.getByRole('tab', { name: 'Impostazioni' }).click()
  const panel = page.getByRole('region', { name: 'Modello del server' })
  await panel.waitFor()
  const notSet = await panel
    .getByText(/Nessun modello scelto/)
    .waitFor({ timeout: 10_000 })
    .then(
      () => true,
      async () => {
        await page.screenshot({ path: join(work, 'errore.png'), fullPage: true })
        return false
      },
    )
  ok(notSet, 'la pagina dice che nessun modello è ancora scelto')
  const strong = panel.getByRole('group', { name: 'Livello forte' })
  const options = await strong.getByLabel('Modello').locator('option').allTextContents()
  say(`menu del livello forte: ${options.join(', ')}`)
  ok(
    MODELS.every((model) => options.includes(model)),
    'il menu viene da GET /models del fornitore',
  )

  step('Scelgo il modello forte e salvo')
  await strong.getByLabel('Modello').selectOption('modello-forte')
  await strong.getByLabel('Ragionamento').selectOption('high')
  await panel.getByRole('button', { name: 'Salva il modello' }).click()
  await panel.getByText(/Salvato/).waitFor()
  const [row] = await database.db.selectFrom('engine_settings').selectAll().execute()
  const kept = JSON.stringify(row?.settings)
  say(`riga salvata: ${kept}`)
  ok(kept.includes('modello-forte'), 'le impostazioni sono in Postgres')
  ok(!kept.includes('chiave-di-prova'), 'la chiave del fornitore non è nella tabella')
  const shot = join(work, 'modello-del-server.png')
  await panel.scrollIntoViewIfNeeded()
  await page.screenshot({ path: shot, fullPage: true })
  say(`schermata: ${shot}`)

  step('Senza accesso, nessuna modifica')
  const refused = await page.evaluate(async () => {
    const response = await fetch('/api/engine', { method: 'PUT' })
    return response.status
  })
  ok(refused === 401, 'senza accesso il server non accetta nulla')
  await context.close()
  console.log('\nDemo 110 riuscita.')
} finally {
  await browser.close()
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  await database.drop()
  await provider.close()
  await entra.close()
}
