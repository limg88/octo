import type { AgentProgress, AgentUsage, DeskTool } from '@octo/application'
import { DomainError, type ModelTier } from '@octo/domain'
import { toJSONSchema, type z } from 'zod'
import type { ChatClient, ChatMessage, ChatResponse, ChatTool, ToolCall } from './chat-client.ts'
import { isUnusableFinish } from './errors.ts'
import { addTokens, NO_TOKENS, type PriceList, tokensOf, usageWithCost } from './usage.ts'

/** The model and the effort of one tier; a null effort is not sent. */
export type TierModel = { model: string; effort: string | null }

/** How the engine reaches the model: the client, a model per tier, the window, the prices. */
export type EngineConfig = {
  client: ChatClient
  tiers: { standard: TierModel; strong: TierModel | null }
  /** The context window of the models, in tokens: what enters a request is capped from it. */
  contextWindow: number
  prices: PriceList
}

/** One run with tools: what it is told, the tools it may call, the shape of what it gives back. */
export type ToolRun<Output> = {
  input: string
  systemPrompt: string
  schema: z.ZodType<Output>
  tools: readonly DeskTool[]
  tier: ModelTier
  onModel?: ((model: string) => void) | undefined
  onUsage?: ((usage: AgentUsage) => void) | undefined
  onProgress?: ((progress: AgentProgress) => void) | undefined
  signal?: AbortSignal | undefined
}

/** The function the answer is given through: its parameters are the schema asked. */
export const FINAL_ANSWER_TOOL = 'final_answer'
/** Rounds of one run; a question reads several sources before it answers. */
export const MAX_TOOL_ROUNDS = 24
/** A rough measure of text against tokens, enough to keep a request under the window. */
export const CHARS_PER_TOKEN = 4
/** What one tool may give back, against the window (the rule of arvel's limits). */
export const TOOL_OUTPUT_SHARE = 0.3
/** What the whole history may take, against the window: the rest is for the answer. */
export const HISTORY_SHARE = 0.7
const CUT_NOTE = '\n[… cut: the output was longer than a run may read at once]'
const DROPPED_NOTE = '[output dropped: the run had read too much; ask again if needed]'
const ASK_FOR_ANSWER = `Give your answer now, by calling ${FINAL_ANSWER_TOOL}.`
/**
 * What the last request adds to the latest output of a tool, in what is sent only: the bound on
 * the rounds is kept in words, never with `tool_choice`, so every request of a run offers the
 * same functions (a server that runs a CLI keeps a process warm for the same request, and a
 * strict one refuses what it does not read).
 */
const LAST_ROUND = `\n\n[This was the last reading of this run: no other tool will be run. Call ${FINAL_ANSWER_TOOL} now with what you have.]`
const MAX_PROGRESS_TARGET_CHARS = 120

const tierModel = (config: EngineConfig, tier: ModelTier): TierModel =>
  tier === 'strong' ? (config.tiers.strong ?? config.tiers.standard) : config.tiers.standard

function parametersOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dialect, ...body } = toJSONSchema(schema)
  return body
}

const asFunction = (tool: Pick<DeskTool, 'name' | 'description' | 'input'>): ChatTool => ({
  type: 'function',
  function: { name: tool.name, description: tool.description, parameters: tool.input },
})

/** The longest text one tool may give back to a run under this window. */
export const toolOutputCap = (contextWindow: number): number =>
  Math.floor(contextWindow * CHARS_PER_TOKEN * TOOL_OUTPUT_SHARE)

export function cutToolOutput(text: string, cap: number): string {
  return text.length <= cap
    ? text
    : `${text.slice(0, Math.max(0, cap - CUT_NOTE.length))}${CUT_NOTE}`
}

const sizeOf = (messages: readonly ChatMessage[]): number =>
  messages.reduce(
    (size, message) =>
      size +
      (message.content?.length ?? 0) +
      (message.role === 'assistant'
        ? (message.tool_calls ?? []).reduce((s, call) => s + call.function.arguments.length, 0)
        : 0),
    0,
  )

/**
 * Keeps the history under its share of the window: the oldest outputs of tools are dropped
 * first; what the run was asked and the system prompt are never touched.
 */
export function trimHistory(messages: ChatMessage[], contextWindow: number): void {
  const cap = contextWindow * CHARS_PER_TOKEN * HISTORY_SHARE
  for (const message of messages) {
    if (sizeOf(messages) <= cap) return
    if (message.role === 'tool' && message.content !== DROPPED_NOTE) message.content = DROPPED_NOTE
  }
}

/** The history as the last request sends it: its latest output of a tool says it was the last. */
function closing(messages: readonly ChatMessage[]): ChatMessage[] {
  const latest = messages.at(-1)
  if (latest?.role !== 'tool') return [...messages]
  return [...messages.slice(0, -1), { ...latest, content: `${latest.content}${LAST_ROUND}` }]
}

function argumentsOf(call: ToolCall): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(call.function.arguments || '{}')
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

const targetOf = (tool: DeskTool, input: Record<string, unknown>): string => {
  const first = Object.values(input).find((value) => typeof value === 'string')
  return (typeof first === 'string' ? first : tool.name).slice(0, MAX_PROGRESS_TARGET_CHARS)
}

