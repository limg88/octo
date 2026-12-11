import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Identity, NO_OPEN_POINTS, type SharedProject } from '@octo/domain'
import { createPgKeptDocuments } from '@octo/persistence'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { createSectionsOnServer, projectFolderOf } from '../src/today.ts'

const AURORA: SharedProject = { id: 'aurora', name: 'Aurora', codes: [] }
const PAOLA: Identity = {
  id: 'u-paola',
  name: 'Paola Verdi',
  username: 'pm@example.test',
  email: 'pm@example.test',
  tenant: 't-1',
}

describe('what a person keeps of the page of the day, on the server', () => {
  let database: TestDatabase
  let dataFolder: string

  beforeAll(async () => {
    database = await createTestDatabase()
    await seedProject(database.db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-kept-'))
    await mkdir(projectFolderOf(dataFolder, AURORA.id), { recursive: true })
  })
  afterAll(async () => {
    await database.drop()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('is kept in the database, for that person only, and nothing of it in the data folder', async () => {
    const sections = () =>
      createSectionsOnServer(
        dataFolder,
        () => new Date('2026-12-11T09:00:00Z'),
        async () => NO_OPEN_POINTS,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        (owner) => createPgKeptDocuments(database.db, owner),
      )
    const mine = sections()(PAOLA, AURORA)
    await mine.own.setNotify(mine.project, false)

    const kept = await database.db
      .selectFrom('kept_document')
      .select(['owner', 'project_id', 'area'])
      .execute()
    expect(kept).toContainEqual({ owner: PAOLA.id, project_id: 'aurora', area: 'today.settings' })
    expect(existsSync(join(dataFolder, 'people'))).toBe(false)
    // Another start of the server finds it as it was left.
    const again = sections()(PAOLA, AURORA)
    expect((await again.own.setNotify(again.project, false)).notify).toBe(false)
  })
})
