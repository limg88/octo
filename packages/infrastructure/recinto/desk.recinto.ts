// Stop test of the desk (docs/architettura-server.md §19, A13.9): a run of the real Claude Code,
// restricted and with no connector of the computer, reaches the desk of the worker given with
// `--mcp-config`, calls its tool and answers with what only the tool knows.
// In the Linux container: `bash deploy/prove/run.sh sportello`.
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seatEnvironment } from '../src/claude/structured-run.ts'
import {
  createClaudeCliRunner,
  type DeskServer,
  locateClaude,
  startDeskServer,
} from '../src/index.ts'
import { providerOf } from './provider.ts'

const RUN_TIMEOUT_MS = 5 * 60 * 1000
const TOOL = 'word_of_the_run'
/** Made for this run: no file and no memory of the model holds it. */
const WORD = `OCTO-${randomBytes(4).toString('hex').toUpperCase()}`

let root: string
let desk: DeskServer
const calls: Record<string, unknown>[] = []

beforeAll(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'octo-sportello-')))
  await mkdir(join(root, 'wiki'), { recursive: true })
  await writeFile(
    join(root, 'wiki', 'stato.md'),
    '# Aurora\n\nLa consegna è il 12 dicembre 2026.\n',
  )
  desk = await startDeskServer()
})

afterAll(async () => {
  await desk.close()
  await rm(root, { recursive: true, force: true })
})

describe('a restricted run that is given the desk of the worker', () => {
  it(
    'calls the tool of the desk and answers with what only the tool knows',
    async () => {
      const env = seatEnvironment(process.env)
      const provider = providerOf(process.env)
      const runner = createClaudeCliRunner({
        command: locateClaude({
          platform: process.platform,
          env,
          home: homedir(),
          exists: existsSync,
        }),
        env,
        ...(provider === null ? {} : { provider }),
        askTimeoutMs: RUN_TIMEOUT_MS,
      })
      const opened = desk.open([
        {
          name: TOOL,
          description: 'Gives the word of this run. Synthetic data, for a test of the tools.',
          input: { type: 'object', properties: {} },
          call: async (input) => {
            calls.push(input)
            return `La parola di questa corsa è ${WORD}.`
          },
        },
      ])

      try {
        const draft = await runner.ask({
          projectFolder: root,
          model: 'sonnet',
          desk: opened.access,
          question: `Questa è una prova degli strumenti, su dati sintetici. Chiama lo strumento ${TOOL} e riporta nella risposta, parola per parola, che cosa restituisce. Se lo strumento non c'è o viene rifiutato, scrivi NON DISPONIBILE e il motivo.`,
        })
        console.log(`SPORTELLO ${JSON.stringify({ calls: calls.length, text: draft.text })}`)

        expect(calls.length).toBeGreaterThanOrEqual(1)
        expect(draft.text).toContain(WORD)
      } finally {
        opened.close()
      }
    },
    RUN_TIMEOUT_MS,
  )
})
