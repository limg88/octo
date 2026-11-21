import type { AgentProgress, AskedQuestion, AskedQuestions, AskedState } from '@octo/application'
import type { QuestionRecord, Role } from '@octo/domain'
import type { Selectable } from 'kysely'
import type { Database, OctoDatabase } from './database.ts'

const DONE = 'done'
const RUNNING = 'running'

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
      if (!row) return null
      return {
        asked: askedOf(row),
        status: row.status as AskedState['status'],
        progress: row.progress as AgentProgress | null,
        record: row.record as QuestionRecord | null,
      }
    },

    async running(projectId, id, progress) {
      // A step told after the outcome was written does not bring the question back in line.
      await one(projectId, id)
        .set({ status: RUNNING, progress: progress === null ? null : JSON.stringify(progress) })
        .where('status', '!=', DONE)
        .execute()
    },

    async finish(projectId, id, record) {
      await one(projectId, id)
        .set({ status: DONE, progress: null, record: JSON.stringify(record) })
        .execute()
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
        .where('status', '=', RUNNING)
        .execute()
      return rows.map(askedOf)
    },
  }
}
