import {
  type BrainySourceConfig,
  DomainError,
  type GlossaryEntry,
  MEETINGS_FOLDER,
  MEETINGS_READING_PATH,
  type MeetingRow,
  NO_OPEN_POINTS,
  NO_SOURCES,
  type OpenPointRegister,
  type Project,
  type SourcesConfig,
} from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  createHeldMeetings,
  createMeetings,
  createOpenPoints,
  FULL_READING_MS,
  type MeetingSource,
} from '../src/index.ts'
import { memorySourceStates, memoryWriter, READ_HERE, readingsOf } from './fakes.ts'

const START = Date.parse('2026-11-16T09:00:00.000Z')
const MINUTE_MS = 60_000
const aurora: Project = { id: 'p-a', name: 'Aurora', folder: '/progetti/Aurora', addedAt: '' }
const CONFIG: BrainySourceConfig = {
  workspaceId: '01a153bf-3812-7ba5-b7ab-b5c4c13a183a',
  spaceId: '01a15a2d-1a7f-7da0-8aa3-d49e3f16340f',
  collectionId: '01a23640-0861-794f-b842-7aa2f65e261b',
  archiveCollectionId: null,
  project: 'Aurora',
  since: null,
}
const idOf = (n: number): string => `00000000-0000-7000-8000-00000000000${n}`
const FOLDER = (n: number, slug: string) => `${MEETINGS_FOLDER}/2026-11-1${n}_${slug}_0000000${n}`

type Held = { row: MeetingRow; report: string; revision: string; transcriptId: string | null }

function setup(
  options: {
    config?: BrainySourceConfig | null
    team?: string[]
    glossary?: () => GlossaryEntry[]
    fails?: () => Error | null
  } = {},
) {
  let now = START
  const clock = { now: () => new Date(now) }
  const brainy = new Map<string, Held>()
  const calls: Array<[string, string | null]> = []
  const registers = new Map<string, OpenPointRegister>()
  const forgotten: string[] = []
  const points = createOpenPoints({
    store: {
      load: async (folder) => registers.get(folder) ?? NO_OPEN_POINTS,
      save: async (folder, register) => void registers.set(folder, register),
    },
    writer: memoryWriter(),
    clock,
  })
  let config: SourcesConfig = {
    ...NO_SOURCES,
    brainy: options.config === undefined ? CONFIG : options.config,
  }
  const disk = new Map<string, string>()
  const source: MeetingSource = {
    list: async (_config, editedAfter) => {
      calls.push(['list', editedAfter])
      const failure = options.fails?.()
      if (failure) throw failure
      const rows = [...brainy.values()]
        .map((held) => held.row)
        .filter(
          (row) => editedAfter === null || Date.parse(row.editedAt ?? '') > Date.parse(editedAfter),
        )
      return { collection: 'Aurora · riunioni', rows }
    },
    report: async (id) => {
      calls.push(['report', id])
      const held = brainy.get(id)
      if (!held) throw new DomainError('feed_not_found', id)
      return { text: held.report, revision: held.revision, transcriptId: held.transcriptId }
    },
    transcript: async () => null,
    search: async () => [],
  }
  const files = {
    under: async (_folder: string, under: string) =>
      [...disk.keys()].filter((path) => path.startsWith(`${under}/`)),
    readText: async (_folder: string, path: string) => disk.get(path) ?? null,
    remove: async (_folder: string, path: string) => void disk.delete(path),
  }
  const settings = {
    load: async () => config,
    save: async (_folder: string, next: SourcesConfig) => {
      config = next
    },
    suggestMailFolder: async () => '',
    suggestFeedFolder: async () => '',
  }
  const readings = readingsOf(memorySourceStates(), clock)
  const meetings = createMeetings({
    settings,
    readings,
    source,
    files,
    writer: {
      write: async (_folder, path, content) => {
        if (disk.get(path) === content) return 'unchanged'
        disk.set(path, content)
        return 'written'
      },
    },
    clock,
    ...(options.team
      ? {
          team: async () => ({
            people: (options.team ?? []).map((name) => ({
              name,
              role: '',
              side: 'supplier' as const,
              from: '',
              to: '',
              allocation: null,
              note: '',
            })),
            periods: [],
          }),
        }
      : {}),
    ...(options.glossary ? { glossary: async () => options.glossary?.() ?? [] } : {}),
    forget: async (project, held) => {
      forgotten.push(held.id)
      return points.forget(project, held)
    },
  })
  /** Puts a meeting in the collection, or changes it: its edit time is now. */
  const publish = (n: number, change: Partial<MeetingRow> & { report?: string } = {}) => {
    const before = brainy.get(idOf(n))
    const { report, ...row } = change
    brainy.set(idOf(n), {
      row: {
        id: idOf(n),
        url: `https://brainy.example/${n}`,
        title: `Riunione ${n}`,
        day: `2026-11-1${n}`,
        time: '10:00',
        minutes: '30',
        project: 'Aurora',
        people: '',
        summary: '',
        ...before?.row,
        ...row,
        editedAt: new Date(now).toISOString(),
      },
      report: report ?? before?.report ?? `Resoconto ${n}`,
      revision: `r${now}`,
      transcriptId: before?.transcriptId ?? null,
    })
  }
  return {
    meetings,
    held: createHeldMeetings({ settings, readings, files }),
    disk,
    calls,
    forgotten,
    publish,
    trash: (n: number) => void brainy.delete(idOf(n)),
    later: (ms: number) => {
      now += ms
    },
    reportsRead: () => calls.filter(([call]) => call === 'report').length,
  }
}

