import type {
  AgentProgress,
  AgentStatus,
  DashboardComment,
  DashboardRange,
  DashboardView,
  EngineSettingsView,
  ExportCandidates,
  ExportPreviewView,
  FeedingStatus,
  FeedingStep,
  FeedView,
  ForecastFile,
  ForecastOrdersRun,
  ForecastView,
  HoursCandidates,
  HoursView,
  KindCorrection,
  LinkedChoiceAsk,
  LinkedSourcesView,
  MailSourceView,
  MeetingSent,
  MeetingsSourceView,
  NewClientSpace,
  PendingQuestion,
  ProjectOverview,
  Published,
  ReadingView,
  Reminder,
  ScriptedCorrection,
  ScriptedKept,
  ScriptedRun,
  ScriptedSummary,
  ServerFeedView,
  SessionView,
  SharingView,
  SheetStep,
  Sorting,
  SourceChoice,
  SourcePassage,
  TicketOutcome,
  TicketsToCreate,
  TodayView,
  TrackerHoursRun,
  TrackerSnapshotRun,
} from '@octo/application'
import type {
  Assignment,
  BrainySourceConfig,
  ChatAttachment,
  ClassifiedFile,
  Conflict,
  DashboardSettings,
  Delegation,
  Deliverable,
  DeliverableKind,
  DomainErrorCode,
  EngineSettings,
  EvidenceClass,
  ExportMapping,
  ExportReject,
  FeedChoices,
  FeedConfig,
  FeedName,
  ForecastSettings,
  GalleySourceConfig,
  Glossary,
  HistoryEntry,
  HoursPeriod,
  HoursSettings,
  Lifetime,
  MailPreview,
  MailSourceConfig,
  MailTurn,
  ModelSettings,
  OpenPoint,
  OpenPointChange,
  OwnKindInput,
  Preferences,
  Project,
  ProjectIndicators,
  ProjectMailRules,
  ProjectTeam,
  ProjectTiers,
  QuestionRecord,
  ReconciledTicket,
  RestoreOutcome,
  RiskChange,
  RiskRegister,
  SourceRun,
  StoredMeeting,
  TemplateFormat,
  TodayItem,
  TodayKind,
  UpdateOffer,
  UpdateProgress,
} from '@octo/domain'

/** A failure that is not one of the expected ones: the detail is in the app's log. */
export const UNEXPECTED_ERROR = 'unexpected'
/** The server gave no answer at all: the network, or the server itself, is not there. */
export const SERVER_UNREACHABLE = 'server_unreachable'
/** Whether an operation can be asked for a project: yes, unless the api says it is not served. */
export const servedFor = (
  api: Pick<OctoApi, 'serves'>,
  projectId: string,
  operation: keyof OctoApi,
): boolean => api.serves?.(projectId, operation) !== false

/** Where a question with no outcome is: in line, taken by a worker, or being stopped. */
/** The codes of a shared project and when the remote reader last published each thing; null: never. */
/** What became of a mail sent from a page: taken, or left out by the rules of the project. */
export type MailUploaded = { taken: boolean; subject: string; reason: 'not_wanted' | null }

export type ProjectCompany = {
  codes: string[]
  published: { timesheets: string | null; orders: string | null; economics: string | null }
}

export type AskStanding = Pick<PendingQuestion, 'status' | 'askedAt'>

export type ErrorCode = DomainErrorCode | typeof UNEXPECTED_ERROR | typeof SERVER_UNREACHABLE

/** A file the server gives to be saved, with the name it goes by. */
export type NamedFile = { name: string; file: Blob }

/** Two versions of an open point: the one on the server, and what the person meant to write. */
export type PointConflict = Conflict<OpenPoint>

/** A failure with code `conflict` comes with the two versions to choose between. */
export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; code: ErrorCode; conflict?: PointConflict }

