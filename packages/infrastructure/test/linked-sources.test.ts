import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createGalleyDocuments,
  createLinkedSources,
  createMeetings,
  createQuestionTools,
  type DeskTool,
  type LinkedSources,
  type QuestionTools,
  READ_TRANSCRIPT_TOOL,
  SEARCH_MEETINGS_TOOL,
  type ServiceLinks,
} from '@octo/application'
import {
  GALLEY_TEXT_FOLDER,
  type Identity,
  MEETINGS_FOLDER,
  type PassageOrigin,
  type Project,
  type ServerReading,
  type SharedProject,
} from '@octo/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type FakeBrainy, startFakeBrainy } from '../../connectors/test/support/fake-brainy.ts'
import { type FakeGalley, startFakeGalley } from '../../connectors/test/support/fake-galley.ts'
import {
  createFsMemoryWriter,
  createFsProjectFiles,
  createFsRunViews,
  createFsSourceSettings,
  createLinkedAccess,
} from '../src/index.ts'
import { fsReadings } from './support/readings.ts'

const person = (id: string, name: string): Identity => ({
  id,
  name,
  username: `${id}@example.test`,
  email: `${id}@example.test`,
  tenant: 't',
})
const ANNA = person('anna', 'Anna Neri')
const LUCA = person('luca', 'Luca Bassi')
/** Signed in to Brainy, with no role in Aurora. */
const OTHER = person('other', 'Olga Altri')
const KICKOFF_ID = '0a1b2c3d-0000-7000-8000-000000000001'
const KICKOFF = '2026-11-10_kickoff-aurora_00000001'
const RETURN = 'http://127.0.0.1:1/links'
const shared: SharedProject = { id: 'p-aurora', name: 'Aurora', codes: [] }
const clock = { now: () => new Date('2026-11-14T10:00:00.000Z') }

let base: string
let aurora: Project
let brainy: FakeBrainy
let galley: FakeGalley
let linked: LinkedSources
let questionTools: QuestionTools
const toolOf = (tools: readonly DeskTool[], name: string): DeskTool => {
  const tool = tools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`no tool ${name}`)
  return tool
}
const settings = createFsSourceSettings()
const logged: ServerReading[] = []
const published: Array<{ source: string; paths: string[] }> = []

/** The links as the server keeps them, without a database. */
function memoryLinks(): ServiceLinks {
  type Kept = { person: Identity; state: string; linked: boolean; pending: string | null }
  const rows = new Map<string, Kept>()
  const key = (service: string, personId: string) => `${service}/${personId}`
  const of = (service: string) =>
    [...rows].filter(([name]) => name.startsWith(`${service}/`)).map(([, kept]) => kept)
  return {
    load: async (service, personId) => rows.get(key(service, personId))?.state ?? null,
    save: async (service, who, kept) => {
      rows.set(key(service, who.id), { person: who, ...kept })
    },
    remove: async (service, personId) => {
      rows.delete(key(service, personId))
    },
    holders: async (service) =>
      of(service)
        .filter((kept) => kept.linked)
        .map((kept) => kept.person),
    signingIn: async (service, state) =>
      of(service).find((kept) => kept.pending === state)?.person ?? null,
  }
}

async function signIn(service: 'brainy' | 'galley', who: Identity): Promise<void> {
  const fake = service === 'brainy' ? brainy : galley
  const sent = await fake.approve(await linked.begin(service, who))
  await linked.finish(service, sent.state, sent.code)
}

const under = async (folder: string): Promise<string[]> =>
  (await readdir(join(aurora.folder, folder), { recursive: true }).catch(() => []))
    .map((name) => String(name).replaceAll('\\', '/'))
    .filter((name) => name.endsWith('.md'))
    .sort()
const textOf = (path: string): Promise<string> => readFile(join(aurora.folder, path), 'utf8')

