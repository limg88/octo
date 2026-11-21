import type { AuditLog, SharedProjects } from '@octo/application'
import type { OctoDatabase } from './database.ts'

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
        .select(['id', 'name', 'codes', 'bu'])
        .where('id', 'in', [...ids])
        .orderBy('name')
        .execute()
    },
    all() {
      return db
        .selectFrom('shared_project')
        .select(['id', 'name', 'codes', 'bu'])
        .orderBy('name')
        .execute()
    },
  }
}