export const CHANNELS = {
  agentStatus: 'agent:status',
  projectsList: 'projects:list',
  projectsAdd: 'projects:add',
  projectsRemove: 'projects:remove',
  projectsRestore: 'projects:restore',
  projectsRelocate: 'projects:relocate',
  projectsChoosePath: 'projects:choose-path',
  questionsList: 'questions:list',
  questionsAsk: 'questions:ask',
  questionsKeepWork: 'questions:keep-work',
  questionsAttach: 'questions:attach',
  questionsAttached: 'questions:attached',
  questionsCancel: 'questions:cancel',
  questionsProgress: 'questions:progress',
  evidenceOpen: 'evidence:open',
  evidenceRead: 'evidence:read',
  mailGet: 'sources:mail:get',
  mailSave: 'sources:mail:save',
  mailSync: 'sources:mail:sync',
  mailPreview: 'sources:mail:preview',
  meetingsGet: 'sources:meetings:get',
  meetingsImported: 'sources:meetings:imported',
  meetingsPlace: 'sources:meetings:place',
  feedChoices: 'sources:feed:choices',
  feedingStatus: 'feeding:status',
  feedingFill: 'feeding:fill',
  feedingStep: 'feeding:step',
  deliverablesCatalog: 'deliverables:catalog',
  kindSave: 'deliverables:kind:save',
  kindRemove: 'deliverables:kind:remove',
  deliverablesList: 'deliverables:list',
  deliverablesStart: 'deliverables:start',
  deliverablesRevise: 'deliverables:revise',
  deliverablesApprove: 'deliverables:approve',
  deliverablesProgress: 'deliverables:progress',
  deliverablesDraft: 'deliverables:draft',
  scriptedList: 'scripted:list',
  scriptedInstall: 'scripted:install',
  scriptedRun: 'scripted:run',
  scriptedKeep: 'scripted:keep',
  scriptedCorrect: 'scripted:correct',
  scriptedApprove: 'scripted:approve',
  ticketsMissing: 'tickets:missing',
  ticketsCreate: 'tickets:create',
  instructionsGet: 'deliverables:instructions:get',
  instructionsSave: 'deliverables:instructions:save',
  kindCorrect: 'deliverables:kind:correct',
  kindCorrectionApprove: 'deliverables:kind:correction:approve',
  kindRestore: 'deliverables:kind:restore',
  kindTemplates: 'deliverables:templates:list',
  kindTemplateChoose: 'deliverables:templates:choose',
  kindTemplateRemove: 'deliverables:templates:remove',
  letterheadGet: 'deliverables:letterhead:get',
  letterheadChoose: 'deliverables:letterhead:choose',
  letterheadRemove: 'deliverables:letterhead:remove',
  deckModelGet: 'deliverables:deck:get',
  deckModelChoose: 'deliverables:deck:choose',
  deckModelRemove: 'deliverables:deck:remove',
  feedGet: 'sources:feed:get',
  feedSave: 'sources:feed:save',
  feedSync: 'sources:feed:sync',
  documentsGet: 'sources:documents:get',
  documentsConvert: 'sources:documents:convert',
  dashboardSettingsGet: 'dashboard:settings:get',
  dashboardSettingsSave: 'dashboard:settings:save',
  dashboardCandidates: 'dashboard:candidates',
  dashboardView: 'dashboard:view',
  dashboardOpenItem: 'dashboard:item:open',
  dashboardComment: 'dashboard:comment',
  dashboardReminder: 'dashboard:reminder',
  dashboardRefresh: 'dashboard:tracker:refresh',
  hoursSettingsGet: 'hours:settings:get',
  hoursSettingsSave: 'hours:settings:save',
  hoursCandidates: 'hours:candidates',
  hoursView: 'hours:view',
  hoursReadTracker: 'hours:tracker:read',
  hoursReadTimesheets: 'hours:timesheets:read',
  forecastSettingsGet: 'forecast:settings:get',
  forecastSettingsSave: 'forecast:settings:save',
  forecastCandidates: 'forecast:candidates',
  forecastView: 'forecast:view',
  forecastCompile: 'forecast:compile',
  forecastOrdersRead: 'forecast:orders-read',
  projectSheets: 'sheet:list',
  sheetStep: 'sheet:step',
  updateCheck: 'update:check',
  updateInstall: 'update:install',
  updateProgress: 'update:progress',
  updateJustDone: 'update:just-done',
  diskAccessOpen: 'system:disk-access:open',
  teamGet: 'team:get',
  teamSave: 'team:save',
  glossaryGet: 'glossary:get',
  glossarySave: 'glossary:save',
  glossaryPropose: 'glossary:propose',
  modelsGet: 'models:get',
  modelsSave: 'models:save',
  projectsCreate: 'projects:create',
  dashboardReadTracker: 'dashboard:tracker:read',
  backupSave: 'backup:save',
  backupRestore: 'backup:restore',
  sourcesChanged: 'sources:changed',
  sessionGet: 'session:get',
  sessionSignIn: 'session:sign-in',
  sessionConfigure: 'session:configure',
  sessionCancel: 'session:cancel',
  sessionSignOut: 'session:sign-out',
  todayView: 'today:view',
  todayDecide: 'today:decide',
  todayMute: 'today:mute',
  todayMailTurn: 'today:mail-turn',
  todayAddresses: 'today:addresses',
  todayEvaluate: 'today:evaluate',
  todayClose: 'today:close',
  todayCancel: 'today:cancel',
  todayProgress: 'today:progress',
  todayOverview: 'today:overview',
  todayVisited: 'today:visited',
  todayNotify: 'today:notify',
  todayEntered: 'today:entered',
  nextReading: 'sources:next-reading',
  windowFocus: 'window:focus',
  pointsAdd: 'points:add',
  pointsUpdate: 'points:update',
  pointsConfirm: 'points:confirm',
  risksGet: 'risks:get',
  risksPropose: 'risks:propose',
  risksAccept: 'risks:accept',
  risksDismiss: 'risks:dismiss',
  risksAdd: 'risks:add',
  risksUpdate: 'risks:update',
  assignmentGet: 'assignment:get',
  sharingView: 'sharing:view',
  sharingShare: 'sharing:share',
  sharingMail: 'sharing:mail',
  serverOrigin: 'server:origin',
  serverCall: 'server:call',
  serverStream: 'server:stream',
  serverChunk: 'server:chunk',
  preferencesGet: 'preferences:get',
  preferencesSave: 'preferences:save',
} as const

