import type { DomainErrorCode } from './errors.ts'
import type { FeedName } from './feeds.ts'
import type { Author } from './shared-state.ts'
import type { SourceRun } from './sources.ts'

/** The feeds the server reads by itself, with the credential of a person of the project. */
export const SERVER_FEEDS = ['jira', 'ado', 'confluence'] as const satisfies readonly FeedName[]
export type ServerFeed = (typeof SERVER_FEEDS)[number]
export const isServerFeed = (name: string): name is ServerFeed =>
  SERVER_FEEDS.includes(name as ServerFeed)

/** The services a person links to with a sign-in of their own, and the server reads as them. */
export const LINKED_SERVICES = ['brainy', 'galley'] as const
export type LinkedService = (typeof LINKED_SERVICES)[number]
export const isLinkedService = (name: string): name is LinkedService =>
  LINKED_SERVICES.includes(name as LinkedService)

/** What the server reads of a project by itself: its feeds, its meetings, its documents. */
export type ServerSource = ServerFeed | LinkedService

/**
 * How the last reading of a feed went on the server. A reading that found nothing new and one
 * that was refused its credential are different facts: the second names who must renew it.
 */
export const READING_OUTCOMES = ['read', 'no_news', 'credential_expired', 'failed'] as const
export type ReadingOutcome = (typeof READING_OUTCOMES)[number]

export type ServerReading = {
  feed: ServerSource
  at: string
  outcome: ReadingOutcome
  written: number
  unchanged: number
  /** Who the feed was read as; for a credential refused, who must renew it. */
  by: Author
  error: DomainErrorCode | null
}

const REFUSED: DomainErrorCode = 'feed_credential_refused'

/** How a reading went, from what it did. */
export function readingOutcomeOf(run: Pick<SourceRun, 'written' | 'error'>): ReadingOutcome {
  if (run.error === REFUSED) return 'credential_expired'
  if (run.error !== null) return 'failed'
  return run.written > 0 ? 'read' : 'no_news'
}

/** True when another person of the project may still read the feed after this outcome. */
export const nextHolderMayRead = (outcome: ReadingOutcome): boolean =>
  outcome === 'credential_expired'
