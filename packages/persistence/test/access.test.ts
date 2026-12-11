import type { Identity } from '@octo/domain'
import { sql } from 'kysely'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createPgAuditLog,
  createPgMemberships,
  createPgSharedProjects,
  migrate,
} from '../src/index.ts'
import { createTestDatabase, seedProject, type TestDatabase } from './support/test-database.ts'

const person = (email: string, username = email): Identity => ({
  id: `id-${email}`,
  name: email,
  username,
  email,
  tenant: 't-1',
})

describe('the adapters of access on Postgres', () => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'aurora',
      name: 'Aurora',
      codes: ['AUR-1', 'AUR-2'],
      owners: ['pm@example.test', 'altra@example.test'],
    })
    await seedProject(database.db, {
      id: 'boreale',
      name: 'Boreale',
      codes: [],
      owners: ['pm@example.test'],
    })
  })
  afterAll(() => database.drop())

  it('migrates once: a second run changes nothing', async () => {
    expect(await migrate(database.db)).toEqual([])
  })

  it('makes an owner of who the company system names, whatever the case of the address', async () => {
    const memberships = createPgMemberships(database.db)

    expect(await memberships.of(person('PM@Example.test'))).toEqual(
      expect.arrayContaining([
        { projectId: 'aurora', role: 'owner' },
        { projectId: 'boreale', role: 'owner' },
      ]),
    )
    expect(await memberships.of(person('', 'altra@example.test'))).toEqual([
      { projectId: 'aurora', role: 'owner' },
    ])
  })

  it('does not believe the mail address of a token: only the name the person signs in with', async () => {
    const memberships = createPgMemberships(database.db)

    expect(await memberships.of(person('pm@example.test', 'ospite@altrove.example'))).toEqual([])
  })

  it('gives no role to a person nobody names, or with no address', async () => {
    const memberships = createPgMemberships(database.db)

    expect(await memberships.of(person('nessuno@example.test'))).toEqual([])
    expect(await memberships.of(person('', 'senza-indirizzo'))).toEqual([])
  })

  it('reads the projects asked for, by name', async () => {
    const projects = createPgSharedProjects(database.db)

    expect(await projects.byIds(['boreale', 'aurora', 'sparito'])).toEqual([
      { id: 'aurora', name: 'Aurora', codes: ['AUR-1', 'AUR-2'], bu: null },
      { id: 'boreale', name: 'Boreale', codes: [], bu: null },
    ])
    expect(await projects.byIds([])).toEqual([])
  })

  it('archives a project: still read by id, marked, and out of what the server works on', async () => {
    await seedProject(database.db, { id: 'cirro', name: 'Cirro', codes: ['CIR-1'], owners: [] })
    const projects = createPgSharedProjects(database.db)

    expect(await projects.archive('cirro', true)).toBe(true)
    expect(await projects.byIds(['cirro'])).toEqual([
      { id: 'cirro', name: 'Cirro', codes: ['CIR-1'], bu: null, archived: true },
    ])
    expect((await projects.all()).map(({ id }) => id)).not.toContain('cirro')

    expect(await projects.archive('cirro', false)).toBe(true)
    expect(await projects.byIds(['cirro'])).toEqual([
      { id: 'cirro', name: 'Cirro', codes: ['CIR-1'], bu: null },
    ])
    expect((await projects.all()).map(({ id }) => id)).toContain('cirro')
    expect(await projects.archive('sparito', true)).toBe(false)
  })

  it('writes the audit log, and the database refuses to change or empty it', async () => {
    const audit = createPgAuditLog(database.db)
    const at = new Date('2026-11-21T10:00:00Z')
    await audit.record({
      at,
      personId: 'paola',
      personName: 'Paola Verdi',
      action: 'project.see',
      projectId: null,
      outcome: 'allowed',
    })
    await audit.record({
      at,
      personId: 'marco',
      personName: 'Marco Neri',
      action: 'project.work',
      projectId: 'aurora',
      outcome: 'denied',
    })

    const rows = await database.db
      .selectFrom('audit_event')
      .select(['at', 'person_id', 'action', 'project_id', 'outcome'])
      .orderBy('id')
      .execute()
    expect(rows).toEqual([
      { at, person_id: 'paola', action: 'project.see', project_id: null, outcome: 'allowed' },
      { at, person_id: 'marco', action: 'project.work', project_id: 'aurora', outcome: 'denied' },
    ])
    await expect(database.db.deleteFrom('audit_event').execute()).rejects.toThrow(/append-only/)
    await expect(
      database.db.updateTable('audit_event').set({ outcome: 'allowed' }).execute(),
    ).rejects.toThrow(/append-only/)
    await expect(sql`TRUNCATE audit_event`.execute(database.db)).rejects.toThrow(/append-only/)
  })
})
