import {
  changeOutcomeOf,
  changeToTry,
  DomainError,
  type Identity,
  isDomainError,
  isTicketKey,
  type JiraFeedConfig,
  stepTo,
  type TicketChange,
  type TicketChangeProposal,
} from '@octo/domain'
import type { Clock, TicketChangeLog, TicketStates } from './ports.ts'

export type TicketChangesDeps = {
  tickets: TicketStates
  log: TicketChangeLog
  /**
   * How the person enters the internal Jira of the project: the settings of the feed with their
   * account, and their credential. Null when the feed is not set or they gave no credential.
   */
  access: (
    projectId: string,
    person: Identity,
  ) => Promise<{ config: JiraFeedConfig; secret: string } | null>
  clock: Clock
}

/**
 * The one thing Octo changes in a tracker beside creating tickets: the state of a ticket of the
 * internal Jira. Octo proposes and writes nothing; the PM confirms; Octo changes the ticket and
 * reads it again, and what the tracker says is the outcome, kept apart from Octo's own records.
 * When the answer to the change is lost the ticket is read again before anything is repeated.
 */
export type TicketChanges = {
  /** Where the ticket is and the state asked, if it may go there; `ticket_change_invalid` if not. */
  propose(
    projectId: string,
    person: Identity,
    key: string,
    to: string,
  ): Promise<TicketChangeProposal>
  confirm(
    projectId: string,
    person: Identity,
    proposal: TicketChangeProposal,
  ): Promise<TicketChange>
  history(projectId: string): Promise<TicketChange[]>
}

export function createTicketChanges(deps: TicketChangesDeps): TicketChanges {
  async function entering(projectId: string, person: Identity, key: string) {
    if (!isTicketKey(key)) throw new DomainError('ticket_change_invalid', key)
    const access = await deps.access(projectId, person)
    if (access === null) throw new DomainError('secret_missing', 'jira')
    return {
      read: () => deps.tickets.read(access.config, access.secret, key),
      move: (stepId: string) => deps.tickets.move(access.config, access.secret, key, stepId),
    }
  }

  return {
    async propose(projectId, person, key, to) {
      const ticket = await entering(projectId, person, key)
      const { state, steps } = await ticket.read()
      const step = stepTo(steps, to)
      if (step === null) throw new DomainError('ticket_change_invalid', to)
      return { key, from: state, to: step.to }
    },

    async confirm(projectId, person, proposal) {
      const ticket = await entering(projectId, person, proposal.key)
      const before = await ticket.read()
      let now = before.state
      const plan = changeToTry(proposal, before.state)
      if (plan === 'try') {
        const step = stepTo(before.steps, proposal.to)
        if (step === null) throw new DomainError('ticket_change_invalid', proposal.to)
        try {
          await ticket.move(step.id)
        } catch (error) {
          // The tracker may have done it and lost the answer: what it says next decides.
          if (!isDomainError(error)) throw error
        }
        now = (await ticket.read()).state
      }
      const change: TicketChange = {
        ...proposal,
        outcome: plan === 'changed_meanwhile' ? plan : changeOutcomeOf(proposal, now),
        now,
        by: { id: person.id, name: person.name },
        at: deps.clock.now().toISOString(),
      }
      await deps.log.record(projectId, change)
      return change
    },

    history: (projectId) => deps.log.of(projectId),
  }
}
