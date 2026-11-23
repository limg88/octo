import type { ModelRequest, ModelRequestState, ModelRequests } from '@octo/application'
import type { DomainErrorCode, Identity, Role } from '@octo/domain'
import type { Selectable } from 'kysely'
import type { Database, OctoDatabase } from './database.ts'

const DONE = 'done'
const RUNNING = 'running'

const requestOf = (row: Selectable<Database['model_request']>): ModelRequest => ({
  id: row.id,
  projectId: row.project_id,
  person: row.person as Identity,
  role: row.role as Role,
  kind: row.kind,
  input: row.input,
  askedAt: row.asked_at.toISOString(),
})

/** The requests to Claude beside the pages of the shared projects, on Postgres. */
export function createPgModelRequests(db: OctoDatabase): ModelRequests {
  const one = (projectId: string, id: string) =>
    db.updateTable('model_request').where('project_id', '=', projectId).where('id', '=', id)

  return {
    async queue(request) {
      await db
        .insertInto('model_request')
        .values({
          project_id: request.projectId,
          id: request.id,
          person_id: request.person.id,
          person: JSON.stringify(request.person),
          role: request.role,
          kind: request.kind,
          input: JSON.stringify(request.input),
          asked_at: new Date(request.askedAt),
        })
        .execute()
    },

    async find(projectId, id) {
      const row = await db
        .selectFrom('model_request')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .executeTakeFirst()
      if (!row) return null
      return {
        request: requestOf(row),
        status: row.status as ModelRequestState['status'],
        result: row.result,
        error: row.error as DomainErrorCode | null,
      }
    },

    async running(projectId, id) {
      // A run told as started after its outcome was written does not bring it back in line.
      await one(projectId, id).set({ status: RUNNING }).where('status', '!=', DONE).execute()
    },

    async finish(projectId, id, outcome) {
      await one(projectId, id)
        .set(
          'result' in outcome
            ? { status: DONE, result: JSON.stringify(outcome.result), error: null }
            : { status: DONE, result: null, error: outcome.error },
        )
        .execute()
    },

    async waiting(projectId, kind, since) {
      const row = await db
        .selectFrom('model_request')
        .select('id')
        .where('project_id', '=', projectId)
        .where('kind', '=', kind)
        .where('status', '!=', DONE)
        .where('asked_at', '>=', since)
        .executeTakeFirst()
      return row !== undefined
    },

    async forgotten(before) {
      const rows = await db
        .selectFrom('model_request')
        .selectAll()
        .where('status', '=', 'queued')
        .where('asked_at', '<', before)
        .execute()
      return rows.map(requestOf)
    },

    async interrupted() {
      const rows = await db
        .selectFrom('model_request')
        .selectAll()
        .where('status', '=', RUNNING)
        .execute()
      return rows.map(requestOf)
    },
  }
}
