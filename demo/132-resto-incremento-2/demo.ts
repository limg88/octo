// Demo 132: «Leggi ora» of the links waits in line, and the page of the day of a person is kept
// by the database, across a start of the server.
// Usage: node demo/132-resto-incremento-2/demo.ts <work folder>
import { join } from 'node:path'
import { chromium } from 'playwright'
import { checking, enterAs, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const WITHIN_MS = 30_000
const DESK = { width: 1440, height: 900 }
const IN_LINE = /Lettura in coda, chiesta da Paola Verdi/
const MAIL = /Rispondi a Marco Neri/
const { check, close } = checking()

async function until(ready: () => Promise<boolean>): Promise<void> {
  const stop = Date.now() + WITHIN_MS
  while (!(await ready())) {
    if (Date.now() > stop) throw new Error('the server did not start again')
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

const stage = await startStage()
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(stage.origin)
  await enterAs(page, 'Paola Verdi')

  console.log('== 1. Galley finto collegato ad Aurora, dalla sezione dei collegamenti')
  await page.goto(`${stage.origin}/progetti/aurora/impostazioni`)
  const links = page.getByRole('heading', { name: 'Riunioni e documenti' }).locator('..')
  const opened = context.waitForEvent('page')
  await links
    .getByRole('listitem')
    .filter({ hasText: 'Galley' })
    .getByRole('button', { name: 'Collega' })
    .click()
  const back = await opened
  await back.getByText('Collegamento riuscito.').waitFor({ timeout: WITHIN_MS })
  await back.close()
  await page.getByRole('button', { name: 'Aggiorna' }).click()
  await page.getByText('sei collegato').waitFor({ timeout: WITHIN_MS })
  await page.getByRole('button', { name: 'Imposta' }).last().click()
  await page.getByLabel('Collection di Galley').selectOption({ label: 'Aurora' })
  await page.getByRole('button', { name: 'Salva' }).click()
  await page
    .getByText('Legge i documenti della collection «Aurora» di Galley.')
    .waitFor({ timeout: WITHIN_MS })
  check('la collection «Aurora» è letta dal progetto', true)

  console.log('\n== 2. Worker fermo: «Leggi ora» dei collegamenti resta in coda')
  console.log(`   ${await stage.control('worker?on=0')}`)
  await page.getByRole('button', { name: 'Leggi ora', exact: true }).click()
  await page.getByRole('status').filter({ hasText: IN_LINE }).waitFor({ timeout: WITHIN_MS })
  check('la pagina dice che la lettura è in coda, e di chi è', true)
  check(
    'il comando dice «Leggo…» mentre aspetta',
    (await page.getByRole('button', { name: 'Leggo…' }).count()) === 1,
  )
  await page.screenshot({ path: join(work, '1-collegamenti-in-coda.png') })

  console.log('\n== 3. Il worker riparte: la lettura si fa e la pagina dice che cosa ha portato')
  console.log(`   ${await stage.control('worker?on=1')}`)
  await page.getByText(/Letto ora\. Documenti: 2 nuovi o cambiati/).waitFor({ timeout: WITHIN_MS })
  check('«Letto ora. Documenti: 2 nuovi o cambiati…»', true)
  check('la riga «in coda» non c’è più', (await page.getByText(IN_LINE).count()) === 0)
  await page.screenshot({ path: join(work, '2-collegamenti-letti.png') })

  console.log('\n== 4. In «Oggi» Paola dice «Fatto» alla mail; il server riparte')
  await page.goto(`${stage.origin}/progetti/aurora/oggi`)
  const toDo = () => page.getByRole('list', { name: 'Cose da fare' }).getByText(MAIL)
  await toDo().first().waitFor({ timeout: WITHIN_MS })
  await page.getByRole('button', { name: 'Fatto', exact: true }).click()
  await page.getByText(/Segnata come fatta/).waitFor({ timeout: WITHIN_MS })
  await toDo().first().waitFor({ state: 'detached', timeout: WITHIN_MS })
  check('la mail non è più fra le cose da fare', true)
  console.log(`   ${await stage.control('server?on=0')}`)
  console.log(`   ${await stage.control('server?on=1')}`)
  // The stage says «running» as it starts the server: the page is reloaded once it answers.
  await until(async () => (await fetch(`${stage.origin}/health`).catch(() => null))?.ok === true)
  await page.reload()
  await page.getByRole('heading', { name: 'Il punto' }).waitFor({ timeout: WITHIN_MS })
  check(
    'dopo il riavvio la scelta c’è ancora: è nel database, non nella memoria del server',
    (await toDo().count()) === 0,
  )
  await page.screenshot({ path: join(work, '3-oggi-dopo-il-riavvio.png') })
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
