import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { basename } from 'node:path'
import {
  createFeeds,
  createGalleyDocuments,
  createGlossary,
  createHours,
  createIngestion,
  createLinkedSources,
  createMeetings,
  createQuestionTools,
  createReadings,
  createServerReadings,
  createTeam,
  createTextMirror,
  createTicketChanges,
  createTrackerSnapshots,
  type LinkedSources,
  type OriginalStore,
  type QuestionTools,
  type SecretVault,
  type ServerReadings,
  type SourceSettings,
  type TicketChanges,
  type TrackerHoursRun,
  type TrackerSnapshotRun,
  trackerSource,
} from '@octo/application'
import {
  type Glossary,
  type HoursPeriod,
  type Identity,
  isDomainError,
  isServerFeed,
  type LinkedService,
  type Project,
  type ProjectTeam,
  type SharedProject,
  splitSources,
} from '@octo/domain'
import {
  createConnectorFeedReader,
  createFsDashboardSettings,
  createFsEvidenceContents,
  createFsFeedIndexes,
  createFsGlossaryStore,
  createFsHoursSettings,
  createFsMemoryWriter,
  createFsProjectFiles,
  createFsSharedReadings,
  createFsSourceSettings,
  createFsTeamStore,
  createFsTrackerExports,
  createJiraHoursReader,
  createJiraTicketStates,
  createKeptSourceStates,
  createLinkedAccess,
  createTrackerReader,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgKeptDocuments,
  createPgMemberships,
  createPgProjectTexts,
  createPgReadingLog,
  createPgServiceLinks,
  createPgSharedProjects,
  createPgSourceCredentials,
  createPgTicketChangeLog,
  type OctoDatabase,
  type SecretCipher,
} from '@octo/persistence'
import { classesFromRegister } from './import-folder.ts'
import { contentsFolderOf, projectFolderOf, projectOnServer } from './today.ts'
import { createTurns, type TurnHolder } from './turns.ts'

/** What the server does with the sources of the projects: it reads them, and changes one thing. */
/** A day as it is written: `YYYY-MM-DD`. */
const DAY_CHARS = 10

export type ServerSources = {
  readings: ServerReadings
  tickets: TicketChanges
  /** Brainy and Galley: the meetings and the documents of the projects. */
  linked: LinkedSources
  /** What a question may ask of Brainy and Galley while it is answered, as who asked it. */
  questionTools: QuestionTools
  /** The people, the calendar and the glossary of the projects. */
  people: ProjectPeople
  /** The tracker and its hours, read when a person asks, with their own credential. */
  trackerNow: TrackerNow
}

/**
 * What the pages «Cruscotto» and «Ore» ask to read now. Each reads as who asks, with the
 * credential that person gave: nobody reads as a colleague because they pressed a button.
 */
export type TrackerNow = {
  snapshot(shared: SharedProject, person: Identity): Promise<TrackerSnapshotRun>
  /** Null when there was nothing to do: no tracker, no credential of one's own, a fresh reading. */
  refresh(shared: SharedProject, person: Identity): Promise<TrackerSnapshotRun | null>
  hours(shared: SharedProject, person: Identity, period: HoursPeriod): Promise<TrackerHoursRun>
  /** Who is reading the tracker of the project now, whoever asked; null when nobody is. */
  reading(shared: SharedProject): TurnHolder | null
}

/**
 * Who works on a shared project and how its words are written, kept by the server for everyone
 * who works on it. The people are also written as a text of the project, to be read and cited;
 * the glossary puts right the transcripts that enter.
 */
export type ProjectPeople = {
  team(shared: SharedProject): Promise<ProjectTeam>
  saveTeam(shared: SharedProject, team: ProjectTeam): Promise<ProjectTeam>
  glossary(shared: SharedProject): Promise<Glossary>
  saveGlossary(shared: SharedProject, glossary: Glossary): Promise<Glossary>
}

/**
 * Where Brainy and Galley are, and the address of this server as a browser reaches it: a
 * sign-in comes back there. A service with no address, or a server with no public address,
 * links nothing.
 */
export type LinkedEndpoints = { brainy?: string; galley?: string; publicUrl?: string }

/** Where a service sends a person back after the sign-in, under the address of the server. */
export const linkReturnPath = (service: string): string => `/links/${service}/callback`

/** Demos and tests only: fake systems on this computer in place of the real ones. */
export type DevEndpoints = { jira?: string; ado?: string; confluence?: string }

/** The owner of what the server keeps of its own readings: no person. */
const SERVER_OWNER = ''
/** The feeds whose account is an address of the person. */
const WITH_ACCOUNT = ['jira', 'confluence'] as const
const SEPARATOR = '/'
/** The feeds that are trackers: the dashboard is computed from what they hold. */
const TRACKERS: readonly string[] = ['ado', 'jira']
/** The two readings of a tracker that one project makes one at a time on this server. */
const TRACKER_TURN = 'tracker'
const HOURS_TURN = 'hours'

