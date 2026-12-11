// Makes a shared project from the host of the server, for who installs it: a server just
// installed has none, and the web app does not make one yet. The owner is the address a person
// of the organization signs in with; the company system may later say the codes are of others.
// Usage: node apps/server/src/create-project.ts --name <name> --code PRJ000000 [--code …] --owner <address>
// The database is OCTO_DATABASE_URL, as for the server. Prints the id of the project, which
// import-folder.ts then asks for.
import { randomUUID } from 'node:crypto'
import { parseArgs } from 'node:util'
import { createCompany } from '@octo/application'
import type { SharedProject } from '@octo/domain'
import {
  createPgCompanyRecords,
  createPgDelegations,
  createPgSharedProjects,
  migrate,
  type OctoDatabase,
  openDatabase,
} from '@octo/persistence'

export type NewProjectArguments = { name: string; codes: string[]; owner: string }

const USAGE =
  'usage: create-project.ts --name <name> --code PRJ000000 [--code PRJ000001 …] --owner <address>'
const ID_SUFFIX_CHARS = 8
/** Who the project is made by, where the audit and the company ask for a person. */
const INSTALLER = 'installer'

/** The arguments of the command, or an error that says how to call it. */
export function newProjectArgumentsOf(args: readonly string[]): NewProjectArguments {
  const { values } = parseArgs({
    args: [...args],
    options: {
      name: { type: 'string' },
      code: { type: 'string', multiple: true },
      owner: { type: 'string' },
    },
    strict: true,
  })
  if (!values.name || !values.owner || !values.code?.length) throw new Error(USAGE)
  return { name: values.name, codes: values.code, owner: values.owner }
}

/** The project, made with the rules of the server: its name, its codes, one owner. */
export function createProjectIn(
  db: OctoDatabase,
  args: NewProjectArguments,
): Promise<SharedProject> {
  const company = createCompany({
    projects: createPgSharedProjects(db),
    records: createPgCompanyRecords(db),
    delegations: createPgDelegations(db),
    clock: { now: () => new Date() },
    suffix: () => randomUUID().slice(0, ID_SUFFIX_CHARS),
  })
  const owner = {
    id: INSTALLER,
    name: INSTALLER,
    username: args.owner,
    email: args.owner,
    tenant: '',
  }
  return company.createProject(owner, args.name, args.codes)
}

const DATABASE_VARIABLE = 'OCTO_DATABASE_URL'

if (import.meta.main) {
  const args = newProjectArgumentsOf(process.argv.slice(2))
  const url = process.env[DATABASE_VARIABLE]
  if (!url) throw new Error(`${DATABASE_VARIABLE} is not set`)
  const db = openDatabase(url)
  try {
    // Before the first start of the server the tables are not there yet.
    await migrate(db)
    const made = await createProjectIn(db, args)
    console.log(`Progetto «${made.name}» creato: id ${made.id}, codici ${made.codes.join(', ')}.`)
  } finally {
    await db.destroy()
  }
}
