import {
  type Action,
  DomainError,
  type Membership,
  membershipsAllowing,
  type Role,
  type SharedProject,
} from '@octo/domain'
import type { AuditLog, Caller, Memberships, SharedProjects } from './ports.ts'

/**
 * Where the server decides who may do what. Every operation names the action it needs and asks
 * here, at every request: a role taken back stops counting at once, and no handler decides by
 * itself. Every decision is written in the audit log.
 */
export type AccessPolicy = {
  /** The projects where the person may do the action, each with the role that allows it. */
  allowed(caller: Caller, action: Action): Promise<Membership[]>
  /** The role that lets the person do the action on the project; `access_denied` without one. */
  require(caller: Caller, action: Action, projectId: string): Promise<Role>
}

export type AccessPolicyDeps = { memberships: Memberships; audit: AuditLog; now: () => Date }

export function createAccessPolicy(deps: AccessPolicyDeps): AccessPolicy {
  const decided = (
    caller: Caller,
    action: Action,
    projectId: string | null,
    outcome: 'allowed' | 'denied',
  ): Promise<void> =>
    deps.audit.record({
      at: deps.now(),
      personId: caller.identity.id,
      personName: caller.identity.name,
      action,
      projectId,
      outcome,
    })

  const allowedTo = async (caller: Caller, action: Action): Promise<Membership[]> =>
    membershipsAllowing(await deps.memberships.of(caller.identity, caller.roles), action)

  return {
    async allowed(caller, action) {
      const memberships = await allowedTo(caller, action)
      await decided(caller, action, null, 'allowed')
      return memberships
    },
    async require(caller, action, projectId) {
      const memberships = await allowedTo(caller, action)
      const held = memberships.find((membership) => membership.projectId === projectId)
      await decided(caller, action, projectId, held ? 'allowed' : 'denied')
      // A project that does not exist and one the person has no role on are told the same way.
      if (!held) throw new DomainError('access_denied')
      return held.role
    },
  }
}

/** A shared project as the person who asks sees it: with the role they have on it. */
export type SharedProjectView = SharedProject & { role: Role }

/**
 * The shared projects of what the policy granted, by name, each with the role granted. A granted
 * project that is no longer there is left out.
 */
export async function sharedProjectsOf(
  projects: Pick<SharedProjects, 'byIds'>,
  granted: readonly Membership[],
): Promise<SharedProjectView[]> {
  const roles = new Map(granted.map(({ projectId, role }) => [projectId, role]))
  const found = await projects.byIds([...roles.keys()])
  return found.flatMap((project) => {
    const role = roles.get(project.id)
    return role ? [{ ...project, role }] : []
  })
}
