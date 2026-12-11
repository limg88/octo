// Demo 126: the stage of the trials is in the repository. It starts deploy/prove/scena.ts on
// free ports and walks the web app with a real browser as three of its people: the fake sign-in
// lets one choose who enters, the fake provider answers a question out of the texts of the
// project, and each person sees what their role allows. No model is called.
// Usage: node demo/126-scena-di-prova/demo.ts <work folder>
import { join } from 'node:path'
import { chromium } from 'playwright'
import { checking, enterAs, leave, SIGN_IN, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const ANSWERS_WITHIN_MS = 60_000
const DESK = { width: 1440, height: 900 }
const PEOPLE = ['Paola Verdi', 'Dario Delegato', 'Bruna Unità', 'Nino Nessuno', 'Ada Admin']
const QUESTION = 'Quando parte il collaudo del magazzino?'
const { check, close } = checking()

const stage = await startStage({ OCTO_SIM_DELAY_MS: '300' })
const { origin } = stage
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
  await stage.stop()
}

close()