describe('the meetings of a project, read from Brainy', () => {
  it('asks to be set up before it reads, and shows what the folder holds anyway', async () => {
    const { meetings, held } = setup({ config: null })
    await expect(meetings.sync(aurora)).rejects.toMatchObject({ code: 'source_not_configured' })
    expect(await meetings.configured(aurora)).toBe(false)
    expect(await held.view(aurora)).toMatchObject({
      config: null,
      targetFolder: MEETINGS_FOLDER,
      ...READ_HERE,
    })
    expect(await held.imported(aurora)).toEqual([])
  })

  it('keeps the configuration trimmed, and switches the meetings off with null', async () => {
    const { meetings } = setup({ config: null })
    const view = await meetings.save(aurora, { ...CONFIG, project: ' Aurora ' })
    expect(view.config).toEqual(CONFIG)
    await expect(meetings.save(aurora, { ...CONFIG, collectionId: 'x' })).rejects.toMatchObject({
      code: 'source_config_invalid',
    })
    expect((await meetings.save(aurora, null)).config).toBeNull()
  })

  it('writes the report of each meeting of the project, and what describes it', async () => {
    const { meetings, disk, publish } = setup({ team: ['Anna Bianchi', 'Luca Verdi'] })
    publish(1, {
      title: 'Kickoff',
      people: 'Anna, Speaker 1, Luca',
      report: '## Decisioni\n\n- Si parte.',
    })
    publish(2, { title: 'SAL' })
    const run = await meetings.sync(aurora)
    expect(run).toMatchObject({ written: 2, unchanged: 0, error: null })
    expect(disk.get(`${FOLDER(1, 'kickoff')}/report.md`)).toBe('## Decisioni\n\n- Si parte.')
    const meta = disk.get(`${FOLDER(1, 'kickoff')}/_meta.md`) ?? ''
    expect(meta).toContain('origine: "Brainy · Aurora · riunioni"')
    expect(meta).toContain('- Partecipanti: Anna Bianchi, Luca Verdi')
    expect(meta).not.toContain('Speaker')
    expect(disk.has(`${FOLDER(1, 'kickoff')}/transcript.md`)).toBe(false)
    const held = await meetings.imported(aurora)
    expect(held.map((meeting) => meeting.title)).toEqual(['SAL', 'Kickoff'])
    expect(disk.get(MEETINGS_READING_PATH)).toContain('Nessuna.')
  })

  it('takes only what carries the option of the project, whoever took part', async () => {
    const { meetings, disk, publish } = setup({ team: ['Anna Bianchi'] })
    publish(1, { title: 'Aurora con Anna', project: 'Colloqui', people: 'Anna Bianchi' })
    publish(2, { title: 'Senza progetto', project: '' })
    publish(3, { title: 'Senza data', day: '' })
    publish(4, { title: 'SAL' })
    expect(await meetings.sync(aurora)).toMatchObject({ written: 1, unchanged: 0 })
    expect((await meetings.imported(aurora)).map((meeting) => meeting.title)).toEqual(['SAL'])
    const note = disk.get(MEETINGS_READING_PATH) ?? ''
    expect(note).toContain(
      '«Aurora con Anna»: il suo `Project` in Brainy non è quello di questo progetto (Colloqui)',
    )
    expect(note).toContain('«Senza progetto»')
    expect(note).toContain('«Senza data»: data o ora non leggibili')
  })

  it('leaves alone what was held before the first day taken', async () => {
    const { meetings, publish } = setup({ config: { ...CONFIG, since: '2026-11-12' } })
    publish(1)
    publish(2)
    expect(await meetings.sync(aurora)).toMatchObject({ written: 1 })
    expect((await meetings.imported(aurora)).map((meeting) => meeting.title)).toEqual([
      'Riunione 2',
    ])
  })

  it('writes a report with the right form of what the recorder heard badly', async () => {
    const { meetings, disk, publish } = setup({
      glossary: () => [{ heard: 'cubernetis', right: 'Kubernetes' }],
    })
    publish(1, { report: 'Si passa a cubernetis.' })
    await meetings.sync(aurora)
    expect(disk.get(`${FOLDER(1, 'riunione-1')}/report.md`)).toBe('Si passa a Kubernetes.')
  })

  it('keeps an expected failure in the run, and lets any other through', async () => {
    let failure: Error | null = new DomainError('feed_credential_refused', 'brainy')
    const { meetings } = setup({ fails: () => failure })
    expect(await meetings.sync(aurora)).toMatchObject({
      error: 'feed_credential_refused',
      written: 0,
    })
    failure = new Error('disk on fire')
    await expect(meetings.sync(aurora)).rejects.toThrow('disk on fire')
  })
})

