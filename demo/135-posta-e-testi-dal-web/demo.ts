// Demo 135: increment 5 on the stage of the trials. Paola sets the rules of the mail of Aurora and
// sends mails as a mail program saves them: those the rules want are taken, the others are left
// out; then a Word document and the transcript of a meeting. What a page sends only adds.
// Usage: node demo/135-posta-e-testi-dal-web/demo.ts <work folder>
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { checking, enterAs, startStage } from '../lib/scene.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const WITHIN_MS = 30_000
const DESK = { width: 1440, height: 900 }
const TODAY = new Date().toISOString().slice(0, 10)
const { check, close } = checking()

const eml = (subject: string, from: string): string =>
  [
    `Message-ID: <${subject.replace(/\W/g, '')}@cliente.example>`,
    `From: ${from}`,
    'To: Paola Verdi <pm@example.test>',
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString()}`,
    '',
    'Ci servono le date del collaudo di Aurora entro venerdì.',
    '',
  ].join('\r\n')

/** A Word file as small as Word reads: the text of one paragraph. */
async function docx(folder: string, name: string, paragraph: string): Promise<string> {
  const parts = join(folder, 'docx')
  await mkdir(join(parts, 'word'), { recursive: true })
  await writeFile(
    join(parts, 'word', 'document.xml'),
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${paragraph}</w:t></w:r></w:p></w:body></w:document>`,
  )
  const file = join(folder, name)
  execFileSync('zip', ['-qr', file, 'word'], { cwd: parts })
  return file
}

const files = join(work, 'file')
await mkdir(files, { recursive: true })
const wanted = join(files, 'collaudo.eml')
const unwanted = join(files, 'pubblicita.eml')
await writeFile(wanted, eml('Date del collaudo di Aurora', 'Marco Neri <marco@cliente.example>'))
await writeFile(unwanted, eml('Offerta speciale', 'Promo <promo@example.test>'))
const word = await docx(files, 'Piano di collaudo.docx', 'Il collaudo di Aurora si fa a gennaio.')
const transcript = join(files, 'trascrizione.txt')
await writeFile(transcript, 'Marco: le date le mandiamo venerdì.\nPaola: bene, le aspetto.')

const stage = await startStage()
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ viewport: DESK, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(stage.origin)
  await enterAs(page, 'Paola Verdi')
  await page.goto(`${stage.origin}/progetti/aurora/impostazioni`)

  console.log('== 1. Le regole della posta di Aurora: fuori i mittenti promozionali')
  const mail = page.getByRole('region', { name: 'Posta' })
  await mail.getByLabel('Mittenti da lasciare fuori').fill('promo@example.test')
  await mail.getByRole('button', { name: 'Salva le regole' }).click()
  await mail.getByText('Salvate').waitFor({ timeout: WITHIN_MS })
  check('regole salvate', true)

  console.log('\n== 2. Due mail salvate come .eml: una entra, l’altra no')
  await mail.getByLabel('Mail da caricare (.eml)').setInputFiles([wanted, unwanted])
  await mail.getByText('pubblicita.eml: lasciata fuori').waitFor({ timeout: WITHIN_MS })
  check(
    'collaudo.eml è presa',
    (await mail.getByText('collaudo.eml: presa, «Date del collaudo di Aurora».').count()) === 1,
  )
  check('pubblicita.eml è lasciata fuori dalle regole', true)
  await page.screenshot({ path: join(work, '1-posta.png') })

  console.log('\n== 3. La stessa mail di nuovo: da una pagina si aggiunge soltanto')
  await mail.getByLabel('Mail da caricare (.eml)').setInputFiles([wanted])
  await mail
    .getByText(/collaudo\.eml: Il progetto ha già questo testo/)
    .waitFor({ timeout: WITHIN_MS })
  check('rifiutata: il progetto la ha già', true)

  console.log('\n== 4. Un documento Word e la trascrizione di una riunione')
  const texts = page.getByRole('region', { name: 'Documenti e riunioni caricati' })
  await texts.getByLabel(/Documenti da caricare/).setInputFiles([word])
  await texts
    .getByText('Piano di collaudo.docx: preso, con il suo testo.')
    .waitFor({ timeout: WITHIN_MS })
  check('il documento è preso, con il suo testo', true)
  await texts.getByLabel('Titolo della riunione').fill('Date del collaudo')
  await texts.getByLabel('Giorno').fill(TODAY)
  await texts.getByLabel('File di testo (.md, .txt, .vtt)').setInputFiles([transcript])
  await texts.getByRole('button', { name: 'Carica la riunione' }).click()
  await texts
    .getByText('«Date del collaudo» è fra le riunioni del progetto.')
    .waitFor({ timeout: WITHIN_MS })
  check('la riunione è fra quelle del progetto', true)
  await page.screenshot({ path: join(work, '2-documenti-e-riunioni.png') })

  console.log('\n== 5. In «Oggi» la mail presa aspetta una risposta')
  await page.goto(`${stage.origin}/progetti/aurora/oggi`)
  const today = page.getByText('Date del collaudo di Aurora').first()
  const seen = await today
    .waitFor({ timeout: WITHIN_MS })
    .then(() => true)
    .catch(() => false)
  check('la mail caricata è nella pagina del giorno', seen)
  check('la mail lasciata fuori non c’è', (await page.getByText('Offerta speciale').count()) === 0)
  await page.screenshot({ path: join(work, '3-oggi.png') })
  await context.close()
} finally {
  await browser.close()
  await stage.stop()
}

close()
