import type { Identity } from '@octo/domain'

/** Who administers the server: named by the id of their sign-in, in its configuration. */
export type ServerAdmins = { isAdmin(person: Identity): boolean }

export function createServerAdmins(ids: readonly string[]): ServerAdmins {
  const admins = new Set(ids.map((id) => id.trim().toLowerCase()).filter((id) => id !== ''))
  return { isAdmin: (person) => person.id !== '' && admins.has(person.id.toLowerCase()) }
}
