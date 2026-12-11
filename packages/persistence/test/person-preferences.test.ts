import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPgPersonPreferences } from '../src/index.ts'
import { createTestDatabase, type TestDatabase } from './support/test-database.ts'

describe('the preferences of a person in Postgres', () => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await createTestDatabase()
  })

  afterAll(() => database.drop())

  it('gives back the last ones written, to that person only, and nothing before', async () => {
    const preferences = createPgPersonPreferences(database.db)

    expect(await preferences.read('u-paola')).toBeNull()
    await preferences.write('u-paola', { theme: 'dark' })
    await preferences.write('u-paola', { theme: 'light' })

    expect(await preferences.read('u-paola')).toEqual({ theme: 'light' })
    expect(await preferences.read('u-dario')).toBeNull()
  })
})
