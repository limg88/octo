import type { SharedRecords } from '@octo/application'
import type { Author, HistoryEntry, Versioned, WritingKind } from '@octo/domain'
import type { Selectable, Transaction } from 'kysely'
import type { Database, OctoDatabase } from './database.ts'

type By = { author: Author; at: Date; how: WritingKind; over: Author | null }

const versionedOf = (row: Selectable<Database['shared_record']>): Versioned<unknown> => ({
  id: row.id,
  value: row.value,
  version: row.version,
  author: { id: row.author_id, name: row.author_name },
  at: row.at.toISOString(),
})

/** The shared state of the projects on Postgres: each record with its version and its history. */
export function createPgSharedRecords(db: OctoDatabase): SharedRecords {
  const remember = (
    transaction: Transaction<Database> | OctoDatabase,
    projectId: string,
    kind: string,
    entry: Pick<Versioned<unknown>, 'id' | 'value' | 'version'>,
    by: By,
  ) =>
    transaction
      .insertInto('shared_record_history')
      .values({
        project_id: projectId,
        kind,
        id: entry.id,
        version: entry.version,
        value: JSON.stringify(entry.value),
        author_id: by.author.id,
        author_name: by.author.name,
        at: by.at,
        how: by.how,
        over_id: by.over?.id ?? null,
        over_name: by.over?.name ?? null,
      })
      .execute()

  return {
    async list(projectId, kind) {
      const rows = await db
        .selectFrom('shared_record')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('kind', '=', kind)
        .orderBy('id')
        .execute()
      return rows.map(versionedOf)
    },

    write(projectId, kind, record, by) {
      const version = record.expected + 1
      const written = {
        version,
        value: JSON.stringify(record.value),
        author_id: by.author.id,
        author_name: by.author.name,
        at: by.at,
      }
      return db.transaction().execute(async (transaction) => {
        // One statement decides: the row is written only if it is still where its author read it.
        const row =
          record.expected === 0
            ? await transaction
                .insertInto('shared_record')
                .values({ project_id: projectId, kind, id: record.id, ...written })
                .onConflict((conflict) => conflict.doNothing())
                .returningAll()
                .executeTakeFirst()
            : await transaction
                .updateTable('shared_record')
                .set(written)
                .where('project_id', '=', projectId)
                .where('kind', '=', kind)
                .where('id', '=', record.id)
                .where('version', '=', record.expected)
                .returningAll()
                .executeTakeFirst()
        if (!row) return null
        await remember(transaction, projectId, kind, { ...record, version }, by)
        return versionedOf(row)
      })
    },

    remove(projectId, kind, record, by) {
      return db.transaction().execute(async (transaction) => {
        const gone = await transaction
          .deleteFrom('shared_record')
          .where('project_id', '=', projectId)
          .where('kind', '=', kind)
          .where('id', '=', record.id)
          .where('version', '=', record.expected)
          .returningAll()
          .executeTakeFirst()
        if (!gone) return false
        // The record is gone; who took it away, and what it was, stay in its history.
        await remember(transaction, projectId, kind, versionedOf(gone), {
          ...by,
          how: 'removed',
          over: null,
        })
        return true
      })
    },

    async note(projectId, kind, entry, by) {
      await remember(db, projectId, kind, entry, by)
    },

    async history(projectId, kind, id) {
      const rows = await db
        .selectFrom('shared_record_history')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('kind', '=', kind)
        .where('id', '=', id)
        .orderBy('entry')
        .execute()
      return rows.map(
        (row): HistoryEntry<unknown> => ({
          ...versionedOf(row),
          how: row.how as WritingKind,
          over: row.over_id === null ? null : { id: row.over_id, name: row.over_name ?? '' },
        }),
      )
    },
  }
}
