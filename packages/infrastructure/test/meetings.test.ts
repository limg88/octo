import { mkdir, mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMeetings, type Meetings } from '@octo/application'
import {
  BRAINY_SCOPE,
  BRAINY_TOOLS,
  createBrainy,
  createLink,
  createMcpSession,
  type LinkState,
} from '@octo/connectors'
import {
  type BrainySourceConfig,
  MEETINGS_FOLDER,
  MEETINGS_READING_PATH,
  NO_SOURCES,
  type Project,
} from '@octo/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type FakeBrainy, startFakeBrainy } from '../../connectors/test/support/fake-brainy.ts'
import {
  createBrainyMeetingSource,
  createBrainyWorkspace,
  createFsMemoryWriter,
  createFsProjectFiles,
  createFsSourceSettings,
} from '../src/index.ts'
import { fsReadings } from './support/readings.ts'

let now = Date.parse('2026-11-14T10:00:00.000Z')
const clock = { now: () => new Date(now) }
const KICKOFF = '2026-11-10_kickoff-aurora'

let base: string
let aurora: Project
let brainy: FakeBrainy
let meetings: Meetings
let config: BrainySourceConfig
let session: { close(): Promise<void> }
let collectionId: string
let kickoff: string
const settings = createFsSourceSettings()

const folders = async (): Promise<string[]> =>
  (await readdir(join(aurora.folder, MEETINGS_FOLDER)))
    .filter((name) => !name.startsWith('_'))
    .sort()
const held = (folder: string, file: string): Promise<string> =>
  readFile(join(aurora.folder, MEETINGS_FOLDER, folder, file), 'utf8')

beforeAll(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'octo-brainy-')))
  aurora = { id: 'p-aurora', name: 'Aurora', folder: join(base, 'Aurora'), addedAt: '' }
  await mkdir(aurora.folder, { recursive: true })
  brainy = await startFakeBrainy({ now: () => clock.now() })
  brainy.groups.add('Aurora')

  let state: LinkState = {}
  const link = createLink({
    serverUrl: brainy.url,
    redirectUrl: 'http://127.0.0.1:1/back',
    scope: BRAINY_SCOPE,
    store: {
      load: async () => state,
      save: async (next) => {
        state = next
      },
    },
  })
  const sent = await brainy.approve(await link.begin())
  await link.finish(sent.code, sent.state)
  const mcp = createMcpSession({ url: brainy.url, tools: BRAINY_TOOLS, link })
  session = mcp
  const client = createBrainy(mcp)
  const space = await client.createSpace({
    workspaceId: brainy.workspaceId,
    title: 'Aurora',
    group: 'Aurora',
  })
  const made = await client.createCollection({
    parentId: space.id,
    title: 'Aurora · riunioni',
    like: brainy.archiveId,
  })
  collectionId = made.id
  kickoff = brainy.addMeeting(collectionId, {
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    time: '10:00',
    minutes: 45,
    project: 'Aurora',
    people: 'Anna, Unknown speaker, Luca',
    summary: 'Avvio del progetto.',
    body: '## Decisioni\n\n- Collaudo spostato al 4 dicembre.',
    transcript: '**Anna** · 00:01\nIl collaudo slitta al 4 dicembre.',
  })
  // In the space by mistake: it carries the option of another project.
  brainy.addMeeting(collectionId, { title: 'Colloquio', day: '2026-11-11', project: 'Colloqui' })
  // Of the project, but still in the archive nobody sorted: never read.
  brainy.addMeeting(brainy.archiveId, {
    title: 'Da smistare',
    day: '2026-11-12',
    project: 'Aurora',
  })

  config = {
    workspaceId: brainy.workspaceId,
    spaceId: space.id,
    collectionId,
    archiveCollectionId: brainy.archiveId,
    project: 'Aurora',
    since: null,
  }
  await settings.save(aurora.folder, { ...NO_SOURCES, brainy: config })
  meetings = createMeetings({
    settings,
    readings: fsReadings(join(base, 'dati'), clock),
    source: createBrainyMeetingSource(client),
    files: createFsProjectFiles(),
    writer: createFsMemoryWriter(),
    clock,
  })
})

afterAll(async () => {
  await session.close()
  await brainy.close()
  await rm(base, { recursive: true, force: true })
})

