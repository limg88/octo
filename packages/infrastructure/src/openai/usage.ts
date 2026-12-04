import type { AgentUsage } from '@octo/application'
import type { ChatUsage } from './chat-client.ts'

/** What a model costs, in dollars per million tokens; cached input at its own price if it has one. */
export type ModelPrice = { input: number; output: number; cachedInput?: number }

/** The prices the configuration knows, by model as the provider names it. */
export type PriceList = Readonly<Record<string, ModelPrice>>

const PER_MILLION = 1_000_000

/** The tokens one answer says it used, counted as the usage register counts them. */
export function tokensOf(usage: ChatUsage | null | undefined): Omit<AgentUsage, 'costUsd'> {
  const input = usage?.prompt_tokens ?? 0
  const cached = Math.min(usage?.prompt_tokens_details?.cached_tokens ?? 0, input)
  return {
    inputTokens: input - cached,
    outputTokens: usage?.completion_tokens ?? 0,
    // Chat Completions tells what was read from the cache, never what was written to it.
    cacheWriteTokens: 0,
    cacheReadTokens: cached,
  }
}

/** The tokens of several answers of one run, as one. */
export function addTokens(
  a: Omit<AgentUsage, 'costUsd'>,
  b: Omit<AgentUsage, 'costUsd'>,
): Omit<AgentUsage, 'costUsd'> {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
  }
}

export const NO_TOKENS: Omit<AgentUsage, 'costUsd'> = {
  inputTokens: 0,
  outputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
}

/** What a run cost by the price list; null when the model is not in it: never a guess. */
export function usageWithCost(
  tokens: Omit<AgentUsage, 'costUsd'>,
  model: string,
  prices: PriceList,
): AgentUsage {
  const price = prices[model]
  if (!price) return { ...tokens, costUsd: null }
  const cost =
    (tokens.inputTokens * price.input +
      tokens.cacheReadTokens * (price.cachedInput ?? price.input) +
      tokens.outputTokens * price.output) /
    PER_MILLION
  return { ...tokens, costUsd: cost }
}
