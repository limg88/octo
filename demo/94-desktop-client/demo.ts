// Demo 94: a project of a computer shared on the server. The computer reads a meeting Verbale
// exported, as the desktop app does; the project is shared under its project code; what is of
// the project goes to the server and the meeting is read from a phone, cited in an answer. A mail
// found by a word alone is proposed and stays on the computer until the PM lets it go.
// Fake sign-in, fake Claude, database of its own, synthetic project «Aurora».
// Usage: node demo/94-desktop-client/demo.ts <work folder>
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import {
  createMeetings,
  createReadings,
  createSharing,
} from '../../packages/application/src/index.ts'
import { NO_SOURCES, type Project } from '../../packages/domain/src/index.ts'
import {
  createFsMeetingExports,
  createFsMemoryWriter,
  createFsProjectFiles,
  createFsSharedReadings,
  createFsSourceSettings,
  createHttpSharingServer,
  createJsonSharedLinks,
  createJsonSourceStates,
  sha256Of,
} from '../../packages/infrastructure/src/index.ts'
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'
import {
  publishDestination,
  writeExport,
} from '../../packages/infrastructure/test/support/verbale-export.ts'
import { createPgAcquisitions } from '../../packages/persistence/src/index.ts'
import { createTestDatabase } from '../../packages/persistence/test/support/test-database.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-demo', scope: 'api://octo-api-demo/octo.access' }
const PAOLA = { id: 'demo-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const root = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const WITHIN_MS = 20_000
const PHONE = { width: 390, height: 844 }
const MAIL = '_octo/posta'
const FROM_CLIENT = `${MAIL}/2026-11/2026-11-18_0912_collaudo_aaaa1111.md`
const PERSONAL = `${MAIL}/2026-11/2026-11-18_2010_cena-aurora_bbbb2222.md`
const SAID = 'Il collaudo resta il 17 dicembre, se l’ambiente di prova arriva entro venerdì.'

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as { port: number }
  await new Promise((resolve) => probe.close(resolve))
  return port
}
const mail = (subject: string, from: string, text: string): string =>
  [
    '---',
    `oggetto: ${JSON.stringify(subject)}`,
    `da: ${JSON.stringify(from)}`,
    'a: "Paola Verdi <pm@example.test>"',
    'cc: ""',
    'data: "2026-11-18T09:12:00.000Z"',
    'cartella: "Posta in arrivo"',
    '---',
    '',
    text,
    '',
  ].join('\n')

// --- The computer of the PM: a folder of its own, what stands for Verbale, the app's state.
const computer = join(work, 'computer')
const local = join(computer, 'Aurora')
const verbale = join(computer, 'Verbale')
const verbaleData = join(computer, 'VerbaleDati')
const appState = join(computer, 'stato')
const project: Project = {
  id: 'p-aurora',
  name: 'Aurora',
  folder: local,
  addedAt: '2026-11-01T00:00:00Z',
}
const files: Record<string, string> = {
  'wiki/stato.md':
    '# Stato del progetto Aurora\n\nLa consegna del modulo ordini è fissata al 12 dicembre 2026.\n',
  [FROM_CLIENT]: mail(
    'Collaudo del modulo ordini',
    'Carla Bianchi <carla.bianchi@cliente.example>',
    'Vi chiedo di anticipare il collaudo al 9 dicembre.',
  ),
  [PERSONAL]: mail(
    'Cena sabato all’Aurora',
    'Marta <marta@personale.example>',
    'Sabato sera ci vediamo al ristorante Aurora?',
  ),
  '_octo/.cronologia/2026-11.jsonl': '{"question":"una domanda fatta da questo computer"}\n',
}
for (const [path, text] of Object.entries(files)) {
  await mkdir(dirname(join(local, path)), { recursive: true })
  await writeFile(join(local, path), text)
}
const settings = createFsSourceSettings()
await settings.save(local, {
  ...NO_SOURCES,
  // The domain of the client is a channel of the project; «Aurora» is only a word.
  mail: {
    keywords: ['Aurora', '@cliente.example'],
    folders: [],
    excludeSenders: [],
    since: '2026-01-01',
    keepQuoted: false,
    targetFolder: MAIL,
  },
  meetings: { root: verbale, since: null },
})
await publishDestination(verbaleData, verbale)
await writeExport(verbale, {
  id: 'A1A1A1A1-0000-4000-8000-000000000001',
  title: 'Aurora: punto settimanale',
  started: '2026-11-19T10:00:00Z',
  duration: 45 * 60,
  revision: 1,
  speakers: { '1': 'Carla Bianchi', '2': 'Paola Verdi' },
  passages: [SAID, 'Luca conferma l’ambiente di prova entro giovedì.'],
})

