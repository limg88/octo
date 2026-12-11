import {
  type ModelRequest,
  type ModelRequestState,
  type ModelRequests,
  READING_KIND_PREFIX,
} from '@octo/application'
import type { DomainErrorCode, Identity, Role } from '@octo/domain'
import type { Selectable } from 'kysely'
import type { Database, OctoDatabase } from './database.ts'

const DONE = 'done'
const RUNNING = 'running'
const QUEUED = 'queued'

const requestOf = (row: Selectable<Database['model_request']>): ModelRequest => ({
  id: row.id,
  projectId: row.project_id,
  person: row.person as Identity,
  role: row.role as Role,
  kind: row.kind,
  input: row.input,
  askedAt: row.asked_at.toISOString(),
})

/** What the table keeps: what was asked of the model, and the readings the pages asked for. */
export type RequestScope = 'model' | 'readings'

/**
 * The requests kept with their outcome beside the pages of the shared projects, on Postgres:
 * those to Claude, or (`readings`) the readings asked from a page. Each of the two closes what
 * was lost or left running only among its own: a reading is never counted as a run of the model.
 */
export function createPgModelRequests(
  db: OctoDatabase,
  scope: RequestScope = 'model',
): ModelRequests {
  const one = (projectId: string, id: string) =>
    db.updateTable('model_request').where('project_id', '=', projectId).where('id', '=', id)
  const readings = `${READING_KIND_PREFIX}%`
  const OWN = scope === 'readings' ? 'like' : 'not like'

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
      // Taken only from the line: one already running, ended or closed as lost is not run again.
      const taken = await one(projectId, id)
        .set({ status: RUNNING })
        .where('status', '=', QUEUED)
        .returning('id')
        .execute()
      return taken.length > 0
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
        .where((is) =>
          is.or([
            is('status', '=', RUNNING),
            is.and([is('status', '=', QUEUED), is('asked_at', '>=', since)]),
          ]),
        )
        .executeTakeFirst()
      return row !== undefined
    },

    async forget(before, error) {
      const rows = await db
        .updateTable('model_request')
        .set({ status: DONE, result: null, error })
        .where('status', '=', QUEUED)
        .where('asked_at', '<', before)
        .where('kind', OWN, readings)
        .returningAll()
        .execute()
      return rows.map(requestOf)
    },

    async interrupted() {
      const rows = await db
        .selectFrom('model_request')
        .selectAll()
        .where('status', '=', RUNNING)
        .where('kind', OWN, readings)
        .execute()
      return rows.map(requestOf)
    },

    async pending(projectId, kind) {
      const row = await db
        .selectFrom('model_request')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('kind', '=', kind)
        .where('status', 'in', [QUEUED, RUNNING])
        .orderBy('asked_at')
        .executeTakeFirst()
      return row ? requestOf(row) : null
    },
  }
}
