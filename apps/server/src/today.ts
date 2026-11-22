// «Oggi» of a shared project, composed on the server for the person who asks: the same use case
// the desktop app runs, on the folder the server holds. What the server does not do yet (Claude,
// the readings of the sources, the deliverables) is left out here and comes with its increment.
import { join } from 'node:path'
import {
  createDashboard,
  createFeeds,
  createForecastReadings,
  createForecasts,
  createHours,
  createReadings,
  createRisks,
  createSources,
  createTeam,
  createToday,
  type Dashboard,
  type ForecastDeps,
  type MailArchive,
  type SecretVault,
  settingsOwnedBy,
  type Today,
  type TodayView,
} from '@octo/application'
import {
  DomainError,
  type Identity,
  type OpenPointRegister,
  type Project,
  type SharedProject,
} from '@octo/domain'
import {
  createClaudeTodayJudge,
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
  createSplitSourceSettings,
  createWarehouseOrdersReader,
  createWarehouseTimesheetReader,
  createXlsxModel,
} from '@octo/infrastructure'

const PROJECTS_FOLDER = 'projects'
const CONTENTS_FOLDER = 'contents'
const PEOPLE_FOLDER = 'people'
const SERVER_NAME = 'server'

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
  /** What a person says of their own page of the day: kept for them, seen by nobody else. */
  own: Pick<Today, 'decide' | 'muteKind' | 'mailTurn' | 'saveAddresses' | 'visited' | 'setNotify'>
}

/**
 * The use cases of the desktop app on the folder the server holds: the same code computes the
 * page of the day and the dashboard, from what the readings and the computers published there.
 */
export function createSectionsOnServer(
  dataFolder: string,
  now: () => Date,
  points: (projectId: string) => Promise<OpenPointRegister>,
): SectionsOnServer {
  const clock = { now }
  const files = createFsProjectFiles()
  const writer = createFsMemoryWriter()
  const evidence = createFsEvidenceReader()
  const team = createTeam({ store: createFsTeamStore(), writer })
  const sheets = createXlsxModel()
  const hoursSettings = createFsHoursSettings()

  return (person, shared) => {
    const project = projectOnServer(dataFolder, shared)
    const personFolder = join(dataFolder, PEOPLE_FOLDER, encodeURIComponent(person.id))
    const projectOf = async (folder: string) => (folder === project.folder ? project : null)
    const identity = () => person
    const owner = () => ({ email: person.email, upn: person.username })
    const settings = settingsOwnedBy(
      createSplitSourceSettings(
        createFsSourceSettings(),
        createJsonPersonalSources(personFolder, projectOf),
      ),
      identity,
    )
    const states = createJsonSourceStates(personFolder)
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
    const feeds = createFeeds({
      settings,
      readings,
      indexes: createFsFeedIndexes(),
      secrets: NO_SECRETS,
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
    })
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
    }
    const dashboard = createDashboard({
      settings: createFsDashboardSettings(),
      exports: createFsTrackerExports(),
      clock,
      writer,
      team: (of) => team.get(of),
      sources: settings,
      worklog: (of) => hours.trackerHours(of),
    })
    // Claude runs on the server from its own increment: until then nothing here asks it.
    const judge = createClaudeTodayJudge({ command: 'claude', env: {} })
    const today = createToday({
      hours,
      forecasts: createForecasts(forecastDeps, createForecastReadings(forecastDeps)),
      dashboard,
      sprint: async () => '',
      deliverables: { list: async () => [] },
      sources,
      feeds,
      team,
      // What a signal that went away closes by itself comes with the readings on the server.
      points: { settle: () => points(shared.id) },
      risks: createRisks({ store: createFsRiskRegisterStore(), writer, judge, evidence, clock }),
      files,
      store: createJsonTodayStore(personFolder, projectOf),
      judge,
      evidence,
      clock,
      identity,
    })
    return { today: () => today.view(project), project, dashboard, own: today }
  }
}
