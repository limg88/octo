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
  '0002_acquisitions_evidence': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('acquisition')
        .addColumn('id', 'text', (column) => column.notNull())
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('source', 'text', (column) => column.notNull())
        .addColumn('mode', 'text', (column) => column.notNull())
        .addColumn('period', 'text')
        .addColumn('opened_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
        .addColumn('published_at', 'timestamptz')
        .addColumn('added', 'integer')
        .addColumn('changed', 'integer')
        .addColumn('unchanged', 'integer')
        // An id is of its project: the same id in another project is another acquisition.
        .addPrimaryKeyConstraint('acquisition_pk', ['project_id', 'id'])
        .execute()
      await db.schema
        .createTable('acquisition_part')
        .addColumn('project_id', 'text', (column) => column.notNull())
        .addColumn('acquisition_id', 'text', (column) => column.notNull())
        .addForeignKeyConstraint(
          'acquisition_part_of',
          ['project_id', 'acquisition_id'],
          'acquisition',
          ['project_id', 'id'],
          (constraint) => constraint.onDelete('cascade'),
        )
        .addColumn('path', 'text', (column) => column.notNull())
        .addColumn('sha256', 'text', (column) => column.notNull())
        .addColumn('size', 'bigint', (column) => column.notNull())
        .addPrimaryKeyConstraint('acquisition_part_pk', ['project_id', 'acquisition_id', 'path'])
        .execute()
      await db.schema
        .createTable('evidence')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('path', 'text', (column) => column.notNull())
        // Who may be sent an evidence: `interna` until a rule of its source says `cliente`.
        .addColumn('class', 'text', (column) => column.notNull().defaultTo('interna'))
        .addUniqueConstraint('evidence_path', ['project_id', 'path'])
        .execute()
      await db.schema
        .createTable('evidence_revision')
        .addColumn('evidence_id', 'text', (column) =>
          column.notNull().references('evidence.id').onDelete('cascade'),
        )
        .addColumn('revision', 'integer', (column) => column.notNull())
        .addColumn('sha256', 'text', (column) => column.notNull())
        .addColumn('size', 'bigint', (column) => column.notNull())
        .addColumn('project_id', 'text', (column) => column.notNull())
        .addColumn('acquisition_id', 'text', (column) => column.notNull())
        .addForeignKeyConstraint(
          'evidence_revision_from',
          ['project_id', 'acquisition_id'],
          'acquisition',
          ['project_id', 'id'],
        )
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addPrimaryKeyConstraint('evidence_revision_pk', ['evidence_id', 'revision'])
        .execute()
    },
  },
  '0003_shared_records': {
    async up(db: Kysely<unknown>) {
      const written = (table: string) =>
        db.schema
          .createTable(table)
          .addColumn('project_id', 'text', (column) =>
            column.notNull().references('shared_project.id').onDelete('cascade'),
          )
          .addColumn('kind', 'text', (column) => column.notNull())
          .addColumn('id', 'text', (column) => column.notNull())
          .addColumn('version', 'integer', (column) => column.notNull())
          .addColumn('value', 'jsonb', (column) => column.notNull())
          .addColumn('author_id', 'text', (column) => column.notNull())
          .addColumn('author_name', 'text', (column) => column.notNull())
          .addColumn('at', 'timestamptz', (column) => column.notNull())
      await written('shared_record')
        .addPrimaryKeyConstraint('shared_record_pk', ['project_id', 'kind', 'id'])
        .execute()
      await written('shared_record_history')
        .addColumn('entry', 'bigserial', (column) => column.primaryKey())
        .addColumn('how', 'text', (column) => column.notNull())
        .addColumn('over_id', 'text')
        .addColumn('over_name', 'text')
        .execute()
      await db.schema
        .createIndex('shared_record_history_of')
        .on('shared_record_history')
        .columns(['project_id', 'kind', 'id', 'entry'])
        .execute()
    },
  },
  '0004_asked_questions_usage': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('asked_question')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('id', 'text', (column) => column.notNull())
        .addColumn('person_id', 'text', (column) => column.notNull())
        .addColumn('person_name', 'text', (column) => column.notNull())
        .addColumn('role', 'text', (column) => column.notNull())
        .addColumn('question', 'text', (column) => column.notNull())
        .addColumn('conversation_id', 'text')
        .addColumn('compute', 'boolean', (column) => column.notNull())
        .addColumn('asked_at', 'timestamptz', (column) => column.notNull())
        .addColumn('status', 'text', (column) => column.notNull().defaultTo('queued'))
        .addColumn('progress', 'jsonb')
        .addColumn('record', 'jsonb')
        .addPrimaryKeyConstraint('asked_question_pk', ['project_id', 'id'])
        .execute()
      await db.schema
        .createIndex('asked_question_of')
        .on('asked_question')
        .columns(['project_id', 'person_id', 'asked_at'])
        .execute()
      await db.schema
        .createTable('llm_usage')
        .addColumn('run_id', 'text', (column) => column.primaryKey())
        .addColumn('person_id', 'text', (column) => column.notNull())
        .addColumn('project_id', 'text', (column) => column.notNull())
        .addColumn('purpose', 'text', (column) => column.notNull())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addColumn('reserved', 'boolean', (column) => column.notNull())
        .addColumn('model', 'text')
        .addColumn('input_tokens', 'bigint', (column) => column.notNull().defaultTo(0))
        .addColumn('output_tokens', 'bigint', (column) => column.notNull().defaultTo(0))
        .addColumn('cache_write_tokens', 'bigint', (column) => column.notNull().defaultTo(0))
        .addColumn('cache_read_tokens', 'bigint', (column) => column.notNull().defaultTo(0))
        .addColumn('cost_usd', sql`numeric(12, 6)`, (column) => column.notNull())
        .execute()
      await db.schema
        .createIndex('llm_usage_of')
        .on('llm_usage')
        .columns(['person_id', 'at'])
        .execute()
    },
  },
  '0005_source_credentials_readings': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('source_credential')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('source', 'text', (column) => column.notNull())
        .addColumn('person_id', 'text', (column) => column.notNull())
        .addColumn('person', 'jsonb', (column) => column.notNull())
        .addColumn('account', 'text')
        .addColumn('sealed', 'text', (column) => column.notNull())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addPrimaryKeyConstraint('source_credential_pk', ['project_id', 'source', 'person_id'])
        .execute()
      await db.schema
        .createTable('source_reading')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('feed', 'text', (column) => column.notNull())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addColumn('outcome', 'text', (column) => column.notNull())
        .addColumn('written', 'integer', (column) => column.notNull())
        .addColumn('unchanged', 'integer', (column) => column.notNull())
        .addColumn('by_id', 'text', (column) => column.notNull())
        .addColumn('by_name', 'text', (column) => column.notNull())
        .addColumn('error', 'text')
        .addPrimaryKeyConstraint('source_reading_pk', ['project_id', 'feed'])
        .execute()
      await db.schema
        .createTable('ticket_change')
        .addColumn('entry', 'bigserial', (column) => column.primaryKey())
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('key', 'text', (column) => column.notNull())
        .addColumn('from_state', 'text', (column) => column.notNull())
        .addColumn('to_state', 'text', (column) => column.notNull())
        .addColumn('outcome', 'text', (column) => column.notNull())
        .addColumn('now_state', 'text', (column) => column.notNull())
        .addColumn('by_id', 'text', (column) => column.notNull())
        .addColumn('by_name', 'text', (column) => column.notNull())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .execute()
    },
  },
  '0006_delegations_units_economics': {
    async up(db: Kysely<unknown>) {
      await db.schema.alterTable('shared_project').addColumn('bu', 'text').execute()
      await db.schema
        .createTable('delegation')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('delegate', 'text', (column) => column.notNull())
        .addColumn('by_id', 'text', (column) => column.notNull())
        .addColumn('by_name', 'text', (column) => column.notNull())
        .addColumn('by_address', 'text', (column) => column.notNull())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addPrimaryKeyConstraint('delegation_pk', ['project_id', 'delegate'])
        .execute()
      await db.schema.createIndex('delegation_of').on('delegation').column('delegate').execute()
      const amount = sql`numeric(16, 2)`
      await db.schema
        .createTable('project_economics')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('code', 'text', (column) => column.notNull())
        .addColumn('name', 'text', (column) => column.notNull())
        .addColumn('ordered', amount)
        .addColumn('invoiced', amount)
        .addColumn('recognized', amount)
        .addColumn('period', 'text', (column) => column.notNull())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addPrimaryKeyConstraint('project_economics_pk', ['project_id', 'code'])
        .execute()
    },
  },
  '0007_ticket_events': {
    async up(db: Kysely<unknown>) {
      const ofProject = (column: ReturnType<Kysely<unknown>['schema']['createTable']>) =>
        column.addColumn('project_id', 'text', (project) =>
          project.notNull().references('shared_project.id').onDelete('cascade'),
        )
      await ofProject(db.schema.createTable('ticket_event'))
        .addColumn('origin', 'text', (column) => column.notNull())
        .addColumn('id', 'text', (column) => column.notNull())
        .addColumn('key', 'text', (column) => column.notNull())
        .addColumn('at', 'timestamptz')
        .addColumn('acquired_at', 'timestamptz', (column) => column.notNull())
        .addColumn('fields', 'jsonb', (column) => column.notNull())
        .addPrimaryKeyConstraint('ticket_event_pk', ['project_id', 'origin', 'id'])
        .execute()
      await db.schema
        .createIndex('ticket_event_of')
        .on('ticket_event')
        .columns(['project_id', 'key'])
        .execute()
      await db.schema
        .createTable('ticket_precedence')
        .addColumn('project_id', 'text', (column) =>
          column.primaryKey().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('value', 'jsonb')
        .addColumn('notifiers', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
        .execute()
    },
  },
  '0008_company_timesheets_orders': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('company_timesheet')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('month', 'text', (column) => column.notNull())
        .addColumn('rows', 'jsonb', (column) => column.notNull())
        .addColumn('whole', 'boolean', (column) => column.notNull())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addPrimaryKeyConstraint('company_timesheet_pk', ['project_id', 'month'])
        .execute()
      await db.schema
        .createTable('company_orders')
        .addColumn('project_id', 'text', (column) =>
          column.primaryKey().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('orders', 'jsonb', (column) => column.notNull())
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .execute()
    },
  },
  '0009_model_requests': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('model_request')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('id', 'text', (column) => column.notNull())
        .addColumn('person_id', 'text', (column) => column.notNull())
        .addColumn('person', 'jsonb', (column) => column.notNull())
        .addColumn('role', 'text', (column) => column.notNull())
        .addColumn('kind', 'text', (column) => column.notNull())
        .addColumn('input', 'jsonb', (column) => column.notNull())
        .addColumn('asked_at', 'timestamptz', (column) => column.notNull())
        .addColumn('status', 'text', (column) => column.notNull().defaultTo('queued'))
        .addColumn('result', 'jsonb')
        .addColumn('error', 'text')
        .addPrimaryKeyConstraint('model_request_pk', ['project_id', 'id'])
        .execute()
    },
  },
  '0010_service_links': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('service_link')
        .addColumn('service', 'text', (column) => column.notNull())
        .addColumn('person_id', 'text', (column) => column.notNull())
        .addColumn('person', 'jsonb', (column) => column.notNull())
        .addColumn('sealed', 'text', (column) => column.notNull())
        .addColumn('linked', 'boolean', (column) => column.notNull().defaultTo(false))
        .addColumn('pending_state', 'text')
        .addColumn('at', 'timestamptz', (column) => column.notNull())
        .addPrimaryKeyConstraint('service_link_pk', ['service', 'person_id'])
        .execute()
    },
  },
  '0011_engine_settings': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('engine_settings')
        .addColumn('id', 'text', (column) => column.primaryKey())
        .addColumn('settings', 'jsonb', (column) => column.notNull())
        .addColumn('updated_by', 'text', (column) => column.notNull())
        .addColumn('updated_at', 'timestamptz', (column) => column.notNull())
        .execute()
    },
  },
  '0012_project_texts_and_rules': {
    async up(db: Kysely<unknown>) {
      await db.schema
        .alterTable('shared_project')
        .addColumn('rules', 'text', (column) => column.notNull().defaultTo(''))
        .execute()
      await db.schema
        .createTable('project_text')
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('kind', 'text', (column) => column.notNull())
        .addColumn('id', 'text', (column) => column.notNull())
        .addColumn('revision', 'integer', (column) => column.notNull())
        .addColumn('sha256', 'text', (column) => column.notNull())
        .addColumn('title', 'text', (column) => column.notNull())
        .addColumn('class', 'text', (column) => column.notNull())
        .addColumn('at', 'timestamptz')
        .addColumn('url', 'text')
        .addColumn('path', 'text', (column) => column.notNull())
        .addColumn('meta', 'jsonb', (column) => column.notNull())
        .addPrimaryKeyConstraint('project_text_pk', ['project_id', 'kind', 'id'])
        .execute()
      await db.schema
        .createIndex('project_text_path')
        .on('project_text')
        .columns(['project_id', 'path'])
        .execute()
      await db.schema
        .createTable('project_passage')
        .addColumn('project_id', 'text', (column) => column.notNull())
        .addColumn('kind', 'text', (column) => column.notNull())
        .addColumn('id', 'text', (column) => column.notNull())
        .addColumn('part', 'integer', (column) => column.notNull())
        .addColumn('page_from', 'integer')
        .addColumn('page_to', 'integer')
        .addColumn('second_from', 'integer')
        .addColumn('second_to', 'integer')
        .addColumn('text', 'text', (column) => column.notNull())
        .addColumn('words', sql`tsvector`, (column) =>
          column.generatedAlwaysAs(sql`to_tsvector('italian', text)`).stored(),
        )
        .addPrimaryKeyConstraint('project_passage_pk', ['project_id', 'kind', 'id', 'part'])
        .addForeignKeyConstraint(
          'project_passage_text',
          ['project_id', 'kind', 'id'],
          'project_text',
          ['project_id', 'kind', 'id'],
          (constraint) => constraint.onDelete('cascade'),
        )
        .execute()
      await sql`CREATE INDEX project_passage_words ON project_passage USING gin (words)`.execute(db)
    },
  },
  // What a person keeps of a project (the page of the day, the sources as they read them) and
  // what the server knows of its readings: in the database, where the data folder kept them.
  '0013_kept_documents': {
    async up(db) {
      await db.schema
        .createTable('kept_document')
        .addColumn('owner', 'text', (column) => column.notNull())
        .addColumn('project_id', 'text', (column) =>
          column.notNull().references('shared_project.id').onDelete('cascade'),
        )
        .addColumn('area', 'text', (column) => column.notNull())
        .addColumn('value', 'jsonb', (column) => column.notNull())
        .addColumn('updated_at', 'timestamptz', (column) => column.notNull())
        .addPrimaryKeyConstraint('kept_document_pk', ['owner', 'project_id', 'area'])
        .execute()
    },
  },
  // A project its owner archived: kept as it is, off every list and every reading of the server.
  '0014_archived_projects': {
    async up(db) {
      await db.schema.alterTable('shared_project').addColumn('archived_at', 'timestamptz').execute()
    },
  },
  // The preferences of a person, the same from every browser they sign in from.
  '0015_person_preferences': {
    async up(db) {
      await db.schema
        .createTable('person_preference')
        .addColumn('person_id', 'text', (column) => column.primaryKey())
        .addColumn('value', 'jsonb', (column) => column.notNull())
        .addColumn('updated_at', 'timestamptz', (column) => column.notNull())
        .execute()
    },
  },
}

/** What the migrator says of a step it ran once and no longer knows: one of a later version. */
const UNKNOWN_STEP = /previously executed migration (\S+) is missing/

/**
 * The error of a database a later version wrote, in the words of who runs the host; null for
 * any other error. An older version never reads newer tables: it stops here.
 */
function laterVersion(error: unknown): Error | null {
  const step = UNKNOWN_STEP.exec(error instanceof Error ? error.message : '')?.[1]
  if (step === undefined) return null
  return new Error(
    `The database was written by a later version of Octo (its tables are at ${step}): ` +
      'start that version again, or restore the copy made before the update',
  )
}

/** Brings the tables to what this version of the server expects; throws when a step fails. */
export async function migrate(db: OctoDatabase): Promise<string[]> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => MIGRATIONS } })
  const { error, results } = await migrator.migrateToLatest()
  if (error) throw laterVersion(error) ?? error
  return (results ?? []).map((result) => result.migrationName)
}
