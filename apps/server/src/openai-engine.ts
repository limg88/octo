// The engine of the server: a model behind an OpenAI-compatible API that
// reads the projects through the tools of the desk, on Postgres, with the models chosen on the
// page «Modello del server». Nothing here reads a folder.
import {
  type AgentRunner,
  type AskRequest,
  type Calculator,
  createDeskTools,
  type DeskPlace,
  MAX_PROJECT_RULES_CHARS,
} from '@octo/application'
import type { ModelTask, ReadPassage } from '@octo/domain'
import {
  createChatClient,
  createOpenAiAgentRunner,
  createOpenAiDeliverableWriter,
  createOpenAiMeetingReader,
  createOpenAiTodayJudge,
  createOpenAiTrackerAdvisor,
  type LocalDesk,
  type OpenAiEngineDeps,
  toolsOfRun,
} from '@octo/infrastructure'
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
export type EngineProvider = { apiKey: string | null; baseUrl: string | null }

/**
 * The engine of the server on the desk: the models of each task as the page sets them, the tools
 * of the desk for a run of a project, the rules of the project. What every port of the engine
 * reads through.
 */
export function openAiEngineOf(
  db: OctoDatabase,
  provider: EngineProvider,
  localDesk?: LocalDesk,
): OpenAiEngineDeps {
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
  return {
    localDesk,
    async engine(task: ModelTask) {
      const chosen = client === null ? null : await settings.load()
      if (client === null || chosen === null) return null
      return {
        config: {
          client,
          tiers: { standard: chosen.standard, strong: chosen.strong },
          contextWindow: chosen.contextWindow,
          prices: chosen.prices,
        },
        tier: chosen.tasks[task] === 'strong' && chosen.strong !== null ? 'strong' : 'standard',
      }
    },
    desk(place: DeskPlace) {
      const register: ReadPassage[] = []
      return { tools: desk.for({ ...place, register, trace: [] }), register }
    },
    async rules(projectId: string) {
      return (await rules.load(projectId)).slice(0, MAX_PROJECT_RULES_CHARS)
    },
  }
}

/** Who answers the questions of the server on the desk. */
export function openAiRunnerOf(engine: OpenAiEngineDeps, calculator?: Calculator): AgentRunner {
  return createOpenAiAgentRunner({
    calculator,
    engine: () => engine.engine('ask'),
    async desk(request: AskRequest) {
      return toolsOfRun(engine, request.place, {
        access: request.desk,
        folder: request.projectFolder,
      })
    },
    async rules(request: AskRequest) {
      return request.place === undefined ? '' : engine.rules(request.place.projectId)
    },
  })
}

/** The ports of the worker on the server engine: questions, «Oggi», meetings, tracker, deliverables. */
export function openAiPortsOf(engine: OpenAiEngineDeps, calculator?: Calculator) {
  return {
    agent: openAiRunnerOf(engine, calculator),
    judge: createOpenAiTodayJudge(engine),
    reader: createOpenAiMeetingReader(engine),
    advisor: createOpenAiTrackerAdvisor(engine),
    writer: createOpenAiDeliverableWriter(engine),
  }
}
