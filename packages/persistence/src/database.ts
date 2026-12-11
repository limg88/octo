import { type Generated, Kysely, PostgresDialect, sql } from 'kysely'
import pg from 'pg'

/** The tables of the server, as the adapters read and write them. */
export type Database = {
  shared_project: {
    id: string
    name: string
    codes: string[]
    /** The business unit the project is of, as its owner named it. */
    bu: string | null
    /** The rules the PM wrote for the project, in the prompt of every run of the server engine. */
    rules: Generated<string>
    created_at: Generated<Date>
    /** When its owner archived it; null: in use. */
    archived_at: Date | null
  }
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
  /** A question a person asked of a shared project: in line, being answered, or with its outcome. */
  asked_question: {
    project_id: string
    id: string
    person_id: string
    person_name: string
    role: string
    question: string
    conversation_id: string | null
    compute: boolean
    asked_at: Date
    status: Generated<string>
    progress: unknown | null
    record: unknown | null
  }
  /** What a person asked of Claude beside a page: where its run is, and what it gave. */
  model_request: {
    project_id: string
    id: string
    person_id: string
    person: unknown
    role: string
    kind: string
    input: unknown
    asked_at: Date
    status: Generated<string>
    result: unknown | null
    error: string | null
  }
  /** What a run of the model used, or what is set aside for it while `reserved` is true. */
  llm_usage: {
    run_id: string
    person_id: string
    project_id: string
    purpose: string
    at: Date
    reserved: boolean
    model: string | null
    input_tokens: Generated<string>
    output_tokens: Generated<string>
    cache_write_tokens: Generated<string>
    cache_read_tokens: Generated<string>
    cost_usd: string
  }
  /** The credential a person gave for a source of a project, sealed: never readable here. */
  source_credential: {
    project_id: string
    source: string
    person_id: string
    /** Who gave it, as the organization names them: the role is asked again before each use. */
    person: unknown
    /** The name the person enters the system with, when it is not their own address. */
    account: string | null
    sealed: string
    at: Date
  }
  /** The link of a person to a service they sign in to: the same for every project. */
  service_link: {
    service: string
    person_id: string
    person: unknown
    /** What the link keeps, tokens and all, sealed whole. */
    sealed: string
    /** True once the person signed in: the server may read as them. */
    linked: boolean
    /** What comes back with a sign-in under way, to find whose it is. */
    pending_state: string | null
    at: Date
  }
  /** How the last reading of a feed of a project went on the server. */
  source_reading: {
    project_id: string
    feed: string
    at: Date
    outcome: string
    written: number
    unchanged: number
    by_id: string
    by_name: string
    error: string | null
  }
  /** A change of state of a ticket a person confirmed, with what the tracker said of it. */
  ticket_change: {
    entry: Generated<string>
    project_id: string
    key: string
    from_state: string
    to_state: string
    outcome: string
    now_state: string
    by_id: string
    by_name: string
    at: Date
  }
  /** An owner lets another person work on the project: it holds while the owner owns it. */
  delegation: {
    project_id: string
    delegate: string
    by_id: string
    by_name: string
    by_address: string
    at: Date
  }
  /** What the company system says of the money of a project code, as last published. */
  project_economics: {
    project_id: string
    code: string
    name: string
    ordered: string | null
    invoiced: string | null
    recognized: string | null
    period: string
    at: Date
  }
  /** One thing a source said of a ticket of a project: kept once, by origin and id. */
  ticket_event: {
    project_id: string
    origin: string
    id: string
    key: string
    at: Date | null
    acquired_at: Date
    fields: unknown
  }
  /** The origins a project believes most, field by field. */
  ticket_precedence: { project_id: string; value: unknown | null; notifiers: Generated<unknown> }
  /** The timesheets of a month of a project as the company system gave them, costs included. */
  company_timesheet: {
    project_id: string
    month: string
    rows: unknown
    whole: boolean
    at: Date
  }
  /** The orders of the codes of a project with their books, as last published. */
  company_orders: { project_id: string; orders: unknown; at: Date }
  audit_event: {
    id: Generated<string>
    at: Date
    person_id: string
    person_name: string
    action: string
    project_id: string | null
    outcome: string
  }
  /** A text of a project (a mail, a meeting, the text of a document), at its last revision. */
  project_text: {
    project_id: string
    kind: string
    id: string
    revision: number
    sha256: string
    title: string
    class: string
    at: Date | null
    url: string | null
    path: string
    meta: unknown
  }
  /** One piece of a text, with its words for the full text search. */
  project_passage: {
    project_id: string
    kind: string
    id: string
    part: number
    page_from: number | null
    page_to: number | null
    second_from: number | null
    second_to: number | null
    text: string
    words: Generated<string>
  }
  /** How the server engine reaches the model: one row, never the credential of the provider. */
  engine_settings: { id: string; settings: unknown; updated_by: string; updated_at: Date }
  /** What a person (or the server, owner '') keeps of a project, one document per area. */
  kept_document: {
    owner: string
    project_id: string
    area: string
    value: unknown
    updated_at: Date
  }
  /** The preferences of a person, as the pages of the server save them. */
  person_preference: {
    person_id: string
    value: unknown
    updated_at: Date
  }
}

export type OctoDatabase = Kysely<Database>

/** The database of the server at an address; who opens it closes it with `destroy()`. */
export function openDatabase(connectionString: string): OctoDatabase {
  return new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString }) }),
  })
}

/** Asks the database the least it can answer: throws when it is not reached. */
export async function databaseAnswers(db: OctoDatabase): Promise<void> {
  await sql`select 1`.execute(db)
}
