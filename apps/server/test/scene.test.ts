import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPgProjectRules, createPgProjectTexts } from '@octo/persistence'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AURORA_FILES, writeAurora } from '../../../deploy/prove/aurora.ts'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { importFolderInto } from '../src/import-folder.ts'

let database: TestDatabase
let folder: string

beforeAll(async () => {
  database = await createTestDatabase()
  folder = await mkdtemp(join(tmpdir(), 'octo-scene-'))
  await seedProject(database.db, {
    id: 'aurora',
    name: 'Aurora',
    codes: ['PRJ000101'],
    owners: ['pm@example.test'],
  })
})
afterAll(async () => {
  await database.drop()
  await rm(folder, { recursive: true, force: true })
})

describe('the synthetic project of the stage', () => {
  it('is a folder the server imports whole: meetings, mails, documents, a record and its rules', async () => {
    expect(await writeAurora(folder)).toBe(Object.keys(AURORA_FILES).length)

    const report = await importFolderInto(database.db, {
      project: 'aurora',
      folder,
      dryRun: false,
    })
    expect(report).toMatchObject({
      added: 9,
      rules: 'imported',
      byKind: { record: 1, mail: 2, meeting: 2, transcript: 1, document: 3 },
    })
    expect(await createPgProjectRules(database.db).load('aurora')).toMatch(/del lei/)
    const [found] = await createPgProjectTexts(database.db).search(
      'aurora',
      ['meeting'],
      'collaudo',
    )
    expect(found?.passage.text).toMatch(/12 gennaio 2027/)
  })
})
