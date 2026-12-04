// The engine of the server when OCTO_ENGINE=openai: a model behind an OpenAI-compatible API that
// reads the projects through the tools of the desk, on Postgres, with the models chosen on the
// page «Modello del server». Nothing here reads a folder.
import {
  type AgentRunner,
  type AskRequest,
  createDeskTools,
  MAX_PROJECT_RULES_CHARS,
} from '@octo/application'
import type { ReadPassage } from '@octo/domain'
import { createChatClient, createOpenAiAgentRunner } from '@octo/infrastructure'
import {
  createPgCompanyRecords,
  createPgEngineSettings,
  createPgProjectRules,
  createPgProjectTexts,
  createPgSharedRecords,
  createPgTicketChangeLog,
  type OctoDatabase,
} from '@octo/persistence'

/** Where the provider is: an engine with no address of its own is not set. */
export type EngineProvider = { apiKey: string; baseUrl: string | null }

export function openAiRunnerOf(db: OctoDatabase, provider: EngineProvider): AgentRunner {
  const settings = createPgEngineSettings(db)
  const client =
    provider.baseUrl === null
      ? null
      : createChatClient({ apiKey: provider.apiKey, baseUrl: provider.baseUrl })
  const desk = createDeskTools({
    texts: createPgProjectTexts(db),
    company: createPgCompanyRecords(db),
    tickets: createPgTicketChangeLog(db),
    records: createPgSharedRecords(db),
  })
  const rules = createPgProjectRules(db)
  return createOpenAiAgentRunner({
    async engine() {
      const chosen = client === null ? null : await settings.load()
      if (client === null || chosen === null) return null
      return {
        config: {
          client,
          tiers: { standard: chosen.standard, strong: chosen.strong },
          contextWindow: chosen.contextWindow,
          prices: chosen.prices,
        },
        tier: chosen.tasks.ask === 'strong' && chosen.strong !== null ? 'strong' : 'standard',
      }
    },
    async desk(request: AskRequest) {
      const register: ReadPassage[] = []
      if (request.place === undefined) return { tools: [], register }
      const tools = desk.for({ ...request.place, register, trace: [] })
      return { tools, register }
    },
    async rules(request: AskRequest) {
      if (request.place === undefined) return ''
      return (await rules.load(request.place.projectId)).slice(0, MAX_PROJECT_RULES_CHARS)
    },
  })
}
