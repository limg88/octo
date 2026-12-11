import type { KeptDocuments } from '@octo/application'
import type { OctoDatabase } from './database.ts'

/** What an owner keeps of the projects, in the database; the server is the owner ''. */
export function createPgKeptDocuments(
  db: OctoDatabase,
  owner: string,
  now = () => new Date(),
): KeptDocuments {
  return {
    async read(projectId, area) {
      const row = await db
        .selectFrom('kept_document')
        .select('value')
        .where('owner', '=', owner)
        .where('project_id', '=', projectId)
        .where('area', '=', area)
        .executeTakeFirst()
      return row?.value ?? null
    },
    async write(projectId, area, value) {
      const values = { value: JSON.stringify(value), updated_at: now() }
      await db
        .insertInto('kept_document')
        .values({ owner, project_id: projectId, area, ...values })
        .onConflict((conflict) =>
          conflict.columns(['owner', 'project_id', 'area']).doUpdateSet(values),
        )
        .execute()
    },
    async removeProject(projectId) {
      await db
        .deleteFrom('kept_document')
        .where('owner', '=', owner)
        .where('project_id', '=', projectId)
        .execute()
    },
  }
}
