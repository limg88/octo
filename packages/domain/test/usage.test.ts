import { describe, expect, it } from 'vitest'
import {
  countedCost,
  excludedFromRun,
  fitsBudget,
  HISTORY_FOLDER,
  isUncitablePath,
  mayHaveSpent,
  PRIVATE_FOLDER,
  usageMonthOf,
} from '../src/index.ts'

const BUDGET = { monthlyCapUsd: 10, reservationUsd: 0.5 }

describe('the budget of a person', () => {
  it('has room for a run until what is spent and what the run sets aside pass the cap', () => {
    expect(fitsBudget(0, BUDGET)).toBe(true)
    expect(fitsBudget(9.5, BUDGET)).toBe(true)
    expect(fitsBudget(9.51, BUDGET)).toBe(false)
  })

  it('counts a run for what it says it cost, and for what was set aside when it does not say', () => {
    expect(countedCost(0.03, BUDGET)).toBe(0.03)
    expect(countedCost(0, BUDGET)).toBe(0)
    expect(countedCost(null, BUDGET)).toBe(0.5)
    expect(countedCost(undefined, BUDGET)).toBe(0.5)
  })

  it('counts a run handed to the model whatever its outcome, but for what stops before the model', () => {
    expect(mayHaveSpent(null)).toBe(true)
    expect(mayHaveSpent('agent_failed')).toBe(true)
    expect(mayHaveSpent('agent_limit_reached')).toBe(true)
    expect(mayHaveSpent('agent_not_signed_in')).toBe(false)
    expect(mayHaveSpent('fence_unavailable')).toBe(false)
  })

  it('counts by the month of the calendar, in UTC', () => {
    expect(usageMonthOf(new Date('2026-12-31T23:59:59Z'))).toEqual({
      from: new Date('2026-12-01T00:00:00Z'),
      to: new Date('2027-01-01T00:00:00Z'),
    })
  })
})

describe('what a run may reach of a project', () => {
  const internal = { role: 'owner', destination: 'interna' } as const

  it('reaches every source of the project for who works on it', () => {
    expect(excludedFromRun('wiki/stato.md', undefined, internal)).toBe(false)
    expect(excludedFromRun('wiki/stato.md', 'interna', { ...internal, role: 'delegate' })).toBe(
      false,
    )
  })

  it('reaches nothing for who may only see that the project exists', () => {
    expect(excludedFromRun('wiki/stato.md', 'cliente', { ...internal, role: 'bu_manager' })).toBe(
      true,
    )
  })

  it('never sends the provider the private folder, nor what the owner keeps from it', () => {
    expect(excludedFromRun(`${PRIVATE_FOLDER}/compensi.md`, undefined, internal)).toBe(true)
    expect(excludedFromRun(PRIVATE_FOLDER, undefined, internal)).toBe(true)
    // A name that only starts the same way is another folder.
    expect(excludedFromRun(`${PRIVATE_FOLDER}-altro/nota.md`, undefined, internal)).toBe(false)
    const kept = { ...internal, unsendable: ['contratti'] }
    expect(excludedFromRun('contratti/quadro.md', undefined, kept)).toBe(true)
    expect(excludedFromRun('wiki/contratti.md', undefined, kept)).toBe(false)
  })

  it('never reaches what is never a source: the history of who brought the project, the settings', () => {
    expect(excludedFromRun(`${HISTORY_FOLDER}/2026-11.jsonl`, undefined, internal)).toBe(true)
    expect(isUncitablePath(`${HISTORY_FOLDER}/2026-11.jsonl`)).toBe(true)
    expect(isUncitablePath(HISTORY_FOLDER)).toBe(true)
    expect(isUncitablePath('wiki/stato.md')).toBe(false)
    expect(isUncitablePath(`${HISTORY_FOLDER}-vecchia/nota.md`)).toBe(false)
  })

  it('makes a result for the client only from what is for the client', () => {
    const client = { role: 'owner', destination: 'cliente' } as const
    expect(excludedFromRun('sal/ottobre.md', 'cliente', client)).toBe(false)
    expect(excludedFromRun('wiki/stato.md', 'interna', client)).toBe(true)
    // A file nobody classed is internal.
    expect(excludedFromRun('appunti.md', undefined, client)).toBe(true)
  })
})
