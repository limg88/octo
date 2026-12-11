// Demo 129: «Apri la fonte» on the web of the server. On the stage of the trials a real browser
// asks a question the fake provider answers citing a text of the project; from the citation the
// source opens inside Octo, on the sentence quoted, and the reader gives the original to save,
// or says the server keeps only the text. No model is called.
// Usage: node demo/129-apri-la-fonte/demo.ts <work folder>
import { join } from 'node:path'
import { chromium } from 'playwright'
import { checking, enterAs, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const ANSWERS_WITHIN_MS = 60_000
const WITHIN_MS = 15_000
const DESK = { width: 1440, height: 900 }
const QUESTION = 'Quando parte il collaudo del magazzino?'
const INVITE = 'Leggi il contesto della fonte per valutare la conclusione.'
const NO_ORIGINAL = /il server tiene solo il testo/
const { check, close } = checking()

const stage = await startStage()
const { origin } = stage
const browser = await chromium.launch()
try {
  const context = await browser.newContext({
    viewport: DESK,
    locale: 'it-IT',
    acceptDownloads: true,
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(origin)
  await enterAs(page, 'Paola Verdi')
  await page.goto(`${origin}/progetti/aurora/impostazioni/server`)
  await page.getByRole('button', { name: 'Salva il modello' }).click()
  await page.getByText(/^Salvato/).waitFor()

  console.log('== 1. Una risposta con una fonte riscontrata: il pannello invita a leggerla')
  await page.getByRole('tab', { name: 'Chiedi' }).click()
  const field = page.getByPlaceholder('Chiedi qualcosa su questo progetto…')
  await field.fill(QUESTION)
  await field.press('Enter')
  const panel = page.getByRole('complementary', { name: 'Fonte citata' })
  await panel.getByText(/Frase riscontrata/).waitFor({ timeout: ANSWERS_WITHIN_MS })
  const quote = ((await panel.locator('blockquote').textContent()) ?? '').replace(/^«|»$/g, '')
  console.log(`   citazione: «${quote}»`)
  check('il pannello invita a leggere il contesto', (await panel.getByText(INVITE).count()) === 1)
  const open = panel.getByRole('button', { name: 'Apri la fonte' })
  check('e offre «Apri la fonte»', (await open.count()) === 1)
  await page.screenshot({ path: join(work, '1-pannello-della-fonte.png') })

  console.log('\n== 2. «Apri la fonte»: il testo si legge in Octo, sulla frase citata')
  await open.click()
  const reader = page.getByRole('dialog')
  await reader.getByRole('article', { name: 'Testo della fonte' }).waitFor({ timeout: WITHIN_MS })
  const marked = reader.locator('.source-quoted')
  await marked.waitFor({ timeout: WITHIN_MS })
  const markedText = (await marked.textContent()) ?? ''
  check(
    'la frase citata è nel testo, evidenziata',
    markedText.replace(/\s+/g, ' ').includes(quote.replace(/\s+/g, ' ').slice(0, 30)),
    markedText.slice(0, 80),
  )
  check('nessun avviso «non riesco a leggere»', (await reader.getByRole('alert').count()) === 0)
  await page.screenshot({ path: join(work, '2-testo-della-fonte.png') })

  console.log('\n== 3. Dal lettore, l’originale: scaricato, o detto che il server ha solo il testo')
  const original = reader.getByRole('button', { name: 'Scarica l’originale' })
  check(
    'il comando è «Scarica l’originale», non «Apri con il sistema»',
    (await original.count()) === 1,
  )
  const downloading = page.waitForEvent('download', { timeout: WITHIN_MS }).catch(() => null)
  await original.click()
  const outcome = await Promise.race([
    downloading.then((download) => (download ? `scaricato ${download.suggestedFilename()}` : null)),
    reader
      .getByText(NO_ORIGINAL)
      .waitFor({ timeout: WITHIN_MS })
      .then(() => 'solo il testo')
      .catch(() => null),
  ])
  check('il comando ha un esito a video', outcome !== null, outcome ?? 'nessuno')
  await page.screenshot({ path: join(work, '3-originale.png') })
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
