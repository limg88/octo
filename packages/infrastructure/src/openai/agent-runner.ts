import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  AgentRunner,
  AskRequest,
  CalculationLimits,
  Calculator,
  DeskTool,
} from '@octo/application'
import { DomainError, type ModelTier, type ReadPassage } from '@octo/domain'
import {
  askToolsInput,
  askToolsSystemPrompt,
  COMPUTE_TOOLS_PROMPT,
  documentAnswerSchema,
} from './prompts/ask.ts'
import { type EngineConfig, runTools } from './tool-loop.ts'

/** What tells a status apart: the server engine is not a program with a version. */
const ENGINE_VERSION = 'openai-compatible'

export type OpenAiRunnerDeps = {
  /** The engine as it is set now, with the tier that answers questions; null: not set. */
  /** The engine for the answers, on the tier the project of the question chose, if it has one. */
  engine: (projectId?: string) => Promise<{ config: EngineConfig; tier: ModelTier } | null>
  /** The tools of the desk for one question, with the register they write what they gave in. */
  desk: (request: AskRequest) => Promise<{ tools: DeskTool[]; register: ReadPassage[] }>
  /** The rules of the project of the request, as its row keeps them; '' when there are none. */
  rules: (request: AskRequest) => Promise<string>
  /** The sandbox the calculations run in; absent: a question with calculations is refused. */
  calculator?: Calculator | undefined
}

/** The tool a question with calculations runs Python with, in the sandbox. */
export const RUN_PYTHON_TOOL = 'run_python'
/** What one calculation of a question may take. */
export const QUESTION_CALCULATION_LIMITS: CalculationLimits = {
  timeoutMs: 60_000,
  memoryMb: 512,
  outputBytes: 32_000,
  fileBytes: 20_000_000,
}

/**
 * Runs the scripts of one question in the sandbox: what an earlier script of the same question
 * wrote is in the folder of the next, and what they all left is kept for the answer.
 */
function pythonTool(calculator: Calculator, kept: Map<string, Uint8Array>): DeskTool {
  return {
    name: RUN_PYTHON_TOOL,
    description:
      'Runs a Python 3 script in a sandbox with no network, in a folder of its own that holds the files earlier scripts of this question wrote. Gives back what it printed, how it ended and the files in the folder. Write in the script the data you read with the other tools: it cannot read the project.',
    input: {
      type: 'object',
      properties: { script: { type: 'string', description: 'The Python script to run.' } },
      required: ['script'],
    },
    kind: 'computing',
    async call(input) {
      const script = (input as { script?: unknown }).script
      if (typeof script !== 'string' || script.trim() === '') return 'Give the script to run.'
      const done = await calculator.run({
        script,
        files: kept,
        limits: QUESTION_CALCULATION_LIMITS,
      })
      for (const [name, bytes] of done.files) kept.set(name, bytes)
      const ended =
        done.exit.kind === 'limit' ? `stopped: ${done.exit.limit}` : `exit code ${done.exit.code}`
      return `${done.said}\n[${ended}; files: ${[...kept.keys()].join(', ') || 'none'}]`
    },
  }
}

/**
 * Who answers a question on the server: a model behind an OpenAI-compatible API, reading the
 * project only through the tools of the desk. The answer goes back with the register of what
 * the tools gave, the only thing its citations are checked on. A question with calculations runs
 * its scripts in the sandbox of the server; without one it is refused.
 */
export function createOpenAiAgentRunner(deps: OpenAiRunnerDeps): AgentRunner {
  return {
    async status() {
      return (await deps.engine()) === null
        ? { available: false, reason: 'not_installed' }
        : { available: true, version: ENGINE_VERSION, computes: Boolean(deps.calculator) }
    },

    async ask(request) {
      const engine = await deps.engine(request.place?.projectId)
      if (engine === null) throw new DomainError('engine_not_configured')
      const { tools, register } = await deps.desk(request)
      const answer = await runTools(engine.config, {
        input: askToolsInput(request.question, request.history),
        systemPrompt: askToolsSystemPrompt(await deps.rules(request)),
        schema: documentAnswerSchema,
        tools,
        tier: engine.tier,
        onModel: request.onModel,
        onUsage: request.onUsage,
        onProgress: request.onProgress,
        signal: request.signal,
      })
      return { ...answer, read: register }
    },

    async compute(request) {
      const engine = await deps.engine(request.place?.projectId)
      if (engine === null) throw new DomainError('engine_not_configured')
      if (!deps.calculator) throw new DomainError('fence_unavailable')
      const { tools, register } = await deps.desk(request)
      const kept = new Map<string, Uint8Array>()
      const answer = await runTools(engine.config, {
        input: askToolsInput(request.question, request.history),
        systemPrompt: `${askToolsSystemPrompt(await deps.rules(request))}\n\n${COMPUTE_TOOLS_PROMPT}`,
        schema: documentAnswerSchema,
        tools: [...tools, pythonTool(deps.calculator, kept)],
        tier: engine.tier,
        onModel: request.onModel,
        onUsage: request.onUsage,
        onProgress: request.onProgress,
        signal: request.signal,
      })
      for (const [name, bytes] of kept) {
        const path = join(request.workFolder, ...name.split('/'))
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, bytes)
      }
      return { ...answer, read: register }
    },
  }
}
