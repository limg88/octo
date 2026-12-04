// Demo 116: the calculations of the server. The sandbox (gVisor's runsc) as the adapter prepares
// it, its limits with a stand-in for runsc that isolates NOTHING (it shows how a run is prepared,
// cut and thrown away), and the rule of the server: without a proven sandbox, every calculation
// is refused. No model, no database, no Docker.
// Usage: node demo/116-calcoli-sandbox/demo.ts <work folder>
import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import {
  bundleConfig,
  createOpenAiAgentRunner,
  createRefusingCalculator,
  createRunscCalculator,
  runscArguments,
} from '../../packages/infrastructure/src/index.ts'
import { ok, say, step } from '../lib/steps.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const STAND_IN = fileURLToPath(
  new URL('../../packages/infrastructure/test/sandbox/fake-runsc.ts', import.meta.url),
)
const LIMITS = { timeoutMs: 1000, memoryMb: 128, outputBytes: 200, fileBytes: 10_000 }
const codeOf = (error: unknown) => (error as { code?: string }).code

step('Il contenitore di un calcolo, come lo prepara Octo')
const bundle = bundleConfig(
  {
    runsc: '/usr/local/bin/runsc',
    rootfs: '/opt/octo/rootfs',
    python: '/usr/bin/python3',
    workRoot: '/tmp',
    user: { uid: 65534, gid: 65534 },
  },
  '/tmp/calcolo-1/work',
  LIMITS,
)
say(`radice: ${bundle.root.path}, sola lettura: ${bundle.root.readonly}`)
say(`utente: ${bundle.process.user.uid}, capacità: ${bundle.process.capabilities.bounding.length}`)
say(`runsc ${runscArguments('/stato', '/bundle', 'octo-1').join(' ')}`)
ok(bundle.root.readonly && bundle.process.user.uid !== 0, 'radice in sola lettura, utente non root')
ok(runscArguments('/s', '/b', 'x').includes('--network=none'), 'nessuna rete')

step('I limiti, con un sostituto di runsc che NON isola')
const calculator = createRunscCalculator({
  runsc: STAND_IN,
  rootfs: '/',
  python: 'python3',
  workRoot: work,
  user: { uid: 65534, gid: 65534 },
})
const run = (script: string) => calculator.run({ script, files: new Map(), limits: LIMITS })
const sum = await calculator.run({
  script: "print(sum(int(x) for x in open('ore.csv').read().split()))",
  files: new Map([['ore.csv', new TextEncoder().encode('8 4 6')]]),
  limits: LIMITS,
})
say(`somma delle ore: ${sum.said.trim()}`)
ok(sum.said.trim() === '18', 'lo script legge i file consegnati')
for (const [what, script] of [
  ['tempo', 'while True: pass'],
  ['uscita', "print('x' * 5000)"],
  ['file', "open('g.bin', 'w').write('x' * 20000)"],
] as const) {
  const { exit } = await run(script)
  say(`${what}: ${JSON.stringify(exit)}`)
}
ok((await readdir(work)).length === 0, 'ogni cartella di lavoro è buttata alla fine')

step('Il server senza sandbox provata')
const refused = await createRefusingCalculator()
  .run({ script: 'print(1)', files: new Map(), limits: LIMITS })
  .catch(codeOf)
const runner = createOpenAiAgentRunner({
  engine: async () => null,
  desk: async () => ({ tools: [], register: [] }),
  rules: async () => '',
})
const compute = await runner
  .compute({ projectFolder: '/', question: 'Somma?', workFolder: '/' })
  .catch(codeOf)
say(`calcolatore: ${refused}; «Con calcoli»: ${compute}`)
ok(refused === 'fence_unavailable' && compute === 'fence_unavailable', 'ogni calcolo è rifiutato')
console.log('\nDemo 116 riuscita.')
