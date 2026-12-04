// Stop test S1 (docs/architettura-server.md §10): the runner of today, in a Linux container and
// paid by use to a provider instead of a person's seat, answers on the synthetic project
// «Aurora» with citations the code verifies, and says the tokens it used.
// Run inside the image of deploy/prove with OCTO_LLM_API_KEY set: `bash deploy/prove/run.sh s1`.
// With OCTO_LLM_OAUTH_TOKEN instead, a person's subscription pays: the outcome says which.
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { AgentUsage } from '@octo/application'
import { checkAnswer, citedPath, citedSource, type Evidence } from '@octo/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClaudeCliRunner, createFsEvidenceReader, locateClaude } from '../src/index.ts'
import {
  credentialKindOf,
  PROVIDER_KEY_VARIABLE,
  providerOf,
  SUBSCRIPTION_TOKEN_VARIABLE,
} from './provider.ts'

const RUN_TIMEOUT_MS = 10 * 60 * 1000
const provider = providerOf(process.env)
const credential = credentialKindOf(process.env)
const NO_CREDENTIAL = `set ${PROVIDER_KEY_VARIABLE} or ${SUBSCRIPTION_TOKEN_VARIABLE}`

/** «Aurora»: a few synthetic sources of the kinds a real project has. */
const AURORA: Record<string, string> = {
  'wiki/stato.md': `# Stato del progetto Aurora

La consegna del modulo ordini è fissata al 12 dicembre 2026.
Il budget residuo è di 14.500 euro.
`,
  '_octo/posta/2026-11/2026-11-18-0912-collaudo.md': `# Collaudo del modulo ordini

Da: Carla Bianchi <carla.bianchi@cliente.example>
A: Paola Verdi <pm@example.test>
Data: 2026-11-18 09:12

Buongiorno Paola, vi chiedo di anticipare il collaudo al 9 dicembre, perché il 10 il magazzino chiude per inventario.
`,
  '_octo/riunioni/2026-11-19-avanzamento.md': `# Riunione di avanzamento del 19 novembre 2026

Partecipanti: Paola Verdi, Carla Bianchi, Luca Neri.

Luca Neri segnala che l'integrazione con il magazzino è ferma in attesa delle credenziali del cliente.
Decisione: il collaudo resta al 14 dicembre finché le credenziali non arrivano.
`,
}

let root: string
let project: string

beforeAll(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'octo-s1-')))
  project = join(root, 'Aurora')
  for (const [path, text] of Object.entries(AURORA)) {
    await mkdir(dirname(join(project, path)), { recursive: true })
    await writeFile(join(project, path), text)
  }
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('S1: the runner of today on a Linux server, paid by use', () => {
  it('is given a credential', () => {
    expect(credential, NO_CREDENTIAL).not.toBeNull()
  })

  it(
    'answers on Aurora with verified citations and says the tokens it used',
    async () => {
      if (credential === null) throw new Error(NO_CREDENTIAL)
      const command = locateClaude({
        platform: process.platform,
        env: process.env,
        home: homedir(),
        exists: existsSync,
      })
      const runner = createClaudeCliRunner({
        command,
        env: process.env,
        ...(provider === null ? {} : { provider }),
      })
      let usage: AgentUsage | null = null
      let model = ''

      const draft = await runner.ask({
        projectFolder: project,
        question:
          'Quando è fissata la consegna del modulo ordini? Chi ha chiesto di anticipare il collaudo, e che cosa è stato deciso in riunione?',
        model: 'sonnet',
        onModel: (used) => {
          model = used
        },
        onUsage: (used) => {
          usage = used
        },
      })

      // The code checks what the model proposes, as for every answer of Octo.
      const reader = createFsEvidenceReader()
      const evidence = new Map<string, Evidence>()
      for (const path of draft.citations.flatMap((citation) => citedPath(citation) ?? [])) {
        evidence.set(path, await reader.read(project, path))
      }
      const answer = checkAnswer(draft, evidence)
      const outcome = {
        credential,
        system: `${process.platform}-${process.arch}`,
        claude: (await runner.status()) as { version?: string },
        model,
        usage,
        citations: answer.citations.map((citation) => ({
          path: citedSource(citation),
          status: citation.status,
        })),
        text: answer.text,
      }
      console.log(`S1 ${JSON.stringify(outcome, null, 2)}`)

      expect(process.platform).toBe('linux')
      expect(answer.text).toMatch(/12 dicembre/)
      expect(answer.citations.length).toBeGreaterThanOrEqual(2)
      expect(answer.citations.filter((citation) => citation.status !== 'verified')).toEqual([])
      expect(answer.markersWithoutCitation).toEqual([])
      const used = usage as AgentUsage | null
      expect(used?.inputTokens ?? 0).toBeGreaterThan(0)
      expect(used?.outputTokens ?? 0).toBeGreaterThan(0)
    },
    RUN_TIMEOUT_MS,
  )
})
