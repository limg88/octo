import {
  type Author,
  type BrainySourceConfig,
  cleanBrainySource,
  cleanGalleySource,
  DomainError,
  GALLEY_TEXT_FOLDER,
  type GalleySourceConfig,
  type Identity,
  isLinkedService,
  LINKED_SERVICES,
  type LinkedService,
  MEETINGS_FOLDER,
  membershipsAllowing,
  nextHolderMayRead,
  type Project,
  readingOutcomeOf,
  readMeetingRow,
  type ServerReading,
  type SharedProject,
  type SourceRun,
} from '@octo/domain'
import type { GalleyDocuments } from './galley-documents.ts'
import type { Ingestion } from './ingestion.ts'
import type { Meetings } from './meetings.ts'
import type {
  Clock,
  DocumentSource,
  EvidenceContents,
  MeetingSource,
  MeetingTranscript,
  MeetingWorkspace,
  Memberships,
  ProjectFiles,
  ReadingLog,
  SharedProjects,
  SourceChoice,
  SourceSettings,
} from './ports.ts'

/** Brainy as one person, for as long as a piece of work lasts. */
export type BrainyAccess = { source: MeetingSource; workspace: MeetingWorkspace }

/**
 * The services the people sign in to, as the use cases reach them: each call is made as one
 * person, with that person's link and nobody else's.
 */
export type LinkedAccess = {
  /** The services this server has an address for. */
  available(): LinkedService[]
  /** Starts a sign-in: the address to send the person's browser to. */
  begin(service: LinkedService, person: Identity): Promise<string>
  /** Ends a sign-in with what the service sent back; refused when the state is nobody's. */
  finish(service: LinkedService, state: string, code: string): Promise<void>
  forget(service: LinkedService, personId: string): Promise<void>
  /** Who signed in to a service, the first who did first. */
  holders(service: LinkedService): Promise<Identity[]>
  brainy<Result>(person: Identity, work: (brainy: BrainyAccess) => Promise<Result>): Promise<Result>
  galley<Result>(
    person: Identity,
    work: (galley: DocumentSource) => Promise<Result>,
  ): Promise<Result>
}

export type LinkedSourcesDeps = {
  access: LinkedAccess
  projects: Pick<SharedProjects, 'all'>
  memberships: Memberships
  projectOf: (shared: SharedProject) => Project
  /** The settings of the folder of a project on the server: here they are written too. */
  settings: SourceSettings
  /** The meetings of a project as one person reads them from Brainy. */
  meetingsOf: (person: Identity, source: MeetingSource) => Pick<Meetings, 'sync'>
  documentsOf: (person: Identity, source: DocumentSource) => Pick<GalleyDocuments, 'sync'>
  log: ReadingLog
  files: Pick<ProjectFiles, 'under' | 'read'>
  contents: Pick<EvidenceContents, 'keep'>
  ingestion: Pick<Ingestion, 'open' | 'upload' | 'confirm'>
  clock: Clock
  report?: (error: unknown) => void
}

export type LinkedServiceView = {
  service: LinkedService
  /** False when this server has no address for the service: nothing can be linked. */
  available: boolean
  /** Whether who asks signed in. */
  mine: boolean
  /** Who of the project signed in, by name: who the server can read as. */
  holders: string[]
  last: ServerReading | null
}

export type LinkedSourcesView = {
  services: LinkedServiceView[]
  brainy: BrainySourceConfig | null
  galley: GalleySourceConfig | null
}

/** What a person is shown to choose from, while setting a project up. */
export type LinkedChoiceAsk =
  | { kind: 'workspaces' }
  | { kind: 'spaces'; workspaceId: string }
  | { kind: 'collections'; parentId: string }
  | { kind: 'archives'; workspaceId: string }
  | { kind: 'projects'; collectionId: string }
  | { kind: 'galley' }

export type NewClientSpace = {
  workspaceId: string
  /** The name of the space, and of the collection of meetings inside it. */
  title: string
  /** The group of Brainy that sees the space: made by hand in Brainy, never by Octo. */
  group: string
  /** The archive the recorder publishes to: the model of the collection, and where to sort from. */
  archiveCollectionId: string
  /** The option of «Project» that marks the meetings of this project. */
  project: string
  since: string | null
}

/** How a sorting went: what was, or would be, moved from the archive to the space. */
export type Sorting = {
  /** False when who sorts does not see the archive: nothing was looked at. */
  archiveSeen: boolean
  rows: Array<{ id: string; title: string; day: string }>
  moved: number
}