beforeAll(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'octo-linked-')))
  aurora = { id: shared.id, name: 'Aurora', folder: join(base, 'Aurora'), addedAt: '' }
  await mkdir(aurora.folder, { recursive: true })
  brainy = await startFakeBrainy({ now: () => clock.now() })
  galley = await startFakeGalley({ now: () => clock.now() })
  const files = createFsProjectFiles()
  const writer = createFsMemoryWriter()
  const readings = fsReadings(join(base, 'stato'), clock)
  const access = createLinkedAccess({
    links: memoryLinks(),
    endpoints: { brainy: brainy.url, galley: galley.url },
    returnUrl: (service) => `${RETURN}/${service}`,
  })
  questionTools = createQuestionTools({
    access,
    projects: { all: async () => [shared] },
    projectOf: () => aurora,
    settings,
    writer,
    files,
  })
  linked = createLinkedSources({
    access,
    projects: { all: async () => [shared] },
    memberships: {
      of: async (who) => (who.id === OTHER.id ? [] : [{ projectId: shared.id, role: 'owner' }]),
    },
    projectOf: () => aurora,
    settings,
    meetingsOf: (_who, source) =>
      createMeetings({ settings, readings, source, files, writer, clock }),
    documentsOf: (_who, source) =>
      createGalleyDocuments({ settings, readings, source, files, writer }),
    log: {
      record: async (_project, reading) => {
        logged.push(reading)
      },
      last: async () => logged.slice(-2),
    },
    files,
    contents: {
      keep: async (_project, content) => ({ sha256: 'a'.repeat(64), size: content.length }),
    },
    ingestion: {
      open: async (_project: string, _id: string, { source }: { source: string }) => {
        published.push({ source, paths: [] })
      },
      upload: async (_project: string, _id: string, part: { path: string }) => {
        published.at(-1)?.paths.push(part.path)
      },
      confirm: async () => ({ added: 0, changed: 0, unchanged: 0 }),
    } as never,
    clock,
  })
})

afterAll(async () => {
  await brainy.close()
  await galley.close()
  await rm(base, { recursive: true, force: true })
})

