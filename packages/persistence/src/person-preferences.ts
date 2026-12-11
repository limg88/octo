import type { PersonPreferences } from '@octo/application'
import type { OctoDatabase } from './database.ts'

/** The preferences of every person, one document each. */
export function createPgPersonPreferences(
  db: OctoDatabase,
  now = () => new Date(),
): PersonPreferences {
  return {
    async read(personId) {
      const row = await db
        .selectFrom('person_preference')
        .select('value')
        .where('person_id', '=', personId)
        .executeTakeFirst()
      return row?.value ?? null
    },
    async write(personId, value) {
      const values = { value: JSON.stringify(value), updated_at: now() }
      await db
        .insertInto('person_preference')
        .values({ person_id: personId, ...values })
        .onConflict((conflict) => conflict.column('person_id').doUpdateSet(values))
        .execute()
    },
  }
}
