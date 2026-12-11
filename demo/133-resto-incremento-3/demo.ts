// Demo 133: the rest of increment 3 and D6, on the stage of the trials. The administrator says the
// unit of a project and the model of the server; a person with no project makes one from an
// archive; the owner sees all the projects, archives one and brings it back, chooses the tier of
// the model for the project, asks the model for pairs of the glossary; the theme follows the person.
// Usage: node demo/133-resto-incremento-3/demo.ts <work folder>
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { type Browser, chromium, type Page } from 'playwright'
import { checking, enterAs, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const WITHIN_MS = 30_000
const DESK = { width: 1440, height: 900 }
const ADMIN = 'admin@example.test'
const ENGINE = {
  standard: { model: 'sim/standard', effort: null },
  strong: { model: 'sim/strong', effort: null },
  contextWindow: 64_000,
  prices: {},
  tasks: { ask: 'standard', write: 'standard', review: 'standard' },
}
const RULE = 'Con il cliente si dà del lei.'
const MAIL = [
  '---',
  'tipo: "email"',
  'oggetto: "Margine della fase due"',
  'da: "Marco Neri <marco@cliente.example>"',
  'a: "Nino Nessuno <nessuno@example.test>"',
  'data: "2026-12-03T11:05:00.000Z"',
  'cartella: "INBOX"',
  'id: "<m-1@cliente.example>"',
  '---',
  '',
  '# Margine della fase due',
  '',
  'Ci servono i numeri della fase due entro venerdì.',
].join('\n')
const { check, close } = checking()

async function signedIn(browser: Browser, origin: string, name: string): Promise<Page> {
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(origin)
  await enterAs(page, name)
  return page
}

async function menu(page: Page, item: string | RegExp): Promise<void> {
  await page.locator('.switcher-button').click()
  await page.getByRole('menuitem', { name: item }).click()
}

const stage = await startStage()
const browser = await chromium.launch()
try {
  console.log('== 1. Ada, amministratrice, imposta il modello del server e l’unità di Aurora (D6)')
  const engine = encodeURIComponent(JSON.stringify(ENGINE))
  console.log(
    `   ${await stage.control(`as?email=${ADMIN}&method=PUT&path=engine&body=${engine}`)}`.slice(
      0,
      60,
    ),
  )
  const ada = await signedIn(browser, stage.origin, 'Ada Admin')
  await ada.getByRole('button', { name: 'Apri «Modello del server»' }).click()
  const aurora = ada.getByRole('form', { name: 'Aurora' })
  await aurora.getByLabel('Unità').fill('Delivery Sud')
  await aurora.getByRole('button', { name: 'Salva' }).click()
  await aurora.getByText('Salvata').waitFor({ timeout: WITHIN_MS })
  check('l’unità di Aurora è salvata dal web', true)
  await ada.reload()
  await ada.getByRole('button', { name: 'Apri «Modello del server»' }).click()
  check(
    'dopo il ricaricamento l’unità è ancora «Delivery Sud»',
    (await ada.getByRole('form', { name: 'Aurora' }).getByLabel('Unità').inputValue()) ===
      'Delivery Sud',
  )
  await ada.screenshot({ path: join(work, '1-unita-dei-progetti.png') })
  await ada.context().close()

  console.log('\n== 2. Nino, senza progetti, ne crea uno da un archivio .zip')
  const archive = join(work, 'progetto-nino.zip')
  const mails = join(work, 'Nino', '_octo', 'posta', '2026-12')
  await mkdir(mails, { recursive: true })
  await writeFile(join(mails, '2026-12-03_1105_margine-della-fase-due_ab12cd.md'), MAIL)
  await writeFile(join(work, 'Nino', 'CLAUDE.md'), RULE)
  execFileSync('zip', ['-qr', archive, 'Nino'], { cwd: work })
  const nino = await signedIn(browser, stage.origin, 'Nino Nessuno')
  await nino.getByRole('button', { name: 'Aggiungi un progetto…' }).click()
  await nino.getByLabel('Nome del progetto').fill('Progetto Nino')
  check(
    'senza un codice il progetto non si crea',
    await nino.getByRole('button', { name: 'Crea il progetto' }).isDisabled(),
  )
  await nino.getByLabel('Codici di commessa').fill('PRJ000777')
  await nino.getByLabel('Cartella del progetto (archivio .zip, facoltativo)').setInputFiles(archive)
  await nino.getByRole('button', { name: 'Crea il progetto' }).click()
  await nino.locator('.switcher-button').getByText('Progetto Nino').waitFor({ timeout: WITHIN_MS })
  check('il progetto c’è, e Nino ci è dentro', true)
  const place = new URL(nino.url()).pathname.split('/')[2]
  await nino.goto(`${stage.origin}/progetti/${place}/impostazioni/regole`)
  await nino.getByText(RULE).first().waitFor({ timeout: WITHIN_MS })
  check('le regole dell’archivio sono le regole del progetto', true)
  await nino.screenshot({ path: join(work, '2-progetto-da-archivio.png') })
  await nino.context().close()

  console.log('\n== 3. Paola: stato del modello, nuovo progetto, «Tutti i progetti»')
  const paola = await signedIn(browser, stage.origin, 'Paola Verdi')
  check(
    'la pagina dice quale modello risponde',
    (await paola.getByText('sim/standard').count()) > 0,
  )
  await menu(paola, 'Aggiungi un progetto…')
  await paola.getByLabel('Nome del progetto').fill('Borea di prova')
  await paola.getByLabel('Codici di commessa').fill('PRJ000778')
  await paola.getByRole('button', { name: 'Crea il progetto' }).click()
  await paola
    .locator('.switcher-button')
    .getByText('Borea di prova')
    .waitFor({ timeout: WITHIN_MS })
  await menu(paola, 'Tutti i progetti')
  await paola.getByRole('heading', { name: 'Tutti i progetti' }).waitFor({ timeout: WITHIN_MS })
  check(
    '«Tutti i progetti» mostra Aurora e Borea',
    (await paola.getByText('Aurora').count()) > 0 &&
      (await paola.getByText('Borea di prova').count()) > 0,
  )
  await paola.screenshot({ path: join(work, '3-tutti-i-progetti.png') })

  console.log('\n== 4. Paola archivia Borea e la ripristina')
  await paola.goto(`${stage.origin}/progetti/aurora/oggi`)
  await menu(paola, 'Gestisci i progetti…')
  await paola.getByRole('button', { name: 'Archivia Borea di prova' }).click()
  await paola.getByRole('button', { name: 'Archivia', exact: true }).click()
  await paola
    .getByRole('button', { name: 'Ripristina Borea di prova' })
    .waitFor({ timeout: WITHIN_MS })
  check('Borea è fra gli archiviati', true)
  await paola.screenshot({ path: join(work, '4-archiviato.png') })
  await paola.getByRole('button', { name: 'Ripristina Borea di prova' }).click()
  await paola
    .getByRole('button', { name: 'Archivia Borea di prova' })
    .waitFor({ timeout: WITHIN_MS })
  check('ripristinato, Borea torna fra i progetti', true)
  await paola.keyboard.press('Escape')

  console.log('\n== 5. Paola sceglie il modello «Forte» per i deliverable di Aurora')
  const model =
    (method: string) => (response: { url(): string; request(): { method(): string } }) =>
      response.url().endsWith('/model') && response.request().method() === method
  const read = paola.waitForResponse(model('GET'))
  await paola.goto(`${stage.origin}/progetti/aurora/impostazioni/regole`)
  await read
  await paola.getByRole('combobox').nth(1).selectOption('strong')
  const saved = paola.waitForResponse(model('PUT'))
  await paola.getByRole('button', { name: 'Salva il modello' }).click()
  check('il livello è salvato sul server', (await saved).ok())
  await paola.reload()
  const strong = await paola
    .waitForFunction(() => document.querySelectorAll('select')[1]?.value === 'strong', null, {
      timeout: WITHIN_MS,
    })
    .then(() => true)
    .catch(() => false)
  check('dopo il ricaricamento la scrittura dei deliverable è su «Forte»', strong)
  await paola.screenshot({ path: join(work, '5-modello-del-progetto.png') })

  console.log('\n== 6. Paola chiede al modello le coppie del glossario: la richiesta va in coda')
  await paola.goto(`${stage.origin}/progetti/aurora/impostazioni/persone`)
  const queued = paola.waitForResponse((response) => response.url().endsWith('/glossary/proposals'))
  await paola.getByRole('button', { name: /le coppie/ }).click()
  check('la richiesta è accolta in coda (202)', (await queued).status() === 202)
  await paola.waitForResponse((response) => response.url().endsWith('/glossary'), {
    timeout: WITHIN_MS,
  })
  check(
    'il worker la esegue e la pagina rilegge il glossario, senza errori',
    (await paola.getByRole('alert').count()) === 0,
  )

  console.log('\n== 7. Il tema scelto da Paola la segue in un altro browser')
  await paola.getByRole('button', { name: 'Tema scuro' }).click()
  await paola.waitForResponse((response) => response.url().endsWith('/preferences'))
  await paola.context().close()
  const again = await signedIn(browser, stage.origin, 'Paola Verdi')
  await again.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, {
    timeout: WITHIN_MS,
  })
  check('in un browser senza ricordi il tema è scuro: sta sul server', true)
  await again.screenshot({ path: join(work, '6-tema-dal-server.png') })
  await again.context().close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
