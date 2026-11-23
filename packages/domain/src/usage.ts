import type { DomainErrorCode } from './errors.ts'

/** What the model is asked for: each purpose is counted apart in the register of use. */
export const USAGE_PURPOSES = ['ask', 'deliverable', 'advice'] as const
export type UsagePurpose = (typeof USAGE_PURPOSES)[number]

/** What one run of the model used, as the register keeps it. */
export type UsageEntry = {
  personId: string
  projectId: string
  purpose: UsagePurpose
  /** The model that answered; null when the run ended before saying it. */
  model: string | null
  inputTokens: number
  outputTokens: number
  cacheWriteTokens: number
  cacheReadTokens: number
  costUsd: number
}

/** What a person may spend in a month, and what is set aside for a run before it starts. */
export type UsageBudget = { monthlyCapUsd: number; reservationUsd: number }

/** True when a run can still be reserved for who spent this much in the month. */
export function fitsBudget(spentUsd: number, budget: UsageBudget): boolean {
  return spentUsd + budget.reservationUsd <= budget.monthlyCapUsd
}

/**
 * What a run is counted for: what it says it cost, or what was reserved for it when it does not
 * say. A run is never counted for nothing.
 */
export function countedCost(saidUsd: number | null | undefined, budget: UsageBudget): number {
  return saidUsd ?? budget.reservationUsd
}

/** The refusals that say the model was never reached: such a run spent nothing. */
const NEVER_REACHED: readonly DomainErrorCode[] = [
  'agent_not_installed',
  'agent_not_signed_in',
  'fence_unavailable',
  'fence_interpreter_missing',
]

/**
 * True when a run that was handed to the model and did not say what it used must still be
 * counted: every outcome but the refusals that come before the model is reached.
 */
export function mayHaveSpent(error: DomainErrorCode | null): boolean {
  return error === null || !NEVER_REACHED.includes(error)
}

/** The first instant of the month a moment is in, and of the month after: both in UTC. */
export function usageMonthOf(moment: Date): { from: Date; to: Date } {
  const year = moment.getUTCFullYear()
  const month = moment.getUTCMonth()
  return { from: new Date(Date.UTC(year, month, 1)), to: new Date(Date.UTC(year, month + 1, 1)) }
}
