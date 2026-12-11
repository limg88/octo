// «Oggi» of a shared project, composed on the server for the person who asks: the same use case
// the desktop app runs, on the folder the server holds. What the server does not do yet (Claude,
// the readings of the sources, the deliverables) is left out here and comes with its increment.
import { join, relative, sep } from 'node:path'
import {
  type CompanyRecords,
  createDashboard,
  createDayClosing,
  createFeeds,
  createForecastReadings,
  createForecasts,
  createHours,
  createMailClosing,
  createProjectSheets,
  createReadings,
  createRisks,
  createSources,
  createTeam,
  createToday,
  type Dashboard,
  evidenceWithKept,
  type ForecastDeps,
  type Forecasts,
  filesWithKept,
  type Hours,
  importedMeetings,
  type KeptDocuments,
  type KeptTexts,
  keptMails,
  keptMeetings,
  type MailArchive,
  type MeetingReader,
  type ProjectSheets,
  type Risks,
  type SecretVault,
  type SharedPoints,
  type SharedPointsView,
  settingsOwnedBy,
  type Today,
  type TodayJudge,
  type TodayView,
  withKeptMeetings,
} from '@octo/application'
import {
  DomainError,
  type HoursEntry,
  type Identity,
  type OpenPointRegister,
  type Project,
  parseTimesheetExport,
  type SharedProject,
  type WarehouseFeedConfig,
} from '@octo/domain'
import {
  createConnectorFeedReader,
  createFsDashboardSettings,
  createFsEvidenceReader,
  createFsFeedIndexes,
  createFsForecastSettings,
  createFsHoursSettings,
  createFsMemoryWriter,
  createFsProjectFiles,
  createFsRiskRegisterStore,
  createFsSharedReadings,
  createFsSourceSettings,
  createFsTeamStore,
  createFsTrackerExports,
  createJiraHoursReader,
  createJsonPersonalSources,
  createJsonSourceStates,
  createJsonTodayStore,
  createKeptPersonalSources,
  createKeptSourceStates,
  createKeptTodayStore,
  createSplitSourceSettings,
  createWarehouseOrdersReader,
  createWarehouseTimesheetReader,
  createXlsxModel,
} from '@octo/infrastructure'

const PROJECTS_FOLDER = 'projects'
const CONTENTS_FOLDER = 'contents'
const PEOPLE_FOLDER = 'people'
const SERVER_NAME = 'server'
/** Stands for the credential and the settings of a warehouse the server never reaches. */
const PUBLISHED = 'published'
const PUBLISHED_WAREHOUSE: WarehouseFeedConfig = {
  since: '2000-01-01',
  targetFolder: '',
  host: PUBLISHED,
  port: 0,
  database: PUBLISHED,
  user: PUBLISHED,
  ownerEmail: '',
  projectCodes: [],
  tls: 'verify_full',
}

/** Where the server keeps the folder of a shared project, under its own data folder. */
export const projectFolderOf = (dataFolder: string, projectId: string): string =>
  join(dataFolder, PROJECTS_FOLDER, encodeURIComponent(projectId))

/** Where the contents of the evidence of a project are kept, outside what the agent reads. */
export const contentsFolderOf = (dataFolder: string, projectId: string): string =>
  join(dataFolder, CONTENTS_FOLDER, encodeURIComponent(projectId))

/** A shared project as the use cases of the desktop app know a project: a folder with a name. */
export const projectOnServer = (dataFolder: string, shared: SharedProject): Project => ({
  id: shared.id,
  name: shared.name,
  folder: projectFolderOf(dataFolder, shared.id),
  addedAt: '',
})

const notHereYet = async (): Promise<never> => {
  throw new DomainError('not_served')
}
/** The credentials of the sources come to the server with their vault: until then, none. */
const NO_SECRETS: SecretVault = { get: async () => null, set: notHereYet, remove: notHereYet }
/** What stands for a credential the server holds, where only its presence is asked. */
const HELD_BY_SERVER = 'held-by-the-server'
/** The mail is read on the computers of the people, never by the server. */
const NO_MAIL: MailArchive = { available: false, between: notHereYet, read: notHereYet }

