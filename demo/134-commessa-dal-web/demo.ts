// Demo 134: increment 4 on the stage of the trials. Who configures a project changes its codes
// from the web, never to a code of another project; the page says when the remote reader last
// published; the rates of the forecast are written on the page and kept by the server.
// Usage: node demo/134-commessa-dal-web/demo.ts <work folder>
import { join } from 'node:path'
import { chromium } from 'playwright'
import { checking, enterAs, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const WITHIN_MS = 30_000
const DESK = { width: 1440, height: 900 }
const { check, close } = checking()

const stage = await startStage()
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(stage.origin)
  await enterAs(page, 'Paola Verdi')

  console.log('== 1. I codici di Aurora, prima che il lettore remoto pubblichi')
  await page.goto(`${stage.origin}/progetti/aurora/impostazioni`)
  const codes = page.getByRole('region', { name: 'Codici di commessa' })
  const field = codes.getByLabel('Codici di commessa del progetto')
  await field.waitFor({ timeout: WITHIN_MS })
  check('il progetto ha il suo codice', (await field.inputValue()) === 'PRJ000101')
  check(
    'la pagina dice che il lettore remoto non ha ancora pubblicato',
    (await codes.getByText('non ha ancora pubblicato nulla').count()) === 1,
  )

  console.log('\n== 2. Paola aggiunge un codice; il server lo scrive come NetSuite')
  await field.fill('PRJ000101, prj000999')
  await codes.getByRole('button', { name: 'Salva i codici' }).click()
  await codes.getByText('Salvati').waitFor({ timeout: WITHIN_MS })
  check(
    'salvati come «PRJ000101, PRJ000999»',
    (await field.inputValue()) === 'PRJ000101, PRJ000999',
  )
  await page.screenshot({ path: join(work, '1-codici.png') })

  console.log('\n== 3. Il lettore remoto pubblica: la pagina dice quando')
  console.log(`   ${await stage.control('publish')}`)
  await page.reload()
  await codes.getByText('Ultima pubblicazione del lettore remoto').waitFor({ timeout: WITHIN_MS })
  check(
    'timesheet, ordini ed economia hanno una data',
    (await codes
      .getByText(/Timesheet: \d\d\/\d\d\/\d{4}.*Ordini: \d\d.*Economia: \d\d/)
      .count()) === 1,
  )
  await page.screenshot({ path: join(work, '2-ultima-pubblicazione.png') })

  console.log('\n== 4. Una tariffa del previsionale, scritta a schermo e tenuta dal server')
  await page.goto(`${stage.origin}/progetti/aurora/commessa/previsionale`)
  await page.getByRole('button', { name: 'Impostazioni del previsionale' }).click()
  await page.getByText('Tariffe e costi che NetSuite non dice').click()
  const rates = page.getByRole('group', { name: 'Tariffe al giorno' })
  await rates.getByLabel('Persona, riga 1').fill('Anna Riva')
  await rates.getByLabel('Tariffa al giorno, riga 1').fill('450')
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith('/forecast/settings') && response.request().method() === 'PUT',
  )
  await page.getByRole('button', { name: 'Salva tariffe e costi' }).click()
  check('il server accetta la tariffa', (await saved).ok())
  const kept = await stage.control(
    'as?email=pm@example.test&method=GET&path=projects/aurora/forecast/settings',
  )
  check(
    'rilette dal server: Anna Riva a 450 al giorno',
    kept.includes('"person":"Anna Riva","code":null,"ratePerDay":450'),
  )
  await page.screenshot({ path: join(work, '3-tariffe.png') })
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
