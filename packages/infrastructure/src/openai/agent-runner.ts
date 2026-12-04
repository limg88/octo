import type { AgentRunner, AskRequest, DeskTool } from '@octo/application'
import { DomainError, type ModelTier, type ReadPassage } from '@octo/domain'
import { askToolsInput, askToolsSystemPrompt, documentAnswerSchema } from './prompts/ask.ts'
import { type EngineConfig, runTools } from './tool-loop.ts'

/** What tells a status apart: the server engine is not a program with a version. */
const ENGINE_VERSION = 'openai-compatible'

export type OpenAiRunnerDeps = {
  /** The engine as it is set now, with the tier that answers questions; null: not set. */
  engine: () => Promise<{ config: EngineConfig; tier: ModelTier } | null>
  /** The tools of the desk for one question, with the register they write what they gave in. */
  desk: (request: AskRequest) => Promise<{ tools: DeskTool[]; register: ReadPassage[] }>
  /** The rules of the project of the request, as its row keeps them; '' when there are none. */
  rules: (request: AskRequest) => Promise<string>
}

/**
 * Who answers a question on the server: a model behind an OpenAI-compatible API, reading the
 * project only through the tools of the desk. The answer goes back with the register of what
 * the tools gave, the only thing its citations are checked on. It never computes: until the
 * sandbox of the server exists (A14.8), a question with calculations is refused.
 */
export function createOpenAiAgentRunner(deps: OpenAiRunnerDeps): AgentRunner {
  return {
    async status() {
      return (await deps.engine()) === null
        ? { available: false, reason: 'not_installed' }
        : { available: true, version: ENGINE_VERSION, computes: false }
    },

    async ask(request) {
      const engine = await deps.engine()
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

    async compute() {
      throw new DomainError('fence_unavailable')
    },
  }
}
