import type { AuditLog, Memberships, SharedProjects } from '@octo/application'
import { signInAddressOf } from '@octo/domain'
import type { OctoDatabase } from './database.ts'

/**
 * The roles of a person, from the database. Today only the owners the company system names, by
 * the address they sign in with, never by the mail address a token carries, which the
 * organization does not vouch for; delegations and the BU come with their increment.
 */
export function createPgMemberships(db: OctoDatabase): Memberships {
  return {
    async of(identity) {
      const address = signInAddressOf(identity)
      if (address === null) return []
      const rows = await db
        .selectFrom('project_owner')
        .select('project_id')
        .distinct()
        .where('email', '=', address)
        .execute()
      return rows.map((row) => ({ projectId: row.project_id, role: 'owner' as const }))
    },
  }
}

export function createPgAuditLog(db: OctoDatabase): AuditLog {
  return {
    async record(event) {
      await db
        .insertInto('audit_event')
        .values({
          at: event.at,
          person_id: event.personId,
          person_name: event.personName,
          action: event.action,
          project_id: event.projectId,
          outcome: event.outcome,
        })
        .execute()
    },
  }
}

export function createPgSharedProjects(db: OctoDatabase): SharedProjects {
  return {
    async byIds(ids) {
      if (ids.length === 0) return []
      return db
        .selectFrom('shared_project')
        .select(['id', 'name', 'codes'])
        .where('id', 'in', [...ids])
        .orderBy('name')
        .execute()
    },
    all() {
      return db
        .selectFrom('shared_project')
        .select(['id', 'name', 'codes'])
        .orderBy('name')
        .execute()
    },
  }
}
