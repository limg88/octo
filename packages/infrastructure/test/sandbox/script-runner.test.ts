import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CalculationExit, Calculator } from '@octo/application'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createChatClient } from '../../src/openai/chat-client.ts'
import { FINAL_ANSWER_TOOL } from '../../src/openai/tool-loop.ts'
import { createSandboxScriptRunner } from '../../src/sandbox/script-runner.ts'
import { callsTool, startFakeOpenAi } from '../openai/fake-openai.ts'

const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes)

describe('the scripts of the deliverables in the sandbox of the server', () => {
  let work: string
  const runs: Array<{ script: string; files: string[] }> = []
  let exit: CalculationExit = { kind: 'done', code: 0 }
  const calculator: Calculator = {
    async run({ script, files }) {
      runs.push({ script, files: [...files.keys()].sort() })
      const left = new Map(files)
      left.set(
        'esito.json',
        new TextEncoder().encode(`{"ok":true,"config":${text(files.get('config.json'))}}`),
      )
      left.set('uscita/sal.xlsx', new Uint8Array([1, 2, 3]))
      return { said: 'fatto\n', files: left, exit }
    },
  }

  beforeEach(async () => {
    runs.length = 0
    exit = { kind: 'done', code: 0 }
    work = await mkdtemp(join(tmpdir(), 'octo-script-'))
    await writeFile(join(work, 'script.py'), 'print("fatto")')
    await writeFile(join(work, 'config.json'), '{"mese":11}')
    await mkdir(join(work, 'ingressi'))
    await writeFile(join(work, 'ingressi', 'ore.xlsx'), new Uint8Array([9]))
  })
  afterEach(() => rm(work, { recursive: true, force: true }))

  it('runs a script as it is, with no model, and lays back what it wrote', async () => {
    const runner = createSandboxScriptRunner({ calculator, engine: null })
    expect(await runner.run({ projectFolder: '', workFolder: work })).toEqual({ said: 'fatto\n' })
    expect(runs).toEqual([
      { script: 'print("fatto")', files: ['config.json', 'ingressi/ore.xlsx', 'script.py'] },
    ])
    expect(await readFile(join(work, 'esito.json'), 'utf8')).toBe(
      '{"ok":true,"config":{"mese":11}}',
    )
    expect([...(await readFile(join(work, 'uscita', 'sal.xlsx')))]).toEqual([1, 2, 3])
  })

  it('says when a script was stopped, refuses a folder with no script and a correction with no engine', async () => {
    const runner = createSandboxScriptRunner({ calculator, engine: null })
    exit = { kind: 'limit', limit: 'time' }
    expect((await runner.run({ projectFolder: '', workFolder: work })).said).toContain(
      '[stopped: time]',
    )
    await rm(join(work, 'script.py'))
    await expect(runner.run({ projectFolder: '', workFolder: work })).rejects.toMatchObject({
      code: 'scripted_invalid',
    })
    await expect(
      runner.correct({ projectFolder: '', workFolder: work, words: 'Dicembre' }),
    ).rejects.toMatchObject({ code: 'engine_not_configured' })
  })

  it('corrects in words: the model gives back the texts, the code runs them once', async () => {
    const fake = await startFakeOpenAi({
      models: ['m'],
      script: [
        callsTool(FINAL_ANSWER_TOOL, {
          files: [{ name: 'config.json', text: '{"mese":12}' }],
          summary: 'Ho portato il mese a dicembre.',
        }),
      ],
    })
    try {
      const runner = createSandboxScriptRunner({
        calculator,
        engine: {
          engine: async () => ({
            config: {
              client: createChatClient({ baseUrl: fake.url, apiKey: 'k' }),
              tiers: { standard: { model: 'm', effort: null }, strong: null },
              contextWindow: 64_000,
              prices: {},
            },
            tier: 'standard',
          }),
          desk: () => ({ tools: [], register: [] }),
          rules: async () => '',
        },
      })
      const { summary } = await runner.correct({
        projectFolder: '',
        workFolder: work,
        words: 'Fallo per dicembre',
      })
      expect(summary).toBe('Ho portato il mese a dicembre.\n\nfatto')
      expect(await readFile(join(work, 'config.json'), 'utf8')).toBe('{"mese":12}')
      expect(runs).toHaveLength(1)
      const [sent] = fake.requests.filter(({ method }) => method === 'POST')
      const body = (sent?.body ?? {}) as { messages?: Array<{ content?: string }> }
      expect(body.messages?.[1]?.content).toContain('{\\"mese\\":11}')
    } finally {
      await fake.close()
    }
  })
})
