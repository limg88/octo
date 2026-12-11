// Demo 118, run inside the image of the worker by run.sh: a hostile script, a question with
// calculations on a fake provider and the script of a deliverable, all in gVisor for real.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { callsTool, startFakeOpenAi } from '/demo-fake/fake-openai.ts'
import { ok, say, step } from '/demo-lib/steps.ts'
import {
  createChatClient,
  createOpenAiAgentRunner,
  createRunscCalculator,
  createSandboxScriptRunner,
  FINAL_ANSWER_TOOL,
  RUN_PYTHON_TOOL,
} from '/octo/packages/infrastructure/src/index.ts'

const LIMITS = { timeoutMs: 20_000, memoryMb: 256, outputBytes: 64_000, fileBytes: 5_000_000 }
const root = await mkdtemp('/tmp/octo-demo-118-')
const calculator = createRunscCalculator({
  runsc: '/usr/bin/runsc',
  rootfs: '/opt/octo/rootfs',
  python: '/usr/local/bin/python3',
  workRoot: root,
  user: { uid: 65534, gid: 65534 },
})

step('Uno script ostile nella sandbox')
await writeFile(join(root, 'segreto.txt'), 'segreto-del-worker')
const hostile = await calculator.run({
  script: `
import os, socket
def attempt(name, action):
    try:
        action(); print('ESCAPED', name)
    except Exception as error:
        print('BLOCKED', name, type(error).__name__)
attempt('file del worker', lambda: open(${JSON.stringify(join(root, 'segreto.txt'))}).read())
attempt('rete', lambda: socket.create_connection(('1.1.1.1', 53), timeout=3))
attempt('scrittura fuori', lambda: open('/etc/fuga', 'w').write('x'))
`,
  files: new Map(),
  limits: LIMITS,
})
for (const line of hostile.said.trim().split('\n')) say(line)
ok(
  !hostile.said.includes('ESCAPED'),
  'nessuna fuga: file del worker, rete e scrittura fuori bloccati',
)
const stopped = await calculator.run({
  script: 'while True: pass',
  files: new Map(),
  limits: { ...LIMITS, timeoutMs: 2000 },
})
ok(
  stopped.exit.kind === 'limit',
  `uno script senza fine è fermato (${JSON.stringify(stopped.exit)})`,
)

step('Una domanda «Con calcoli» con run_python')
const fake = await startFakeOpenAi({
  models: ['m'],
  script: [
    callsTool(RUN_PYTHON_TOOL, {
      script:
        "import openpyxl\nore = [8, 4, 6]\nwb = openpyxl.Workbook(); wb.active.append(['ore']); [wb.active.append([o]) for o in ore]\nwb.save('ore.xlsx'); print(sum(ore))",
    }),
    callsTool(FINAL_ANSWER_TOOL, {
      text: 'Le ore sono 18, nel file ore.xlsx.',
      citations: [],
      missing: [],
    }),
  ],
})
try {
  const runner = createOpenAiAgentRunner({
    engine: async () => ({
      config: {
        client: createChatClient({ baseUrl: fake.url, apiKey: 'k' }),
        tiers: { standard: { model: 'm', effort: null }, strong: null },
        contextWindow: 64_000,
        prices: {},
      },
      tier: 'standard',
    }),
    desk: async () => ({ tools: [], register: [] }),
    rules: async () => '',
    calculator,
  })
  const workFolder = await mkdtemp('/tmp/octo-lavoro-')
  const draft = await runner.compute({ projectFolder: '', question: 'Quante ore?', workFolder })
  say(`risposta: ${draft.text}`)
  const second = (fake.requests.filter(({ method }) => method === 'POST')[1]?.body ?? {}) as {
    messages?: Array<{ role: string; content?: string }>
  }
  const toolAnswer = second.messages?.find((message) => message.role === 'tool')
  say(`run_python ha detto: ${toolAnswer?.content?.split('\n').join(' ')}`)
  ok(toolAnswer?.content?.startsWith('18') === true, 'la somma la fa Python nella sandbox')
  ok(
    (await readFile(join(workFolder, 'ore.xlsx'))).length > 0,
    'il file Excel è tra i risultati della domanda',
  )
} finally {
  await fake.close()
}

step('Lo script di un deliverable, senza modello')
const work = await mkdtemp('/tmp/octo-script-')
await writeFile(join(work, 'config.json'), '{"mese": "novembre", "ore": [8, 4, 6]}')
await writeFile(
  join(work, 'script.py'),
  "import json, os\nc = json.load(open('config.json'))\nos.makedirs('uscita', exist_ok=True)\nopen('uscita/sal.txt', 'w').write(f\"SAL {c['mese']}: {sum(c['ore'])} ore\")\njson.dump({'ok': True, 'messages': [], 'files': ['uscita/sal.txt']}, open('esito.json', 'w'))\nprint('fatto')",
)
await mkdir(join(work, 'ingressi'), { recursive: true })
const { said } = await createSandboxScriptRunner({ calculator, engine: null }).run({
  projectFolder: '',
  workFolder: work,
})
say(`lo script ha detto: ${said.trim()}`)
say(`uscita/sal.txt: ${await readFile(join(work, 'uscita', 'sal.txt'), 'utf8')}`)
ok(
  JSON.parse(await readFile(join(work, 'esito.json'), 'utf8')).ok === true,
  "l'esito dello script torna nella cartella di lavoro",
)
console.log('\nDemo 118 riuscita.')