/**
 * Brainy and Galley for the shared projects: who signed in, what a project reads from them, the
 * space of a client and the sorting of its meetings, and the readings the server makes by
 * itself. A meeting enters a project only from the collection of its space, and only with its
 * option of «Project»; nobody's sign-in is ever used for a project they have no role in.
 */
export type LinkedSources = {
  view(shared: SharedProject, personId: string): Promise<LinkedSourcesView>
  begin(service: string, person: Identity): Promise<string>
  finish(service: string, state: string, code: string): Promise<void>
  forget(service: string, personId: string): Promise<void>
  choices(person: Identity, ask: LinkedChoiceAsk): Promise<SourceChoice[]>
  /**
   * Sets what a project reads. Who sets it must see it with their own sign-in: nobody makes the
   * server read, as somebody else, a collection they cannot open themselves.
   */
  saveBrainy(
    shared: SharedProject,
    person: Identity,
    config: BrainySourceConfig | null,
  ): Promise<void>
  saveGalley(
    shared: SharedProject,
    person: Identity,
    config: GalleySourceConfig | null,
  ): Promise<void>
  /** Makes the space of a client and its collection, and sets the project to read from it. */
  createSpace(shared: SharedProject, person: Identity, space: NewClientSpace): Promise<void>
  /** Moves to the space the meetings of the archive with the option of the project. */
  sort(shared: SharedProject, person: Identity, options: { dryRun: boolean }): Promise<Sorting>
  read(shared: SharedProject): Promise<ServerReading[]>
  readAll(): Promise<ServerReading[]>
  /**
   * The transcripts of some meetings of a project, by the id of the meeting, read now from
   * Brainy as who the server reads the project as. Only a meeting Brainy itself lists in the
   * collection of the project, with its option, is looked at, and which page its transcript is
   * comes from Brainy: nothing written in the folder of the project can name a page to read.
   * They are given to who asked and kept nowhere; what cannot be read is left out.
   */
  transcripts(
    projectId: string,
    meetingIds: readonly string[],
  ): Promise<Map<string, MeetingTranscript>>
}

const ACTION = 'project.work'
/** How Brainy's refusal to open a collection is told: who asks does not see it. */
const NOT_SEEN: readonly string[] = ['feed_failed', 'feed_not_found']
const authorOf = (person: Identity): Author => ({ id: person.id, name: person.name })
/** Where each service writes in the folder of a project: what a reading publishes. */
const FOLDER: Record<LinkedService, string> = {
  brainy: MEETINGS_FOLDER,
  galley: GALLEY_TEXT_FOLDER,
}