// --- The server and its worker.
const port = await freePort()
const origin = `http://localhost:${port}`
const dataFolder = join(work, 'server')
const entra = await startFakeEntra({
  tenantId: TENANT,
  clientId: 'octo-web-demo',
  person: PAOLA,
  api: API,
  webRedirects: [`${origin}/`],
})
const database = await createTestDatabase()
const common = {
  PATH: process.env.PATH,
  OCTO_DATABASE_URL: database.url,
  OCTO_DATA_FOLDER: dataFolder,
}
const started = (file: string, env: Record<string, string | undefined>): ChildProcess =>
  spawn(process.execPath, [root(file)], { env, stdio: ['ignore', 'ignore', 'inherit'] })
const server = started('apps/server/src/main.ts', {
  ...common,
  OCTO_ENTRA_AUTHORITY: entra.authority,
  OCTO_ENTRA_TENANT_ID: TENANT,
  OCTO_API_AUDIENCE: API.audience,
  OCTO_WEB_CLIENT_ID: 'octo-web-demo',
  OCTO_WEB_API_SCOPE: API.scope,
  OCTO_WEB_FOLDER: root('apps/web/dist'),
  OCTO_HOST: '127.0.0.1',
  OCTO_PORT: String(port),
  OCTO_ALLOW_LOOPBACK_AUTHORITY: 'true',
})
const worker = started('apps/server/src/worker.ts', {
  ...common,
  // Not a credential: the fake Claude calls no provider.
  OCTO_LLM_API_KEY: 'demo-nessun-provider',
  OCTO_CLAUDE_PATH: root('demo/lib/fake-claude'),
})

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}

