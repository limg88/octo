import type { Author } from '../shared-state.ts'

/** The key of a ticket as Jira writes it. */
const TICKET_KEY = /^[A-Z][A-Z0-9_]{0,31}-\d{1,10}$/
export const isTicketKey = (key: string): boolean => TICKET_KEY.test(key)

/**
 * How a change of state the PM confirmed ended, as the tracker itself says when it is read
 * again: done; not done; or not even tried, because the ticket was no longer where the PM saw it.
 */
export const TICKET_CHANGE_OUTCOMES = ['done', 'not_done', 'changed_meanwhile'] as const
export type TicketChangeOutcome = (typeof TICKET_CHANGE_OUTCOMES)[number]

/** A change of state proposed: nothing was written yet. */
export type TicketChangeProposal = { key: string; from: string; to: string }

/** A change of state the PM confirmed, with what the tracker says of it. Kept apart from Octo's own records. */
export type TicketChange = TicketChangeProposal & {
  outcome: TicketChangeOutcome
  /** The state the tracker says the ticket is in, read after the change. */
  now: string
  by: Author
  at: string
}

const same = (one: string, other: string): boolean =>
  one.trim().toLocaleLowerCase('en') === other.trim().toLocaleLowerCase('en')

/** The step that leads to a state among those a ticket may take; null when none does. */
export function stepTo<Step extends { to: string }>(
  steps: readonly Step[],
  to: string,
): Step | null {
  return steps.find((step) => same(step.to, to)) ?? null
}

/** What to do with a confirmed change, given where the ticket is now. */
export function changeToTry(
  proposal: TicketChangeProposal,
  now: string,
): 'already_done' | 'changed_meanwhile' | 'try' {
  if (same(now, proposal.to)) return 'already_done'
  return same(now, proposal.from) ? 'try' : 'changed_meanwhile'
}

/** How a change ended, from the state the ticket is in when read again. */
export const changeOutcomeOf = (
  proposal: TicketChangeProposal,
  now: string,
): TicketChangeOutcome => (same(now, proposal.to) ? 'done' : 'not_done')
