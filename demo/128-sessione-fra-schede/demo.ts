// Demo 128: the sign-in holds among the tabs of a browser, and is never written to the disk. On
// the stage of the trials a real browser signs in in one tab; a second tab asks the first for the
// token and is in at the address it was opened at; another browser is not; signing out in one
// tab closes the other. The page comes with a Content-Security-Policy: a script written into it
// does not run.
// Usage: node demo/128-sessione-fra-schede/demo.ts <work folder>
import { join } from 'node:path'
import { chromium, type Page } from 'playwright'
import { checking, enterAs, SIGN_IN, SIGN_OUT, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const WITHIN_MS = 30_000
const DESK = { width: 1280, height: 800 }
const TOKEN_KEY = 'octo.token'
const PLACE = '/progetti/aurora/commessa'
const SIGNED_IN = 'Sei Paola Verdi'
const ENDED = /La sessione è finita/
const { check, close } = checking()

/** What the browser keeps of the sign-in for this tab, and on the disk for the site. */
const kept = (page: Page) =>
  page.evaluate((key) => {
    const everything = Object.keys(localStorage).map((name) => localStorage.getItem(name) ?? '')
    const inTab = sessionStorage.getItem(key)
    return {
      inTab: inTab !== null,
      onDisk: localStorage.getItem(key) !== null || (inTab !== null && everything.includes(inTab)),
    }
  }, TOKEN_KEY)

const stage = await startStage()
const { origin } = stage
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const first = await context.newPage()
  first.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))

  console.log('== 1. Paola entra in una scheda: il token sta nella scheda, non sul disco')
  await first.goto(origin)
  await enterAs(first, 'Paola Verdi')
  const afterSignIn = await kept(first)
  check('la scheda ha il token', afterSignIn.inTab)
  check('nulla del token è in ciò che il browser tiene sul disco', !afterSignIn.onDisk)

  console.log('\n== 2. Una seconda scheda, aperta su «Commessa»: è dentro senza rientrare')
  const second = await context.newPage()
  await second.goto(`${origin}${PLACE}`)
  await second.getByText(SIGNED_IN).waitFor({ timeout: WITHIN_MS })
  check('la seconda scheda è di Paola', true)
  check(
    'non è passata dalla pagina di accesso',
    (await second.getByRole('button', { name: SIGN_IN }).count()) === 0,
  )
  check('ed è al posto chiesto', new URL(second.url()).pathname === PLACE, second.url())
  const inSecond = await kept(second)
  check('anche lì il token è della scheda, non sul disco', inSecond.inTab && !inSecond.onDisk)
  await second.screenshot({ path: join(work, '1-seconda-scheda.png') })

  console.log('\n== 3. Un altro browser (un altro profilo) non riceve nulla')
  const elsewhere = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const stranger = await elsewhere.newPage()
  await stranger.goto(`${origin}${PLACE}`)
  await stranger.getByRole('button', { name: SIGN_IN }).waitFor({ timeout: WITHIN_MS })
  check('chiede di entrare', !(await kept(stranger)).inTab)
  await elsewhere.close()

  console.log('\n== 4. «Esci» nella seconda scheda chiude anche la prima')
  await second.getByRole('button', { name: SIGN_OUT }).click()
  await second.getByRole('button', { name: SIGN_IN }).waitFor({ timeout: WITHIN_MS })
  await first.getByRole('button', { name: SIGN_IN }).waitFor({ timeout: WITHIN_MS })
  check('la prima scheda è alla pagina di accesso, senza ricaricarla', true)
  check('e dice che la sessione è finita', (await first.getByText(ENDED).count()) === 1)
  check(
    'nessuna delle due ha più il token',
    !(await kept(first)).inTab && !(await kept(second)).inTab,
  )
  await first.screenshot({ path: join(work, '2-prima-scheda-dopo-esci.png') })

  console.log('\n== 5. Una scheda nuova, ora che nessuna è dentro, chiede di entrare')
  const third = await context.newPage()
  await third.goto(`${origin}${PLACE}`)
  await third.getByRole('button', { name: SIGN_IN }).waitFor({ timeout: WITHIN_MS })
  check('pagina di accesso', true)

  console.log('\n== 6. La pagina arriva con una Content-Security-Policy')
  const response = await third.goto(origin)
  const policy = response?.headers()['content-security-policy'] ?? ''
  console.log(`   ${policy}`)
  check('gli script sono solo quelli del sito', policy.includes("script-src 'self';"))
  check(
    'nessun «unsafe-inline» per gli script, nessun «unsafe-eval»',
    !/script-src[^;]*unsafe|unsafe-eval/.test(policy),
  )
  const ran = await third.evaluate(() => {
    const written = document.createElement('script')
    written.textContent = 'window.__octoInline = true'
    document.head.append(written)
    return (window as { __octoInline?: boolean }).__octoInline === true
  })
  check('uno script scritto dentro la pagina non viene eseguito', !ran)
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
