import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPgKeptDocuments } from '../src/index.ts'
import { createTestDatabase, seedProject, type TestDatabase } from './support/test-database.ts'

describe('what one person, or the server, keeps of a project in Postgres', () => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await createTestDatabase()
    await seedProject(database.db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
    await seedProject(database.db, { id: 'borea', name: 'Borea', codes: [], owners: [] })
  })

  afterAll(() => database.drop())

  it('gives back what was written, to its owner only, and nothing where nothing was', async () => {
    const paola = createPgKeptDocuments(database.db, 'u-paola')
    const dario = createPgKeptDocuments(database.db, 'u-dario')

    expect(await paola.read('aurora', 'today')).toBeNull()
    await paola.write('aurora', 'today', { mutedKinds: ['mail'] })
    await paola.write('aurora', 'today', { mutedKinds: ['risk'] })
    await paola.write('borea', 'today', { mutedKinds: [] })

    expect(await paola.read('aurora', 'today')).toEqual({ mutedKinds: ['risk'] })
    expect(await dario.read('aurora', 'today')).toBeNull()
    expect(await paola.read('aurora', 'sources')).toBeNull()
  })

  it('forgets everything of a project when asked, and when the project goes', async () => {
    const server = createPgKeptDocuments(database.db, '')
    await server.write('aurora', 'states', { jira: { at: '2026-12-11' } })
    await server.removeProject('aurora')
    expect(await server.read('aurora', 'states')).toBeNull()

    await server.write('borea', 'states', { jira: { at: '2026-12-11' } })
    await database.db.deleteFrom('shared_project').where('id', '=', 'borea').execute()
    expect(await server.read('borea', 'states')).toBeNull()
  })
})