export type TodayOnServer = (person: Identity, project: SharedProject) => Promise<TodayView>

/**
 * The page of the day of a shared project for a person: what is of the project is read from its
 * folder, what is of the person (what they put away, their settings) from a folder of their own.
 */
export function createTodayOnServer(
  dataFolder: string,
  now: () => Date,
  /** The open points of a shared project: on the server they are state shared with versions. */
  points: (projectId: string) => Promise<OpenPointRegister>,
): TodayOnServer {
  const sections = createSectionsOnServer(dataFolder, now, points)
  return (person, shared) => sections(person, shared).today()
}

/** The sections of a shared project the server computes from its folder, for a person. */
export type SectionsOnServer = (
  person: Identity,
  project: SharedProject,
) => {
  today(): Promise<TodayView>
  project: Project
  dashboard: Dashboard
  /** «Commessa»: every project code over its whole life, with its hours, costs and margins. */
  sheets: ProjectSheets
  /** The points a closing of the day left as somebody changed them meanwhile, in this use. */
  untouched: () => number
  /** «Previsionale» and the budget: the month computed, and what who works on the project sets. */
  forecasts: Pick<Forecasts, 'view' | 'settings' | 'saveSettings' | 'readOrders'>
  /** «Ore»: the timesheets published against the hours the server read from the tracker. */
  hours: Pick<Hours, 'view' | 'settings' | 'saveSettings'>
  /** The register of the risks: of the project, the same for everyone who works on it. */
  risks: Risks
  /** What a person says of their own page of the day: kept for them, seen by nobody else. */
  own: Pick<
    Today,
    | 'decide'
    | 'muteKind'
    | 'mailTurn'
    | 'saveAddresses'
    | 'visited'
    | 'setNotify'
    | 'evaluate'
    | 'placeMeeting'
    | 'closeDay'
  >
}

/**
 * The use cases of the desktop app on the folder the server holds: the same code computes the
 * page of the day and the dashboard, from what the readings and the computers published there.
 */
/** Outside a run in line nobody asks Claude: who tries is told it is not served. */
const notAsked = async (): Promise<never> => {
  throw new DomainError('not_served')
}
const NO_JUDGE: TodayJudge = { mails: notAsked, risks: notAsked, summary: notAsked }

