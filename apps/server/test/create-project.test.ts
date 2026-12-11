import { databaseAnswers, openDatabase } from '@octo/persistence'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createTestDatabase,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { createProjectIn, newProjectArgumentsOf } from '../src/create-project.ts'

describe('a shared project made from the host of the server', () => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await createTestDatabase()
  })

  afterAll(async () => {
    await database.drop()
  })

  it('reads its name, its codes and its owner, or says how it is called', () => {
    expect(
      newProjectArgumentsOf([
        '--name',
        'Aurora',
        '--code',
        'PRJ000001',
        '--code',
        'PRJ000002',
        '--owner',
        'pm@example.test',
      ]),
    ).toEqual({ name: 'Aurora', codes: ['PRJ000001', 'PRJ000002'], owner: 'pm@example.test' })
    expect(() => newProjectArgumentsOf(['--name', 'Aurora'])).toThrow(/usage/)
    expect(() => newProjectArgumentsOf(['--name', 'Aurora', '--owner', 'pm@example.test'])).toThrow(
      /usage/,
    )
  })

  it('makes the project of who is named its owner, with the rules of the server', async () => {
    const made = await createProjectIn(database.db, {
      name: ' Aurora ',
      codes: ['prj000001'],
      owner: 'PM@example.test',
    })
    expect(made).toMatchObject({ name: 'Aurora', codes: ['PRJ000001'] })
    expect(made.id).toMatch(/^aurora-[0-9a-f]{8}$/)
    const owned = await database.db
      .selectFrom('project_owner')
      .select('email')
      .where('project_id', '=', made.id)
      .execute()
    expect(owned).toEqual([{ email: 'pm@example.test' }])

    await expect(
      createProjectIn(database.db, {
        name: 'Borea',
        codes: ['PRJ000001'],
        owner: 'pm@example.test',
      }),
    ).rejects.toMatchObject({ code: 'project_code_taken' })
    await expect(
      createProjectIn(database.db, { name: 'Borea', codes: ['PRJ000003'], owner: 'nessuno' }),
    ).rejects.toMatchObject({ code: 'shared_project_invalid' })
  })

  it('tells a database that answers from one that is not reached', async () => {
    await expect(databaseAnswers(database.db)).resolves.toBeUndefined()
    const nowhere = openDatabase('postgres://octo:x@127.0.0.1:9/octo')
    await expect(databaseAnswers(nowhere)).rejects.toThrow()
    await nowhere.destroy()
  })
})
