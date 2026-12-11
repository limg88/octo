// Demo 130: «Oggi» on a project brought into the server. The stage imports Aurora into Postgres
// and leaves its folder empty: the page of the day is filled from the texts the database keeps.
// Usage: node demo/130-oggi-su-un-progetto-importato/demo.ts <work folder>
import { join } from 'node:path'
import { chromium } from 'playwright'
import { checking, enterAs, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const WITHIN_MS = 15_000
const DESK = { width: 1440, height: 900 }
const WAITING = /Rispondi a Marco Neri/
const { check, close } = checking()

const stage = await startStage()
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(stage.origin)
  await enterAs(page, 'Paola Verdi')

  console.log('== 1. «Oggi» di un progetto importato: la mail che aspetta una risposta')
  await page.goto(`${stage.origin}/progetti/aurora/oggi`)
  const waiting = page.getByRole('heading', { name: WAITING })
  await waiting.first().waitFor({ timeout: WITHIN_MS })
  check('la pagina dice a chi rispondere', (await waiting.count()) >= 1)
  check(
    'e non dice più che non c’è nulla da fare',
    (await page.getByText('Da fare oggi').count()) === 1,
  )
  await page.screenshot({ path: join(work, '1-oggi.png') })

  console.log('\n== 2. «Apri la mail»: il testo è quello che il server tiene')
  await page.getByRole('button', { name: 'Apri la mail' }).first().click()
  const reader = page.getByRole('dialog')
  await reader.getByRole('article', { name: 'Testo della fonte' }).waitFor({ timeout: WITHIN_MS })
  check(
    'la mail si legge in Octo',
    (await reader.getByText(/margine interno della fase due/).count()) === 1,
  )
  check('nessun avviso «non riesco a leggere»', (await reader.getByRole('alert').count()) === 0)
  await page.screenshot({ path: join(work, '2-la-mail.png') })
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
