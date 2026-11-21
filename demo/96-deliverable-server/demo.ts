// Demo 96: a progress report for the client, from a phone. The server puts the writing in line;
// its worker writes on a view that holds the evidence for the client only, the code checks the
// citations and the red team reads the draft again; the person approves the version they read,
// and the approved text becomes a Word file.
// Fake sign-in, fake Claude, database of its own, synthetic project «Aurora».
// Usage: node demo/96-deliverable-server/demo.ts <folder of Aurora> <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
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
/** Room for a few writings: the cap is not what this demo shows. */
const BUDGET = { OCTO_LLM_MONTHLY_CAP_USD: '5', OCTO_LLM_RESERVATION_USD: '0.5' }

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

/** Waits for something to be true, looked at a few times a second. */
async function until<T>(look: () => Promise<T | null>): Promise<T> {
  const deadline = Date.now() + STARTS_WITHIN_MS
  while (Date.now() < deadline) {
    const found = await look()
    if (found !== null) return found
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('not in time')
}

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

  type Shared = {
    id: string
    version: number
    value: {
      destination: string
      approvedBy: { name: string } | null
      deliverable: {
        status: string
        title: string
        createdAt: string
        draft: {
          citations: Array<{ path: string; status: string; evidence?: { revision: number } }>
        } | null
        redTeam: { verdict: string } | null
      }
    }
  }
  const deliverables = async (): Promise<Shared[]> => (await asPaola('deliverables')).json()
  /** The deliverable asked last: the list of the server is in no order of time. */
  const newest = async (): Promise<Shared> => {
    const byTime = (await deliverables()).sort((one, other) =>
      one.value.deliverable.createdAt.localeCompare(other.value.deliverable.createdAt),
    )
    return byTime[byTime.length - 1] as Shared
  }

  console.log(`\n== 2. Un SAL per il cliente chiesto dal telefono, ${PHONE.width}×${PHONE.height}`)
  const context = await browser.newContext({ viewport: PHONE, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(origin)
  await page.getByRole('button', { name: 'Entra con l’utente aziendale' }).click()
  await page.getByRole('heading', { name: 'Aurora' }).waitFor()
  await page.getByRole('tab', { name: 'Deliverable' }).click()
  /** Asks a progress report for a period, and waits for its draft to be under review. */
  const askReport = async (period: string): Promise<void> => {
    await page.getByRole('button', { name: 'Nuovo deliverable' }).click()
    await page
      .getByRole('button', { name: /Stato di avanzamento/ })
      .first()
      .click()
    await page.getByRole('textbox').first().fill(period)
    await page.getByRole('button', { name: 'Scrivi la bozza' }).click()
    await page.getByRole('button', { name: 'Approva', exact: true }).waitFor({ timeout: 60_000 })
  }
  await askReport('novembre 2026')
  const first = await newest()
  check(
    'il SAL è per il cliente',
    first.value.destination === 'cliente',
    first.value.deliverable.title,
  )
  check(
    'nessuna evidenza è ancora «per il cliente»: la bozza non ha potuto verificare nulla',
    first.value.deliverable.draft?.citations.every(
      (citation) => citation.status === 'file_not_found',
    ) ?? false,
    first.value.deliverable.draft?.citations.map((citation) => citation.status).join(', '),
  )
  await page.screenshot({ path: join(work, 'sal-senza-evidenze.png'), fullPage: true })

  console.log('\n== 3. Paola dice che lo stato del progetto è per il cliente')
  const classed = await fetch(`${origin}/api/projects/aurora/evidence/class`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ path: STATE, class: 'cliente' }),
  })
  check('la classe è registrata', classed.status === 200, `${STATE}: cliente`)

  console.log('\n== 4. Un nuovo SAL: verificato sulle sole evidenze per il cliente')
  await askReport('dicembre 2026')
  const second = await newest()
  const [cited] = second.value.deliverable.draft?.citations ?? []
  check(
    'la citazione è verificata, alla revisione del file',
    cited?.status === 'verified' && cited.evidence?.revision === 1,
    `${cited?.path}, revisione ${cited?.evidence?.revision}`,
  )
  check(
    'la rilettura critica c’è',
    second.value.deliverable.redTeam !== null,
    second.value.deliverable.redTeam?.verdict,
  )
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  check('nessuno scorrimento orizzontale', overflow <= 0, `${overflow} punti fuori`)
  await page.screenshot({ path: join(work, 'sal-da-approvare.png'), fullPage: true })

  console.log('\n== 5. Approvato dal telefono')
  await page.getByRole('button', { name: 'Approva', exact: true }).click()
  const approved = await until(async () => {
    const now = await newest()
    return now.value.deliverable.status === 'approved' ? now : null
  })
  check(
    'il SAL è approvato, e dice da chi',
    approved.value.approvedBy?.name === PAOLA.name,
    `versione ${approved.version}`,
  )
  await page.screenshot({ path: join(work, 'sal-approvato.png'), fullPage: true })
  await context.close()

  console.log('\n== 6. Il Word')
  const word = await asPaola(`deliverables/${approved.id}/word`)
  const bytes = new Uint8Array(await word.arrayBuffer())
  await writeFile(join(work, 'SAL dicembre 2026.docx'), bytes)
  check(
    'il testo approvato è un file Word',
    word.status === 200 && String.fromCharCode(...bytes.slice(0, 2)) === 'PK',
    `${bytes.length} byte`,
  )
  const early = await asPaola(`deliverables/${first.id}/word`)
  check('una bozza non approvata non lo è', early.status === 400)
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
  failed === 0 ? '\nDemo 96: tutto come atteso.' : `\nDemo 96: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
