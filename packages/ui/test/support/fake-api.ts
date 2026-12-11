// What the tests of the interface share: two projects, an answer and an api that answers by itself.
import type {
  AgentProgress,
  AgentStatus,
  FeedingStatus,
  FeedingStep,
  FeedView,
  MailSourceView,
  ReadingView,
  SessionView,
  TodayView,
} from '@octo/application'
import {
  type Assignment,
  DEFAULT_DASHBOARD_SETTINGS,
  DEFAULT_FORECAST_SETTINGS,
  DEFAULT_HOURS_SETTINGS,
  DEFAULT_MODEL_SETTINGS,
  type Deliverable,
  type DeliverableKind,
  type FeedName,
  type ModelSettings,
  NO_RISKS,
  NO_TEAM,
  type Preferences,
  type Project,
  type ProjectTeam,
  type QuestionRecord,
  type RestoreOutcome,
  type SourceRun,
  type SourceState,
} from '@octo/domain'
import { vi } from 'vitest'
import type { OctoApi, Result, SavedBackup } from '../../src/api.ts'

export const aurora: Project = {
  id: 'p-1',
  name: 'Aurora',
  folder: '/progetti/Aurora',
  addedAt: '2026-11-01',
}
export const boreale: Project = {
  id: 'p-2',
  name: 'Boreale',
  folder: '/progetti/Boreale',
  addedAt: '2026-11-02',
}

export const answered: QuestionRecord = {
  id: 'q-1',
  projectId: 'p-1',
  question: 'Quando consegniamo?',
  askedAt: '2026-11-14T08:00:00.000Z',
  durationMs: 9000,
  answer: {
    text: 'Consegna il **12 dicembre** [1]. Budget 14.500 euro [2]. Rischio alto [3]. Vedi [sito](https://example.com).',
    citations: [
      {
        n: 1,
        path: 'wiki/stato.md',
        quote: 'fissata al 12 dicembre 2026',
        status: 'verified',
        modifiedAt: '2026-11-10T09:00:00.000Z',
      },
      {
        n: 2,
        path: 'wiki/costi.md',
        quote: 'budget 99.000',
        status: 'quote_not_found',
        modifiedAt: null,
      },
    ],
    missing: ['data di collaudo'],
    markersWithoutCitation: [3],
  },
  error: null,
}

export const ok = <T>(value: T): Result<T> => ({ ok: true, value })

export const OWN_KIND: DeliverableKind = {
  id: 'proprio-nota-di-rilascio',
  title: 'Nota di rilascio',
  summary: 'Novità per chi usa il prodotto.',
  audience: 'client',
  fields: [{ key: 'domanda-1', label: 'Quale versione', kind: 'long', required: true }],
  instructions: 'Scrivi le novità.',
  checklist: ['Nessun nome interno'],
}

export const documentsRun: SourceRun = {
  at: '2026-11-14T10:00:00.000Z',
  written: 2,
  unchanged: 5,
  error: null,
}

/** The documents as a folder nobody else opens shows them. */
export const documentsView = (state: SourceState): ReadingView => ({
  state,
  readBy: null,
  readingBy: null,
})

export const feedView = (feed: FeedName): FeedView => ({
  feed,
  config: null,
  suggestedFolder: `Fonti/${feed}`,
  hasSecret: false,
  state: { cursor: null, lastRun: null },
  readBy: null,
  readingBy: null,
})

export const mailView: MailSourceView = {
  config: null,
  suggestedFolder: 'Posta',
  state: { cursor: null, lastRun: null },
  readBy: null,
  readingBy: null,
  readableHere: true,
}

export const signedIn: SessionView = {
  identity: {
    id: 'u-1',
    username: 'pm@example.test',
    email: 'pm@example.test',
    name: 'Paola Verdi',
    tenant: 't-1',
  },
  configured: true,
}

