import { randomBytes } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { dropKeptDatabase, keptTestDatabase, seedProject } from './support/test-database.ts'

describe('the database of a trial that stays from one start to the next', () => {
  const name = `octo_kept_${randomBytes(4).toString('hex')}`
  afterAll(() => dropKeptDatabase(name))

  it('is made once, and found as it was left at the next start', async () => {
    const first = await keptTestDatabase(name)
    await seedProject(first.db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
    await first.drop()

    const second = await keptTestDatabase(name)
    const kept = await second.db.selectFrom('shared_project').select('id').execute()
    await second.drop()

    expect(kept).toEqual([{ id: 'aurora' }])
  })

  it('starts from nothing again once it is dropped, and refuses a name that is not one', async () => {
    await dropKeptDatabase(name)
    const again = await keptTestDatabase(name)
    const kept = await again.db.selectFrom('shared_project').select('id').execute()
    await again.drop()

    expect(kept).toEqual([])
    await expect(keptTestDatabase('octo; drop')).rejects.toThrow(/name/)
  })
})
