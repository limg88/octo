import { type Generated, Kysely, PostgresDialect } from 'kysely'
import pg from 'pg'

/** The tables of the server, as the adapters read and write them. */
export type Database = {
  shared_project: { id: string; name: string; codes: string[]; created_at: Generated<Date> }
  /** Who manages a project code of the project in the company system, by address. */
  project_owner: { project_id: string; email: string; read_at: Generated<Date> }
  acquisition: {
    id: string
    project_id: string
    source: string
    mode: string
    period: string | null
    opened_at: Generated<Date>
    /** Null until the acquisition is confirmed; then what it did, with the three counts. */
    published_at: Date | null
    added: number | null
    changed: number | null
    unchanged: number | null
  }
  acquisition_part: {
    project_id: string
    acquisition_id: string
    path: string
    sha256: string
    size: string
  }
  /** A file of the folder of a project: stable for its path, whatever its content becomes. */
  evidence: { id: string; project_id: string; path: string; class: Generated<string> }
  evidence_revision: {
    evidence_id: string
    revision: number
    sha256: string
    size: string
    project_id: string
    acquisition_id: string
    at: Date
  }
  /** A record of the state the people of a project share, as it is now. */
  shared_record: {
    project_id: string
    kind: string
    id: string
    version: number
    value: unknown
    author_id: string
    author_name: string
    at: Date
  }
  /** Every version a record had, and every choice between two versions: written, never changed. */
  shared_record_history: {
    entry: Generated<string>
    project_id: string
    kind: string
    id: string
    version: number
    value: unknown
    author_id: string
    author_name: string
    at: Date
    how: string
    over_id: string | null
    over_name: string | null
  }
  audit_event: {
    id: Generated<string>
    at: Date
    person_id: string
    person_name: string
    action: string
    project_id: string | null
    outcome: string
  }
}

export type OctoDatabase = Kysely<Database>

/** The database of the server at an address; who opens it closes it with `destroy()`. */
export function openDatabase(connectionString: string): OctoDatabase {
  return new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString }) }),
  })
}
