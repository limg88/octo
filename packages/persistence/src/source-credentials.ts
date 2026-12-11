import type {
  ReadingLog,
  ServiceLinks,
  SourceCredentials,
  TicketChangeLog,
  TicketEvents,
} from '@octo/application'
import type {
  DomainErrorCode,
  FieldPrecedence,
  Identity,
  ReadingOutcome,
  ServerSource,
  TicketChangeOutcome,
  TicketEvent,
  TicketOrigin,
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

/**
 * Whether somebody gave the server a credential for a source of a project. Nothing sealed is
 * read: it is asked by what only shows the state of a source, and holds no key.
 */
export const createPgCredentialHeld =
  (db: OctoDatabase) =>
  async (projectId: string, source: string): Promise<boolean> => {
    const row = await db
      .selectFrom('source_credential')
      .select('person_id')
      .where('project_id', '=', projectId)
      .where('source', '=', source)
      .executeTakeFirst()
    return row !== undefined
  }

/**
 * The links of the people to the services they sign in to, on Postgres: what a link keeps is
 * sealed whole, tokens and all. The state of a sign-in under way is written beside it in clear,
 * to find whose it is when the service sends the person back: it opens nothing by itself.
 */
export function createPgServiceLinks(db: OctoDatabase, cipher: SecretCipher): ServiceLinks {
  return {
    async load(service, personId) {
      const row = await db
        .selectFrom('service_link')
        .select('sealed')
        .where('service', '=', service)
        .where('person_id', '=', personId)
        .executeTakeFirst()
      return row ? cipher.open(row.sealed) : null
    },

    async save(service, person, kept) {
      const written = {
        person: JSON.stringify(person),
        sealed: cipher.seal(kept.state),
        linked: kept.linked,
        pending_state: kept.pending,
      }
      await db
        .insertInto('service_link')
        .values({ service, person_id: person.id, at: new Date(), ...written })
        .onConflict((conflict) => conflict.columns(['service', 'person_id']).doUpdateSet(written))
        .execute()
    },

    async remove(service, personId) {
      await db
        .deleteFrom('service_link')
        .where('service', '=', service)
        .where('person_id', '=', personId)
        .execute()
    },

    async holders(service) {
      const rows = await db
        .selectFrom('service_link')
        .select('person')
        .where('service', '=', service)
        .where('linked', '=', true)
        .orderBy('at')
        .execute()
      return rows.map((row) => row.person as Identity)
    },

    async signingIn(service, state) {
      if (state === '') return null
      const row = await db
        .selectFrom('service_link')
        .select('person')
        .where('service', '=', service)
        .where('pending_state', '=', state)
        .executeTakeFirst()
      return row ? (row.person as Identity) : null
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
        feed: row.feed as ServerSource,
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

/** What the sources said of the tickets of the shared projects, on Postgres. */
export function createPgTicketEvents(db: OctoDatabase): TicketEvents {
  return {
    async add(projectId, events) {
      if (events.length === 0) return 0
      // The same event twice in one batch is one: the database would refuse the pair.
      const once = new Map(events.map((event) => [`${event.origin}/${event.id}`, event]))
      const added = await db
        .insertInto('ticket_event')
        .values(
          [...once.values()].map((event) => ({
            project_id: projectId,
            origin: event.origin,
            id: event.id,
            key: event.key,
            at: event.at === null ? null : new Date(event.at),
            acquired_at: new Date(event.acquiredAt),
            fields: JSON.stringify(event.fields),
          })),
        )
        .onConflict((conflict) => conflict.doNothing())
        .returning('id')
        .execute()
      return added.length
    },

    async of(projectId) {
      const rows = await db
        .selectFrom('ticket_event')
        .selectAll()
        .where('project_id', '=', projectId)
        .orderBy('acquired_at')
        .execute()
      return rows.map((row) => ({
        id: row.id,
        origin: row.origin as TicketOrigin,
        key: row.key,
        at: row.at?.toISOString() ?? null,
        acquiredAt: row.acquired_at.toISOString(),
        fields: row.fields as TicketEvent['fields'],
      }))
    },

    async precedence(projectId) {
      const row = await db
        .selectFrom('ticket_precedence')
        .select('value')
        .where('project_id', '=', projectId)
        .executeTakeFirst()
      return (row?.value as FieldPrecedence | undefined) ?? null
    },

    async notifiers(projectId) {
      const row = await db
        .selectFrom('ticket_precedence')
        .select('notifiers')
        .where('project_id', '=', projectId)
        .executeTakeFirst()
      return (row?.notifiers as string[] | undefined) ?? []
    },

    async setNotifiers(projectId, notifiers) {
      const kept = JSON.stringify(notifiers)
      await db
        .insertInto('ticket_precedence')
        .values({ project_id: projectId, value: null, notifiers: kept })
        .onConflict((conflict) => conflict.column('project_id').doUpdateSet({ notifiers: kept }))
        .execute()
    },

    async setPrecedence(projectId, precedence) {
      const value = JSON.stringify(precedence)
      await db
        .insertInto('ticket_precedence')
        .values({ project_id: projectId, value })
        .onConflict((conflict) => conflict.column('project_id').doUpdateSet({ value }))
        .execute()
    },
  }
}
