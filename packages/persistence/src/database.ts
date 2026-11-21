import { type Generated, Kysely, PostgresDialect } from 'kysely'
import pg from 'pg'

/** The tables of the server, as the adapters read and write them. */
export type Database = {
  shared_project: { id: string; name: string; codes: string[]; created_at: Generated<Date> }
  /** Who manages a project code of the project in the company system, by address. */
  project_owner: { project_id: string; email: string; read_at: Generated<Date> }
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
