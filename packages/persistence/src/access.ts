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
      const rows = await db
        .selectFrom('shared_project')
        .select(['id', 'name', 'codes', 'bu', 'archived_at'])
        .where('id', 'in', [...ids])
        .orderBy('name')
        .execute()
      return rows.map(({ archived_at, ...project }) =>
        archived_at === null ? project : { ...project, archived: true },
      )
    },
    all() {
      return db
        .selectFrom('shared_project')
        .select(['id', 'name', 'codes', 'bu'])
        .where('archived_at', 'is', null)
        .orderBy('name')
        .execute()
    },
    async archive(projectId, archived) {
      const changed = await db
        .updateTable('shared_project')
        .set({ archived_at: archived ? new Date() : null })
        .where('id', '=', projectId)
        .executeTakeFirst()
      return changed.numUpdatedRows > 0n
    },
  }
}
