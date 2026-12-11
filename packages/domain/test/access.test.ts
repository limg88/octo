import { describe, expect, it } from 'vitest'
import {
  ACTIONS,
  allows,
  membershipsAllowing,
  membershipsByProject,
  outsideDomainOf,
  ROLES,
  strongestRole,
} from '../src/index.ts'

describe('what a role allows on a shared project', () => {
  it('lets the owner do everything a person does, and nothing of the remote reader', () => {
    expect(ACTIONS.filter((action) => !allows('owner', action))).toEqual(['project.publish'])
  })

  it('lets no person publish as the remote reader of the company system', () => {
    expect(ROLES.some((role) => allows(role, 'project.publish'))).toBe(false)
  })

  it('lets the delegate do everything but delegating', () => {
    expect(ACTIONS.filter((action) => allows('delegate', action))).toEqual([
      'project.see',
      'project.work',
      'project.configure',
    ])
  })

  it('lets only the owner archive the project and bring it back', () => {
    expect(ROLES.filter((role) => allows(role, 'project.archive'))).toEqual(['owner'])
    expect(ROLES.filter((role) => allows(role, 'project.codes'))).toEqual(['owner'])
  })

  it('lets the BU manager see the project and nothing else', () => {
    expect(ACTIONS.filter((action) => allows('bu_manager', action))).toEqual(['project.see'])
  })
})

describe('the roles a person has', () => {
  it('counts the strongest one on each project', () => {
    expect(strongestRole(['bu_manager', 'delegate'])).toBe('delegate')
    expect(strongestRole(['delegate', 'owner'])).toBe('owner')
    expect(strongestRole([])).toBeNull()
    expect(
      membershipsByProject([
        { projectId: 'aurora', role: 'bu_manager' },
        { projectId: 'aurora', role: 'owner' },
        { projectId: 'boreale', role: 'bu_manager' },
      ]),
    ).toEqual([
      { projectId: 'aurora', role: 'owner' },
      { projectId: 'boreale', role: 'bu_manager' },
    ])
  })

  it('gives the projects where an action is allowed', () => {
    const memberships = [
      { projectId: 'aurora', role: 'owner' },
      { projectId: 'boreale', role: 'bu_manager' },
      { projectId: 'cometa', role: 'delegate' },
    ] as const
    expect(membershipsAllowing(memberships, 'project.work').map((m) => m.projectId)).toEqual([
      'aurora',
      'cometa',
    ])
    expect(membershipsAllowing(memberships, 'project.delegate').map((m) => m.projectId)).toEqual([
      'aurora',
    ])
    expect(membershipsAllowing([], 'project.see')).toEqual([])
  })
})

describe('the domain of the address of a delegate', () => {
  it('is another one when it differs from that of who delegates, whatever the case', () => {
    expect(outsideDomainOf('pm@Example.test', 'marco@Example.org')).toBe('example.org')
    expect(outsideDomainOf('pm@Example.test', ' Marco@EXAMPLE.TEST ')).toBeNull()
  })

  it('is said of nothing that cannot be compared: no address typed yet, or none of who delegates', () => {
    expect(outsideDomainOf('pm@example.test', 'marco@')).toBeNull()
    expect(outsideDomainOf('', 'marco@example.org')).toBeNull()
    expect(outsideDomainOf('paola', 'marco@example.org')).toBeNull()
  })
})