export function createLinkedSources(deps: LinkedSourcesDeps): LinkedSources {
  const { access } = deps

  const serviceOf = (name: string): LinkedService => {
    if (!isLinkedService(name) || !access.available().includes(name)) {
      throw new DomainError('source_not_configured', name)
    }
    return name
  }

  /** Who signed in to a service and still has a role in the project. */
  async function holdersOf(service: LinkedService, projectId: string): Promise<Identity[]> {
    const allowed: Identity[] = []
    for (const person of await access.holders(service)) {
      const granted = membershipsAllowing(await deps.memberships.of(person), ACTION)
      if (granted.some((membership) => membership.projectId === projectId)) allowed.push(person)
    }
    return allowed
  }

  /** What a reading left in the folder of the project enters the register of the evidence. */
  async function publish(project: Project, service: LinkedService): Promise<void> {
    const paths = await deps.files.under(project.folder, FOLDER[service])
    if (paths.length === 0) return
    const id = `${service}-${deps.clock.now().toISOString()}`
    await deps.ingestion.open(project.id, id, { source: service, mode: 'partial' })
    const parts = []
    for (const path of paths) {
      const content = await deps.files.read(project.folder, path)
      const { sha256 } = await deps.contents.keep(project.id, content)
      await deps.ingestion.upload(project.id, id, { path, sha256 }, content)
      parts.push({ path, sha256 })
    }
    await deps.ingestion.confirm(project.id, id, parts)
  }

  /**
   * Refuses a setting that names what who sets it does not see: the space in the workspace, the
   * collection in the space, the option among those of the collection, the archive among the
   * private collections. Each is looked for in what Brainy lists to that person.
   */
  async function seenBy(workspace: MeetingWorkspace, config: BrainySourceConfig): Promise<void> {
    const among = (found: readonly SourceChoice[], id: string, name: string): void => {
      if (!found.some((choice) => choice.id.toLowerCase() === id)) {
        throw new DomainError('source_config_invalid', name)
      }
    }
    among(await workspace.workspaces(), config.workspaceId, 'workspaceId')
    among(await workspace.spaces(config.workspaceId), config.spaceId, 'spaceId')
    among(await workspace.collections(config.spaceId), config.collectionId, 'collectionId')
    if (config.archiveCollectionId !== null) {
      among(
        await workspace.archives(config.workspaceId),
        config.archiveCollectionId,
        'archiveCollectionId',
      )
    }
    const options = await workspace.projects(config.archiveCollectionId ?? config.collectionId)
    if (!options.includes(config.project)) throw new DomainError('source_config_invalid', 'project')
  }

  async function sortAs(
    brainy: BrainyAccess,
    config: BrainySourceConfig,
    dryRun: boolean,
  ): Promise<Sorting> {
    if (config.archiveCollectionId === null) return { archiveSeen: false, rows: [], moved: 0 }
    let listed: Awaited<ReturnType<MeetingSource['list']>>
    try {
      listed = await brainy.source.list(
        { ...config, collectionId: config.archiveCollectionId },
        null,
      )
    } catch (error) {
      // An archive Brainy does not open is not seen; any other failure is told as it is.
      if (error instanceof DomainError && NOT_SEEN.includes(error.code)) {
        return { archiveSeen: false, rows: [], moved: 0 }
      }
      throw error
    }
    // The same rule that lets a meeting in: the option of the project, and nothing else.
    const rows = listed.rows
      .filter((row) => readMeetingRow(row, config.project).status === 'complete')
      .map(({ id, title, day }) => ({ id, title, day }))
    if (dryRun) return { archiveSeen: true, rows, moved: 0 }
    for (const row of rows) await brainy.workspace.move(row.id, config.collectionId)
    return { archiveSeen: true, rows, moved: rows.length }
  }

  /** One reading of a service as one person. */
  function run(project: Project, service: LinkedService, person: Identity): Promise<SourceRun> {
    if (service === 'galley') {
      return access.galley(person, (galley) => deps.documentsOf(person, galley).sync(project))
    }
    return access.brainy(person, async (brainy) => {
      const config = (await deps.settings.load(project.folder)).brainy
      // Who sees the archive sorts before reading; who does not reads what was already sorted.
      if (config) {
        await sortAs(brainy, config, false).catch((error: unknown) => deps.report?.(error))
      }
      return deps.meetingsOf(person, brainy.source).sync(project)
    })
  }

  async function readService(
    project: Project,
    service: LinkedService,
  ): Promise<ServerReading | null> {
    let last: ServerReading | null = null
    for (const person of await holdersOf(service, project.id)) {
      const done = await run(project, service, person)
      const outcome = readingOutcomeOf(done)
      last = {
        feed: service,
        at: done.at,
        outcome,
        written: done.written,
        unchanged: done.unchanged,
        by: authorOf(person),
        error: done.error,
      }
      await deps.log.record(project.id, last)
      if (done.error === null) await publish(project, service)
      if (!nextHolderMayRead(outcome)) break
    }
    return last
  }

  async function read(shared: SharedProject): Promise<ServerReading[]> {
    const project = deps.projectOf(shared)
    const config = await deps.settings.load(project.folder)
    const done: ServerReading[] = []
    for (const service of access.available()) {
      if (config[service] === null) continue
      const reading = await readService(project, service)
      if (reading) done.push(reading)
    }
    return done
  }

  async function save(
    shared: SharedProject,
    change: { brainy: BrainySourceConfig | null } | { galley: GalleySourceConfig | null },
  ): Promise<void> {
    const { folder } = deps.projectOf(shared)
    await deps.settings.save(folder, { ...(await deps.settings.load(folder)), ...change })
  }

  return {
    async view(shared, personId) {
      const project = deps.projectOf(shared)
      const config = await deps.settings.load(project.folder)
      const last = new Map(
        (await deps.log.last(project.id)).map((reading) => [reading.feed, reading]),
      )
      const available = access.available()
      const services: LinkedServiceView[] = []
      for (const service of LINKED_SERVICES) {
        const on = available.includes(service)
        const mine = on ? await access.holders(service) : []
        const holders = on ? await holdersOf(service, project.id) : []
        services.push({
          service,
          available: on,
          mine: mine.some((holder) => holder.id === personId),
          holders: holders.map((holder) => holder.name),
          last: last.get(service) ?? null,
        })
      }
      return { services, brainy: config.brainy, galley: config.galley }
    },

    begin: async (service, person) => access.begin(serviceOf(service), person),
    finish: async (service, state, code) => access.finish(serviceOf(service), state, code),
    forget: async (service, personId) => access.forget(serviceOf(service), personId),

    async choices(person, ask) {
      if (ask.kind === 'galley') {
        serviceOf('galley')
        return access.galley(person, (galley) => galley.collections())
      }
      serviceOf('brainy')
      return access.brainy(person, async ({ workspace }) => {
        switch (ask.kind) {
          case 'workspaces':
            return workspace.workspaces()
          case 'spaces':
            return workspace.spaces(ask.workspaceId)
          case 'collections':
            return workspace.collections(ask.parentId)
          case 'archives':
            return workspace.archives(ask.workspaceId)
          case 'projects':
            return (await workspace.projects(ask.collectionId)).map((name) => ({
              id: name,
              name,
            }))
        }
      })
    },

    async saveBrainy(shared, person, config) {
      if (config === null) return save(shared, { brainy: null })
      const brainy = cleanBrainySource(config)
      serviceOf('brainy')
      await access.brainy(person, ({ workspace }) => seenBy(workspace, brainy))
      await save(shared, { brainy })
    },

    async saveGalley(shared, person, config) {
      if (config === null) return save(shared, { galley: null })
      const galley = cleanGalleySource(config)
      serviceOf('galley')
      const mine = await access.galley(person, (source) => source.collections())
      if (!mine.some(({ id }) => id.toLowerCase() === galley.collectionId)) {
        throw new DomainError('source_config_invalid', 'collectionId')
      }
      await save(shared, { galley })
    },

    async createSpace(shared, person, space) {
      serviceOf('brainy')
      const title = space.title.trim()
      const group = space.group.trim()
      if (title === '') throw new DomainError('source_config_invalid', 'title')
      // A space with no group would be seen by nobody, or by everybody: it is not made.
      if (group === '') throw new DomainError('source_config_invalid', 'group')
      // Checked before anything is made in Brainy: a space is not left there by a bad setting.
      const draft = cleanBrainySource({
        workspaceId: space.workspaceId,
        spaceId: space.workspaceId,
        collectionId: space.workspaceId,
        archiveCollectionId: space.archiveCollectionId,
        project: space.project,
        since: space.since,
      })
      const made = await access.brainy(person, async ({ workspace }) => {
        const archives = await workspace.archives(draft.workspaceId)
        if (!archives.some(({ id }) => id.toLowerCase() === draft.archiveCollectionId)) {
          throw new DomainError('source_config_invalid', 'archiveCollectionId')
        }
        const options = await workspace.projects(space.archiveCollectionId)
        if (!options.includes(draft.project)) {
          throw new DomainError('source_config_invalid', 'project')
        }
        const { id: spaceId } = await workspace.createSpace({
          workspaceId: draft.workspaceId,
          title,
          group,
        })
        const { id: collectionId } = await workspace.createCollection({
          parentId: spaceId,
          title,
          like: space.archiveCollectionId,
        })
        return { spaceId, collectionId }
      })
      await save(shared, { brainy: cleanBrainySource({ ...draft, ...made }) })
    },

    async sort(shared, person, { dryRun }) {
      serviceOf('brainy')
      const config = (await deps.settings.load(deps.projectOf(shared).folder)).brainy
      if (!config) throw new DomainError('source_not_configured', 'brainy')
      return access.brainy(person, (brainy) => sortAs(brainy, config, dryRun))
    },

    read,

    async transcripts(projectId, meetingIds) {
      const texts = new Map<string, MeetingTranscript>()
      if (!access.available().includes('brainy')) return texts
      const shared = (await deps.projects.all()).find((project) => project.id === projectId)
      const [person] = await holdersOf('brainy', projectId)
      if (!shared || !person) return texts
      const config = (await deps.settings.load(deps.projectOf(shared).folder)).brainy
      if (!config) return texts
      await access.brainy(person, async ({ source }) => {
        const { rows } = await source.list(config, null)
        const ofProject = new Set(
          rows
            .filter((row) => readMeetingRow(row, config.project).status === 'complete')
            .map((row) => row.id.toLowerCase()),
        )
        for (const meetingId of meetingIds) {
          if (!ofProject.has(meetingId.toLowerCase())) continue
          const { transcriptId } = await source.report(meetingId)
          const transcript = transcriptId === null ? null : await source.transcript(transcriptId)
          if (transcript !== null) texts.set(meetingId, transcript)
        }
      })
      return texts
    },

    async readAll() {
      const done: ServerReading[] = []
      for (const shared of await deps.projects.all()) {
        try {
          done.push(...(await read(shared)))
        } catch (error) {
          deps.report?.(error)
        }
      }
      return done
    },
  }
}
