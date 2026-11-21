import { type Kysely, type Migration, Migrator, sql } from 'kysely'
import type { OctoDatabase } from './database.ts'

/** The audit log is written and never changed: the database itself refuses. */
const AUDIT_IS_APPEND_ONLY = sql`
  CREATE FUNCTION audit_event_is_append_only() RETURNS trigger AS $$
  BEGIN
    RAISE EXCEPTION 'audit_event is append-only';
  END;
  $$ LANGUAGE plpgsql;
  CREATE TRIGGER audit_event_append_only
    BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_event
    FOR EACH STATEMENT EXECUTE FUNCTION audit_event_is_append_only();
`

/** Every change of the tables, in the order it was made: a name is never reused or edited. */
const MIGRATIONS: Record<string, Migration> = {
  '0001_projects_owners_audit': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('shared_project')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('name', 'text', (column) => column.notNull())
        .addColumn('codes', sql`text[]`, (column) => column.notNull())
        .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
        .execute()
      await db.schema
        .createTable('project_owner')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('email', 'text', (column) => column.notNull())
        .addColumn('read_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
        .addPrimaryKeyConstraint('project_owner_pk', ['project_id', 'email'])
        .execute()
      await db.schema
        .createIndex('project_owner_email')
        .on('project_owner')
        .column('email')
        .execute()
      await db.schema
        .createTable('audit_event')
        .addColumn('id', 'bigserial', (column) => column.primaryKey())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addColumn('person_id', 'text', (column) => column.notNull())
        .addColumn('person_name', 'text', (column) => column.notNull())
        .addColumn('action', 'text', (column) => column.notNull())
        .addColumn('project_id', 'text')
        .addColumn('outcome', 'text', (column) => column.notNull())
        .execute()
      await AUDIT_IS_APPEND_ONLY.execute(db)
    },
  },
}

/** Brings the tables to what this version of the server expects; throws when a step fails. */
export async function migrate(db: OctoDatabase): Promise<string[]> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => MIGRATIONS } })
  const { error, results } = await migrator.migrateToLatest()
  if (error) throw error
  return (results ?? []).map((result) => result.migrationName)
}
