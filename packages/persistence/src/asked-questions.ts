import type { AgentProgress, AskedQuestion, AskedQuestions, AskedState } from '@octo/application'
import type { QuestionRecord, Role } from '@octo/domain'
import type { Selectable } from 'kysely'
import type { Database, OctoDatabase } from './database.ts'

const DONE = 'done'
const RUNNING = 'running'
const QUEUED = 'queued'
const STOPPING = 'stopping'
/** A question a worker may take, or tell a step of. */
const RUNNABLE = [QUEUED, RUNNING]
/** A question a worker was answering: one asked to stop is still its to close. */
const HELD = [RUNNING, STOPPING]

const askedOf = (row: Selectable<Database['asked_question']>): AskedQuestion => ({
  id: row.id,
  projectId: row.project_id,
  person: { id: row.person_id, name: row.person_name },
  role: row.role as Role,
  question: row.question,
  conversationId: row.conversation_id,
  compute: row.compute,
  askedAt: row.asked_at.toISOString(),
})

const stateOf = (row: Selectable<Database['asked_question']>): AskedState => ({
  asked: askedOf(row),
  status: row.status as AskedState['status'],
  progress: row.progress as AgentProgress | null,
  record: row.record as QuestionRecord | null,
})

/** The questions asked of the shared projects on Postgres, each with where its run is. */
export function createPgAskedQuestions(db: OctoDatabase): AskedQuestions {
  const one = (projectId: string, id: string) =>
    db.updateTable('asked_question').where('project_id', '=', projectId).where('id', '=', id)

  return {
    async queue(asked) {
      await db
        .insertInto('asked_question')
        .values({
          project_id: asked.projectId,
          id: asked.id,
          person_id: asked.person.id,
          person_name: asked.person.name,
          role: asked.role,
          question: asked.question,
          conversation_id: asked.conversationId,
          compute: asked.compute,
          asked_at: new Date(asked.askedAt),
        })
        .execute()
    },

    async find(projectId, id) {
      const row = await db
        .selectFrom('asked_question')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .executeTakeFirst()
      return row ? stateOf(row) : null
    },

    async running(projectId, id, progress) {
      // A step told after the outcome was written, or after who asked wanted the run stopped,
      // does not bring the question back.
      const told = await one(projectId, id)
        .set({ status: RUNNING, progress: progress === null ? null : JSON.stringify(progress) })
        .where('status', 'in', RUNNABLE)
        .returning('id')
        .execute()
      return told.length > 0
    },

    async finish(projectId, id, record) {
      await one(projectId, id)
        .set({ status: DONE, progress: null, record: JSON.stringify(record) })
        .where('status', '!=', DONE)
        .execute()
    },

    async stop(projectId, id, record) {
      // Each change is of one status alone: a worker that takes the question meanwhile is seen.
      const closed = await one(projectId, id)
        .set({ status: DONE, progress: null, record: JSON.stringify(record) })
        .where('status', '=', QUEUED)
        .returning('id')
        .execute()
      if (closed.length > 0) return 'closed'
      const marked = await one(projectId, id)
        .set({ status: STOPPING })
        .where('status', 'in', HELD)
        .returning('id')
        .execute()
      return marked.length > 0 ? 'stopping' : null
    },

    async pending(projectId, personId) {
      const rows = await db
        .selectFrom('asked_question')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('person_id', '=', personId)
        .where('status', '!=', DONE)
        .orderBy('asked_at')
        .execute()
      return rows.map(stateOf)
    },

    async answered(projectId, personId) {
      const rows = await db
        .selectFrom('asked_question')
        .select('record')
        .where('project_id', '=', projectId)
        .where('person_id', '=', personId)
        .where('status', '=', DONE)
        .orderBy('asked_at')
        .execute()
      return rows.map((row) => row.record as QuestionRecord)
    },

    async interrupted() {
      const rows = await db
        .selectFrom('asked_question')
        .selectAll()
        .where('status', 'in', HELD)
        .execute()
      return rows.map(askedOf)
    },
  }
}
