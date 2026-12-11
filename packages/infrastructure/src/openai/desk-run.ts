// One structured run of the server engine on the desk: the model reads the project through the
// tools of the desk, gives back the shape asked, and what it cites is checked on what the tools
// gave it in that run. The engines of «Oggi», meetings, tracker, glossary and deliverables share it.
import type { AgentProgress, AgentUsage, DeskAccess, DeskPlace, DeskTool } from '@octo/application'
import {
  checkDocumentCitation,
  DomainError,
  type ModelTask,
  type ModelTier,
  type ReadPassage,
} from '@octo/domain'
import type { z } from 'zod'
import { consultingOnDesk, type LocalDesk } from './local-desk.ts'
import { type EngineConfig, runTools } from './tool-loop.ts'

export type OpenAiEngineDeps = {
  /**
   * The engine as it is set now, with the tier of the task, as the project chose it if a project
   * is named; null: not set.
   */
  engine: (
    task: ModelTask,
    projectId?: string,
  ) => Promise<{ config: EngineConfig; tier: ModelTier } | null>
  /** The tools of the desk for one run of a project, with the register they write in. */
  desk: (place: DeskPlace) => DeskOf
  /** The rules of the project, as its row keeps them, cut to what a prompt may hold. */
  rules: (projectId: string) => Promise<string>
  /** Where Brainy and Galley wait for a run, in this process; absent: they are not consulted. */
  localDesk?: LocalDesk | undefined
}

/** The tools of the desk of the worker a run was opened with, and the view they write in. */
export type Consulting = { access: DeskAccess | undefined; folder: string }

/** The tools of one run: those on Postgres for its place, and Brainy and Galley when opened. */
export function toolsOfRun(
  deps: OpenAiEngineDeps,
  place: DeskPlace | undefined,
  consulting?: Consulting,
): DeskOf {
  const own = place ? deps.desk(place) : { tools: [], register: [] }
  const local = deps.localDesk
  const consulted = (local?.toolsOf(consulting?.access) ?? []).map((tool) =>
    consultingOnDesk(tool, consulting?.folder ?? '', own.register, local?.report ?? (() => {})),
  )
  return { tools: [...own.tools, ...consulted], register: own.register }
}

/** The tools of one run and the register of what they gave it. */
export type DeskOf = { tools: DeskTool[]; register: ReadPassage[] }

/** What a run is told, besides its place: its prompt, its input and the shape it answers in. */
export type DeskRunAsk<Output> = {
  task: ModelTask
  place: DeskPlace | undefined
  systemPrompt: (rules: string) => string
  input: string
  schema: z.ZodType<Output>
  /** False for a run that judges only what it is told: it gets no tool. */
  reads?: boolean
  consulting?: Consulting | undefined
  onModel?: ((model: string) => void) | undefined
  onUsage?: ((usage: AgentUsage) => void) | undefined
  onProgress?: ((progress: AgentProgress) => void) | undefined
  signal?: AbortSignal | undefined
}

/**
 * Runs one request on the desk. A run that reads needs its place: without one there is no project
 * to read, and nothing is asked.
 */
export async function runOnDesk<Output>(
  deps: OpenAiEngineDeps,
  ask: DeskRunAsk<Output>,
): Promise<{ result: Output; register: ReadPassage[] }> {
  const engine = await deps.engine(ask.task, ask.place?.projectId)
  if (engine === null) throw new DomainError('engine_not_configured')
  const reads = ask.reads ?? true
  if (reads && ask.place === undefined) throw new DomainError('not_served')
  const { tools, register } = reads
    ? toolsOfRun(deps, ask.place, ask.consulting)
    : { tools: [], register: [] }
  const rules = ask.place ? await deps.rules(ask.place.projectId) : ''
  const result = await runTools(engine.config, {
    input: ask.input,
    systemPrompt: ask.systemPrompt(rules),
    schema: ask.schema,
    tools,
    tier: engine.tier,
    onModel: ask.onModel,
    onUsage: ask.onUsage,
    onProgress: ask.onProgress,
    signal: ask.signal,
  })
  return { result, register }
}

/**
 * The items whose quote the register holds, each with the file it was read from in place of the
 * id of the document: what the code of the page then checks on that file. An item whose quote no
 * tool gave in the run is dropped, as one without a file that shows it.
 */
export function citedOnDesk<Item extends { path: string; quote: string }>(
  items: readonly Item[],
  register: readonly ReadPassage[],
): Item[] {
  return items.flatMap((item) => {
    const checked = checkDocumentCitation(
      { kind: 'document', n: 1, document: item.path, quote: item.quote },
      register,
    )
    if (checked.status !== 'verified') return []
    const read = register.find((passage) => passage.document === item.path && passage.path)
    return read?.path ? [{ ...item, path: read.path }] : []
  })
}