export function createSectionsOnServer(
  dataFolder: string,
  now: () => Date,
  points: (projectId: string) => Promise<OpenPointRegister>,
  /**
   * What the remote reader published of the company system: with it «Commessa» is computed here
   * from the timesheets and the orders the server holds, never asked of the warehouse.
   */
  published?: Pick<CompanyRecords, 'timesheets' | 'orders'>,
  /**
   * Claude as the worker runs it, for the page of the day: only a run in line has one. Without,
   * the pages are computed and nothing is asked.
   */
  asked?: TodayJudge,
  /**
   * With the shared points, the closing of the day: the recorded meetings the project holds are
   * counted on the page; they are read only by a run in line, which brings who reads them.
   */
  closing?: {
    points: Pick<SharedPoints, 'view' | 'close'>
    reader?: Pick<MeetingReader, 'closing'>
  },
  /**
   * Whether somebody gave the server a credential for a feed of a project: the page then says
   * the feed is read, and asks nobody for a credential the server already holds.
   */
  held?: (projectId: string, feed: string) => Promise<boolean>,
  /**
   * The texts the database keeps of a project: a project brought in has its mails and meetings
   * there and not in its folder, and the page of the day is filled from them.
   */
  texts?: KeptTexts,
  /**
   * Where what each person keeps of a project is written (the page of the day, the sources as
   * they read them, their states): the database. Without, a folder of the person under the data
   * folder, as an app keeps it.
   */
  kept?: (owner: string) => KeptDocuments,
): SectionsOnServer {
  const clock = { now }
  const writer = createFsMemoryWriter()
  /** The project a folder under the data folder is of; null for any other folder. */
  const projectIdOf = (folder: string): string | null => {
    const [parent, name, ...deeper] = relative(dataFolder, folder).split(sep)
    return parent === PROJECTS_FOLDER && name && deeper.length === 0
      ? decodeURIComponent(name)
      : null
  }
  const inFolder = createFsProjectFiles()
  const files = texts ? filesWithKept(inFolder, texts, projectIdOf) : inFolder
  const evidence = texts
    ? evidenceWithKept(createFsEvidenceReader(), texts, projectIdOf)
    : createFsEvidenceReader()
  const team = createTeam({ store: createFsTeamStore(), writer })
  const sheets = createXlsxModel()
  const hoursSettings = createFsHoursSettings()

  return (person, shared) => {
    const project = projectOnServer(dataFolder, shared)
    const personFolder = join(dataFolder, PEOPLE_FOLDER, encodeURIComponent(person.id))
    const projectOf = async (folder: string) => (folder === project.folder ? project : null)
    const identity = () => person
    const owner = () => ({ email: person.email, upn: person.username })
    const documents = kept?.(person.id)
    const settings = settingsOwnedBy(
      createSplitSourceSettings(
        createFsSourceSettings(),
        documents
          ? createKeptPersonalSources(documents, projectOf)
          : createJsonPersonalSources(personFolder, projectOf),
      ),
      identity,
    )
    const states = documents
      ? createKeptSourceStates(documents)
      : createJsonSourceStates(personFolder)
    const readings = createReadings({
      shared: createFsSharedReadings(),
      states,
      clock,
      me: () => ({ name: person.name, computer: SERVER_NAME }),
    })
    const sources = createSources({
      settings,
      states,
      readings,
      archive: NO_MAIL,
      writer,
      clock,
      files,
    })
    // The pages only ask whether a credential is there: the readings have the vault that opens it.
    const feedSecrets: SecretVault = {
      ...NO_SECRETS,
      get: async (key) => {
        const feed = key.slice(key.lastIndexOf('/') + 1)
        return held && (await held(shared.id, feed)) ? HELD_BY_SERVER : null
      },
    }
    const feeds = createFeeds({
      settings,
      readings,
      indexes: createFsFeedIndexes(),
      secrets: feedSecrets,
      reader: createConnectorFeedReader({ owner }),
      writer,
      files,
      clock,
      identity,
    })
    const hours = createHours({
      settings: hoursSettings,
      files,
      sources: settings,
      secrets: NO_SECRETS,
      tracker: createJiraHoursReader(),
      timesheets: createWarehouseTimesheetReader({ owner }),
      writer,
      clock,
      team: (of) => team.get(of),
      // The timesheets are those the company system published, without what the people cost.
      ...(published
        ? {
            held: async () => {
              const kept = await published.timesheets(shared.id)
              if (kept === null) return null
              const entries = parseTimesheetExport({ rows: kept.rows }) ?? []
              return { entries, months: new Set(entries.map((row) => row.day.slice(0, 7))).size }
            },
          }
        : {}),
    })
    // The company system as the server holds it: null where nothing of it was ever published.
    const company = published
      ? {
          timesheet: async (): Promise<HoursEntry[] | null> => {
            const kept = await published.timesheets(shared.id)
            return kept === null ? null : parseTimesheetExport({ rows: kept.rows })
          },
          readMonths: async () => (await published.timesheets(shared.id))?.wholeMonths ?? null,
          // The orders are those published: no warehouse is asked, and no credential is used.
          sources: {
            ...settings,
            load: async (folder: string) => {
              const config = await settings.load(folder)
              return { ...config, dwsi: config.dwsi ?? PUBLISHED_WAREHOUSE }
            },
          },
          secrets: { ...NO_SECRETS, get: async () => PUBLISHED },
          orders: {
            read: async () => {
              const orders = await published.orders(shared.id)
              if (orders === null) throw new DomainError('source_not_configured')
              return orders
            },
          },
        }
      : null
    const forecastDeps: ForecastDeps = {
      settings: createFsForecastSettings(),
      files,
      sheets,
      timesheet: (of) => hours.timesheet(of),
      codes: async (of) => (await hoursSettings.load(of.folder)).projects,
      sources: settings,
      secrets: NO_SECRETS,
      orders: createWarehouseOrdersReader({ owner }),
      writer,
      readMonths: (of) => hours.timesheetMonths(of),
      readTimesheets: (of, period) => hours.readTimesheets(of, period),
      clock,
      worklog: (of) => hours.trackerHours(of),
      team: (of) => team.get(of),
      ...(company ?? {}),
    }
    const lifetimes = createProjectSheets(forecastDeps, createForecastReadings(forecastDeps))
    const dashboard = createDashboard({
      settings: createFsDashboardSettings(),
      exports: createFsTrackerExports(),
      clock,
      writer,
      team: (of) => team.get(of),
      sources: settings,
      worklog: (of) => hours.trackerHours(of),
    })
    const judge = asked ?? NO_JUDGE
    const risks = createRisks({
      store: createFsRiskRegisterStore(),
      writer,
      judge,
      evidence,
      clock,
    })
    // What a closing worked out is kept point by point, at the versions the points were read at.
    let read: SharedPointsView | null = null
    let untouched = 0
    const versionedPoints = closing && {
      async register() {
        read = await closing.points.view(shared.id)
        return read.register
      },
      async keep(_of: Project, next: OpenPointRegister) {
        const from = read ?? (await closing.points.view(shared.id))
        const done = await closing.points.close(shared.id, person, from, next)
        read = done.view
        untouched += done.untouched
        return next
      },
    }
    const dayClosing =
      closing && versionedPoints
        ? createDayClosing({
            points: versionedPoints,
            meetings: {
              imported: async (of) => {
                const recorded = await importedMeetings(files, of)
                return texts
                  ? withKeptMeetings(recorded, await keptMeetings(texts, shared.id))
                  : recorded
              },
            },
            files,
            reader: closing.reader ?? { closing: notAsked },
            evidence,
            clock,
            pm: () => person.name || null,
          })
        : undefined
    const forecasts = createForecasts(forecastDeps, createForecastReadings(forecastDeps))
    const today = createToday({
      hours,
      forecasts,
      dashboard,
      sprint: async () => '',
      deliverables: { list: async () => [] },
      sources,
      feeds,
      team,
      // What a signal that went away closes by itself comes with the readings on the server.
      points: { settle: () => points(shared.id) },
      ...(dayClosing ? { closing: dayClosing } : {}),
      // A mail of a colleague closes a point as a meeting does: at the version it was read at.
      ...(versionedPoints
        ? { mailClosing: createMailClosing({ points: versionedPoints, judge, evidence, clock }) }
        : {}),
      // Weighing the mail never proposes risks here: they are asked for by themselves, in line.
      risks: { register: risks.register, propose: risks.register },
      files,
      store: documents
        ? createKeptTodayStore(documents, projectOf)
        : createJsonTodayStore(personFolder, projectOf),
      ...(texts ? { mails: (_of, months) => keptMails(texts, shared.id, months) } : {}),
      judge,
      evidence,
      clock,
      identity,
    })
    return {
      today: () => today.view(project),
      project,
      dashboard,
      own: today,
      risks,
      hours,
      untouched: () => untouched,
      forecasts,
      sheets: {
        ...lifetimes,
        // Nothing of the company system published yet: no sheet, rather than a failure.
        list: async (of: Project) =>
          published && (await published.orders(shared.id)) === null ? [] : lifetimes.list(of),
      },
    }
  }
}