const browser = await chromium.launch()
try {
  const deadline = Date.now() + WITHIN_MS
  for (;;) {
    const up = await fetch(`${origin}/health`).then(
      (response) => response.ok,
      () => false,
    )
    if (up) break
    if (Date.now() > deadline) throw new Error('the server did not start in time')
    await new Promise((resolve) => setTimeout(resolve, 200))
  }

  console.log('== 1. Il computer legge la riunione che Verbale ha esportato')
  const clock = { now: () => new Date() }
  const projectFiles = createFsProjectFiles()
  const meetings = createMeetings({
    settings,
    readings: createReadings({
      shared: createFsSharedReadings(),
      states: createJsonSourceStates(appState),
      clock,
      me: () => ({ name: PAOLA.name, computer: 'Mac di Paola' }),
    }),
    exports: createFsMeetingExports({ home: computer, verbaleFolder: verbaleData }),
    projects: async () => [project],
    files: projectFiles,
    writer: createFsMemoryWriter(),
    clock,
  })
  const read = await meetings.sync(project)
  const transcript =
    (await projectFiles.under(local, '_octo/riunioni')).find((path) =>
      path.endsWith('transcript.md'),
    ) ?? ''
  check(
    'la riunione è nella cartella del progetto, sul computer',
    read.error === null && transcript !== '',
    transcript || String(read.error),
  )

  console.log('\n== 2. Paola condivide il progetto sotto la sua commessa')
  const sharing = createSharing({
    links: createJsonSharedLinks(appState),
    server: createHttpSharingServer({
      origin: async () => origin,
      token: async () => entra.accessTokenOf(PAOLA.email),
    }),
    settings,
    files: projectFiles,
    hash: sha256Of,
  })
  const shared = await sharing.share(project, ['PRJ000101'])
  const sharedId = shared.sharedId ?? ''
  const onServer = async (): Promise<string[]> =>
    (await createPgAcquisitions(database.db).register(sharedId)).map((evidence) => evidence.path)
  const there = await onServer()
  check(
    'il progetto condiviso esiste, e Paola ne è la prima titolare',
    sharedId !== '',
    `${sharedId}, ${shared.published.files} file pubblicati`,
  )
  check(
    'sul server ci sono lo stato, la riunione e la mail del cliente',
    ['wiki/stato.md', transcript, FROM_CLIENT].every((path) => there.includes(path)),
  )
  check(
    'non la mail personale, né la cronologia di questo computer',
    !there.includes(PERSONAL) && !there.some((path) => path.includes('.cronologia')),
  )
  for (const one of shared.proposed) {
    console.log(`   proposta, non salita: «${one.subject}» da ${one.from}`)
  }
  check(
    'la mail trovata solo per la parola «Aurora» è proposta a Paola',
    shared.proposed.length === 1 && shared.proposed[0]?.path === PERSONAL,
  )

  console.log(`\n== 3. Dal telefono, ${PHONE.width}×${PHONE.height}: la riunione si legge`)
  const context = await browser.newContext({ viewport: PHONE, locale: 'it-IT' })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(`   [pagina] ${error.message}`))
  await page.goto(origin)
  await page.getByRole('button', { name: 'Entra con l’utente aziendale' }).click()
  await page.getByRole('heading', { name: 'Aurora' }).waitFor()
  await page.getByRole('tab', { name: 'Chiedi' }).click()
  await page
    .getByRole('textbox', { name: 'Chiedi qualcosa su questo progetto…' })
    .fill('#riunione Che cosa si è deciso sul collaudo?')
  await page.getByRole('button', { name: 'Chiedi', exact: true }).click()
  const panel = page.getByRole('complementary', { name: 'Fonte citata' })
  await panel.getByText('Frase riscontrata nel file').waitFor()
  check(
    'la risposta cita la riunione, e la citazione è verificata',
    (await panel.getByText(/riunioni/).count()) > 0,
  )
  await panel.getByRole('button', { name: 'Apri la fonte' }).click()
  const reader = page.getByRole('dialog', { name: transcript })
  await reader.locator('.source-quoted').waitFor()
  const quoted = (await reader.locator('.source-quoted').textContent()) ?? ''
  check(
    'il passaggio della riunione si apre dal telefono',
    quoted.includes('collaudo resta il 17 dicembre'),
  )
  await page.screenshot({ path: join(work, 'riunione-telefono.png') })
  await context.close()

  console.log('\n== 4. La mail personale non sale, finché Paola non lo dice')
  const asPaola = (path: string): Promise<{ text: string | null }> =>
    fetch(`${origin}/api/projects/${sharedId}/sources?path=${encodeURIComponent(path)}`, {
      headers: { authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}` },
    }).then((response) => response.json() as Promise<{ text: string | null }>)
  check('dal server la mail personale non si legge', (await asPaola(PERSONAL)).text === null)
  const again = await sharing.publish(project)
  check(
    'una nuova lettura non la pubblica',
    again?.files === 0 && !(await onServer()).includes(PERSONAL),
  )
  const after = await sharing.shareMail(project, PERSONAL)
  check(
    'quando Paola sceglie «Condividi», quella mail sale, e solo quella',
    after.proposed.length === 0 &&
      ((await asPaola(PERSONAL)).text ?? '').includes('ristorante Aurora'),
  )
} finally {
  await browser.close()
  for (const child of [worker, server]) {
    child.kill('SIGTERM')
    await new Promise((resolve) => child.once('exit', resolve))
  }
  await database.drop()
  await entra.close()
}

console.log(
  failed === 0 ? '\nDemo 94: tutto come atteso.' : `\nDemo 94: ${failed} esiti non attesi.`,
)
process.exit(failed === 0 ? 0 : 1)
