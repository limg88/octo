// Demo 131: a reading asked from the web waits in line for a worker, and is made when one is
// there. The server never reads inside the request that asks.
// Usage: node demo/131-lettura-in-coda/demo.ts <work folder>
import { join } from 'node:path'
import { chromium } from 'playwright'
import { checking, enterAs, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const WITHIN_MS = 30_000
const DESK = { width: 1440, height: 900 }
const PAOLA = 'pm@example.test'
/** The fake Jira of the stage, as the stage itself prints it: nothing real. */
const JIRA = {
  config: {
    since: '2026-01-01',
    targetFolder: '_octo/fonti/Jira',
    site: 'demo',
    email: PAOLA,
    projects: ['AUR'],
  },
  secret: 'demo-token',
}
const IN_LINE = /Lettura in coda, chiesta da Paola Verdi/
const { check, close } = checking()

const stage = await startStage()
const as = (method: string, path: string, body?: object): Promise<string> =>
  stage.control(
    `as?${new URLSearchParams({
      email: PAOLA,
      method,
      path,
      ...(body ? { body: JSON.stringify(body) } : {}),
    })}`,
  )
const browser = await chromium.launch()
try {
  console.log('== 1. Il Jira finto è collegato al progetto, e il worker viene fermato')
  const linked = await as('PUT', 'projects/aurora/feeds/jira', JIRA)
  check('la fonte è salvata con la credenziale di Paola', linked.includes('"hasSecret":true'))
  console.log(`   ${await stage.control('worker?on=0')}`)

  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(stage.origin)
  await enterAs(page, 'Paola Verdi')

  console.log('\n== 2. «Leggi da Jira» con il worker fermo: la lettura resta in coda')
  await page.goto(`${stage.origin}/progetti/aurora/cruscotto`)
  const read = page.getByRole('button', { name: 'Leggi da Jira' }).first()
  await read.waitFor({ timeout: WITHIN_MS })
  await read.click()
  const line = page.getByRole('status').filter({ hasText: IN_LINE })
  await line.waitFor({ timeout: WITHIN_MS })
  check('la pagina dice che la lettura è in coda, e di chi è', (await line.count()) === 1)
  const asked = await as('POST', 'projects/aurora/dashboard/readings')
  const id = /"reading":"([^"]+)"/.exec(asked)?.[1] ?? ''
  const waiting = await as('GET', `projects/aurora/readings/${id}`)
  check(
    'il server la tiene «queued»: non ha letto dentro la richiesta',
    waiting.includes('"status":"queued"'),
  )
  check('chi la chiede di nuovo riceve la stessa lettura', asked.startsWith('202') && id !== '')
  await page.screenshot({ path: join(work, '1-in-coda.png') })

  console.log('\n== 3. Il worker riparte: la lettura si fa da sola e la pagina la mostra')
  console.log(`   ${await stage.control('worker?on=1')}`)
  await page.getByText(/^Lette \d+ voci/).waitFor({ timeout: WITHIN_MS })
  check('la pagina dice quante voci ha letto', true)
  check('la riga «in coda» non c’è più', (await page.getByText(IN_LINE).count()) === 0)
  const done = await as('GET', `projects/aurora/readings/${id}`)
  check(
    'il server ne tiene l’esito',
    done.includes('"status":"done"') && done.includes('"tracker":"jira"'),
  )
  await page.screenshot({ path: join(work, '2-letta.png') })
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