/** How long a value typed for a deliverable, or a change asked of one, can be. */
export const DELIVERABLE_INPUT_LIMIT = 4000

/** What the PM is asked to choose inside a project. */
export type PathKind = 'file' | 'folder'

export type SavedBackup = { file: string; projects: number }

/** What the interface can ask the app. It is the only door between the two. */
/** A reading asked of a server that has no outcome yet: in line, or being made, and whose it is. */
export type ReadingWait = { status: 'queued' | 'running'; by: string }

/** What an archive brought into a project: how many texts, and how many files left out. */
export type ArchiveImported = { added: number; changed: number; unchanged: number; skipped: number }

/** A project of the server and the business unit it is of; empty: of none. */
export type ProjectUnit = { id: string; name: string; unit: string }

export type OctoApi = {
  agentStatus(): Promise<Result<AgentStatus>>
  listProjects(): Promise<Result<Project[]>>
  /** Lets the PM choose a folder; null when the PM closes the dialog. */
  addProject(): Promise<Result<Project | null>>
  /** Takes the project off the list; nothing of it is deleted. */
  removeProject(projectId: string): Promise<Result<null>>
  /**
   * Lets the PM choose a file (with one of the extensions) or a folder inside the project, and
   * gives it as a path from the project folder; null when the PM closes the dialog.
   */
  chooseProjectPath(
    projectId: string,
    what: PathKind,
    extensions: string[],
  ): Promise<Result<string | null>>
  /** Puts back, as it was, a project taken off the list. */
  restoreProject(projectId: string): Promise<Result<Project>>
  /**
   * Lets the PM say where the folder of a project is now, after it was moved: the project stays
   * the same. Null when the PM closes the dialog.
   */
  relocateProject(projectId: string): Promise<Result<Project | null>>
  listQuestions(projectId: string): Promise<Result<QuestionRecord[]>>
  /** The newer Octo there is for this computer; null when this one is the latest. */
  checkForUpdate(): Promise<Result<UpdateOffer | null>>
  /** Replaces this Octo with the newer one and starts it: when it answers, Octo is closing. */
  installUpdate(): Promise<Result<null>>
  onUpdateProgress(listener: (progress: UpdateProgress) => void): () => void
  /**
   * The version Octo was just updated to, when this is its first start after an update on a
   * system that then takes its permissions away; null otherwise. Told once.
   */
  updateJustDone(): Promise<Result<string | null>>
  /** Opens the settings of the system where Octo is given access to the whole disk. */
  openDiskAccessSettings(): Promise<Result<null>>
  /**
   * Asks in a conversation, or starts one when `conversationId` is null. With `compute` Claude
   * may run calculations inside its fence, writing in a work folder outside the project.
   */
  ask(
    projectId: string,
    question: string,
    conversationId: string | null,
    compute?: boolean,
  ): Promise<Result<QuestionRecord>>
  /**
   * Lets the PM choose a file and attaches it to a conversation: who answers reads it. Null when
   * nothing was chosen; a format Octo does not read is refused with the reason.
   */
  attachToChat(projectId: string, conversationId: string): Promise<Result<ChatAttachment | null>>
  /** What is attached to a conversation. */
  chatFiles(projectId: string, conversationId: string): Promise<Result<ChatAttachment[]>>
  /** Copies into the project the files a question with calculations left in its work folder. */
  keepWork(projectId: string, questionId: string): Promise<Result<QuestionRecord>>
  /** The deliverables with a script: those of the project, then those the app ships. */
  scriptedDeliverables(projectId: string): Promise<Result<ScriptedSummary[]>>
  /** Starts in the project a deliverable with a script the app ships. */
  installScripted(projectId: string, slug: string): Promise<Result<ScriptedSummary[]>>
  /** Runs the script inside the fence; its files stay in a work folder until they are kept. */
  runScripted(
    projectId: string,
    slug: string,
    parameters: Record<string, string>,
  ): Promise<Result<ScriptedRun>>
  keepScripted(projectId: string, slug: string, runId: string): Promise<Result<ScriptedKept>>
  /** Has Claude change script, data or instructions as asked in words, in a work folder. */
  correctScripted(
    projectId: string,
    slug: string,
    words: string,
  ): Promise<Result<ScriptedCorrection>>
  /** Writes in the project what a correction changed. */
  approveScripted(projectId: string, slug: string, runId: string): Promise<Result<null>>
  /** The tickets a run of the alignment found missing in the internal Jira. Writes nothing. */
  missingTickets(projectId: string, runId: string): Promise<Result<TicketsToCreate>>
  /** Creates in the internal Jira the missing tickets the PM chose, and only those. */
  createTickets(
    projectId: string,
    runId: string,
    summaries: string[],
    projectKey: string,
  ): Promise<Result<TicketOutcome[]>>
  cancelAsk(projectId: string): Promise<Result<null>>
  /** On a server: what who is signed in asked and has no outcome yet, oldest first. */
  pendingQuestions?(projectId: string): Promise<Result<PendingQuestion[]>>
  /** On a server: follows a question already asked until its outcome, as `ask` does. */
  followQuestion?(projectId: string, questionId: string): Promise<Result<QuestionRecord>>
  /** On a server: told where a question with no outcome is. Returns what stops listening. */
  onAskState?(listener: (projectId: string, state: AskStanding) => void): () => void
  /**
   * The Word file of an approved deliverable, as the server keeps it: asked of the server only,
   * since on the computer the files of a deliverable are in the folder of the project.
   */
  deliverableWord?(projectId: string, deliverableId: string): Promise<Result<NamedFile>>
  /**
   * On a server: asks again, as it was, a writing that failed, and follows it as a first one.
   * On the computer a failed writing is asked again from its form.
   */
  retryDeliverable?(projectId: string, deliverableId: string): Promise<Result<Deliverable>>
  /**
   * On a server: who is reading the tracker of the project now, whoever asked; null when nobody
   * is. A page that found a reading running asks until it is over.
   */
  trackerReading?(projectId: string): Promise<Result<{ by: string } | null>>
  /** On a server: takes away a deliverable with no draft to keep, failed or still being written. */
  removeDeliverable?(projectId: string, deliverableId: string): Promise<Result<null>>
  /**
   * Opens a source of the project. Inside the app a text is read in Octo, on the sentence quoted
   * when one is given; any other file, or the original on request, goes to the system.
   */
  openEvidence(
    projectId: string,
    path: string,
    quote?: string,
    /** The revision the quote was checked at, where the sources have revisions. */
    revision?: number,
  ): Promise<Result<null>>
  /** The text of a source of the project; null when it is not one, or is not a text to read. */
  readEvidence(projectId: string, path: string): Promise<Result<string | null>>
  mailSource(projectId: string): Promise<Result<MailSourceView>>
  /** Null switches the mail of the project off. */
  saveMailSource(
    projectId: string,
    config: MailSourceConfig | null,
  ): Promise<Result<MailSourceView>>
  /** Reads the new mail now. A failure of the reading is in the run, not in the result. */
  syncMail(projectId: string): Promise<Result<SourceRun>>
  /** What these rules would bring in from the mail archive, without writing anything. */
  previewMail(projectId: string, config: MailSourceConfig): Promise<Result<MailPreview>>
  meetingsSource(projectId: string): Promise<Result<MeetingsSourceView>>
  /** The meetings the project holds, the newest first. */
  importedMeetings(projectId: string): Promise<Result<StoredMeeting[]>>
  /** Says whether a meeting of the calendar is of the project; gives the page of the day back. */
  placeMeeting(
    projectId: string,
    meetingId: string,
    place: 'project' | 'other',
  ): Promise<Result<TodayView>>
  /** Which sources of the project are set up. */
  feedingStatus(projectId: string): Promise<Result<FeedingStatus>>
  /** Feeds the project from everything set up, one source after the other. */
  fill(projectId: string): Promise<Result<FeedingStep[]>>
  /** Tells each step of a filling as it ends. Returns the function that stops listening. */
  onFeedingStep(listener: (projectId: string, step: FeedingStep) => void): () => void
  /**
   * Only where a server reads: where the reading this page asked for is, while it waits in line
   * for a worker or is being made; null when it is over. Returns how to stop listening.
   */
  onReadingState?(listener: (projectId: string, state: ReadingWait | null) => void): () => void
  /** What the credential sees in the system, to pick from. A null secret uses the stored one. */
  feedChoices(
    projectId: string,
    feed: FeedName,
    config: FeedConfig,
    secret: string | null,
  ): Promise<Result<FeedChoices>>
  feed(projectId: string, feed: FeedName): Promise<Result<FeedView>>
  /**
   * Checks the configuration against the system and saves it. A null secret keeps the one
   * already stored; a null configuration switches the feed off.
   */
  saveFeed(
    projectId: string,
    feed: FeedName,
    config: FeedConfig | null,
    secret: string | null,
  ): Promise<Result<FeedView>>
  syncFeed(projectId: string, feed: FeedName): Promise<Result<SourceRun>>
  documentsState(projectId: string): Promise<Result<ReadingView>>
  /** Writes the text of the Office and PDF files of the project beside them, now. */
  convertDocuments(projectId: string): Promise<Result<SourceRun>>
  /** The kinds Octo ships with, then the ones the PM defined for this project. */
  deliverableCatalog(projectId: string): Promise<Result<DeliverableKind[]>>
  /** Keeps a kind the PM defined in words for this project. */
  saveDeliverableKind(projectId: string, input: OwnKindInput): Promise<Result<DeliverableKind>>
  removeDeliverableKind(projectId: string, kindId: string): Promise<Result<null>>
  listDeliverables(projectId: string): Promise<Result<Deliverable[]>>
  /** Writes the first draft. A failure of the writing is in the deliverable, not in the result. */
  startDeliverable(
    projectId: string,
    kindId: string,
    inputs: Record<string, string>,
  ): Promise<Result<Deliverable>>
  /** Writes the draft again with a change asked in words. */
  reviseDeliverable(
    projectId: string,
    deliverableId: string,
    request: string,
  ): Promise<Result<Deliverable>>
  approveDeliverable(projectId: string, deliverableId: string): Promise<Result<Deliverable>>
  /** What the PM added, for this project, to how a kind is written. */
  deliverableInstructions(projectId: string, kindId: string): Promise<Result<string>>
  saveDeliverableInstructions(
    projectId: string,
    kindId: string,
    text: string,
  ): Promise<Result<null>>
  /** Has Claude write again how a kind of Octo is written; nothing is kept until approved. */
  correctKind(projectId: string, kindId: string, words: string): Promise<Result<KindCorrection>>
  approveKindCorrection(
    projectId: string,
    kindId: string,
    correctionId: string,
  ): Promise<Result<null>>
  /** Goes back to how Octo writes the kind. */
  restoreKind(projectId: string, kindId: string): Promise<Result<null>>
  /** The formats each kind of deliverable has a template in. */
  kindTemplates(projectId: string): Promise<Result<Record<string, TemplateFormat[]>>>
  /**
   * Lets the PM choose a Word document or a presentation as the template of a kind; gives the
   * format taken, or null when the PM closes the dialog.
   */
  chooseKindTemplate(projectId: string, kindId: string): Promise<Result<TemplateFormat | null>>
  removeKindTemplate(
    projectId: string,
    kindId: string,
    format: TemplateFormat,
  ): Promise<Result<null>>
  /** Whether the project has a letterhead its Word files are written on. */
  hasLetterhead(projectId: string): Promise<Result<boolean>>
  /** Lets the PM choose a Word document as letterhead; false when the PM closes the dialog. */
  chooseLetterhead(projectId: string): Promise<Result<boolean>>
  removeLetterhead(projectId: string): Promise<Result<null>>
  /** Whether the project has a deck its slides are written on. */
  hasDeckModel(projectId: string): Promise<Result<boolean>>
  /** Lets the PM choose a presentation as deck; false when the PM closes the dialog. */
  chooseDeckModel(projectId: string): Promise<Result<boolean>>
  removeDeckModel(projectId: string): Promise<Result<null>>
  dashboardSettings(projectId: string): Promise<Result<DashboardSettings>>
  saveDashboardSettings(
    projectId: string,
    settings: DashboardSettings,
  ): Promise<Result<DashboardSettings>>
  /** Tracker exports found in the project folder, to propose to the PM. */
  dashboardCandidates(projectId: string): Promise<Result<ExportCandidates>>
  /** The dashboard over a period; every number is computed by the app from the tracker export. */
  dashboardView(
    projectId: string,
    range: DashboardRange,
    /** The sprint to show in place of the running one. */
    sprint?: string | null,
  ): Promise<Result<DashboardView>>
  /** Opens an item where the tracker keeps it, in the browser; false when it has no address. */
  openTrackerItem(projectId: string, id: string): Promise<Result<boolean>>
  /** Asks Claude to comment the numbers of a period; the code checks what it says. */
  commentDashboard(projectId: string, range: DashboardRange): Promise<Result<DashboardComment>>
  /** Asks Claude a reminder for an item that waits for an answer: to copy, never sent. */
  draftReminder(projectId: string, id: string): Promise<Result<Reminder>>
  /**
   * Reads Azure DevOps again when the reading the dashboard uses is old; null when there was
   * nothing to read.
   */
  refreshTrackerSnapshot(projectId: string): Promise<Result<TrackerSnapshotRun | null>>
  hoursSettings(projectId: string): Promise<Result<HoursSettings>>
  saveHoursSettings(projectId: string, settings: HoursSettings): Promise<Result<HoursSettings>>
  /** Where the timesheets and the tracker hours seem to be kept in the project folder. */
  hoursCandidates(projectId: string): Promise<Result<HoursCandidates>>
  /** Timesheet hours against tracker hours over a period, person by person. */
  hoursView(projectId: string, period: HoursPeriod): Promise<Result<HoursView>>
  /** Reads the hours of the period from the tracker, with the credential of its feed. */
  readTrackerHours(projectId: string, period: HoursPeriod): Promise<Result<TrackerHoursRun>>
  /** Reads the timesheets of the period from NetSuite, with the credential of its source. */
  readTimesheets(projectId: string, period: HoursPeriod): Promise<Result<TrackerHoursRun>>
  /** Reads Azure DevOps as it is now, with the credential of its source, for the dashboard. */
  readTrackerSnapshot(projectId: string): Promise<Result<TrackerSnapshotRun>>
  forecastSettings(projectId: string): Promise<Result<ForecastSettings>>
  saveForecastSettings(
    projectId: string,
    settings: ForecastSettings,
  ): Promise<Result<ForecastSettings>>
  /** Spreadsheets of the project that look like the model of the administration. */
  forecastCandidates(projectId: string): Promise<Result<string[]>>
  /** What the model would hold for a month (`YYYY-MM`), computed and not written. */
  forecastView(projectId: string, month: string): Promise<Result<ForecastView>>
  /** Writes a filled copy of the model for the month; the model itself is never touched. */
  compileForecast(projectId: string, month: string): Promise<Result<ForecastFile>>
  /** Reads name and ordered amount of the project codes from the company's system. */
  readForecastOrders(projectId: string): Promise<Result<ForecastOrdersRun>>
  /** Every project code of the project over its whole life, up to the month that runs. */
  projectSheets(projectId: string): Promise<Result<Lifetime[]>>
  /** What the reading of the sheets is doing, step by step: it may ask a year of months. */
  onSheetStep(listener: (projectId: string, step: SheetStep) => void): () => void
  /** The people and the calendar of the project. */
  team(projectId: string): Promise<Result<ProjectTeam>>
  saveTeam(projectId: string, team: ProjectTeam): Promise<Result<ProjectTeam>>
  /** The words the transcripts hear badly with their right form, and those Claude proposes. */
  glossary(projectId: string): Promise<Result<Glossary>>
  saveGlossary(projectId: string, glossary: Glossary): Promise<Result<Glossary>>
  /** Asks Claude which words the transcripts heard badly: proposed, never applied by itself. */
  proposeGlossary(projectId: string): Promise<Result<Glossary>>
  /** Which model answers, writes and reads again in the project. */
  modelSettings(projectId: string): Promise<Result<ModelSettings>>
  saveModelSettings(projectId: string, settings: ModelSettings): Promise<Result<ModelSettings>>
  /**
   * Makes the folder of a new project where the PM chooses and adds it; null when the PM closes
   * the dialog.
   */
  createProject(name: string): Promise<Result<Project | null>>
  /**
   * Lets the PM choose where to write the backup: the list of the projects and the state of
   * their readings, never the credentials. Null when the PM closes the dialog.
   */
  saveBackup(): Promise<Result<SavedBackup | null>>
  /**
   * Lets the PM choose a backup and, for each project whose folder is not where it was, where
   * it is now. Null when the PM closes the first dialog.
   */
  restoreBackup(): Promise<Result<RestoreOutcome | null>>
  /** Tells what the writer is doing. Returns the function that stops listening. */
  /** The draft of a deliverable, shown as soon as it is written: its critical reading follows. */
  onDeliverableDraft(listener: (projectId: string, deliverable: Deliverable) => void): () => void
  onDeliverableProgress(listener: (projectId: string, progress: AgentProgress) => void): () => void
  /** Returns the function that stops listening. */
  onProgress(listener: (projectId: string, progress: AgentProgress) => void): () => void
  /** Tells when a periodic reading has ended for a project. */
  onSourcesChanged(listener: (projectId: string) => void): () => void
  /** Who is signed in. Every other request is refused while nobody is. */
  session(): Promise<Result<SessionView>>
  /** Opens the organization's sign-in in the system's browser and waits for it to come back. */
  signIn(): Promise<Result<SessionView>>
  /** Tells an Octo just installed where the organization signs in, with the two ids it gives. */
  configureSignIn(tenantId: string, clientId: string): Promise<Result<SessionView>>
  cancelSignIn(): Promise<Result<null>>
  signOut(): Promise<Result<SessionView>>
  /** The page of the day of a project: what the code computed, with what Claude last judged. */
  todayView(projectId: string): Promise<Result<TodayView>>
  /** What the PM says of a signal; `open` shows it again. `until` is the day it comes back. */
  decideToday(
    projectId: string,
    key: string,
    state: TodayDecisionChoice,
    until: string | null,
  ): Promise<Result<TodayView>>
  muteTodayKind(projectId: string, kind: TodayKind, muted: boolean): Promise<Result<TodayView>>
  /**
   * The PM's word on the conversation of a mail signal: theirs to answer, or not. Null takes it
   * back, and the code and Claude decide again.
   */
  setMailTurn(projectId: string, key: string, turn: MailTurn | null): Promise<Result<TodayView>>
  saveOwnAddresses(projectId: string, addresses: string[]): Promise<Result<TodayView>>
  /** Asks Claude to weigh the mail that waits; `all` weighs again what was already weighed. */
  evaluateToday(projectId: string, all: boolean): Promise<Result<TodayView>>
  /** Asks Claude what the recorded meetings not yet read did to the open points. */
  closeToday(projectId: string): Promise<Result<TodayView>>
  cancelEvaluateToday(projectId: string): Promise<Result<null>>
  onTodayProgress(listener: (projectId: string, progress: AgentProgress) => void): () => void
  /** Every project in brief; Claude is never asked. */
  todayOverview(): Promise<Result<ProjectOverview[]>>
  /** The PM looked at the page of a project: what is on it is no longer new the next time. */
  markTodaySeen(projectId: string): Promise<Result<null>>
  /** Whether the system tells the PM when a signal of the project comes first. */
  setTodayNotify(projectId: string, notify: boolean): Promise<Result<TodayView>>
  /**
   * Tells when, after a periodic reading, a signal comes first that did not before. Returns the
   * function that stops listening.
   */
  onTodayEntered(listener: (entered: TodayEntered) => void): () => void
  /**
   * Tells when the sign-in ended while the person was working: the server no longer takes it.
   * Returns the function that stops listening. Absent where a sign-in does not end this way.
   */
  onSessionEnded?(listener: () => void): () => void
  /**
   * Why the sign-in the page came back from did not hold; null when nothing failed. Absent where
   * the sign-in does not leave the page.
   */
  signInFailure?(): Promise<{ code: ErrorCode; reason: string | null } | null>
  /**
   * Whether an operation is answered for a project. Absent where everything is, as on the
   * folders of a computer; a server says which, so that no command is offered that it would
   * answer `not_served`.
   */
  serves?(projectId: string, operation: keyof OctoApi): boolean
  /** When the sources of every project are read next by themselves; null when not known. */
  nextReading(): Promise<Result<string | null>>
  /** Brings the window of Octo in front of the others. */
  focusWindow(): Promise<Result<null>>
  /** Opens a point, by hand or from a signal of the page; the page comes back with it. */
  addOpenPoint(projectId: string, point: OpenPointDraft): Promise<Result<TodayView>>
  updateOpenPoint(
    projectId: string,
    pointId: string,
    change: OpenPointChange,
  ): Promise<Result<TodayView>>
  /** The PM's answer to what a point waits for: closed, or still in the queue. */
  confirmOpenPoint(
    projectId: string,
    pointId: string,
    resolved: boolean,
  ): Promise<Result<TodayView>>
  risks(projectId: string): Promise<Result<RiskRegister>>
  proposeRisks(projectId: string): Promise<Result<RiskRegister>>
  acceptRisk(projectId: string, candidateId: string, title: string): Promise<Result<RiskRegister>>
  dismissRisk(projectId: string, candidateId: string): Promise<Result<RiskRegister>>
  addRisk(projectId: string, title: string): Promise<Result<RiskRegister>>
  updateRisk(projectId: string, riskId: string, change: RiskChange): Promise<Result<RiskRegister>>
  /**
   * Shared projects only. The person was shown two versions of a point and keeps one: theirs
   * (`change` is written over what the other person wrote) or the other's (nothing is written).
   */
  resolveOpenPoint?(
    projectId: string,
    conflict: PointConflict,
    change: OpenPointChange,
    keep: 'mine' | 'theirs',
  ): Promise<Result<TodayView>>
  /** Shared projects only: every version a point had, and who chose between two. */
  /** Only where the sources have revisions: a source as it was at one, and where it is now. */
  sourceAt?(projectId: string, path: string, revision: number): Promise<Result<SourcePassage>>
  /** Only on a shared project: its figures as the company system last said them. */
  projectIndicators?(projectId: string): Promise<Result<ProjectIndicators>>
  /** Only on a shared project: the feeds the server reads, and how their last reading went. */
  serverFeeds?(projectId: string): Promise<Result<ServerFeedView[]>>
  /** Gives the server one's own credential for a feed: checked, kept sealed, never shown again. */
  keepFeedCredential?(
    projectId: string,
    feed: string,
    secret: string,
    account: string | null,
  ): Promise<Result<ServerFeedView[]>>
  forgetFeedCredential?(projectId: string, feed: string): Promise<Result<ServerFeedView[]>>
  /** Only on a shared project: Brainy and Galley, who signed in and what the project reads. */
  linkedSources?(projectId: string): Promise<Result<LinkedSourcesView>>
  /** Starts one's own sign-in to a service: the address to open in the browser. */
  linkService?(projectId: string, service: string): Promise<Result<{ url: string }>>
  unlinkService?(projectId: string, service: string): Promise<Result<LinkedSourcesView>>
  /** What there is to choose from in a service, as who asks sees it. */
  linkedChoices?(projectId: string, ask: LinkedChoiceAsk): Promise<Result<SourceChoice[]>>
  saveBrainySource?(
    projectId: string,
    config: BrainySourceConfig | null,
  ): Promise<Result<LinkedSourcesView>>
  saveGalleySource?(
    projectId: string,
    config: GalleySourceConfig | null,
  ): Promise<Result<LinkedSourcesView>>
  /** Makes the space of the client in Brainy, with its collection, and reads from it. */
  createClientSpace?(projectId: string, space: NewClientSpace): Promise<Result<LinkedSourcesView>>
  /** Moves the meetings of the project from the archive to its space; a dry run only lists them. */
  sortMeetings?(projectId: string, dryRun: boolean): Promise<Result<Sorting>>
  /** Reads Brainy and Galley for the project now, without waiting for the next round. */
  readLinkedSources?(projectId: string): Promise<Result<LinkedSourcesView>>
  /** Only on a shared project: its tickets as everything said of them is reconciled. */
  tickets?(projectId: string): Promise<Result<ReconciledTicket[]>>
  /** Reads an export of the tracker without keeping it; with no mapping, only its columns. */
  previewTicketExport?(
    projectId: string,
    text: string,
    mapping: ExportMapping | null,
  ): Promise<Result<ExportPreviewView>>
  takeTicketExport?(
    projectId: string,
    text: string,
    mapping: ExportMapping,
  ): Promise<Result<{ added: number; rejects: ExportReject[] }>>
  /** Only on the server: the model of its engine, the menu of the provider, who may change it. */
  engineSettings?(): Promise<Result<EngineSettingsView>>
  saveEngineSettings?(settings: EngineSettings): Promise<Result<EngineSettingsView>>
  /** Only on a shared project: which mails sent from a page are of it. */
  mailRules?(projectId: string): Promise<Result<ProjectMailRules>>
  saveMailRules?(projectId: string, rules: ProjectMailRules): Promise<Result<ProjectMailRules>>
  /** Only on a shared project: a mail as a mail program saves it, taken if its rules want it. */
  uploadMail?(projectId: string, file: Blob): Promise<Result<MailUploaded>>
  /** Only on a shared project: a document kept with its text; a meeting, for who has no Brainy. */
  uploadDocument?(
    projectId: string,
    file: File,
  ): Promise<Result<{ name: string; warnings: string[] }>>
  uploadMeeting?(projectId: string, meeting: MeetingSent): Promise<Result<{ folder: string }>>
  /** Only on a shared project: its codes, and when the remote reader last published by them. */
  projectCompany?(projectId: string): Promise<Result<ProjectCompany>>
  saveProjectCodes?(projectId: string, codes: string[]): Promise<Result<{ codes: string[] }>>
  /** Only on a shared project: the rules every run of the server engine respects. */
  projectRules?(projectId: string): Promise<Result<{ rules: string }>>
  saveProjectRules?(projectId: string, rules: string): Promise<Result<{ rules: string }>>
  /** Only on a shared project: its files with who each may be shown to. */
  evidenceClasses?(projectId: string): Promise<Result<ClassifiedFile[]>>
  classifyEvidence?(
    projectId: string,
    path: string,
    as: EvidenceClass,
  ): Promise<Result<{ path: string; class: EvidenceClass }>>
  /** Only on a shared project: who its owners let work on it. */
  delegations?(projectId: string): Promise<Result<Delegation[]>>
  delegate?(projectId: string, address: string): Promise<Result<Delegation[]>>
  takeBackDelegation?(projectId: string, address: string): Promise<Result<Delegation[]>>
  /** Only on the server: the tier of the model each task of a project runs on. */
  projectTiers?(projectId: string): Promise<Result<ProjectTiers>>
  saveProjectTiers?(projectId: string, tiers: ProjectTiers): Promise<Result<ProjectTiers>>
  /** Only on the server: the projects their owners archived, to bring them back. */
  archivedProjects?(): Promise<Result<Project[]>>
  /** Only on the server: a project made with its codes, owned by who makes it. */
  createSharedProject?(name: string, codes: readonly string[]): Promise<Result<Project>>
  /** Only on the server: the zip of a project folder brought into a project. */
  importArchive?(projectId: string, archive: Blob): Promise<Result<ArchiveImported>>
  /** Every project of the server with its business unit; only for its administrator. */
  projectUnits?(): Promise<Result<ProjectUnit[]>>
  /** Says which business unit a shared project is of; only the administrator of the server. */
  nameUnit?(projectId: string, unit: string): Promise<Result<{ unit: string }>>
  /** Only on a computer: how a project of this computer stands toward the server. */
  sharing?(projectId: string): Promise<Result<SharingView>>
  /** Only on a computer: shares the project under these codes and publishes what may go. */
  shareProject?(
    projectId: string,
    codes: string[],
  ): Promise<Result<SharingView & { published: Published }>>
  /** Only on a computer: lets one proposed mail go to the server. */
  shareMail?(projectId: string, path: string): Promise<Result<SharingView>>
  openPointHistory?(projectId: string, pointId: string): Promise<Result<HistoryEntry<OpenPoint>[]>>
  /** Whether the project is of who is signed in, by its project codes in the company system. */
  assignment(projectId: string): Promise<Result<Assignment>>
  /** What the person set for the app on this computer; answered also before the sign-in. */
  preferences(): Promise<Result<Preferences>>
  savePreferences(preferences: Preferences): Promise<Result<Preferences>>
}

/** What the PM can say of a signal of the day. */
export type TodayDecisionChoice = 'done' | 'later' | 'muted' | 'open'

/** A signal that comes first now and did not at the reading before, with its project. */
export type TodayEntered = {
  projectId: string
  projectName: string
  item: TodayItem
  /** For a meeting about to start: the minutes before it, and how much there is to bring. */
  meeting?: { minutes: number; toBring: number }
}

/** What the interface sends to open a point. */
export type OpenPointDraft = {
  title: string
  owner?: string
  due?: string | null
  /** The signal of the page the point is opened from. */
  signal?: { key: string; kind: TodayKind }
}

/**
 * The server of Octo as the desktop app reaches it for its window: the token of who is signed in
 * stays in the main process, which makes the calls. Only addresses under `/api/` are taken.
 */
export type ServerBridge = {
  /** Where the server is; null: this computer was told of none. */
  origin(): Promise<Result<string | null>>
  call(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Result<{ status: number; body: unknown }>>
  /** Follows an address that answers a little at a time; each piece is told as it comes. */
  stream(path: string, onChunk: (text: string) => void): Promise<Result<null>>
}