describe('the meetings of a project, read from its collection in Brainy', () => {
  it('brings in the report of the meeting of the project and what describes it, no transcript', async () => {
    expect(await meetings.sync(aurora)).toMatchObject({ written: 1, unchanged: 0, error: null })
    const [folder] = await folders()
    expect(folder).toMatch(new RegExp(`^${KICKOFF}_[0-9a-f]{8}$`))
    expect((await readdir(join(aurora.folder, MEETINGS_FOLDER, folder ?? ''))).sort()).toEqual([
      '_meta.md',
      'report.md',
    ])
    expect(await held(folder ?? '', 'report.md')).toBe(
      '# Kickoff Aurora\n\n## Decisioni\n\n- Collaudo spostato al 4 dicembre.\n',
    )
    const meta = await held(folder ?? '', '_meta.md')
    expect(meta).toContain('data: "2026-11-10T09:00:00.000Z"')
    expect(meta).toContain('- Partecipanti: Anna, Luca')
    expect(meta).toContain('origine: "Brainy · Aurora · riunioni"')
    expect(meta).toContain('revisione: "0000000000000001"')
    expect(meta).toMatch(/trascrizione: "[0-9a-f-]{36}"/)
    expect(meta).toContain('Avvio del progetto.')
  })

  it('writes down what it left out and why, and never looks at the archive', async () => {
    const note = await readFile(join(aurora.folder, MEETINGS_READING_PATH), 'utf8')
    expect(note).toContain('«Colloquio»')
    expect(note).not.toContain('Da smistare')
    const asked = brainy.calls
      .filter((call) => call.tool === 'query_collection')
      .map((call) => call.args.collection_id)
    expect(new Set(asked)).toEqual(new Set([collectionId]))
  })

  it('reads again the report written again in Brainy, and nothing when nothing changed', async () => {
    // The reading asks from a minute before the last one: what was published in that minute
    // comes back once more, and is found as it was.
    now += 10 * 60_000
    expect(await meetings.sync(aurora)).toMatchObject({ written: 0, unchanged: 1 })
    now += 10 * 60_000
    expect(await meetings.sync(aurora)).toMatchObject({ written: 0, unchanged: 0 })
    brainy.rewrite(kickoff, '## Decisioni\n\n- Collaudo confermato al 2 dicembre.')
    now += 10 * 60_000
    expect(await meetings.sync(aurora)).toMatchObject({ written: 1, unchanged: 0 })
    const [folder] = await folders()
    expect(await held(folder ?? '', 'report.md')).toContain('confermato al 2 dicembre')
    expect(await held(folder ?? '', '_meta.md')).toContain('revisione: "0000000000000002"')
  })

  it('gives the transcript when it is asked for, and nothing when the page is gone', async () => {
    const [stored] = await meetings.imported(aurora)
    const source = createBrainyMeetingSource(createBrainy(session as never))
    const transcript = await source.transcript(stored?.transcriptId ?? '')
    expect(transcript?.text).toBe('**Anna** · 00:01\nIl collaudo slitta al 4 dicembre.\n')
    expect(transcript?.url).toContain(stored?.transcriptId)
    expect(await source.transcript('00000000-0000-7000-8000-000000000000')).toBeNull()
  })

  it('says that Brainy made no space, with what Brainy answered, when the group is not one', async () => {
    const workspace = createBrainyWorkspace(createBrainy(session as never))
    const asked = { workspaceId: brainy.workspaceId, title: 'Boreale', group: 'Nessuno' }
    await expect(workspace.createSpace(asked)).rejects.toMatchObject({
      code: 'space_refused',
      message: expect.stringContaining('Nessuno'),
    })
  })

  it('says that Brainy refused, and keeps what it had', async () => {
    brainy.hidden.add(collectionId)
    now += 10 * 60_000
    expect(await meetings.sync(aurora)).toMatchObject({ error: 'feed_failed', written: 0 })
    expect(await folders()).toHaveLength(1)
    brainy.hidden.delete(collectionId)
  })
})

describe('the meetings among the sources kept in the project folder', () => {
  it('are saved with the other sources and read back; an id that is not one is refused', async () => {
    const view = await meetings.save(aurora, { ...config, since: '2026-11-01' })
    expect(view.config).toEqual({ ...config, since: '2026-11-01' })
    expect((await settings.load(aurora.folder)).brainy).toEqual({ ...config, since: '2026-11-01' })
    await expect(meetings.save(aurora, { ...config, spaceId: 'spazio' })).rejects.toThrow(
      'source_config_invalid',
    )
    expect((await meetings.save(aurora, null)).config).toBeNull()
    expect(await meetings.configured(aurora)).toBe(false)
  })
})