/**
 * The readings of the server, wired for who keeps the credentials (the server) and for who reads
 * (the worker): one database, one data folder, one main key. The settings of a feed are of the
 * project, kept in its folder on the server and set from the web; what is of the person is the
 * account and the credential, both kept by the server.
 */
export function serverReadingsOf(
  db: OctoDatabase,
  dataFolder: string,
  cipher: SecretCipher,
  devEndpoints: DevEndpoints = {},
  linkedEndpoints: LinkedEndpoints = {},
  originals: OriginalStore | null = null,
): ServerSources {
  const clock = { now: () => new Date() }
  const credentials = createPgSourceCredentials(db, cipher)
  const projectIdOf = (folder: string): string => decodeURIComponent(basename(folder))
  const mirror = createTextMirror({
    texts: createPgProjectTexts(db),
    projectOf: (folder) => {
      const projectId = projectIdOf(folder)
      return projectFolderOf(dataFolder, projectId) === folder ? projectId : null
    },
    classesOf: classesFromRegister(db),
    ...(originals === null ? {} : { originals }),
    report: (error) => console.error('a text or an original of the project was not kept', error),
  })
  const files = mirror.files(createFsProjectFiles())
  const writer = mirror.writer(createFsMemoryWriter())
  const stored = createFsSourceSettings()
  const reader = createConnectorFeedReader({ devEndpoints })
  const indexes = createFsFeedIndexes()
  const shared = createFsSharedReadings()
  // What the server knows of its own readings is of no person: the owner '' in the database.
  const states = createKeptSourceStates(createPgKeptDocuments(db, SERVER_OWNER))
  const contents = createFsEvidenceContents({
    projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
    contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
  })

  /** The settings of the folder, with the account of the person where a feed has one. */
  const settingsOf = (person: Identity): SourceSettings => ({
    ...stored,
    async load(projectFolder) {
      const config = await stored.load(projectFolder)
      const mine: Record<string, unknown> = { ...config }
      for (const feed of WITH_ACCOUNT) {
        const read = config[feed]
        if (read === null) continue
        const account = await credentials.account(projectIdOf(projectFolder), feed, person.id)
        mine[feed] = { ...read, email: account ?? person.email }
      }
      return mine as typeof config
    },
    // What a feed reads is of the project; the account it is read with stays of who linked it
    // first, and that of everybody else is kept with their credential.
    async save(projectFolder, config) {
      await stored.save(
        projectFolder,
        splitSources(config, await stored.load(projectFolder)).shared,
      )
    },
  })

  /** The credentials of one person, as the feeds ask for them: by project and feed. */
  const vaultOf = (person: Identity): SecretVault => {
    const named = (key: string): [string, string] => {
      const at = key.lastIndexOf(SEPARATOR)
      return [key.slice(0, at), key.slice(at + 1)]
    }
    return {
      get: (key) => credentials.get(...named(key), person.id),
      set: async (key, value) => {
        const [projectId, feed] = named(key)
        const account = isServerFeed(feed)
          ? await credentials.account(projectId, feed, person.id)
          : null
        await credentials.set(projectId, feed, person, value, account)
      },
      remove: (key) => credentials.remove(...named(key), person.id),
    }
  }

  const ingestion = createIngestion({
    acquisitions: createPgAcquisitions(db),
    contents,
    ids: { next: () => randomUUID() },
    clock,
  })
  /** The turns of the readings of the server, taken as one person. */
  const turnsOf = (person: Identity) =>
    createReadings({
      shared,
      states,
      clock,
      me: () => ({ name: person.name, computer: `server ${hostname()}` }),
    })
  const report = (error: unknown) => console.error(error)
  const team = createTeam({ store: createFsTeamStore(), writer })
  const glossary = createGlossary({ store: createFsGlossaryStore() })
  const { publicUrl, ...services } = linkedEndpoints
  const access = createLinkedAccess({
    links: createPgServiceLinks(db, cipher),
    // Without the address a sign-in comes back to, no service can be linked.
    endpoints: publicUrl ? services : {},
    returnUrl: (service: LinkedService) => `${publicUrl ?? ''}${linkReturnPath(service)}`,
  })
  const questionTools = createQuestionTools({
    access,
    projects: createPgSharedProjects(db),
    projectOf: (project) => projectOnServer(dataFolder, project),
    settings: stored,
    writer,
    files,
  })
  const linked = createLinkedSources({
    access,
    projects: createPgSharedProjects(db),
    memberships: createPgMemberships(db),
    projectOf: (project) => projectOnServer(dataFolder, project),
    settings: stored,
    meetingsOf: (person, source) =>
      createMeetings({
        settings: stored,
        readings: turnsOf(person),
        source,
        files,
        writer,
        clock,
        team: (project) => team.get(project),
        glossary: (project) => glossary.entries(project),
      }),
    documentsOf: (person, source) =>
      createGalleyDocuments({ settings: stored, readings: turnsOf(person), source, files, writer }),
    log: createPgReadingLog(db),
    files,
    contents,
    ingestion,
    clock,
    report,
  })

  // A reading is made as one person, so its service is built for each request: what holds for
  // the project whoever asks (one reading at a time) is kept here, once for the server.
  const turns = createTurns()
  /** What a reading that found another one running answers: nothing, the other one will do. */
  const unlessBusy = (error: unknown): null => {
    if (isDomainError(error) && error.code === 'source_busy') return null
    throw error
  }
  const readSnapshot = (project: Project, person: Identity) =>
    turns.take(TRACKER_TURN, project.id, person.name, () => snapshotsOf(person).read(project))
  const readHours = (project: Project, person: Identity, period: HoursPeriod) =>
    turns.take(HOURS_TURN, project.id, person.name, () =>
      hoursOf(person).readFromTracker(project, period),
    )

  /** The tracker as it is now, read as one person, for the dashboard. */
  const snapshotsOf = (person: Identity) =>
    createTrackerSnapshots({
      settings: createFsDashboardSettings(),
      // With the reading the dashboard uses at hand, one made a moment ago is not made again.
      exports: createFsTrackerExports(),
      sources: settingsOf(person),
      secrets: vaultOf(person),
      tracker: createTrackerReader({ devEndpoints }),
      writer,
      clock,
    })
  /** The hours logged on Jira, read as one person, for «Ore». */
  const hoursOf = (person: Identity) =>
    createHours({
      settings: createFsHoursSettings(),
      files,
      sources: settingsOf(person),
      secrets: vaultOf(person),
      tracker: createJiraHoursReader({ devEndpoints }),
      timesheets: { read: async () => [] },
      writer,
      clock,
    })

  const readings = createServerReadings({
    projects: createPgSharedProjects(db),
    credentials,
    memberships: createPgMemberships(db),
    settings: stored,
    feedsOf: (person) =>
      createFeeds({
        settings: settingsOf(person),
        readings: turnsOf(person),
        indexes,
        secrets: vaultOf(person),
        reader,
        writer,
        files,
        clock,
        identity: () => person,
      }),
    projectOf: (project) => projectOnServer(dataFolder, project),
    log: createPgReadingLog(db),
    reader,
    files,
    contents,
    ingestion,
    clock,
    report,
    // The dashboard of a shared project is computed from the tracker as the server last read it:
    // after the feed of a tracker, the tracker itself, as the same person.
    async afterReading(project, person, feed) {
      if (!TRACKERS.includes(feed)) return
      const source = trackerSource(await settingsOf(person).load(project.folder))
      // Azure DevOps comes before Jira where a project has both: only its reading takes the picture.
      // Somebody who is reading it right now from a page takes the same picture.
      if (source?.kind === feed) await readSnapshot(project, person).catch(unlessBusy)
      // «Ore» compares the timesheets with the hours logged on Jira: read with the same reading,
      // for the month that runs and the one before, whole.
      if (feed !== 'jira') return
      const now = clock.now()
      const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
      const day = (date: Date) => date.toISOString().slice(0, DAY_CHARS)
      // Hours that cannot be read leave the reading of the tickets as it went.
      await readHours(project, person, { from: day(from), to: day(now) }).catch((error: unknown) =>
        console.error('the hours of the tracker were not read', error),
      )
    },
  })
  const tickets = createTicketChanges({
    tickets: createJiraTicketStates({ devEndpoints }),
    log: createPgTicketChangeLog(db),
    async access(projectId, person) {
      const folder = projectFolderOf(dataFolder, projectId)
      const config = (await settingsOf(person).load(folder)).jira
      const secret = await credentials.get(projectId, 'jira', person.id)
      return config === null || secret === null ? null : { config, secret }
    },
    clock,
  })
  const onServer = (shared: SharedProject) => projectOnServer(dataFolder, shared)
  const people: ProjectPeople = {
    team: (shared) => team.get(onServer(shared)),
    saveTeam: (shared, kept) => team.save(onServer(shared), kept),
    glossary: (shared) => glossary.get(onServer(shared)),
    saveGlossary: (shared, kept) => glossary.save(onServer(shared), kept),
  }
  const trackerNow: TrackerNow = {
    snapshot: (shared, person) => readSnapshot(onServer(shared), person),
    // A page that asks by itself while a reading runs waits for that one.
    refresh: (shared, person) =>
      turns
        .take(TRACKER_TURN, shared.id, person.name, () =>
          snapshotsOf(person).refresh(onServer(shared)),
        )
        .catch(unlessBusy),
    reading: (shared) => turns.running(TRACKER_TURN, shared.id),
    hours: (shared, person, period) => readHours(onServer(shared), person, period),
  }
  return { readings, tickets, linked, questionTools, people, trackerNow }
}
