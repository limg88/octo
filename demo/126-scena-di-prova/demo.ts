// Demo 126: the stage of the trials is in the repository. It starts deploy/prove/scena.ts on
// free ports and walks the web app with a real browser as three of its people: the fake sign-in
// lets one choose who enters, the fake provider answers a question out of the texts of the
// project, and each person sees what their role allows. No model is called.
// Usage: node demo/126-scena-di-prova/demo.ts <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const STAGE = fileURLToPath(new URL('../../deploy/prove/scena.ts', import.meta.url))
const READY = 'STAGE READY'
const STARTS_WITHIN_MS = 60_000
const ANSWERS_WITHIN_MS = 60_000
const DESK = { width: 1440, height: 900 }
const SIGN_IN = 'Entra con l’utente aziendale'
const SIGN_OUT = 'Esci'
const PEOPLE = ['Paola Verdi', 'Dario Delegato', 'Bruna Unità', 'Nino Nessuno', 'Ada Admin']
const QUESTION = 'Quando parte il collaudo del magazzino?'

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as { port: number }
  await new Promise((resolve) => probe.close(resolve))
  return port
}

/** Starts the stage and waits for the line that says it is ready. */
async function startStage(port: number, controlPort: number): Promise<ChildProcess> {
  const stage = spawn(process.execPath, [STAGE], {
    env: {
      ...process.env,
      OCTO_PORT: String(port),
      OCTO_SCENE_CONTROL_PORT: String(controlPort),
      OCTO_SIM_DELAY_MS: '300',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    const late = setTimeout(
      () => reject(new Error('the stage did not start in time')),
      STARTS_WITHIN_MS,
    )
    stage.stdout?.on('data', (chunk: Buffer) => {
      if (!chunk.toString().includes(READY)) return
      clearTimeout(late)
      resolve()
    })
    stage.once('exit', () => reject(new Error('the stage stopped while starting')))
  })
  return stage
}

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}

/** Signs in as one of the people of the stage, from the page of the fake sign-in. */
async function enterAs(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: SIGN_IN }).click()
  await page.getByRole('link', { name: `Entra come ${name}` }).click()
  await page.getByText(`Sei ${name}`).waitFor()
}
const leave = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: SIGN_OUT }).click()
  await page.getByRole('button', { name: SIGN_IN }).waitFor()
}

const port = await freePort()
const origin = `http://localhost:${port}`
const stage = await startStage(port, await freePort())
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))

  console.log('== 1. L’accesso finto fa scegliere la persona')
  await page.goto(origin)
  await page.getByRole('button', { name: SIGN_IN }).click()
  await page
    .getByRole('link', { name: /^Entra come / })
    .first()
    .waitFor()
  const offered = await page.getByRole('link', { name: /^Entra come / }).allTextContents()
  check(
    'offre le cinque persone della scena',
    PEOPLE.every((name) => offered.includes(`Entra come ${name}`)) &&
      offered.length === PEOPLE.length,
    offered.join(', '),
  )
  await page.screenshot({ path: join(work, '1-accesso-finto.png') })
  await page.getByRole('link', { name: 'Entra come Dario Delegato' }).click()
  await page.getByText('Sei Dario Delegato').waitFor()
  await page.getByRole('heading', { name: 'Aurora' }).waitFor()
  check('Dario entra e vede Aurora, di cui è delegato', true)
  await page.getByRole('tab', { name: 'Impostazioni' }).click()
  check(
    'da delegato ha la scheda «Evidenze»',
    (await page.getByRole('tab', { name: 'Evidenze' }).count()) === 1,
  )
  await leave(page)

  console.log(
    '\n== 2. La titolare sceglie il modello finto e fa una domanda: il fornitore risponde',
  )
  await enterAs(page, 'Paola Verdi')
  await page.goto(`${origin}/progetti/aurora/impostazioni/server`)
  await page.getByRole('button', { name: 'Salva il modello' }).click()
  await page.getByText(/^Salvato/).waitFor()
  check('il modello «sim/standard» è salvato', true)
  await page.getByRole('tab', { name: 'Chiedi' }).click()
  const field = page.getByPlaceholder('Chiedi qualcosa su questo progetto…')
  await field.fill(QUESTION)
  await field.press('Enter')
  const source = page.getByRole('complementary', { name: 'Fonte citata' })
  await source.getByText(/Frase riscontrata/).waitFor({ timeout: ANSWERS_WITHIN_MS })
  check(
    'la risposta dice di essere simulata',
    (await page.getByText(/Risposta simulata \(nessun modello vero\)/).count()) === 1,
  )
  check(
    'e cita una frase riscontrata nei testi di Aurora',
    (await source.getByText(/Frase riscontrata/).count()) === 1,
  )
  await page.screenshot({ path: join(work, '2-risposta-simulata.png') })
  await leave(page)

  console.log('\n== 3. Chi gestisce il modello e non ha progetti')
  await enterAs(page, 'Ada Admin')
  await page.getByRole('heading', { name: 'Nessun progetto' }).waitFor()
  check(
    'trova il collegamento al modello del server',
    (await page.getByRole('button', { name: 'Apri «Modello del server»' }).count()) === 1,
  )
  await page.screenshot({ path: join(work, '3-nessun-progetto.png') })
  await leave(page)

  console.log('\n== 4. Chi non ha un ruolo')
  await enterAs(page, 'Nino Nessuno')
  await page.getByRole('heading', { name: 'Nessun progetto' }).waitFor()
  check(
    'non vede progetti né il collegamento al modello',
    (await page.getByRole('button', { name: 'Apri «Modello del server»' }).count()) === 0,
  )
  await context.close()
} finally {
  await browser.close()
  stage.kill('SIGTERM')
  await new Promise((resolve) => stage.once('exit', resolve))
}

console.log(failed === 0 ? '\nTutto come atteso.' : `\n${failed} controlli non attesi.`)
process.exitCode = failed === 0 ? 0 : 1
