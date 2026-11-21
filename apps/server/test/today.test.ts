import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Identity, NO_OPEN_POINTS, type SharedProject } from '@octo/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTodayOnServer, projectFolderOf, projectOnServer } from '../src/today.ts'

const AURORA: SharedProject = { id: 'aurora', name: 'Aurora', codes: ['AUR-1'] }
const PAOLA: Identity = {
  id: 'u-paola',
  name: 'Paola Verdi',
  username: 'pm@example.test',
  email: 'pm@example.test',
  tenant: 't-1',
}

describe('the page of the day composed on the server', () => {
  let dataFolder: string

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-server-'))
    await mkdir(projectFolderOf(dataFolder, AURORA.id), { recursive: true })
  })
  afterAll(() => rm(dataFolder, { recursive: true, force: true }))

  it('keeps the folder of a project under the data folder, whatever its id', () => {
    expect(projectOnServer(dataFolder, AURORA)).toMatchObject({
      id: 'aurora',
      name: 'Aurora',
      folder: join(dataFolder, 'projects', 'aurora'),
    })
    expect(projectFolderOf(dataFolder, '../fuori')).toBe(join(dataFolder, 'projects', '..%2Ffuori'))
  })

  it('reads a project with nothing in it as a day with nothing to do, and writes nothing there', async () => {
    const today = createTodayOnServer(
      dataFolder,
      () => new Date('2026-11-21T09:00:00Z'),
      async () => NO_OPEN_POINTS,
    )

    const view = await today(PAOLA, AURORA)

    expect([view.day, view.count]).toEqual(['2026-11-21', 0])
    expect(await readdir(projectFolderOf(dataFolder, AURORA.id))).toEqual([])
  })
})