/**
 * Runs the model with tools on an OpenAI-compatible server until it gives its answer through
 * `final_answer`, in the shape asked. The tools are called here, by the worker: the model sees
 * only what they give back. Failures are DomainErrors with an `agent_*` code.
 */
export async function runTools<Output>(
  config: EngineConfig,
  run: ToolRun<Output>,
): Promise<Output> {
  const { model, effort } = tierModel(config, run.tier)
  const byName = new Map(run.tools.map((tool) => [tool.name, tool]))
  const functions = [
    ...run.tools.map(asFunction),
    asFunction({
      name: FINAL_ANSWER_TOOL,
      description: 'Gives the answer of the run, in the shape asked. Call it once, at the end.',
      input: parametersOf(run.schema),
    }),
  ]
  const messages: ChatMessage[] = [
    { role: 'system', content: run.systemPrompt },
    { role: 'user', content: run.input },
  ]
  const outputCap = toolOutputCap(config.contextWindow)
  let tokens = NO_TOKENS
  /** The model as the provider names it in its answers: the one priced. */
  let answering: string | null = null
  let repaired = false
  let mustAnswer = false
  /**
   * What the run used so far, priced as the model the provider named when the list knows it, as
   * the model chosen otherwise: a provider may answer with a dated name of the same model.
   */
  const used = (): AgentUsage =>
    usageWithCost(
      tokens,
      answering !== null && config.prices[answering] ? answering : model,
      config.prices,
    )

  try {
    return await rounds()
  } catch (error) {
    // A run that fails after the model answered has spent: it is counted for what it used.
    if (answering !== null || tokens !== NO_TOKENS) run.onUsage?.(used())
    throw error
  }

  /** One request: the same model, functions and effort every time, and the history as it is. */
  function complete(history: ChatMessage[]): Promise<ChatResponse> {
    return config.client.complete(
      {
        model,
        messages: history,
        tools: functions,
        ...(effort === null ? {} : { reasoning_effort: effort }),
      },
      run.signal,
    )
  }

  async function rounds(): Promise<Output> {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      if (run.signal?.aborted) throw new DomainError('agent_cancelled')
      const lastRound = round === MAX_TOOL_ROUNDS - 1
      const response = await complete(lastRound ? closing(messages) : messages)
      tokens = addTokens(tokens, tokensOf(response.usage))
      if (answering === null && response.model) {
        answering = response.model
        run.onModel?.(answering)
      }
      const [choice] = response.choices
      if (isUnusableFinish(choice?.finish_reason)) {
        throw new DomainError('agent_failed', `finish_reason ${choice?.finish_reason}`)
      }
      const calls = choice?.message.tool_calls ?? []
      const written = choice?.message.content ?? ''
      // An answer that says nothing and calls nothing is not sent back: a server refuses it.
      if (calls.length > 0 || written !== '') {
        messages.push({
          role: 'assistant',
          content: written === '' ? null : written,
          ...(calls.length > 0 ? { tool_calls: calls } : {}),
        })
      }
      if (calls.length === 0) {
        // It wrote instead of answering: it is asked, once, to answer in shape.
        if (mustAnswer) throw new DomainError('agent_output_invalid')
        messages.push({ role: 'user', content: ASK_FOR_ANSWER })
        mustAnswer = true
        continue
      }
      const final = calls.find((call) => call.function.name === FINAL_ANSWER_TOOL)
      if (final) {
        const parsed = run.schema.safeParse(argumentsOf(final))
        if (parsed.success) {
          const answer = parsed.data
          run.onUsage?.(used())
          return answer
        }
        if (repaired) throw new DomainError('agent_output_invalid')
        // One repair: the model is told what does not hold and asked again.
        repaired = true
        mustAnswer = true
        for (const call of calls) {
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content:
              call === final
                ? `The answer does not have the shape asked: ${parsed.error.message.slice(0, outputCap)}. Call ${FINAL_ANSWER_TOOL} again with a valid answer.`
                : 'Not run: the answer was being given.',
          })
        }
        continue
      }
      for (const call of calls) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: cutToolOutput(await callTool(byName, call, run), outputCap),
        })
      }
      trimHistory(messages, config.contextWindow)
    }
    throw new DomainError('agent_failed', `no answer in ${MAX_TOOL_ROUNDS} rounds`)
  }
}

/** One call of a tool, told as progress; what fails is told to the model, not thrown. */
async function callTool(
  byName: ReadonlyMap<string, DeskTool>,
  call: ToolCall,
  run: Pick<ToolRun<unknown>, 'onProgress' | 'signal'>,
): Promise<string> {
  const tool = byName.get(call.function.name)
  if (!tool) return `There is no tool named ${call.function.name}.`
  const input = argumentsOf(call)
  if (input === null) return 'The arguments were not a JSON object: nothing was run.'
  run.onProgress?.({ kind: tool.kind ?? 'searching', target: targetOf(tool, input) })
  try {
    return await tool.call(input)
  } catch (error) {
    if (run.signal?.aborted) throw new DomainError('agent_cancelled')
    return `The tool could not read: ${error instanceof Error ? error.message : String(error)}`
  }
}
