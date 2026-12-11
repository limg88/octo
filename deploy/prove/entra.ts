// The real sign-in of the organization against the checks of the server of Octo (verifications
// A1.2, A2.1 and A2.3 of docs/verifiche-da-fare.md). Signs in in the system's browser, says what
// the access token carries (never the token), runs the very check of the server on it, then
// starts a server on a database and a folder of its own, with the synthetic project «Aurora»
// given to who signed in, and calls it. Needs `pnpm db:setup`; reads and writes nothing real.
// Usage: OCTO_ENTRA_TENANT_ID=… OCTO_WEB_CLIENT_ID=… OCTO_API_AUDIENCE=… \
//        OCTO_WEB_API_SCOPE=api://…/octo.access node deploy/prove/entra.ts
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createAccessTokenVerifier,
  createOidcIdentityProvider,
} from '../../packages/infrastructure/src/index.ts'
import {
  createTestDatabase,
  seedProject,
} from '../../packages/persistence/test/support/test-database.ts'

const asked = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new Error(`set ${name}: see the usage at the top of this file`)
  return value
}
const TENANT = asked('OCTO_ENTRA_TENANT_ID')
const CLIENT = asked('OCTO_WEB_CLIENT_ID')
const AUDIENCE = asked('OCTO_API_AUDIENCE')
const API_SCOPE = asked('OCTO_WEB_API_SCOPE')
const SCOPE_NAME = process.env.OCTO_API_SCOPE ?? 'octo.access'
const AUTHORITY = `https://login.microsoftonline.com/${TENANT}/v2.0`
const SERVER = fileURLToPath(new URL('../../apps/server/src/main.ts', import.meta.url))
const STARTS_WITHIN_MS = 20_000

let failed = 0
const check = (what: string, right: boolean, found = ''): void => {
  if (!right) failed += 1
  console.log(`   ${right ? 'OK        ' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
}

console.log('== 1. Accesso nel browser: scegli il tuo utente aziendale')
const provider = createOidcIdentityProvider({
  config: async () => ({
    authority: AUTHORITY,
    clientId: CLIENT,
    tenantId: TENANT,
    apiScope: API_SCOPE,
  }),
  openBrowser: async (url: string) => {
    spawn('open', [url], { stdio: 'ignore', detached: true }).unref()
  },
})
const signedIn = await provider.signIn(new AbortController().signal)
check('accesso riuscito', true, signedIn.identity.name)
const token: string | null = signedIn.accessToken ?? null
check('il token per l’API di Octo è arrivato', token !== null)
if (token === null) process.exit(1)

console.log('\n== 2. Che cosa dice il token di accesso')
const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString())
check('versione 2', claims.ver === '2.0', `ver=${claims.ver}`)
check('emesso dal tenant atteso', claims.iss === AUTHORITY, `iss=${claims.iss}`)
check('destinato all’API di Octo', claims.aud === AUDIENCE, `aud=${claims.aud}`)
check(
  'porta lo scope',
  String(claims.scp ?? '')
    .split(' ')
    .includes(SCOPE_NAME),
  `scp=${claims.scp}`,
)
check('claim acct presente, membro (0)', claims.acct === 0, `acct=${claims.acct}`)
check('dice chi è', Boolean(claims.oid) && claims.tid === TENANT)
console.log(
  `   nome: ${claims.name ?? '—'}; preferred_username: ${claims.preferred_username ? 'sì' : 'no'}; email: ${claims.email ? 'sì' : 'no'}; upn: ${claims.upn ? 'sì' : 'no'}; ruoli: ${JSON.stringify(claims.roles ?? [])}`,
)

console.log('\n== 3. Il controllo del server sullo stesso token')
const verify = createAccessTokenVerifier({
  config: { authority: AUTHORITY, tenantId: TENANT, audience: AUDIENCE, scope: SCOPE_NAME },
})
let email = ''
try {
  const caller = await verify(token)
  email = caller.identity.email
  check('il server accetta il token', true, caller.identity.name)
  check('il token dà un indirizzo di posta', email !== '')
} catch (error) {
  const told = error as { code?: string; message?: string }
  check('il server accetta il token', false, `${told.code ?? ''} ${told.message ?? ''}`.trim())
}

if (email !== '') {
  console.log('\n== 4. Un server vero, con il progetto sintetico «Aurora» assegnato a te')
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as { port: number }
  await new Promise((resolve) => probe.close(resolve))
  const origin = `http://127.0.0.1:${port}`
  const dataFolder = await mkdtemp(join(tmpdir(), 'octo-prova-entra-'))
  await mkdir(join(dataFolder, 'projects', 'aurora'), { recursive: true })
  const database = await createTestDatabase()
  await seedProject(database.db, {
    id: 'aurora',
    name: 'Aurora',
    codes: ['PRJ000101'],
    owners: [email],
  })
  const server = spawn(process.execPath, [SERVER], {
    env: {
      PATH: process.env.PATH,
      OCTO_DATABASE_URL: database.url,
      OCTO_ENTRA_AUTHORITY: AUTHORITY,
      OCTO_ENTRA_TENANT_ID: TENANT,
      OCTO_API_AUDIENCE: AUDIENCE,
      OCTO_API_SCOPE: SCOPE_NAME,
      OCTO_DATA_FOLDER: dataFolder,
      OCTO_HOST: '127.0.0.1',
      OCTO_PORT: String(port),
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  try {
    const deadline = Date.now() + STARTS_WITHIN_MS
    let up = false
    while (!up && Date.now() < deadline && server.exitCode === null) {
      up = await fetch(`${origin}/health`).then(
        (response) => response.ok,
        () => false,
      )
      if (!up) await new Promise((resolve) => setTimeout(resolve, 200))
    }
    check('il server parte con la configurazione vera', up)
    const call = (path: string, bearer?: string) =>
      fetch(`${origin}${path}`, bearer ? { headers: { authorization: `Bearer ${bearer}` } } : {})
    const none = await call('/api/session')
    check('senza token il server rifiuta', none.status === 401, `stato ${none.status}`)
    const session = await call('/api/session', token)
    const who = session.ok ? ((await session.json()) as { identity?: { name?: string } }) : null
    check('con il token dice chi sei', session.ok, who?.identity?.name ?? `stato ${session.status}`)
    const projects = await call('/api/projects', token)
    const body = projects.ok ? await projects.text() : ''
    check(
      'ti mostra «Aurora»',
      body.includes('Aurora'),
      body.slice(0, 160) || `stato ${projects.status}`,
    )
    const today = await call('/api/projects/aurora/today', token)
    check(
      'ti apre «Oggi» di Aurora',
      today.ok,
      today.ok ? '' : `stato ${today.status} ${(await today.text()).slice(0, 120)}`,
    )
  } finally {
    server.kill()
    await new Promise((resolve) => server.once('exit', resolve))
    await database.drop()
    await rm(dataFolder, { recursive: true, force: true })
  }
}

console.log(failed === 0 ? '\nTutto come atteso.' : `\n${failed} controlli non attesi.`)
process.exit(failed === 0 ? 0 : 1)
