import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type Identity,
  NO_OPEN_POINTS,
  NO_SOURCES,
  type SharedProject,
  textOfFile,
} from '@octo/domain'
import { createFsSourceSettings } from '@octo/infrastructure'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createSectionsOnServer,
  createTodayOnServer,
  projectFolderOf,
  projectOnServer,
} from '../src/today.ts'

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

  it('reads a project that has no folder yet as a day with nothing to do', async () => {
    const today = createTodayOnServer(
      dataFolder,
      () => new Date('2026-11-21T09:00:00Z'),
      async () => NO_OPEN_POINTS,
    )

    const view = await today(PAOLA, { id: 'senza-cartella', name: 'Boreale', codes: [] })

    expect([view.day, view.count]).toEqual(['2026-11-21', 0])
  })

  it('keeps what a person says of their page for them alone', async () => {
    const sections = createSectionsOnServer(
      dataFolder,
      () => new Date('2026-11-21T09:00:00Z'),
      async () => NO_OPEN_POINTS,
    )
    const hers = sections(PAOLA, AURORA)
    const before = await hers.today()

    await hers.own.setNotify(hers.project, !before.notify)
    await hers.own.muteKind(hers.project, 'mail_reply', true)
    await hers.own.visited(hers.project)

    const after = await sections(PAOLA, AURORA).today()
    expect(after.notify).toBe(!before.notify)
    expect(after.mutedKinds).toEqual(['mail_reply'])
    // Another person of the same project has a page of their own.
    const other = { ...PAOLA, id: 'u-lucia', name: 'Lucia Bruno' }
    expect((await sections(other, AURORA).today()).notify).toBe(before.notify)
    // Nothing of it is written in the folder of the project.
    expect(await readdir(projectFolderOf(dataFolder, AURORA.id))).toEqual([])
  })

  it('fills the day of a project brought in from what the database keeps: its folder is empty', async () => {
    const brought: SharedProject = { id: 'importato', name: 'Importato', codes: [] }
    const waiting = textOfFile(
      '_octo/posta/2026-11/2026-11-20_0930_data.md',
      [
        '---',
        'tipo: "email"',
        'oggetto: "Data del collaudo?"',
        'da: "Carla Bianchi <carla@cliente.example>"',
        'a: "Paola Verdi <pm@example.test>"',
        'cc: ""',
        'data: "2026-11-20T09:30:00.000Z"',
        'id: "<m-1@cliente.example>"',
        '---',
        '',
        '# Data del collaudo?',
        '',
        'Riesci a confermare la data del collaudo?',
      ].join('\n'),
    )
    const report = textOfFile(
      '_octo/riunioni/2026-11-20_sal/report.md',
      '# SAL\n\nDeciso il rinvio.',
    )
    if (waiting.kind !== 'text' || report.kind !== 'text') throw new Error('not texts')
    const kept = [waiting, report].map(({ text, passages }) => ({
      text: { ...text, class: 'interna' as const, url: null, revision: 1 },
      passages,
    }))
    const sections = createSectionsOnServer(
      dataFolder,
      () => new Date('2026-11-21T09:00:00Z'),
      async () => NO_OPEN_POINTS,
      undefined,
      undefined,
      {
        points: {
          view: async () => ({ register: NO_OPEN_POINTS, versions: {} }) as never,
          close: async () => {
            throw new Error('nothing is closed by looking')
          },
        },
      },
      undefined,
      {
        list: async (_project, kind) =>
          kept.filter((one) => one.text.kind === kind).map((one) => one.text),
        within: async (_project, kind) =>
          kept.filter((one) => one.text.kind === kind).map((one) => one.text),
        ofFile: async (_project, path) => kept.filter((one) => one.text.path === path),
      },
    )

    const view = await sections(PAOLA, brought).today()

    expect(view.items.map((item) => item.key)).toEqual(['mail:<m-1@cliente.example>'])
    // The meeting recorded the day before waits for the closing of the day.
    expect(view.closing.unread).toBe(1)
  })

  it('asks a credential for a feed only when nobody gave the server one', async () => {
    const boreale: SharedProject = { id: 'boreale', name: 'Boreale', codes: [] }
    await createFsSourceSettings().save(projectFolderOf(dataFolder, boreale.id), {
      ...NO_SOURCES,
      jira: {
        since: '2026-01-01',
        targetFolder: '_octo/fonti/Jira',
        site: 'demo',
        email: 'pm@example.test',
        projects: ['BOR'],
      },
    })
    const reasons = async (held: boolean): Promise<string[]> => {
      const sections = createSectionsOnServer(
        dataFolder,
        () => new Date('2026-11-21T09:00:00Z'),
        async () => NO_OPEN_POINTS,
        undefined,
        undefined,
        undefined,
        async () => held,
      )
      const view = await sections(PAOLA, boreale).today()
      return view.items.flatMap((item) => (item.facts.kind === 'source' ? [item.facts.reason] : []))
    }

    expect(await reasons(false)).toEqual(['no_secret'])
    // The server holds one, of whoever gave it: the feed is only waiting for its first reading.
    expect(await reasons(true)).toEqual(['never'])
  })
})