export const emptyToday: TodayView = {
  day: '2026-11-16',
  items: [],
  agenda: { today: [], next: { day: '2026-11-17', meetings: [] } },
  points: { since: '2026-11-13', queued: [], others: [], closed: [], toConfirm: [] },
  prep: [],
  closing: { unread: 0, key: '', at: null, model: null },
  week: { until: '2026-11-22', ongoing: [], coming: [] },
  now: [],
  nowSummary: [],
  marks: {},
  count: 0,
  notify: true,
  hidden: 0,
  hiddenItems: [],
  resolvedToday: [],
  sprintEnd: null,
  muteOffers: [],
  mutedKinds: [],
  freshness: [],
  evaluation: { at: null, model: null },
  evaluationDue: false,
  evaluationKey: '',
  toAssign: [],
  ownAddresses: ['pm@example.test'],
  addedAddresses: [],
}

export function fakeApi(overrides: Partial<OctoApi> = {}) {
  let emit: (projectId: string, progress: AgentProgress) => void = () => {}
  const status: AgentStatus = { available: true, version: '2.1' }
  const api: OctoApi = {
    chooseProjectPath: vi.fn(async () => ok<string | null>(null)),
    agentStatus: vi.fn(async () => ok(status)),
    preferences: vi.fn(async () => ok<Preferences>({ theme: 'system' })),
    savePreferences: vi.fn(async (preferences: Preferences) => ok(preferences)),
    listProjects: vi.fn(async () => ok([aurora])),
    addProject: vi.fn(async () => ok<Project | null>(boreale)),
    removeProject: vi.fn(async () => ok(null)),
    restoreProject: vi.fn(async () => ok(boreale)),
    relocateProject: vi.fn(async () => ok<Project | null>(null)),
    listQuestions: vi.fn(async () => ok<QuestionRecord[]>([])),
    ask: vi.fn(async () => ok(answered)),
    cancelAsk: vi.fn(async () => ok(null)),
    keepWork: vi.fn(async () => ok(answered)),
    attachToChat: vi.fn(async () => ok(null)),
    chatFiles: vi.fn(async () => ok([])),
    scriptedDeliverables: vi.fn(async () => ok([])),
    installScripted: vi.fn(async () => ok([])),
    runScripted: vi.fn(async () => ok({ runId: 'r', ok: true, messages: [], files: [] })),
    keepScripted: vi.fn(async () => ok({ folder: '', files: [] })),
    correctScripted: vi.fn(async () =>
      ok({ runId: 'r', ok: true, messages: [], files: [], summary: '', changed: [] }),
    ),
    approveScripted: vi.fn(async () => ok(null)),
    missingTickets: vi.fn(async () => ok({ site: 'contoso', projectKey: 'AUR', tickets: [] })),
    createTickets: vi.fn(async () => ok([])),
    openEvidence: vi.fn(async () => ok(null)),
    glossary: vi.fn(async () => ok({ entries: [], proposed: [] })),
    saveGlossary: vi.fn(async () => ok({ entries: [], proposed: [] })),
    proposeGlossary: vi.fn(async () => ok({ entries: [], proposed: [] })),
    readEvidence: vi.fn(async () =>
      ok<string | null>(
        '---\ntipo: "nota"\n---\n\n# Stato\n\nPrima riga.\n\nLa consegna è **fissata al 12 dicembre 2026**.\n',
      ),
    ),
    onProgress: (listener) => {
      emit = listener
      return () => {}
    },
    mailSource: vi.fn(async () => ok(mailView)),
    meetingsSource: vi.fn(async () =>
      ok({
        config: null,
        targetFolder: '_octo/riunioni',
        state: { cursor: null, lastRun: null },
        readBy: null,
        readingBy: null,
      }),
    ),
    importedMeetings: vi.fn(async () => ok([])),
    placeMeeting: vi.fn(async () => ({ ok: false as const, code: 'unexpected' as const })),
    saveMailSource: vi.fn(async () => ok(mailView)),
    syncMail: vi.fn(async () =>
      ok({ at: '2026-11-14T10:00:00.000Z', written: 0, unchanged: 0, error: null }),
    ),
    deliverableCatalog: vi.fn(async () => ok<DeliverableKind[]>([])),
    listDeliverables: vi.fn(async () => ok<Deliverable[]>([])),
    startDeliverable: vi.fn(async () => ({ ok: false, code: 'unexpected' }) as Result<Deliverable>),
    reviseDeliverable: vi.fn(
      async () => ({ ok: false, code: 'unexpected' }) as Result<Deliverable>,
    ),
    approveDeliverable: vi.fn(
      async () => ({ ok: false, code: 'unexpected' }) as Result<Deliverable>,
    ),
    deliverableInstructions: vi.fn(async () => ok('')),
    saveDeliverableInstructions: vi.fn(async () => ok(null)),
    correctKind: vi.fn(async () => ok({ id: 'c-1', kindId: 'k', instructions: '', summary: '' })),
    approveKindCorrection: vi.fn(async () => ok(null)),
    restoreKind: vi.fn(async () => ok(null)),
    saveDeliverableKind: vi.fn(async () => ok(OWN_KIND)),
    removeDeliverableKind: vi.fn(async () => ok(null)),
    checkForUpdate: vi.fn(async () => ok(null)),
    installUpdate: vi.fn(async () => ok(null)),
    onUpdateProgress: () => () => {},
    updateJustDone: vi.fn(async () => ok(null)),
    openDiskAccessSettings: vi.fn(async () => ok(null)),
    kindTemplates: vi.fn(async () => ok({})),
    chooseKindTemplate: vi.fn(async () => ok(null)),
    removeKindTemplate: vi.fn(async () => ok(null)),
    hasLetterhead: vi.fn(async () => ok(false)),
    chooseLetterhead: vi.fn(async () => ok(true)),
    removeLetterhead: vi.fn(async () => ok(null)),
    hasDeckModel: vi.fn(async () => ok(false)),
    chooseDeckModel: vi.fn(async () => ok(true)),
    removeDeckModel: vi.fn(async () => ok(null)),
    modelSettings: vi.fn(async () => ok(DEFAULT_MODEL_SETTINGS)),
    saveModelSettings: vi.fn(async (_id: string, settings: ModelSettings) => ok(settings)),
    team: vi.fn(async () => ok(NO_TEAM)),
    saveTeam: vi.fn(async (_id: string, team: ProjectTeam) => ok(team)),
    createProject: vi.fn(async () => ok<Project | null>(boreale)),
    saveBackup: vi.fn(async () =>
      ok<SavedBackup | null>({ file: '/chiavetta/c.json', projects: 1 }),
    ),
    restoreBackup: vi.fn(async () =>
      ok<RestoreOutcome | null>({
        restored: ['Boreale'],
        alreadyHere: ['Aurora'],
        skipped: ['Cometa'],
      }),
    ),
    forecastSettings: vi.fn(async () => ok(DEFAULT_FORECAST_SETTINGS)),
    saveForecastSettings: vi.fn(async () => ok(DEFAULT_FORECAST_SETTINGS)),
    forecastCandidates: vi.fn(async () => ok<string[]>([])),
    forecastView: vi.fn(async () => ({
      ok: false as const,
      code: 'forecast_timesheet_not_set' as const,
    })),
    compileForecast: vi.fn(async () => ({
      ok: false as const,
      code: 'forecast_model_not_set' as const,
    })),
    projectSheets: vi.fn(async () => ok([])),
    readForecastOrders: vi.fn(async () => ({
      ok: false as const,
      code: 'source_not_configured' as const,
    })),
    hoursSettings: vi.fn(async () => ok(DEFAULT_HOURS_SETTINGS)),
    saveHoursSettings: vi.fn(async () => ok(DEFAULT_HOURS_SETTINGS)),
    hoursCandidates: vi.fn(async () => ok({ timesheets: [], worklogs: [] })),
    hoursView: vi.fn(async () => ({ ok: false as const, code: 'hours_sources_not_set' as const })),
    readTimesheets: vi.fn(async () => ({
      ok: false as const,
      code: 'source_not_configured' as const,
    })),
    readTrackerHours: vi.fn(async () => ({
      ok: false as const,
      code: 'source_not_configured' as const,
    })),
    dashboardSettings: vi.fn(async () => ok(DEFAULT_DASHBOARD_SETTINGS)),
    saveDashboardSettings: vi.fn(async () => ok(DEFAULT_DASHBOARD_SETTINGS)),
    dashboardCandidates: vi.fn(async () => ok({ exports: [], histories: [] })),
    readTrackerSnapshot: vi.fn(async () =>
      ok({ tracker: 'ado' as const, at: '', items: 0, withHistory: 0 }),
    ),
    refreshTrackerSnapshot: vi.fn(async () => ok(null)),
    openTrackerItem: vi.fn(async () => ok(false)),
    commentDashboard: vi.fn(async () => ({
      ok: false as const,
      code: 'agent_not_installed' as const,
    })),
    draftReminder: vi.fn(async () => ({
      ok: false as const,
      code: 'agent_not_installed' as const,
    })),
    dashboardView: vi.fn(async () => ({
      ok: false as const,
      code: 'tracker_export_not_set' as const,
    })),
    onDeliverableProgress: () => () => {},
    onDeliverableDraft: () => () => {},
    onSheetStep: () => () => {},
    session: vi.fn(async () => ok(signedIn)),
    signIn: vi.fn(async () => ok(signedIn)),
    cancelSignIn: vi.fn(async () => ok(null)),
    configureSignIn: vi.fn(async () => ok(signedIn)),
    signOut: vi.fn(async () => ok({ identity: null, configured: true })),
    todayView: vi.fn(async () => ok(emptyToday)),
    markTodaySeen: vi.fn(async () => ok(null)),
    setTodayNotify: vi.fn(async () => ok(emptyToday)),
    onTodayEntered: () => () => {},
    nextReading: vi.fn(async () => ok<string | null>(null)),
    focusWindow: vi.fn(async () => ok(null)),
    decideToday: vi.fn(async () => ok(emptyToday)),
    muteTodayKind: vi.fn(async () => ok(emptyToday)),
    setMailTurn: vi.fn(async () => ok(emptyToday)),
    saveOwnAddresses: vi.fn(async () => ok(emptyToday)),
    evaluateToday: vi.fn(async () => ok(emptyToday)),
    closeToday: vi.fn(async () => ok(emptyToday)),
    cancelEvaluateToday: vi.fn(async () => ok(null)),
    onTodayProgress: () => () => {},
    todayOverview: vi.fn(async () => ok([])),
    addOpenPoint: vi.fn(async () => ({ ok: false as const, code: 'unexpected' as const })),
    updateOpenPoint: vi.fn(async () => ({ ok: false as const, code: 'unexpected' as const })),
    confirmOpenPoint: vi.fn(async () => ({ ok: false as const, code: 'unexpected' as const })),
    risks: vi.fn(async () => ok(NO_RISKS)),
    proposeRisks: vi.fn(async () => ok(NO_RISKS)),
    acceptRisk: vi.fn(async () => ok(NO_RISKS)),
    dismissRisk: vi.fn(async () => ok(NO_RISKS)),
    addRisk: vi.fn(async () => ok(NO_RISKS)),
    updateRisk: vi.fn(async () => ok(NO_RISKS)),
    assignment: vi.fn(async () => ok<Assignment>('unknown')),
    previewMail: vi.fn(async () => ok({ count: 0, subjects: [] })),
    feedingStatus: vi.fn(async () =>
      ok<FeedingStatus>({ mail: false, meetings: false, feeds: [] }),
    ),
    fill: vi.fn(async () => ok<FeedingStep[]>([])),
    onFeedingStep: () => () => {},
    feedChoices: vi.fn(async () => ok({ projects: [], areas: [] })),
    feed: vi.fn(async (_projectId: string, feed: FeedName) => ok(feedView(feed))),
    saveFeed: vi.fn(async (_projectId: string, feed: FeedName) => ok(feedView(feed))),
    syncFeed: vi.fn(async () => ok(documentsRun)),
    documentsState: vi.fn(async () => ok(documentsView({ cursor: null, lastRun: null }))),
    convertDocuments: vi.fn(async () => ok(documentsRun)),
    onSourcesChanged: () => () => {},
    ...overrides,
  }
  return { api, emit: (projectId: string, step: AgentProgress) => emit(projectId, step) }
}
