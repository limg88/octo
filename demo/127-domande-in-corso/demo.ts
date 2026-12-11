// Demo 127: a question asked of the server is kept there until its outcome. On the stage of the
// trials a real browser asks while the worker is stopped (the page says «In coda»), reloads (the
// question is still there), sees the answer come once the worker is back, then stops a question
// being answered and one still in line with «Ferma». No model is called.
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
/** The fake provider takes a minute for each call of a question that says so. */
const LONG_QUESTION = '[lenta] Chi serve per il collaudo?'
const QUEUED_QUESTION = 'Chi firma il verbale di collaudo?'
const { check, close } = checking()

const ask = async (page: Page, question: string): Promise<void> => {
  const field = page.getByPlaceholder(FIELD)
  await field.fill(question)
  await field.press('Enter')
}
const asked = (page: Page, question: string) =>
  page.locator('.exchange').filter({ hasText: question })
const count = (page: Page, text: string | RegExp): Promise<number> => page.getByText(text).count()

const stage = await startStage({ OCTO_SIM_DELAY_MS: '300' })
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
  // Taken by the worker: the line is no longer what the page says.
  await page.waitForFunction(
    (question) =>
      [...document.querySelectorAll('.exchange')].some(
        (one) => one.textContent?.includes(question) && !one.textContent.includes('In coda'),
      ),
    LONG_QUESTION,
    { timeout: WITHIN_MS },
  )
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
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
