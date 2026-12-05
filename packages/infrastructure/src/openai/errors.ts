import { DomainError, type DomainErrorCode } from '@octo/domain'

const BAD_REQUEST = 400
const UNAUTHORIZED = 401
const FORBIDDEN = 403
const TOO_MANY_REQUESTS = 429

/** What an answer of the provider that is not a success means for the run. */
export function httpFailureCode(status: number): DomainErrorCode {
  if (status === UNAUTHORIZED || status === FORBIDDEN) return 'agent_not_signed_in'
  if (status === TOO_MANY_REQUESTS) return 'agent_limit_reached'
  return 'agent_failed'
}

/**
 * A request the provider refused as it was written (HTTP 400), before any model ran: one that
 * may pass when what the provider does not read is left out.
 */
export class RefusedRequest extends DomainError {
  constructor(detail: string) {
    super('agent_failed', detail)
  }
}

/** The failure an answer of the provider that is not a success becomes. */
export const httpFailure = (status: number, detail: string): DomainError =>
  status === BAD_REQUEST
    ? new RefusedRequest(detail)
    : new DomainError(httpFailureCode(status), detail)

/** How a choice ended that gave no usable message: cut, or held back by the provider. */
const UNUSABLE_FINISH = new Set(['length', 'content_filter'])

export const isUnusableFinish = (reason: string | null | undefined): boolean =>
  reason !== null && reason !== undefined && UNUSABLE_FINISH.has(reason)

/**
 * A failure of the request itself as the run tells it: cancelled when who asked gave up, failed
 * otherwise (no answer in time, no connection). A DomainError already made is kept.
 */
export function requestFailure(error: unknown, cancelled: boolean): DomainError {
  if (cancelled) return new DomainError('agent_cancelled')
  if (error instanceof DomainError) return error
  return new DomainError('agent_failed', error instanceof Error ? error.message : String(error))
}
