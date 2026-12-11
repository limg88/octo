// A database of its own for a test or a demo, on the test Postgres of `pnpm db:setup`: created
// empty, migrated, and dropped at the end. Never imported by production sources.
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { migrate, type OctoDatabase, openDatabase } from '../../src/index.ts'

const ENV_FILE = fileURLToPath(new URL('../../../../.env.local', import.meta.url))

function ownerUrl(): string {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE)
  const url = process.env.DATABASE_OWNER_URL
  if (!url) throw new Error('The tests of the server need DATABASE_OWNER_URL: run `pnpm db:setup`')
  return url
}

async function asOwner(statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: ownerUrl() })
  await client.connect()
  try {
    await client.query(statement)
  } finally {
    await client.end()
  }
}

const STILL_CONNECTED = 'select count(*)::int as open from pg_stat_activity where datname = $1'
const CLOSING_CHECK_MS = 20
/** Connections close in an instant; a slow machine is given this long before they are cut. */
const CLOSING_WAIT_MS = 5_000

/**
 * Waits until nobody is connected to a database. A pool says it has ended before the server has
 * seen its connections close: a database dropped WITH (FORCE) meanwhile cuts one that is still
 * closing, and the error of a connection nobody listens to any more fails the whole run.
 */
async function untilNobodyIsConnected(name: string): Promise<void> {
  const client = new pg.Client({ connectionString: ownerUrl() })
  await client.connect()
  try {
    const deadline = Date.now() + CLOSING_WAIT_MS
    while (Date.now() < deadline) {
      const { rows } = await client.query<{ open: number }>(STILL_CONNECTED, [name])
      if (rows[0]?.open === 0) return
      await new Promise((resolve) => setTimeout(resolve, CLOSING_CHECK_MS))
    }
  } finally {
    await client.end()
  }
}

export type TestDatabase = { url: string; db: OctoDatabase; drop(): Promise<void> }

export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `octo_server_${randomBytes(6).toString('hex')}`
  await asOwner(`CREATE DATABASE ${name}`)
  const address = new URL(ownerUrl())
  address.pathname = `/${name}`
  const db = openDatabase(address.toString())
  await migrate(db)
  return {
    url: address.toString(),
    db,
    async drop() {
      await db.destroy()
      await untilNobodyIsConnected(name)
      await asOwner(`DROP DATABASE ${name} WITH (FORCE)`)
    },
  }
}

const KEPT_NAME = /^[a-z][a-z0-9_]*$/
const ALREADY_THERE = '42P04'

function keptName(name: string): string {
  if (!KEPT_NAME.test(name)) throw new Error(`not a name of a database: ${name}`)
  return name
}

/**
 * A database that stays from one start of a trial to the next: made the first time, brought up
 * to date at each, and never dropped by who closes it. It lasts as long as the test Postgres.
 */
export async function keptTestDatabase(name: string): Promise<TestDatabase> {
  await asOwner(`CREATE DATABASE ${keptName(name)}`).catch((error: { code?: string }) => {
    if (error.code !== ALREADY_THERE) throw error
  })
  const address = new URL(ownerUrl())
  address.pathname = `/${name}`
  const db = openDatabase(address.toString())
  await migrate(db)
  return { url: address.toString(), db, drop: () => db.destroy() }
}

/** Forgets a kept database, for a trial that starts from nothing again. */
export async function dropKeptDatabase(name: string): Promise<void> {
  await asOwner(`DROP DATABASE IF EXISTS ${keptName(name)} WITH (FORCE)`)
}

/** «Aurora» and who owns it, as the reader of the company system will write them. */
export async function seedProject(
  db: OctoDatabase,
  project: { id: string; name: string; codes: string[]; owners: string[] },
): Promise<void> {
  await db
    .insertInto('shared_project')
    .values({ id: project.id, name: project.name, codes: project.codes })
    .execute()
  for (const email of project.owners) {
    await db.insertInto('project_owner').values({ project_id: project.id, email }).execute()
  }
}
