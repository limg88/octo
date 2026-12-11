import { describe, expect, it } from 'vitest'
import {
  changeOutcomeOf,
  changeToTry,
  isServerFeed,
  isTicketKey,
  nextHolderMayRead,
  readingOutcomeOf,
  stepTo,
} from '../src/index.ts'

describe('how a reading of the server went', () => {
  it('tells what was read from nothing new, a credential refused and any other failure', () => {
    expect(readingOutcomeOf({ written: 3, error: null })).toBe('read')
    expect(readingOutcomeOf({ written: 0, error: null })).toBe('no_news')
    expect(readingOutcomeOf({ written: 0, error: 'feed_credential_refused' })).toBe(
      'credential_expired',
    )
    expect(readingOutcomeOf({ written: 0, error: 'feed_unreachable' })).toBe('failed')
  })

  it('lets the next person read only when the credential of the first was refused', () => {
    expect(nextHolderMayRead('credential_expired')).toBe(true)
    expect(nextHolderMayRead('failed')).toBe(false)
    expect(nextHolderMayRead('no_news')).toBe(false)
  })

  it('reads by itself the trackers and the wiki, never the company system', () => {
    expect(isServerFeed('jira')).toBe(true)
    expect(isServerFeed('dwsi')).toBe(false)
  })
})

describe('the change of state of a ticket', () => {
  const proposal = { key: 'AUR-1', from: 'In Progress', to: 'Done' }

  it('knows a key of a ticket from anything else', () => {
    expect(isTicketKey('AUR-12')).toBe(true)
    expect(isTicketKey('aur-12')).toBe(false)
    expect(isTicketKey('AUR-12/transitions')).toBe(false)
    expect(isTicketKey('../AUR-12')).toBe(false)
  })

  it('finds the step to a state whatever the case it is written in', () => {
    const steps = [{ id: '31', to: 'Done' }]
    expect(stepTo(steps, ' done ')).toEqual({ id: '31', to: 'Done' })
    expect(stepTo(steps, 'Chiuso')).toBeNull()
  })

  it('tries only when the ticket is where the person saw it', () => {
    expect(changeToTry(proposal, 'in progress')).toBe('try')
    expect(changeToTry(proposal, 'Done')).toBe('already_done')
    expect(changeToTry(proposal, 'To Do')).toBe('changed_meanwhile')
  })

  it('says done only when the tracker says the ticket is there', () => {
    expect(changeOutcomeOf(proposal, 'Done')).toBe('done')
    expect(changeOutcomeOf(proposal, 'In Progress')).toBe('not_done')
  })
})
