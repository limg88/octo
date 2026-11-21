import type { ReadingLog, SourceCredentials, TicketChangeLog } from '@octo/application'
import type {
  DomainErrorCode,
  Identity,
  ReadingOutcome,
  ServerFeed,
  TicketChangeOutcome,
} from '@octo/domain'
import type { OctoDatabase } from './database.ts'

/** What seals a secret before it is written and opens it when it is used. */
export type SecretCipher = { seal(secret: string): string; open(sealed: string): string }

/**
 * The credentials of the sources on Postgres. Only what the cipher sealed is ever written: who
 * reads the table, or a copy of it, reads no credential.
 */
export function createPgSourceCredentials(
  db: OctoDatabase,
  cipher: SecretCipher,
): SourceCredentials {
  const one = (projectId: string, source: string, personId: string) =>
    [
      ['project_id', projectId],
      ['source', source],
      ['person_id', personId],
    ] as const

  const kept = (projectId: string, source: string, personId: string) => {
    let query = db.selectFrom('source_credential').select(['sealed', 'account'])
    for (const [column, value] of one(projectId, source, personId)) {
      query = query.where(column, '=', value)
    }
    return query.executeTakeFirst()
  }

  return {
    async set(projectId, source, person, secret, account) {
      const sealed = cipher.seal(secret)
      const at = new Date()
      await db
        .insertInto('source_credential')
        .values({
          project_id: projectId,
          source,
          person_id: person.id,
          person: JSON.stringify(person),
          account,
          sealed,
          at,
        })
        // A credential renewed keeps its place among those of the project.
        .onConflict((conflict) =>
          conflict
            .columns(['project_id', 'source', 'person_id'])
            .doUpdateSet({ sealed, account, person: JSON.stringify(person) }),
        )
        .execute()
    },

    async get(projectId, source, personId) {
      const row = await kept(projectId, source, personId)
      return row ? cipher.open(row.sealed) : null
    },

    async account(projectId, source, personId) {
      return (await kept(projectId, source, personId))?.account ?? null
    },

    async remove(projectId, source, personId) {
      let query = db.deleteFrom('source_credential')
      for (const [column, value] of one(projectId, source, personId)) {
        query = query.where(column, '=', value)
      }
      await query.execute()
    },

    async holders(projectId, source) {
      const rows = await db
        .selectFrom('source_credential')
        .select('person')
        .where('project_id', '=', projectId)
        .where('source', '=', source)
        .orderBy('at')
        .execute()
      return rows.map((row) => row.person as Identity)
    },
  }
}

/** The last reading of each feed of a project, on Postgres. */
export function createPgReadingLog(db: OctoDatabase): ReadingLog {
  return {
    async record(projectId, reading) {
      const written = {
        at: new Date(reading.at),
        outcome: reading.outcome,
        written: reading.written,
        unchanged: reading.unchanged,
        by_id: reading.by.id,
        by_name: reading.by.name,
        error: reading.error,
      }
      await db
        .insertInto('source_reading')
        .values({ project_id: projectId, feed: reading.feed, ...written })
        .onConflict((conflict) => conflict.columns(['project_id', 'feed']).doUpdateSet(written))
        .execute()
    },

    async last(projectId) {
      const rows = await db
        .selectFrom('source_reading')
        .selectAll()
        .where('project_id', '=', projectId)
        .orderBy('feed')
        .execute()
      return rows.map((row) => ({
        feed: row.feed as ServerFeed,
        at: row.at.toISOString(),
        outcome: row.outcome as ReadingOutcome,
        written: row.written,
        unchanged: row.unchanged,
        by: { id: row.by_id, name: row.by_name },
        error: row.error as DomainErrorCode | null,
      }))
    },
  }
}

/** The changes of state of the tickets of a project, on Postgres: written, never changed. */
export function createPgTicketChangeLog(db: OctoDatabase): TicketChangeLog {
  return {
    async record(projectId, change) {
      await db
        .insertInto('ticket_change')
        .values({
          project_id: projectId,
          key: change.key,
          from_state: change.from,
          to_state: change.to,
          outcome: change.outcome,
          now_state: change.now,
          by_id: change.by.id,
          by_name: change.by.name,
          at: new Date(change.at),
        })
        .execute()
    },

    async of(projectId) {
      const rows = await db
        .selectFrom('ticket_change')
        .selectAll()
        .where('project_id', '=', projectId)
        .orderBy('entry')
        .execute()
      return rows.map((row) => ({
        key: row.key,
        from: row.from_state,
        to: row.to_state,
        outcome: row.outcome as TicketChangeOutcome,
        now: row.now_state,
        by: { id: row.by_id, name: row.by_name },
        at: row.at.toISOString(),
      }))
    },
  }
}
