import { spawn } from 'node:child_process'
import type { AgentRunner, AgentStatus } from '@octo/application'
import { DomainError } from '@octo/domain'
import {
  askInput,
  askSystemPrompt,
  COMPUTE_PROMPT,
  computedAnswerSchema,
  draftAnswerSchema,
} from './ask-prompt.ts'
import { canFence, runFenced } from './fenced-run.ts'
import {
  type ClaudeCliConfig,
  deskGrant,
  projectRules,
  READ_ONLY_GRANT,
  runEnvironment,
  runStructured,
} from './structured-run.ts'

export type { ClaudeCliConfig, ProviderAccess } from './structured-run.ts'

const STATUS_TIMEOUT_MS = 15 * 1000

/** Answers a PM's question from the project folder, with Claude Code on the PM's seat. */
export function createClaudeCliRunner(config: ClaudeCliConfig): AgentRunner {
  const env = runEnvironment(config)
  const prefix = config.prefixArgs ?? []

  async function status(): Promise<AgentStatus> {
    try {
      const version = await firstLine(config.command, [...prefix, '--version'], env)
      const launcher = config.fenceLauncher ?? config.launcher
      const inWsl = launcher !== undefined && (launcher.ready ? await launcher.ready() : true)
      const computes = canFence(config.interpreter ?? null, process.platform, inWsl)
      return { available: true, version, computes }
    } catch {
      return { available: false, reason: 'not_installed' }
    }
  }

  return {
    status,
    ask: async (request) =>
      runStructured(
        config,
        {
          projectFolder: request.projectFolder,
          input: askInput(request.question, request.history, request.attachments),
          systemPrompt: askSystemPrompt(
            await projectRules(request.projectFolder),
            request.liveSources,
          ),
          schema: draftAnswerSchema,
          onProgress: request.onProgress,
          signal: request.signal,
          model: request.model,
          onModel: request.onModel,
          onUsage: request.onUsage,
        },
        deskGrant(READ_ONLY_GRANT, request.desk),
      ),
    async compute(request) {
      if (!config.interpreter) throw new DomainError('fence_interpreter_missing')
      const rules = await projectRules(request.projectFolder)
      return runFenced(
        config,
        {
          projectFolder: request.projectFolder,
          input: askInput(request.question, request.history, request.attachments),
          systemPrompt: `${askSystemPrompt(rules, request.liveSources)}${COMPUTE_PROMPT}`,
          schema: computedAnswerSchema,
          onProgress: request.onProgress,
          signal: request.signal,
          model: request.model,
          onModel: request.onModel,
          onUsage: request.onUsage,
        },
        { workFolder: request.workFolder, interpreter: config.interpreter },
      )
    },
  }
}

function firstLine(command: string, args: string[], env: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env,
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    })
    let stdout = ''
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })
    child.on('error', reject)
    child.on('close', (exitCode) => {
      const line = stdout.split('\n')[0]?.trim() ?? ''
      if (exitCode === 0 && line.length > 0) resolve(line)
      else reject(new Error(`exit ${exitCode}`))
    })
  })
}
