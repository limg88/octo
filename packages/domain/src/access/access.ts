/** What a person is on a shared project. A person with no role does not see the project at all. */
export const ROLES = ['owner', 'delegate', 'bu_manager'] as const
export type Role = (typeof ROLES)[number]

/**
 * What an operation of the server asks to be allowed to do on a project:
 * - `project.see`: that it exists, its sheet and its indicators;
 * - `project.work`: its documents, «Chiedi» and every working function, «Commessa» included;
 * - `project.configure`: what Octo is set with on the project, and bringing a whole project in;
 * - `project.delegate`: giving and taking back a delegation;
 * - `project.archive`: taking the project off every list, and bringing it back;
 * - `project.codes`: changing its project codes, which say whose the project is;
 * - `project.publish`: what the remote reader of the company system does, and no person.
 */
export const ACTIONS = [
  'project.see',
  'project.work',
  'project.configure',
  'project.delegate',
  'project.archive',
  'project.codes',
  'project.publish',
] as const
export type Action = (typeof ACTIONS)[number]

/**
 * The owner does everything; the delegate everything but delegating, archiving and changing the
 * codes; the BU manager
 * only sees.
 */
const ALLOWED: Record<Role, readonly Action[]> = {
  owner: [
    'project.see',
    'project.work',
    'project.configure',
    'project.delegate',
    'project.archive',
    'project.codes',
  ],
  delegate: ['project.see', 'project.work', 'project.configure'],
  bu_manager: ['project.see'],
}

export function allows(role: Role, action: Action): boolean {
  return ALLOWED[role].includes(action)
}

/** A role a person has on a project, whatever gave it: the company system, a delegation, the BU. */
export type Membership = { projectId: string; role: Role }

/** The role that lets a person do the most, among those they have on a project; null with none. */
export function strongestRole(roles: readonly Role[]): Role | null {
  return ROLES.find((role) => roles.includes(role)) ?? null
}

/** One membership for each project, with the strongest role the person has there. */
export function membershipsByProject(memberships: readonly Membership[]): Membership[] {
  const roles = new Map<string, Role[]>()
  for (const { projectId, role } of memberships) {
    roles.set(projectId, [...(roles.get(projectId) ?? []), role])
  }
  return [...roles].flatMap(([projectId, held]) => {
    const role = strongestRole(held)
    return role === null ? [] : [{ projectId, role }]
  })
}

/** The projects where the person may do the action, each with the role that allows it. */
export function membershipsAllowing(
  memberships: readonly Membership[],
  action: Action,
): Membership[] {
  return membershipsByProject(memberships).filter(({ role }) => allows(role, action))
}

/** A project that lives on the server, shared by the people who have a role on it. */
export type SharedProject = {
  id: string
  name: string
  /** Its project codes in the company system: who manages one of them owns the project. */
  codes: readonly string[]
  /** The business unit it is of, as its owner named it; absent or null: of none. */
  bu?: string | null | undefined
  /** Taken off every list by its owner: kept, read by nobody, until brought back. */
  archived?: true | undefined
}