describe('Brainy and Galley for a shared project', () => {
  it('links a person with their own sign-in, and refuses a return that is nobody’s', async () => {
    expect((await linked.view(shared, ANNA.id)).services.map(({ mine }) => mine)).toEqual([
      false,
      false,
    ])
    await signIn('brainy', ANNA)
    await signIn('brainy', OTHER)

    const [service] = (await linked.view(shared, ANNA.id)).services
    expect(service).toMatchObject({ service: 'brainy', available: true, mine: true })
    // Who has no role in the project is nobody the server reads it as.
    expect(service?.holders).toEqual(['Anna Neri'])
    expect(brainy.granted).toContain('read write')

    const sent = await brainy.approve(await linked.begin('brainy', LUCA))
    await expect(linked.finish('brainy', 'not-a-state', sent.code)).rejects.toMatchObject({
      code: 'feed_credential_refused',
    })
    expect((await linked.view(shared, LUCA.id)).services[0]?.mine).toBe(false)
  })

  it('gives what there is to choose from: no id is typed', async () => {
    const [workspace] = await linked.choices(ANNA, { kind: 'workspaces' })
    expect(workspace).toEqual({ id: brainy.workspaceId, name: 'Octo' })
    expect(
      await linked.choices(ANNA, { kind: 'archives', workspaceId: brainy.workspaceId }),
    ).toEqual([{ id: brainy.archiveId, name: 'Logbook 2026' }])
    const options = await linked.choices(ANNA, { kind: 'projects', collectionId: brainy.archiveId })
    expect(options.map(({ name }) => name)).toEqual(['Aurora', 'Borea', 'Colloqui'])
  })

  it('makes the space of a client only for a group that exists, with its own collection', async () => {
    const space = {
      workspaceId: brainy.workspaceId,
      title: 'Aurora',
      group: 'Aurora',
      archiveCollectionId: brainy.archiveId,
      project: 'Aurora',
      since: null,
    }
    await expect(linked.createSpace(shared, ANNA, space)).rejects.toMatchObject({
      code: 'space_refused',
    })
    expect(brainy.spaces).toEqual([])
    expect((await linked.view(shared, ANNA.id)).brainy).toBeNull()

    brainy.groups.add('Aurora')
    await linked.createSpace(shared, ANNA, space)

    const config = (await linked.view(shared, ANNA.id)).brainy
    expect(brainy.spaces).toMatchObject([{ title: 'Aurora', group: 'Aurora' }])
    expect(config).toMatchObject({ project: 'Aurora', archiveCollectionId: brainy.archiveId })
    expect(config?.collectionId).toBe(brainy.collections.at(-1)?.id)
    expect(config?.collectionId).not.toBe(brainy.archiveId)
  })

  it('sorts to the space only the meetings with the option of the project', async () => {
    const kickoff = brainy.addMeeting(brainy.archiveId, {
      id: KICKOFF_ID,
      title: 'Kickoff Aurora',
      day: '2026-11-10',
      project: 'Aurora',
      body: '## Decisioni\n\nSi parte il 24 novembre.',
      transcript: 'Anna · 00:10\nPartiamo il 24.',
    })
    const interview = brainy.addMeeting(brainy.archiveId, {
      title: 'Colloquio con un candidato',
      day: '2026-11-11',
      project: 'Colloqui',
      people: 'Anna Neri',
    })
    const unmarked = brainy.addMeeting(brainy.archiveId, {
      title: 'Senza progetto',
      day: '2026-11-12',
    })
    const space = (await linked.view(shared, ANNA.id)).brainy?.collectionId ?? ''

    const dry = await linked.sort(shared, ANNA, { dryRun: true })
    expect(dry).toEqual({
      archiveSeen: true,
      rows: [{ id: kickoff, title: 'Kickoff Aurora', day: '2026-11-10' }],
      moved: 0,
    })
    expect(brainy.rowsOf(space)).toEqual([])

    expect((await linked.sort(shared, ANNA, { dryRun: false })).moved).toBe(1)
    expect(brainy.rowsOf(space)).toEqual([kickoff])
    expect(brainy.rowsOf(brainy.archiveId)).toEqual([interview, unmarked])
  })

  it('tells who does not see the archive, and moves nothing', async () => {
    brainy.hidden.add(brainy.archiveId)
    expect(await linked.sort(shared, ANNA, { dryRun: false })).toEqual({
      archiveSeen: false,
      rows: [],
      moved: 0,
    })
    brainy.hidden.delete(brainy.archiveId)
  })

  it('reads the meetings as a person of the project, sorting first, and publishes them', async () => {
    const sal = brainy.addMeeting(brainy.archiveId, {
      title: 'SAL Aurora',
      day: '2026-11-13',
      project: 'Aurora',
    })
    const [reading] = await linked.read(shared)

    expect(reading).toMatchObject({
      feed: 'brainy',
      outcome: 'read',
      written: 2,
      by: { id: 'anna' },
    })
    const space = (await linked.view(shared, ANNA.id)).brainy?.collectionId ?? ''
    expect(brainy.collectionOf(sal)).toBe(space)
    const meetings = await under(MEETINGS_FOLDER)
    expect(meetings).toContain(`${KICKOFF}/report.md`)
    expect(
      meetings.some((path) => /^2026-11-13_sal-aurora_[0-9a-f]{8}\/report\.md$/.test(path)),
    ).toBe(true)
    // What is not of the project never enters, whoever took part in it.
    expect(meetings.join('\n')).not.toMatch(/colloquio|senza-progetto/)
    // The transcript stays in Brainy.
    expect(meetings.join('\n')).not.toContain('transcript.md')
    expect(published.at(-1)?.source).toBe('brainy')
    expect(published.at(-1)?.paths).toContain(`${MEETINGS_FOLDER}/${KICKOFF}/report.md`)
    expect(logged.at(-1)?.feed).toBe('brainy')
  })

  it('reads a transcript into the view of a question when it is asked for, and nowhere else', async () => {
    const view = await createFsRunViews(join(base, 'viste')).open(
      aurora.folder,
      'run-1',
      () => false,
    )
    const outside = new Map<string, PassageOrigin>()
    const { tools } = await questionTools.for(shared.id, ANNA.id, {
      folder: view.folder,
      project: aurora.folder,
      forClient: false,
      outside,
      trace: [],
    })
    const inView = join(view.folder, MEETINGS_FOLDER, KICKOFF, 'transcript.md')
    // Nothing is read before it is asked for.
    await expect(readFile(inView, 'utf8')).rejects.toThrow()

    await toolOf(tools, READ_TRANSCRIPT_TOOL).call({ meeting: `${MEETINGS_FOLDER}/${KICKOFF}` })

    expect(await readFile(inView, 'utf8')).toContain('Partiamo il 24.')
    // Where the transcript is in Brainy is told by Brainy, for who then cites it.
    const origin = outside.get(`${MEETINGS_FOLDER}/${KICKOFF}/transcript.md`)
    expect(origin?.name).toBe('Brainy')
    expect(origin?.url).toMatch(/^https:\/\/brainy\.example\/w\//)
    expect((await under(MEETINGS_FOLDER)).join('\n')).not.toContain('transcript.md')
    await view.close()
    await expect(readFile(inView, 'utf8')).rejects.toThrow()
  })

  it('reads no page a file of the project names: only the transcripts Brainy gives its meetings', async () => {
    const privatePage = brainy.addMeeting(brainy.archiveId, {
      title: 'Colloquio riservato',
      day: '2026-11-12',
      project: 'Colloqui',
      transcript: 'Parole riservate.',
    })
    // A meeting written by hand in the folder, naming a meeting that is not of the project.
    const falseName = '2026-11-12_falsa_00000000'
    const forged = join(aurora.folder, MEETINGS_FOLDER, falseName)
    await mkdir(forged, { recursive: true })
    const real = await textOf(`${MEETINGS_FOLDER}/${KICKOFF}/_meta.md`)
    await writeFile(join(forged, '_meta.md'), real.replaceAll(KICKOFF_ID, privatePage))
    await writeFile(join(forged, 'report.md'), 'Un resoconto scritto a mano.')

    const view = await createFsRunViews(join(base, 'viste')).open(
      aurora.folder,
      'run-2',
      () => false,
    )
    const outside = new Map<string, PassageOrigin>()
    const { tools } = await questionTools.for(shared.id, ANNA.id, {
      folder: view.folder,
      project: aurora.folder,
      forClient: false,
      outside,
      trace: [],
    })
    const told = await toolOf(tools, READ_TRANSCRIPT_TOOL).call({
      meeting: `${MEETINGS_FOLDER}/${falseName}`,
    })

    expect(told).toContain('No meeting')
    const seen = (await readdir(view.folder, { recursive: true })).map(String)
    expect(seen.filter((path) => path.endsWith('transcript.md'))).toEqual([])
    expect(outside.size).toBe(0)
    await view.close()
    await rm(forged, { recursive: true })
  })

  it('finds the meetings of the project that answer a question, and no other', async () => {
    brainy.addMeeting(brainy.archiveId, {
      title: 'Partenza di un altro cliente',
      day: '2026-11-12',
      project: 'Colloqui',
      body: 'Partiamo il 24 anche qui.',
    })
    const view = await createFsRunViews(join(base, 'viste')).open(
      aurora.folder,
      'run-3',
      () => false,
    )
    const { tools } = await questionTools.for(shared.id, ANNA.id, {
      folder: view.folder,
      project: aurora.folder,
      forClient: false,
      outside: new Map(),
      trace: [],
    })

    const told = await toolOf(tools, SEARCH_MEETINGS_TOOL).call({ question: 'Kickoff Aurora' })

    expect(told).toContain(`${MEETINGS_FOLDER}/${KICKOFF}/report.md`)
    expect(told).not.toContain('altro cliente')
    // Luca did not link Brainy: his questions have no tool on the meetings.
    expect(
      await questionTools.for(shared.id, LUCA.id, {
        folder: view.folder,
        project: aurora.folder,
        forClient: false,
        outside: new Map(),
        trace: [],
      }),
    ).toMatchObject({ tools: [], unlinked: expect.arrayContaining(['brainy']) })
    await view.close()
  })

  it('reads the documents of Galley by their id: a move is a rename, not a new document', async () => {
    await signIn('galley', ANNA)
    const [collection] = await linked.choices(ANNA, { kind: 'galley' })
    expect(collection?.id).toBe(galley.collectionId)
    await linked.saveGalley(shared, ANNA, { collectionId: galley.collectionId })
    // The name is the one Galley gives, kept with the choice: the page names what is read.
    expect((await linked.view(shared, ANNA.id)).galley).toEqual({
      collectionId: galley.collectionId,
      name: collection?.name,
    })
    const offer = galley.put({
      path: 'Contratto/Offerta.pdf',
      pages: [
        { page: 1, text: 'Offerta economica.' },
        { page: 3, text: 'Importo: 120.000 euro.' },
      ],
    })
    const notes = galley.put({
      path: 'Note.docx',
      kind: 'docx',
      pages: [{ page: null, text: 'Appunti.' }],
    })
    galley.put({ path: 'In coda.pdf', status: 'queued', pages: [] })

    const [, first] = await linked.read(shared)
    expect(first).toMatchObject({ feed: 'galley', outcome: 'read', written: 2 })
    expect(await under(GALLEY_TEXT_FOLDER)).toEqual(['Contratto/Offerta.pdf.md', 'Note.docx.md'])
    const text = await textOf(`${GALLEY_TEXT_FOLDER}/Contratto/Offerta.pdf.md`)
    expect(text).toContain('estrattore: "galley"')
    expect(text).toContain('# Offerta.pdf')
    expect(text).toContain('## Pagina 3\n\nImporto: 120.000 euro.')
    expect(await textOf(`${GALLEY_TEXT_FOLDER}/Note.docx.md`)).not.toContain('## Pagina')
    expect(published.at(-1)?.source).toBe('galley')

    const fetched = () => galley.calls.filter(({ tool }) => tool === 'fetch_document').length
    const before = fetched()
    expect((await linked.read(shared))[1]).toMatchObject({ outcome: 'no_news', unchanged: 2 })
    expect(fetched()).toBe(before)

    galley.move(offer, 'Contratto/Firmati/Offerta firmata.pdf')
    galley.remove(notes)
    expect((await linked.read(shared))[1]).toMatchObject({ outcome: 'read', written: 1 })
    expect(fetched()).toBe(before)
    expect(await under(GALLEY_TEXT_FOLDER)).toEqual(['Contratto/Firmati/Offerta firmata.pdf.md'])
    const moved = await textOf(`${GALLEY_TEXT_FOLDER}/Contratto/Firmati/Offerta firmata.pdf.md`)
    expect(moved).toContain('# Offerta firmata.pdf')
    expect(moved).toContain('## Pagina 3\n\nImporto: 120.000 euro.')
  })

  it('lists the documents whole when Galley no longer knows what changed', async () => {
    galley.put({ path: 'Verbale.pdf', pages: [{ page: 1, text: 'Verbale di collaudo.' }] })
    galley.forgetChanges()
    // A text nobody wrote from Galley now: it goes with the documents that are gone.
    await writeFile(join(aurora.folder, GALLEY_TEXT_FOLDER, 'Vecchio.pdf.md'), 'vecchio')

    expect((await linked.read(shared))[1]).toMatchObject({ outcome: 'read', written: 1 })
    expect(await under(GALLEY_TEXT_FOLDER)).toEqual([
      'Contratto/Firmati/Offerta firmata.pdf.md',
      'Verbale.pdf.md',
    ])
  })

  it('never writes outside the folder of the texts, whatever path Galley gives', async () => {
    galley.put({ path: '../../fuori.pdf', pages: [{ page: 1, text: 'Fuori.' }] })
    galley.put({ path: 'a/../../b.pdf', pages: [{ page: 1, text: 'Fuori.' }] })

    await linked.read(shared)

    expect(await under(GALLEY_TEXT_FOLDER)).toEqual([
      'Contratto/Firmati/Offerta firmata.pdf.md',
      'Verbale.pdf.md',
    ])
    expect((await readdir(base, { recursive: true })).join('\n')).not.toMatch(/fuori|b\.pdf/)
  })

  it('does not let a person set a project to read what they do not see themselves', async () => {
    const mine = (await linked.view(shared, ANNA.id)).brainy
    if (!mine) throw new Error('the project reads no meetings')
    // The private archive of somebody else, as the collection to read from.
    await expect(
      linked.saveBrainy(shared, ANNA, { ...mine, collectionId: brainy.archiveId }),
    ).rejects.toMatchObject({ code: 'source_config_invalid' })
    // A collection Brainy does not open to who asks.
    brainy.hidden.add(mine.collectionId)
    await expect(linked.saveBrainy(shared, ANNA, mine)).rejects.toMatchObject({
      code: 'source_config_invalid',
    })
    brainy.hidden.delete(mine.collectionId)
    // An option the archive does not have.
    await expect(
      linked.saveBrainy(shared, ANNA, { ...mine, project: 'Colloqui privati' }),
    ).rejects.toMatchObject({ code: 'source_config_invalid' })
    // Who never signed in sets nothing.
    await expect(linked.saveBrainy(shared, LUCA, mine)).rejects.toThrow()
    await expect(
      linked.saveGalley(shared, ANNA, { collectionId: '00000000-0000-7000-8000-00000000dead' }),
    ).rejects.toMatchObject({ code: 'source_config_invalid' })

    await linked.saveBrainy(shared, ANNA, mine)
    expect((await linked.view(shared, ANNA.id)).brainy).toEqual(mine)
  })

  it('stops reading a source the project no longer names', async () => {
    await linked.saveGalley(shared, ANNA, null)
    await linked.saveBrainy(shared, ANNA, null)
    expect(await linked.read(shared)).toEqual([])
    expect((await linked.view(shared, ANNA.id)).brainy).toBeNull()
  })
})
