import { DomainError, type Identity, type JiraFeedConfig, type TicketChange } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { createTicketChanges } from '../src/index.ts'

const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' } as Identity
const CONFIG = { site: 'demo', email: PAOLA.email } as JiraFeedConfig
const STEPS = [
  { id: '11', to: 'In Progress' },
  { id: '31', to: 'Done' },
]

function setup(start = 'In Progress') {
  const jira = { state: start, moved: [] as string[], onMove: null as null | (() => void) }
  const log: TicketChange[] = []
  const changes = createTicketChanges({
    tickets: {
      read: async () => ({ state: jira.state, steps: STEPS }),
      move: async (_config, _secret, _key, stepId) => {
        jira.moved.push(stepId)
        if (jira.onMove) return jira.onMove()
        jira.state = STEPS.find((step) => step.id === stepId)?.to ?? jira.state
      },
    },
    log: {
      record: async (_project, change) => {
        log.push(change)
      },
      of: async () => log,
    },
    access: async (_project, person) =>
      person.id === PAOLA.id ? { config: CONFIG, secret: 'token' } : null,
    clock: { now: () => new Date('2026-11-21T10:00:00Z') },
  })
  return { changes, jira, log }
}

const PROPOSAL = { key: 'AUR-1', from: 'In Progress', to: 'Done' }

describe('the change of state of a ticket', () => {
  it('proposes the state as the tracker names it, and writes nothing', async () => {
    const { changes, jira, log } = setup()

    expect(await changes.propose('aurora', PAOLA, 'AUR-1', ' done ')).toEqual(PROPOSAL)
    expect(jira.moved).toEqual([])
    expect(log).toEqual([])
  })

  it('says how the change went by what the tracker says when it is read again', async () => {
    const { changes, jira } = setup()

    expect(await changes.confirm('aurora', PAOLA, PROPOSAL)).toEqual({
      ...PROPOSAL,
      outcome: 'done',
      now: 'Done',
      by: { id: PAOLA.id, name: PAOLA.name },
      at: '2026-11-21T10:00:00.000Z',
    })
    expect(jira.moved).toEqual(['31'])
    expect(await changes.history('aurora')).toHaveLength(1)
  })

  it('says not done when the tracker took the step and the ticket did not move', async () => {
    const { changes, jira } = setup()
    jira.onMove = () => undefined

    expect(await changes.confirm('aurora', PAOLA, PROPOSAL)).toMatchObject({
      outcome: 'not_done',
      now: 'In Progress',
    })
  })

  it('reads again after a refusal of the tracker: done if it did it, not done if it did not', async () => {
    const lost = setup()
    lost.jira.onMove = () => {
      lost.jira.state = 'Done'
      throw new DomainError('feed_failed')
    }
    expect(await lost.changes.confirm('aurora', PAOLA, PROPOSAL)).toMatchObject({ outcome: 'done' })

    const refused = setup()
    refused.jira.onMove = () => {
      throw new DomainError('feed_write_access_refused')
    }
    expect(await refused.changes.confirm('aurora', PAOLA, PROPOSAL)).toMatchObject({
      outcome: 'not_done',
    })
  })

  it('lets through what is not an answer of the tracker', async () => {
    const { changes, jira, log } = setup()
    jira.onMove = () => {
      throw new Error('a bug of ours')
    }

    await expect(changes.confirm('aurora', PAOLA, PROPOSAL)).rejects.toThrow('a bug of ours')
    expect(log).toEqual([])
  })

  it('sends nothing for a ticket already there, or no longer where it was seen', async () => {
    const there = setup('Done')
    expect(await there.changes.confirm('aurora', PAOLA, PROPOSAL)).toMatchObject({
      outcome: 'done',
    })
    expect(there.jira.moved).toEqual([])

    const moved = setup('To Do')
    expect(await moved.changes.confirm('aurora', PAOLA, PROPOSAL)).toMatchObject({
      outcome: 'changed_meanwhile',
      now: 'To Do',
    })
    expect(moved.jira.moved).toEqual([])
  })

  it('refuses a key that is not one, a state the ticket cannot take, and who has no credential', async () => {
    const { changes } = setup()
    const invalid = { code: 'ticket_change_invalid' }

    await expect(changes.propose('aurora', PAOLA, '../AUR-1', 'Done')).rejects.toMatchObject(
      invalid,
    )
    await expect(changes.propose('aurora', PAOLA, 'AUR-1', 'Chiuso')).rejects.toMatchObject(invalid)
    await expect(
      changes.confirm('aurora', PAOLA, { ...PROPOSAL, to: 'Chiuso' }),
    ).rejects.toMatchObject(invalid)
    const other = { ...PAOLA, id: 'u-altro' }
    await expect(changes.propose('aurora', other, 'AUR-1', 'Done')).rejects.toMatchObject({
      code: 'secret_missing',
    })
  })
})
