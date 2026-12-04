import type { EngineSettingsStore } from '@octo/application'
import { cleanEngineSettings } from '@octo/domain'
import type { OctoDatabase } from './database.ts'

/** The settings are one for the whole server: one row, always this key. */
const SERVER_ROW = 'server'

export function createPgEngineSettings(
  db: OctoDatabase,
  now = () => new Date(),
): EngineSettingsStore {
  return {
    async load() {
      const row = await db
        .selectFrom('engine_settings')
        .select('settings')
        .where('id', '=', SERVER_ROW)
        .executeTakeFirst()
      // What was kept is read as it is sent: a row written by hand is held to the same rules.
      return row ? cleanEngineSettings(row.settings) : null
    },
    async save(settings, by) {
      const values = {
        settings: JSON.stringify(settings),
        updated_by: by.email || by.id,
        updated_at: now(),
      }
      await db
        .insertInto('engine_settings')
        .values({ id: SERVER_ROW, ...values })
        .onConflict((conflict) => conflict.column('id').doUpdateSet(values))
        .execute()
    },
  }
}
