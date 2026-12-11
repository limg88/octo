import type { DomainError, Identity, Membership, SharedProject } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { type AuditEvent, type Caller, createAccessPolicy, sharedProjectsOf } from '../src/index.ts'

const NOW = new Date('2026-11-21T10:00:00Z')
const person = (id: string, name: string): Identity => ({
  id,
  name,
  username: `${id}@example.test`,
  email: `${id}@example.test`,
  tenant: 't-1',
})
const PAOLA: Caller = { identity: person('paola', 'Paola Verdi'), roles: [] }
const MARCO: Caller = { identity: person('marco', 'Marco Neri'), roles: [] }
const PROJECTS: SharedProject[] = [
  { id: 'aurora', name: 'Aurora', codes: ['AUR-1'] },
  { id: 'boreale', name: 'Boreale', codes: [] },
]

function setup(held: Record<string, Membership[]>) {
  const events: AuditEvent[] = []
  const policy = createAccessPolicy({
    memberships: { of: async (identity) => held[identity.id] ?? [] },
    audit: {
      record: async (event) => {
        events.push(event)
      },
    },
    now: () => NOW,
  })
  const projects = {
    byIds: async (ids: readonly string[]) => PROJECTS.filter((project) => ids.includes(project.id)),
  }
  return { projects, policy, events }
}

const codeOf = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'no failure',
    (error: DomainError) => error.code,
  )

describe('the shared projects a person sees', () => {
  it('are those they have a role on, with the role', async () => {
    const { projects, policy } = setup({ paola: [{ projectId: 'aurora', role: 'owner' }] })

    expect(await sharedProjectsOf(projects, await policy.allowed(PAOLA, 'project.see'))).toEqual([
      { id: 'aurora', name: 'Aurora', codes: ['AUR-1'], role: 'owner' },
    ])
  })

  it('are none for a person with no role', async () => {
    const { projects, policy } = setup({ paola: [{ projectId: 'aurora', role: 'owner' }] })

    expect(await sharedProjectsOf(projects, await policy.allowed(MARCO, 'project.see'))).toEqual([])
  })

  it('leave out a project that is no longer there', async () => {
    const { projects } = setup({})

    expect(await sharedProjectsOf(projects, [{ projectId: 'sparito', role: 'owner' }])).toEqual([])
  })
})

describe('the access policy', () => {
  it('opens a project only to who has a role on it', async () => {
    const { policy } = setup({ paola: [{ projectId: 'aurora', role: 'delegate' }] })

    expect(await policy.require(PAOLA, 'project.see', 'aurora')).toBe('delegate')
    expect(await codeOf(policy.require(MARCO, 'project.see', 'aurora'))).toBe('access_denied')
    expect(await codeOf(policy.require(PAOLA, 'project.see', 'boreale'))).toBe('access_denied')
  })

  it('refuses an action the role does not allow', async () => {
    const { policy } = setup({ paola: [{ projectId: 'aurora', role: 'bu_manager' }] })

    expect(await policy.require(PAOLA, 'project.see', 'aurora')).toBe('bu_manager')
    expect(await codeOf(policy.require(PAOLA, 'project.work', 'aurora'))).toBe('access_denied')
  })

  it('writes every decision: who, what, on which project, how it ended', async () => {
    const { policy, events } = setup({ paola: [{ projectId: 'aurora', role: 'owner' }] })

    await policy.allowed(PAOLA, 'project.see')
    await policy.require(PAOLA, 'project.work', 'aurora')
    await policy.require(MARCO, 'project.work', 'aurora').catch(() => undefined)

    expect(events).toEqual([
      {
        at: NOW,
        personId: 'paola',
        personName: 'Paola Verdi',
        action: 'project.see',
        projectId: null,
        outcome: 'allowed',
      },
      {
        at: NOW,
        personId: 'paola',
        personName: 'Paola Verdi',
        action: 'project.work',
        projectId: 'aurora',
        outcome: 'allowed',
      },
      {
        at: NOW,
        personId: 'marco',
        personName: 'Marco Neri',
        action: 'project.work',
        projectId: 'aurora',
        outcome: 'denied',
      },
    ])
  })
})