describe('a reading after the first', () => {
  it('asks Brainy only for what changed, from a minute before the last reading', async () => {
    const { meetings, publish, later, calls, reportsRead } = setup()
    publish(1)
    publish(2)
    later(5 * MINUTE_MS)
    await meetings.sync(aurora)
    expect(calls[0]).toEqual(['list', null])
    expect(reportsRead()).toBe(2)

    later(10 * MINUTE_MS)
    publish(3)
    expect(await meetings.sync(aurora)).toMatchObject({ written: 1, unchanged: 0 })
    expect(calls.filter(([call]) => call === 'list').at(-1)).toEqual([
      'list',
      new Date(START + 4 * MINUTE_MS).toISOString(),
    ])
    expect(reportsRead()).toBe(3)
  })

  it('does not read again a report that did not change, and reads again one written again', async () => {
    const { meetings, disk, publish, later, reportsRead } = setup()
    publish(1, { report: 'Prima stesura.' })
    await meetings.sync(aurora)
    // Inside the minute of overlap the row comes back: it is the same, its page is not asked.
    later(MINUTE_MS / 2)
    expect(await meetings.sync(aurora)).toMatchObject({ written: 0, unchanged: 1 })
    expect(reportsRead()).toBe(1)

    later(5 * MINUTE_MS)
    publish(1, { report: 'Seconda stesura.' })
    expect(await meetings.sync(aurora)).toMatchObject({ written: 1, unchanged: 0 })
    expect(disk.get(`${FOLDER(1, 'riunione-1')}/report.md`)).toBe('Seconda stesura.')
    const [held] = await meetings.imported(aurora)
    expect(held?.revision).toBe(`r${START + MINUTE_MS / 2 + 5 * MINUTE_MS}`)
  })

  it('moves a meeting whose title or day changed, without leaving the old folder behind', async () => {
    const { meetings, disk, publish, later } = setup()
    publish(1, { title: 'Bozza' })
    await meetings.sync(aurora)
    later(5 * MINUTE_MS)
    publish(1, { title: 'Kickoff' })
    await meetings.sync(aurora)
    expect([...disk.keys()].filter((path) => path.endsWith('_meta.md'))).toEqual([
      `${FOLDER(1, 'kickoff')}/_meta.md`,
    ])
  })

  it('takes out a meeting that no longer carries the option, with what came from it', async () => {
    const { meetings, disk, publish, later, forgotten } = setup()
    publish(1)
    publish(2)
    await meetings.sync(aurora)
    later(5 * MINUTE_MS)
    publish(1, { project: 'Borea' })
    await meetings.sync(aurora)
    expect((await meetings.imported(aurora)).map((meeting) => meeting.title)).toEqual([
      'Riunione 2',
    ])
    expect(forgotten).toEqual([idOf(1)])
    expect(disk.get(MEETINGS_READING_PATH)).toContain('«Riunione 1»')

    // What was left out stays written until Brainy says otherwise, also after a partial reading.
    later(5 * MINUTE_MS)
    await meetings.sync(aurora)
    expect(disk.get(MEETINGS_READING_PATH)).toContain('«Riunione 1»')
    later(5 * MINUTE_MS)
    publish(1, { project: 'Aurora' })
    await meetings.sync(aurora)
    expect(disk.get(MEETINGS_READING_PATH)).toContain('Nessuna.')
    expect(await meetings.imported(aurora)).toHaveLength(2)
  })

  it('looks at every row once a day: a meeting sent to the trash leaves the project then', async () => {
    const { meetings, publish, trash, later, calls, forgotten } = setup()
    publish(1)
    publish(2)
    await meetings.sync(aurora)
    trash(1)
    later(5 * MINUTE_MS)
    await meetings.sync(aurora)
    // Nothing tells a partial reading that a row is gone.
    expect(await meetings.imported(aurora)).toHaveLength(2)

    later(FULL_READING_MS)
    await meetings.sync(aurora)
    expect(calls.filter(([call]) => call === 'list').at(-1)).toEqual(['list', null])
    expect((await meetings.imported(aurora)).map((meeting) => meeting.title)).toEqual([
      'Riunione 2',
    ])
    expect(forgotten).toEqual([idOf(1)])
  })
})
