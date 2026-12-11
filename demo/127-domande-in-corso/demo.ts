// Demo 127: a question asked of the server is kept there until its outcome. On the stage of the
// trials a real browser asks while the worker is stopped (the page says «In coda»), reloads (the
// question is still there), sees the answer come once the worker is back, then stops a question
// being answered and one still in line with «Ferma», and at last restarts the server itself while
// a question is being answered. No model is called.
// Usage: node demo/127-domande-in-corso/demo.ts <work folder>
import { join } from 'node:path'
import { chromium, type Page } from 'playwright'
import { checking, enterAs, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const WITHIN_MS = 60_000
const DESK = { width: 1440, height: 900 }
const FIELD = 'Chiedi qualcosa su questo progetto…'
const QUEUED = /^In coda/
const STOPPED = 'Domanda fermata.'
const QUESTION = 'Quando parte il collaudo del magazzino?'
/** How long the fake provider takes for each call of a question that says «[lenta]». */
const SLOW_MS = 15_000
const LONG_QUESTION = '[lenta] Chi serve per il collaudo?'
const RESTART_QUESTION = '[lenta] Quando parte il collaudo del magazzino?'
const ANSWERS_WITHIN_MS = 180_000
const UNREACHABLE = /non si raggiunge/
const QUEUED_QUESTION = 'Chi firma il verbale di collaudo?'
const { check, close } = checking()

const ask = async (page: Page, question: string): Promise<void> => {
  const field = page.getByPlaceholder(FIELD)
  await field.fill(question)
  await field.press('Enter')
}
const asked = (page: Page, question: string) =>
  page.locator('.exchange').filter({ hasText: question })
/** Waits until a worker took the question: the line is no longer what the page says. */
const taken = (page: Page, question: string) =>
  page.waitForFunction(
    (text) =>
      [...document.querySelectorAll('.exchange')].some(
        (one) => one.textContent?.includes(text) && !one.textContent.includes('In coda'),
      ),
    question,
    { timeout: WITHIN_MS },
  )
const count = (page: Page, text: string | RegExp): Promise<number> => page.getByText(text).count()

const stage = await startStage({ OCTO_SIM_DELAY_MS: '300', OCTO_SIM_SLOW_MS: String(SLOW_MS) })
const { origin } = stage
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(origin)
  await enterAs(page, 'Paola Verdi')
  await page.goto(`${origin}/progetti/aurora/impostazioni/server`)
  await page.getByRole('button', { name: 'Salva il modello' }).click()
  await page.getByText(/^Salvato/).waitFor()

  console.log('== 1. Nessun worker prende la domanda: la pagina dice che è in coda')
  console.log(`   ${await stage.control('worker?on=0')}`)
  await page.getByRole('tab', { name: 'Chiedi' }).click()
  await ask(page, QUESTION)
  await asked(page, QUESTION).getByText(QUEUED).waitFor({ timeout: WITHIN_MS })
  check('la domanda è «In coda», non «Sto cercando…»', true)
  await page.screenshot({ path: join(work, '1-in-coda.png') })

  console.log('\n== 2. La pagina si ricarica: la domanda è ancora lì')
  await page.reload()
  await asked(page, QUESTION).getByText(QUEUED).waitFor({ timeout: WITHIN_MS })
  check('dopo il ricaricamento la domanda c’è, ancora in coda', true)
  check(
    'e non se ne può fare un’altra finché non finisce',
    (await page.getByRole('button', { name: 'Chiedi', exact: true }).count()) === 0,
  )
  await page.screenshot({ path: join(work, '2-dopo-il-ricaricamento.png') })

  console.log('\n== 3. Il worker torna: la risposta arriva senza richiedere nulla')
  console.log(`   ${await stage.control('worker?on=1')}`)
  const source = page.getByRole('complementary', { name: 'Fonte citata' })
  await source.getByText(/Frase riscontrata/).waitFor({ timeout: WITHIN_MS })
  check('la risposta arriva, con la sua fonte riscontrata', true)
  check('la domanda compare una volta sola', (await asked(page, QUESTION).count()) === 1)
  await page.screenshot({ path: join(work, '3-risposta.png') })

  console.log('\n== 4. Una domanda lunga, ricaricata a metà e fermata con «Ferma»')
  await ask(page, LONG_QUESTION)
  const long = asked(page, LONG_QUESTION)
  await long.locator('.question').waitFor()
  await taken(page, LONG_QUESTION)
  await page.reload()
  await asked(page, LONG_QUESTION).locator('.question').waitFor({ timeout: WITHIN_MS })
  check('ricaricata a metà, la domanda in corso c’è ancora', true)
  await page.screenshot({ path: join(work, '4-in-corso-dopo-il-ricaricamento.png') })
  const stop = page.getByRole('button', { name: 'Ferma' })
  check('«Ferma» è a video', (await stop.count()) === 1)
  await stop.click()
  await asked(page, LONG_QUESTION).getByText(STOPPED).waitFor({ timeout: WITHIN_MS })
  check('la domanda risulta fermata', true)
  check(
    'e si può chiedere di nuovo',
    (await page.getByRole('button', { name: 'Chiedi', exact: true }).count()) === 1,
  )
  await page.screenshot({ path: join(work, '5-fermata.png') })

  console.log('\n== 5. Una domanda fermata mentre è ancora in coda')
  console.log(`   ${await stage.control('worker?on=0')}`)
  await ask(page, QUEUED_QUESTION)
  await asked(page, QUEUED_QUESTION).getByText(QUEUED).waitFor({ timeout: WITHIN_MS })
  await page.getByRole('button', { name: 'Ferma' }).click()
  await asked(page, QUEUED_QUESTION).getByText(STOPPED).waitFor({ timeout: WITHIN_MS })
  check('si ferma subito, senza che un worker la prenda', true)
  console.log(`   ${await stage.control('worker?on=1')}`)
  await page.reload()
  await page.getByPlaceholder(FIELD).waitFor()
  check('dopo il ricaricamento nessuna domanda è in corso', (await count(page, QUEUED)) === 0)

  console.log('\n== 6. Il server si riavvia mentre un worker risponde: la domanda arriva all’esito')
  await ask(page, RESTART_QUESTION)
  await taken(page, RESTART_QUESTION)
  console.log(`   ${await stage.control('server?on=0')}`)
  console.log(`   ${await stage.control('server?on=1')}`)
  await page
    .getByRole('button', { name: 'Chiedi', exact: true })
    .waitFor({ timeout: ANSWERS_WITHIN_MS })
  const restarted = asked(page, RESTART_QUESTION)
  check('la domanda è rimasta, una volta sola', (await restarted.count()) === 1)
  check(
    'ed è arrivata alla risposta, senza «il server non si raggiunge» né «fermata»',
    (await restarted.locator('.warning').count()) === 0 &&
      (await count(page, UNREACHABLE)) === 0 &&
      (await restarted.getByText(STOPPED).count()) === 0,
  )
  await page.screenshot({ path: join(work, '6-dopo-il-riavvio-del-server.png') })
  await page.reload()
  await asked(page, RESTART_QUESTION).locator('.question').waitFor({ timeout: WITHIN_MS })
  check(
    'ricaricata, la risposta è nella cronologia e nulla è in corso',
    (await page.getByRole('button', { name: 'Chiedi', exact: true }).count()) === 1,
  )
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
