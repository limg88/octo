import type {
  Acquisition,
  AcquisitionOutcome,
  Action,
  AdoFeedConfig,
  ArchivedMail,
  Author,
  Backup,
  BrainySourceConfig,
  ClassifiedFile,
  CodeEconomics,
  ConversationTurn,
  DashboardSettings,
  DeckDraft,
  DeckOutline,
  Delegation,
  DeliverableDraft,
  DeliverableKind,
  DomainErrorCode,
  DraftAnswer,
  Evidence,
  EvidenceChange,
  EvidenceClass,
  EvidencePart,
  Extraction,
  FeedChoices,
  FeedConfig,
  FeedIndex,
  FeedName,
  FeedStep,
  FieldPrecedence,
  ForecastCell,
  ForecastKind,
  ForecastSettings,
  Glossary,
  GlossaryEntry,
  HistoryEntry,
  HoursPeriod,
  HoursSettings,
  Identity,
  JiraFeedConfig,
  LiveSource,
  MailJudgement,
  MailMessage,
  MeetingPlace,
  MeetingReport,
  MeetingRow,
  Membership,
  MissingTicket,
  ModelSettings,
  NowRule,
  OpenPointRegister,
  Preferences,
  PrepNote,
  Project,
  ProjectEconomics,
  ProjectTeam,
  ProjectText,
  QuestionRecord,
  Reader,
  RedTeamReport,
  RegisteredEvidence,
  Release,
  ReleaseAsset,
  RiskRegister,
  Role,
  RunReach,
  SentJudgement,
  ServerReading,
  SharedProject,
  SharedReading,
  SheetGrid,
  SheetPlans,
  SignInConfig,
  SignInSetup,
  SourceFileStamp,
  SourceState,
  SourcesConfig,
  StarterFile,
  StoredText,
  TextKind,
  TextPassage,
  ThreadMail,
  TicketChange,
  TicketEvent,
  TodayFacts,
  TodaySettings,
  TrackerHours,
  UpdateProgress,
  UsageBudget,
  UsageEntry,
  UsagePurpose,
  Versioned,
  WarehouseFeedConfig,
  WritingKind,
} from '@octo/domain'

/** What the agent is doing right now, in terms a PM can read. */
export type AgentProgress = {
  /** `checking` and `reviewing` are what Octo does after the agent wrote: the phases of a draft. */
  kind: 'reading' | 'searching' | 'listing' | 'writing' | 'computing' | 'checking' | 'reviewing'
  target: string
}

/** What a run of the agent used, as the run itself says: the base of the usage register. */
export type AgentUsage = {
  inputTokens: number
  outputTokens: number
  /** Tokens written to and read from the cache of the prompt, counted apart by the provider. */
  cacheWriteTokens: number
  cacheReadTokens: number
  /** What the run cost as the CLI estimates it, in dollars; null when it does not say. */
  costUsd: number | null
}

export type AgentStatus =
  /** `computes`: it can run calculations inside its fence on this computer. */
  | { available: true; version: string; computes?: boolean }
  | { available: false; reason: 'not_installed' }

/**
 * A tool of the desk: something the worker reads for a run of the model that asks for it. It
 * only reads, and it is closed on one project and one person by who builds it.
 */
export type DeskTool = {
  name: string
  description: string
  /** What it takes, as a JSON Schema of an object. */
  input: Record<string, unknown>
  /** What a run is told it is doing while the tool works; absent: searching. */
  kind?: AgentProgress['kind']
  /** What it found, as text for the model. Throws when it could not read. */
  call(input: Record<string, unknown>): Promise<string>
}

/**
 * How one run reaches the desk: where it listens, the credential that is of this run alone and
 * ends with it, and the names of the tools it was opened with. Never a token of a service.
 */
export type DeskAccess = { url: string; credential: string; tools: readonly string[] }

/** The desk of the worker: the only connector a run of the model is given. */
export interface Desk {
  /** Opens the desk to one run with these tools; `close` ends its credential. */
  open(tools: readonly DeskTool[]): { access: DeskAccess; close(): void }
}

export type AskRequest = {
  projectFolder: string
  question: string
  /** The earlier questions of the same conversation with their answers: context, not sources. */
  history?: readonly ConversationTurn[]
  /** What the PM attached to the conversation, as paths of the project to read: they are sources. */
  attachments?: readonly string[]
  /** The model to use; absent or null: the default of Claude Code on this seat. */
  model?: string | null
  /** What Octo reads directly for the project: the freshest data of each system. */
  liveSources?: readonly LiveSource[]
  /** Told which model answers, as soon as the run says it. */
  onModel?: (model: string) => void
  /** Told what the run used, once it has ended well. */
  onUsage?: (usage: AgentUsage) => void
  onProgress?: (progress: AgentProgress) => void
  signal?: AbortSignal
  /** The desk of the worker, when this run may ask it; absent: the files alone. */
  desk?: DeskAccess | undefined
  place?: DeskPlace | undefined
}

/**
 * On the server: the project a run is of and what it may reach. An engine that reads through the
 * tools of the desk takes them from here, never from a folder.
 */
export type DeskPlace = { projectId: string; reach: RunReach }

/** The model on the PM's own seat. It reads the project folder and proposes an answer. */
export interface AgentRunner {
  status(): Promise<AgentStatus>
  /** Throws a DomainError with an `agent_*` code when no answer can be had. */
  ask(request: AskRequest): Promise<DraftAnswer>
  /**
   * The same, with calculations: the agent reads the project, runs the interpreter Octo ships
   * and writes only in the work folder, inside the sandbox of the system. Throws
   * `fence_unavailable` when the sandbox cannot start: it never runs without.
   */
  compute(request: AskRequest & { workFolder: string }): Promise<DraftAnswer>
}

/**
 * The folders the agent may write in when it computes: one per run, among the state of the app
 * and never inside a project. What the PM keeps is copied from there into the project by Octo.
 */
export interface WorkFolders {
  /** A new, empty folder for a run; its absolute path. */
  create(projectId: string, runId: string): Promise<string>
  /** The files a run left, by name, the folders inside it included as `folder/name`. */
  files(projectId: string, runId: string): Promise<string[]>
  read(projectId: string, runId: string, name: string): Promise<Uint8Array>
  /** Lays a file in the folder of a run: what Octo prepares for it, or makes of its result. */
  write(projectId: string, runId: string, name: string, content: Uint8Array): Promise<void>
}

/** The kinds of deliverable that travel with the app, read from its files. */
export interface ShippedCatalog {
  /** The kinds in the order of the catalog. Throws `catalog_invalid` naming what is broken. */
  kinds(): Promise<DeliverableKind[]>
}

/** The deliverables with a script that travel with the app, to start one in a project from. */
export interface ScriptedTemplates {
  slugs(): Promise<string[]>
  /** The files of one, by name; none for a name the app does not ship. */
  files(slug: string): Promise<Array<{ name: string; content: Uint8Array }>>
}

export type ScriptRequest = {
  projectFolder: string
  workFolder: string
  model?: string | null
  onProgress?: (progress: AgentProgress) => void
  signal?: AbortSignal
}

/**
 * Runs and corrects the script of a deliverable inside the fence: the agent reads the project,
 * runs the interpreter Octo ships on the script laid in the work folder, and writes only there.
 * Throws `fence_unavailable` where there is no sandbox.
 */
export interface ScriptRunner {
  /** Runs the script as it is; what it printed. */
  run(request: ScriptRequest): Promise<{ said: string }>
  /** Changes the files of the work folder as the PM asks in words, and runs the script to check. */
  correct(request: ScriptRequest & { words: string }): Promise<{ summary: string }>
}

/** A file of Octo's settings of a project as it is written, for what no longer has a store. */
export interface KeptSettings {
  /** The JSON of a file of the settings folder; null when it is not there or is not JSON. */
  read(projectFolder: string, name: string): Promise<unknown | null>
}

/** Opens a cited file so the code can check the quote. Never reads outside the project. */
export interface EvidenceReader {
  read(projectFolder: string, relativePath: string): Promise<Evidence>
}

export interface ProjectRegistry {
  list(): Promise<Project[]>
  save(projects: Project[]): Promise<void>
}

/** The questions one person asked of a project: theirs, not of who else opens its folder. */
export interface QuestionLog {
  list(projectFolder: string): Promise<QuestionRecord[]>
  /** Adds a question; one with the id of a question already kept takes its place. */
  append(projectFolder: string, record: QuestionRecord): Promise<void>
}

export interface FolderProbe {
  isReadableFolder(folder: string): Promise<boolean>
}

/** Makes the folder of a new project. */
export interface ProjectScaffold {
  /**
   * Creates `name` inside `parent` with the files given and returns its path. Throws a
   * DomainError `project_folder_exists` when something with that name is already there, and
   * `folder_not_readable` when the parent cannot be written.
   */
  create(parent: string, name: string, files: readonly StarterFile[]): Promise<string>
}

export interface Clock {
  now(): Date
}

export interface IdGenerator {
  next(): string
}

/**
 * The mail the PM's mail program keeps on this computer. Nothing is written and the program is
 * not asked. Throws a DomainError `mail_archive_unreadable` when it cannot be opened.
 */
export interface MailArchive {
  /** Whether this computer has a mail program Octo reads: where it has none, mail is not read. */
  readonly available: boolean
  /** The mail received from `from` (included) to `to` (excluded), oldest first. */
  between(from: Date, to: Date): Promise<ArchivedMail[]>
  /** The message, or null when it is not downloaded or cannot be read as a mail. */
  read(mail: ArchivedMail): Promise<MailMessage | null>
}

/**
 * The meetings of a project where they are kept: a collection of Brainy, opened as one person.
 * Only read: nothing is ever written there.
 */
export interface MeetingSource {
  /**
   * The rows of the collection of a project: all of them, or with `editedAfter` only those
   * changed after that instant. Throws a DomainError `feed_*` when Brainy cannot be read.
   */
  list(
    config: BrainySourceConfig,
    editedAfter: string | null,
  ): Promise<{ collection: string; rows: MeetingRow[] }>
  /** The report of a meeting, with its revision and where its transcript is. */
  report(meetingId: string): Promise<MeetingReport>
  /** The transcript of a meeting and where it is; null when the page is no longer there. */
  transcript(transcriptId: string): Promise<MeetingTranscript | null>
  /**
   * The rows of the collection of a project that answer a question, searched in the space of
   * the client, the best first. Whether a row is of the project is still to be checked.
   */
  search(config: BrainySourceConfig, question: string): Promise<MeetingFound[]>
}

/** A meeting a search found: its row, and a few words of what matched. */
export type MeetingFound = { meetingId: string; title: string; snippet: string }

export type WriteOutcome = 'written' | 'unchanged'

/** Writes a file of the memory inside the project folder, and nowhere else. */
export interface MemoryWriter {
  write(projectFolder: string, relativePath: string, content: string): Promise<WriteOutcome>
  /** A file that is not text (a Word document), written whole. */
  writeBytes(projectFolder: string, relativePath: string, bytes: Uint8Array): Promise<void>
  /**
   * Marks Octo's own folder of the project so that a versioned project leaves it out and the
   * agent's search still looks inside it. Safe to call at every start.
   */
  claim(projectFolder: string): Promise<void>
}

/**
 * The sources of a project as who uses this computer reads them. What is of the project is kept
 * in its folder and travels with it; the account each system is entered with is of the person.
 */
export interface SourceSettings {
  load(projectFolder: string): Promise<SourcesConfig>
  save(projectFolder: string, config: SourcesConfig): Promise<void>
  /** A sensible place for the mail in this folder, following how it is already organised. */
  suggestMailFolder(projectFolder: string): Promise<string>
  /** A sensible place for the items of a feed in this folder. */
  suggestFeedFolder(projectFolder: string, feed: FeedName): Promise<string>
}

export type SourceName = 'mail' | 'meetings' | 'documents' | FeedName

/**
 * What takes turns between computers: a source, the tracker read for the dashboard, or the
 * documents the server reads from Galley.
 */
export type ReadingName = SourceName | 'tracker' | 'galley'

/**
 * What this computer did last with each source, gone well or not, and where the next reading
 * starts for what only this computer holds (its mail, its meetings). Kept with the app.
 */
export interface SourceStates {
  get(projectId: string, source: ReadingName): Promise<SourceState>
  set(projectId: string, source: ReadingName, state: SourceState): Promise<void>
  /** Every state of the project, by the name of its source. */
  ofProject(projectId: string): Promise<Record<string, SourceState>>
  removeProject(projectId: string): Promise<void>
}

/**
 * What the folder of a project knows of the readings of each source, kept in the folder itself:
 * every computer that opens the folder finds the same. A state that cannot be read is the state
 * of a source never read: the next reading puts it right.
 */
export interface SharedReadings {
  get(projectFolder: string, source: ReadingName): Promise<SharedReading>
  set(projectFolder: string, source: ReadingName, reading: SharedReading): Promise<void>
}

/** Who reads from this computer: the person signed in, or who uses the computer, and its name. */
export type ThisReader = () => Reader

/** Text from the bytes of an Office or PDF file. Never throws: what fails is a warning. */
export interface TextExtractor {
  /** The extensions it reads, lower case and without the dot. */
  readonly extensions: readonly string[]
  /** The name and version written in every text, so a new version converts again. */
  readonly version: string
  extract(bytes: Uint8Array, fileName: string): Promise<Extraction>
}

/** A passage found, with the text it is of. */
export type TextHit = { text: StoredText; passage: TextPassage }

/** Which texts a reading may see: by class (a result for the client: `cliente` only). */
export type TextFilter = {
  classes?: readonly EvidenceClass[] | undefined
  limit?: number | undefined
}

/**
 * What the server keeps of a project as text, in place of its folder: searched with the full
 * text search of the database, read whole, never written by a run of the model.
 */
export interface ProjectTexts {
  /** Keeps a text: the same content is the same revision, another is the next one. */
  put(
    projectId: string,
    text: ProjectText,
    passages: readonly TextPassage[],
  ): Promise<{ revision: number; outcome: 'added' | 'changed' | 'unchanged' }>
  search(
    projectId: string,
    kinds: readonly TextKind[],
    query: string,
    filter?: TextFilter,
  ): Promise<TextHit[]>
  read(
    projectId: string,
    kind: TextKind,
    id: string,
    filter?: TextFilter,
  ): Promise<{ text: StoredText; passages: TextPassage[] } | null>
  /** The texts of a kind, the most recent first. */
  list(projectId: string, kind: TextKind, filter?: TextFilter): Promise<StoredText[]>
  /**
   * Every text of a kind dated in a span (`from` included, `to` not, as instants), the most recent
   * first: what a page sums up of a period, however many there are.
   */
  within(
    projectId: string,
    kind: TextKind,
    span: { from: string; to: string },
  ): Promise<StoredText[]>
  /** The texts read from a file of the folder, whole, each with its passages in their order. */
  ofFile(
    projectId: string,
    path: string,
  ): Promise<Array<{ text: StoredText; passages: TextPassage[] }>>
  /** Forgets the texts read from a file of the folder; how many there were. */
  removeByPath(projectId: string, path: string): Promise<number>
  /** Says who the texts of a file may be shown to; how many there were. */
  classify(projectId: string, path: string, as: EvidenceClass): Promise<number>
  /** The files the texts of a project were read from, each with who it may be shown to. */
  files(projectId: string): Promise<ClassifiedFile[]>
}

/** The rules the PM wrote for a project, in place of the CLAUDE.md of its folder. */
export interface ProjectRules {
  /** Empty when there are none. */
  load(projectId: string): Promise<string>
  save(projectId: string, rules: string): Promise<void>
}

/** What a calculation may use at most: each limit has a name, and passing one ends the run. */
export type CalculationLimits = {
  timeoutMs: number
  memoryMb: number
  /** What the script may print, in bytes: the rest is cut. */
  outputBytes: number
  /** The files it may leave, each and all together, in bytes. */
  fileBytes: number
}

/** How a calculation ended: `limit` names the limit it passed. */
export type CalculationExit =
  | { kind: 'done'; code: number }
  | { kind: 'limit'; limit: 'time' | 'memory' | 'output' | 'files' }

/**
 * Runs a Python script of Octo or of the model on the files given, in a sandbox of its own: a
 * new work folder thrown away at the end, no network, no secret, never the files of another run.
 * Throws a DomainError `fence_unavailable` when the sandbox cannot start: it never runs without.
 */
export interface Calculator {
  run(request: {
    script: string
    files: ReadonlyMap<string, Uint8Array>
    limits: CalculationLimits
  }): Promise<{ said: string; files: Map<string, Uint8Array>; exit: CalculationExit }>
}

/** One original kept for a project: a revision of a file, by its id. */
export type StoredOriginal = { id: string; revision: number; size: number }

/** What putting an original did: a content already there is not a new revision. */
export type OriginalPut = {
  revision: number
  sha256: string
  size: number
  outcome: 'added' | 'changed' | 'unchanged'
}

/**
 * The originals of the projects (spreadsheets, attachments, documents as they arrived), kept in
 * an object storage by project, id and revision. Their text, when they have one, is in the texts.
 */
export interface OriginalStore {
  put(projectId: string, id: string, bytes: Uint8Array): Promise<OriginalPut>
  /** The latest revision when none is said; null when there is none. */
  get(projectId: string, id: string, revision?: number): Promise<Uint8Array | null>
  /** Every revision of every original of the project, by id and revision. */
  list(projectId: string): Promise<StoredOriginal[]>
}

/** The files of a project folder as the conversion needs them. Never leaves the folder. */
export interface ProjectFiles {
  /** Files with one of the extensions, outside Octo's own folders and hidden ones. */
  withExtensions(projectFolder: string, extensions: readonly string[]): Promise<SourceFileStamp[]>
  read(projectFolder: string, relativePath: string): Promise<Uint8Array>
  /** The text of a file, or null when it does not exist. */
  readText(projectFolder: string, relativePath: string): Promise<string | null>
  /** Every file under a folder of the project, as paths from the project root. */
  under(projectFolder: string, folder: string): Promise<string[]>
  remove(projectFolder: string, relativePath: string): Promise<void>
}

/**
 * Reads a system of record with the PM's own read-only credential and hands over files of the
 * memory. Never writes to the system. Failures are DomainErrors with a `feed_*` code.
 */
export interface FeedReader {
  /** Checks that the credential opens what the configuration names. */
  check(feed: FeedName, config: FeedConfig, secret: string): Promise<void>
  /**
   * What the credential can see, to choose from: the projects of the system and, once the
   * configuration names one, its areas. Empty for a system that lists nothing.
   */
  choices(feed: FeedName, config: FeedConfig, secret: string): Promise<FeedChoices>
  /**
   * What changed after `cursor` (null: from the first day of the configuration), step by step.
   * A system without a cursor of its own gives everything at each reading.
   */
  read(
    feed: FeedName,
    config: FeedConfig,
    secret: string,
    cursor: unknown,
    signal: AbortSignal,
  ): AsyncIterable<FeedStep>
}

/** Credentials of the feeds, kept by the operating system's own store on this computer. */
export interface SecretVault {
  get(key: string): Promise<string | null>
  /** Throws a DomainError `secret_store_unavailable` when the system offers no safe store. */
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

/**
 * What each feed wrote in a project, kept in the folder of the project: whoever reads next,
 * from any computer, goes on from what is there.
 */
export interface FeedIndexes {
  load(projectFolder: string, feed: FeedName): Promise<{ scope: string | null; items: FeedIndex }>
  save(projectFolder: string, feed: FeedName, scope: string, items: FeedIndex): Promise<void>
}

/** The index a feed kept on this computer before a folder could be shared. */
export interface LegacyFeedIndexes {
  load(projectId: string, feed: FeedName): Promise<{ scope: string | null; items: FeedIndex }>
  remove(projectId: string, feed: FeedName): Promise<void>
}

/** What the writer of a deliverable is given. */
export type DraftRequest = {
  projectFolder: string
  place?: DeskPlace | undefined
  kind: DeliverableKind
  /** The instructions the PM added for this kind in this project, or null. */
  projectInstructions: string | null
  inputs: Readonly<Record<string, string>>
  /** A change asked in words on the draft shown; null for the first draft. */
  revision: { draft: DeliverableDraft; request: string } | null
  /** With the outline of a model deck, the draft is its slides for the period asked. */
  deckOutline?: DeckOutline
  /** The headings of the Word template of the kind: the sections the draft must have. */
  sectionOutline?: readonly string[]
  /** The words the transcripts hear badly, with their right form: always written in that form. */
  glossary?: readonly GlossaryEntry[]
  liveSources?: readonly LiveSource[]
  /** The desk of the worker, opened to this draft: the tools it may ask besides reading. */
  desk?: DeskAccess
  model?: string | null
  onModel?: (model: string) => void
  onProgress?: (progress: AgentProgress) => void
  signal?: AbortSignal
}

export type RedTeamRequest = {
  projectFolder: string
  place?: DeskPlace | undefined
  kind: DeliverableKind
  /** The text as the reader would get it. The red team never sees how it was written. */
  text: string
  model?: string | null
  onModel?: (model: string) => void
  signal?: AbortSignal
}

/**
 * Writes the draft of a deliverable from the project folder, read-only, and reads a draft again
 * as the one who will receive it. Failures are DomainErrors with an `agent_*` code.
 */
export type KindCorrectionRequest = {
  projectFolder: string
  kind: DeliverableKind
  /** What the PM wants changed in how the kind is written, in their words. */
  words: string
  model?: string | null
  signal?: AbortSignal
}

/** The instructions of a kind written again, whole, and what changed in a few words. */
export type KindCorrectionDraft = { instructions: string; summary: string }

export interface DeliverableWriter {
  draft(request: DraftRequest): Promise<DeliverableDraft>
  redTeam(request: RedTeamRequest): Promise<RedTeamReport>
  /** Writes again how a kind is written, as the PM asked. Nothing is saved by this. */
  correctKind(request: KindCorrectionRequest): Promise<KindCorrectionDraft>
}

/** Turns an approved text into the files a person sends or files away. */
export interface DocumentRenderer {
  /**
   * The bytes of a Word document with this Markdown body: plain, or inside the letterhead given
   * (a Word document whose header, footer, margins and fonts are kept).
   */
  word(title: string, markdown: string, letterhead?: Uint8Array): Promise<Uint8Array>
  /** Throws a DomainError `letterhead_invalid` when the bytes are not a usable Word document. */
  checkLetterhead(bytes: Uint8Array): Promise<void>
  /** The headings of a Word document in order, each as a Markdown heading of its level. */
  wordOutline(template: Uint8Array): Promise<string[]>
  /**
   * The bytes of a presentation with this Markdown as slides, one per section, on the deck given:
   * its cover, its closing slide, its layouts and the look of its tables are kept.
   */
  deck(title: string, markdown: string, model: Uint8Array): Promise<Uint8Array>
  /** The lines of text and the tables of every slide of a model deck: what a new deck keeps. */
  deckOutline(model: Uint8Array): Promise<DeckOutline>
  /**
   * The model deck with the content written for another period: the same slides, each text and
   * table in its place and with its look.
   */
  fillDeck(model: Uint8Array, deck: DeckDraft): Promise<Uint8Array>
  /** Throws a DomainError `deck_model_invalid` when slides cannot be written on these bytes. */
  checkDeckModel(bytes: Uint8Array): Promise<void>
}

/** How a project reads its tracker for the dashboard, kept with Octo's settings of the project. */
export interface DashboardSettingsStore {
  load(projectFolder: string): Promise<DashboardSettings>
  save(projectFolder: string, settings: DashboardSettings): Promise<void>
}

/** The tracker exports found in a project folder, by what they hold. */
export type ExportCandidates = { exports: string[]; histories: string[] }

/** Tracker exports kept as JSON files in the project folder. Never leaves the folder. */
export interface TrackerExports {
  /**
   * The content of a JSON file of the project; null when it does not exist. A file that is not
   * JSON, or a path leading outside the folder, is a `tracker_export_unreadable`.
   */
  readJson(projectFolder: string, relativePath: string): Promise<unknown | null>
  /** Files that look like an export or like a history, to propose to the PM. */
  candidates(projectFolder: string): Promise<ExportCandidates>
}

/** How a project compares timesheets and tracker hours, kept with Octo's settings of the project. */
export interface HoursSettingsStore {
  load(projectFolder: string): Promise<HoursSettings>
  save(projectFolder: string, settings: HoursSettings): Promise<void>
}

/**
 * Reads the hours logged on the tracker with the PM's own read-only credential, only when the PM
 * asks. Never writes to the tracker. Failures are DomainErrors with a `feed_*` code.
 */
export interface TrackerHoursReader {
  read(
    config: JiraFeedConfig,
    secret: string,
    period: HoursPeriod,
    signal: AbortSignal,
  ): Promise<TrackerHours[]>
}

/**
 * Creates tickets in the internal Jira with the PM's credential, only when the PM asks and only
 * the ones given. It changes and deletes nothing. Each ticket gives its key, or the code of what
 * refused it; a failure before any ticket is a DomainError with a `feed_*` code.
 */
export interface TicketWriter {
  create(
    config: JiraFeedConfig,
    secret: string,
    projectKey: string,
    tickets: readonly MissingTicket[],
  ): Promise<Array<{ key: string } | { error: string }>>
}

/**
 * Reads the hours of the timesheets from the company's system with the PM's own read-only
 * credential, only when the PM asks. Each row has the names of a timesheet export (`employee`,
 * `timesheetdate`, `projectid`, `duration`, `approvalstatus`, `internalid`) and the cost of the
 * row (`laborcost_new`), which the use case keeps apart from what answers may read.
 * Failures are DomainErrors with a `feed_*` code.
 */
export interface TimesheetReader {
  read(
    config: WarehouseFeedConfig,
    secret: string,
    period: HoursPeriod,
    signal: AbortSignal,
  ): Promise<Array<Record<string, unknown>>>
}

/** What the company's system knows of a project code: its name and what the client ordered. */
export type ProjectOrder = {
  code: string
  description: string
  /** The sum of the lines of its sales orders; null when it has none. */
  ordered: number | null
  /** How it is sold, as its sales orders tell it; null when they do not tell. */
  kind: ForecastKind | null
  /** The month of its first sales order, `YYYY-MM`; null when no order tells it. */
  startMonth: string | null
  /** What was invoiced and what was recognised as revenue so far; null when not told. */
  invoiced: number | null
  recognized: number | null
  /** The money of the code as the company's system books it; absent when it was not read. */
  economics?: ProjectEconomics
}

/**
 * The orders of the project codes of a NetSuite source, read through its read-only connector.
 * Failures are DomainErrors with a `feed_*` code.
 */
export interface ProjectOrdersReader {
  read(config: WarehouseFeedConfig, secret: string, signal: AbortSignal): Promise<ProjectOrder[]>
}

/** The model chosen for each task in a project, kept with Octo's settings of the project. */
export interface ModelSettingsStore {
  load(projectFolder: string): Promise<ModelSettings>
  save(projectFolder: string, settings: ModelSettings): Promise<void>
}

/** What a person set for the app itself, kept in the app's data folder; unknown when never set. */
export interface PreferencesStore {
  load(): Promise<unknown>
  save(preferences: Preferences): Promise<void>
}

/** The tracker as it is now, in the shape of the export the dashboard reads. */
export type TrackerSnapshot = {
  exportedAt: string
  items: readonly object[]
  /** By item id: what each item of the detailed types went through. */
  history: Readonly<Record<string, object>>
}

/** A tracker the dashboard can be read from, with how its source is set. */
export type TrackerSource =
  | { kind: 'ado'; config: AdoFeedConfig }
  | { kind: 'jira'; config: JiraFeedConfig }

/**
 * Reads every work item of an Azure DevOps or Jira source with the PM's own read-only
 * credential, only when the PM asks. Never writes to the tracker. Failures are DomainErrors with
 * a `feed_*` code.
 */
export interface TrackerSnapshotReader {
  read(
    source: TrackerSource,
    secret: string,
    /** The types whose history of states and comments are read too. */
    detailTypes: readonly string[],
    signal: AbortSignal,
  ): Promise<TrackerSnapshot>
}

/** How a project fills the monthly forecast, kept with Octo's settings of the project. */
export interface ForecastSettingsStore {
  load(projectFolder: string): Promise<ForecastSettings>
  save(projectFolder: string, settings: ForecastSettings): Promise<void>
}

/**
 * The plans of the project codes Octo kept until they left it. They are read once, to hand them
 * back to the PM as a text; the file they were kept in is never changed nor removed.
 */
export interface RetiredSheetPlans {
  /** The plans still to hand back; null when there are none or they were handed back already. */
  pending(projectFolder: string): Promise<SheetPlans | null>
  /** Writes them in the project as a text the PM reads: from then nothing is pending. */
  handBack(projectFolder: string, text: string): Promise<void>
}

/** A cell to write in a sheet: where, and what. */
export type SheetWrite = { ref: string; cell: ForecastCell }

/**
 * A spreadsheet somebody else designed, read and filled without redrawing it: only the cells
 * named change, and their look stays the model's. Throws a DomainError `forecast_model_invalid`
 * for a file that is not a spreadsheet it can read.
 */
export interface SpreadsheetModel {
  /** The cells of the first sheet. */
  read(bytes: Uint8Array): SheetGrid
  /** A copy of the file with the cells written in its first sheet. */
  fill(bytes: Uint8Array, writes: readonly SheetWrite[]): Uint8Array
}

/** An item a feed wrote in the project: its title and its fields as the system gives them. */
export type FeedRecord = { title: string; record: Record<string, unknown> }

/** Reads back the items the feeds wrote in a folder of the project, one file each. */
export interface FeedRecords {
  /** Every item under the folder; files that are not items of a feed are skipped. */
  under(projectFolder: string, folder: string): Promise<FeedRecord[]>
}

/** Reads back the rows a feed wrote for the views of a system of record. */
export interface FeedRows {
  /** The rows of one view, from every file under the folder that holds them. */
  rows(projectFolder: string, folder: string, view: string): Promise<Array<Record<string, unknown>>>
}

/** The people and the calendar of a project, kept with Octo's settings of the project. */
/** The glossary of a project, kept with its settings. */
export interface GlossaryStore {
  load(projectFolder: string): Promise<Glossary>
  save(projectFolder: string, glossary: Glossary): Promise<void>
}

/**
 * Claude as the one who finds the words a transcript heard badly: it reads the transcripts and
 * the written documents of the project, and gives the pairs. Failures are `agent_*` errors.
 */
export interface GlossaryAdvisor {
  propose(request: {
    projectFolder: string
    place?: DeskPlace | undefined
    known: readonly GlossaryEntry[]
    model?: string | null
    signal?: AbortSignal
  }): Promise<GlossaryEntry[]>
}

export interface TeamStore {
  load(projectFolder: string): Promise<ProjectTeam>
  save(projectFolder: string, team: ProjectTeam): Promise<void>
}

/** The file of a backup, wherever the PM keeps it. */
export interface BackupFiles {
  /** Throws a DomainError `backup_invalid` when the file is not a backup Octo can read. */
  read(file: string): Promise<Backup>
  /** Throws a DomainError `backup_not_written` when the file cannot be written there. */
  write(file: string, backup: Backup): Promise<void>
}

/** What Claude said of the mail that waits for the PM, kept with its date and its model. */
export type TodayEvaluation = {
  /** When Claude last judged; null when never. */
  at: string | null
  model: string | null
  /**
   * By the id of the mail. A mail judged is judged again only when a mail arrives in its
   * conversation after what Claude was given.
   */
  mails: Record<string, MailJudgement>
  /** What Claude read in the mail of the PM that waits for an answer, by the id of the mail. */
  sent: Record<string, SentJudgement>
  /** Why what came first mattered when Claude was last asked, a sentence for a signal. */
  summary: NowSentence[]
  /** What Claude said to bring to the meetings of the day it was last asked on. */
  prep: PrepNote[]
}

/** A sentence of Claude on a signal that comes first, with the words of a file that back it. */
export type NowSentence = {
  /** The key of the signal it is about. */
  key: string
  text: string
  path: string
  quote: string
  /** Whether the code found the quote in the file. */
  verified: boolean
}

export const NO_EVALUATION: TodayEvaluation = {
  at: null,
  model: null,
  mails: {},
  sent: {},
  summary: [],
  prep: [],
}

/**
 * What one PM decided on the page of the day and what Claude judged for that PM: theirs, not of
 * who else opens the folder of the project.
 */
export interface TodayStore {
  load(projectFolder: string): Promise<TodaySettings>
  save(projectFolder: string, settings: TodaySettings): Promise<void>
  loadEvaluation(projectFolder: string): Promise<TodayEvaluation>
  saveEvaluation(projectFolder: string, evaluation: TodayEvaluation): Promise<void>
}

/**
 * What one owner keeps of a project, a document per area: read as it was written, null where
 * nothing was. The owner is a person, or the server itself for what is of no person.
 */
export interface KeptDocuments {
  read(projectId: string, area: string): Promise<unknown>
  write(projectId: string, area: string, value: unknown): Promise<void>
  removeProject(projectId: string): Promise<void>
}

/** The preferences of a person on the server, as they were written; null: never written. */
export interface PersonPreferences {
  read(personId: string): Promise<unknown>
  write(personId: string, value: unknown): Promise<void>
}

/** The register of the open points of a project, kept with Octo's settings of the project. */
export interface OpenPointStore {
  load(projectFolder: string): Promise<OpenPointRegister>
  save(projectFolder: string, register: OpenPointRegister): Promise<void>
}

/** The register of the risks of a project, kept with Octo's settings of the project. */
export interface RiskRegisterStore {
  load(projectFolder: string): Promise<RiskRegister>
  save(projectFolder: string, register: RiskRegister): Promise<void>
}

/** A mail Claude is asked to weigh: where it is in the project, and what it is about. */
export type MailToJudge = {
  id: string
  path: string
  subject: string
  /** Whom the mail is written to, as its header says. */
  to: string
  /** How many mails of the same conversation wait: this is the last of them. */
  mails: number
  /** The other mails of the conversation, the oldest first, each with whether a colleague wrote it. */
  thread: readonly ThreadMail[]
}

/** A mail of the PM that waits for an answer, as Claude is told it. */
export type SentMailToJudge = {
  id: string
  path: string
  subject: string
  to: string
  date: string
}

/** The day a mail of the PM asks an answer by, as Claude read it; the quote is checked by the code. */
export type ProposedReplyBy = { id: string; replyBy: string | null; quote: string }

/** A mail of a colleague as Claude is told it, to look in it for what closes an open point. */
export type MailToRead = { id: string; path: string; from: string; subject: string; date: string }

/** Who the mail is judged for: Claude tells whether a mail asks something of this person. */
export type JudgedFor = { name: string | null; addresses: readonly string[] }

/** What Claude gives back for a mail: the quote is checked by the code afterwards. */
export type ProposedJudgement = {
  id: string
  importance: MailJudgement['importance']
  reason: string
  quote: string
  deadline: string | null
  /** Whom the mail asks something of; absent when the judge does not say. */
  addressee?: MailJudgement['addressee']
  addresseeName?: string | null
  /** Whether the PM has something to do about the mail; absent when the judge does not say. */
  asksAction?: boolean
  /**
   * The mail of the conversation in which a colleague gave what was asked, with the words of it
   * that say so; null or absent when Claude read none. The code checks who wrote it and the words.
   */
  resolvedBy?: { id: string; quote: string } | null
}

/** A signal that comes first, as Claude is told it: the rule that chose it and its facts. */
export type NowToExplain = {
  key: string
  rule: NowRule
  facts: TodayFacts
}

/** What Claude gives back on a signal that comes first: the quote is checked by the code. */
export type ProposedSentence = { key: string; text: string; path: string; quote: string }

export type ProposedRisk = { title: string; why: string; path: string; quote: string }

export type JudgeRequest = {
  projectFolder: string
  place?: DeskPlace | undefined
  liveSources?: readonly LiveSource[]
  model?: string | null
  onModel?: (model: string) => void
  onProgress?: (progress: AgentProgress) => void
  /** Told what the run used, where runs are counted. */
  onUsage?: (usage: AgentUsage) => void
  signal?: AbortSignal
}

/**
 * Claude as the one who judges, read-only on the project folder like whoever answers a question:
 * how much a mail matters, which risks the memory shows. It never decides that a signal exists.
 * Failures are DomainErrors with an `agent_*` code.
 */
export interface TodayJudge {
  mails(
    request: JudgeRequest & { mails: readonly MailToJudge[]; pm?: JudgedFor },
  ): Promise<ProposedJudgement[]>
  risks(request: JudgeRequest & { known: readonly string[] }): Promise<ProposedRisk[]>
  /**
   * Why the signals the code put first matter today, a sentence for each at most. Claude never
   * chooses them, and never changes their order.
   */
  summary(
    request: JudgeRequest & { day: string; items: readonly NowToExplain[] },
  ): Promise<ProposedSentence[]>
  /**
   * The day each mail of the PM asks an answer by, with the words that name it. Without it the
   * rule of the code tells when a mail of the PM waits.
   */
  replyBy?(
    request: JudgeRequest & { mails: readonly SentMailToJudge[] },
  ): Promise<ProposedReplyBy[]>
  /**
   * What the mail of colleagues says of the open points: closed, or talked about. Claude never
   * drops a point; without it no mail closes one.
   */
  pointsInMail?(
    request: JudgeRequest & {
      day: string
      points: readonly PointToCheck[]
      mails: readonly MailToRead[]
    },
  ): Promise<ProposedVerdict[]>
  /**
   * Whether each meeting the rule of Octo leaves in doubt is of the project, with the sentence
   * that says why. Without it nothing is asked and the meetings wait for the PM.
   */
  meetings?(
    request: JudgeRequest & {
      project: { name: string; people: readonly string[]; keywords: readonly string[] }
      meetings: readonly MeetingToPlace[]
    },
  ): Promise<ProposedPlace[]>
}

/** A meeting as Claude is told it, to say whose it is. */
export type MeetingToPlace = {
  id: string
  title: string
  start: string
  participants: readonly string[]
}
/** What Claude said of it: of the project, of something else, or it cannot tell. */
export type ProposedPlace = { id: string; place: MeetingPlace; reason: string }

/** An open point as Claude is told it, to look for it in the meetings of a day. */
export type PointToCheck = { id: string; title: string; owner: string; due: string | null }

/** A recorded meeting as Claude is told it: what it is called, when, and its files. */
export type MeetingToRead = { title: string; started: string; files: readonly string[] }

/** What Claude read of an open point in a meeting; the quote is checked by the code. */
export type ProposedVerdict = {
  id: string
  outcome: 'resolved' | 'open'
  said: string
  path: string
  quote: string
}

/** A point Claude read being opened in a meeting; the quote is checked by the code. */
export type ProposedOpenPoint = {
  title: string
  owner: string
  due: string | null
  path: string
  quote: string
}

export type ProposedClosing = { verdicts: ProposedVerdict[]; points: ProposedOpenPoint[] }

/** A meeting of the day as Claude is told it, with what the code already put in its card. */
export type MeetingToPrepare = {
  key: string
  subject: string
  start: string
  attendees: readonly string[]
  /** The open points the code says to bring. */
  points: readonly PointToCheck[]
  /** The files of the last recording of the series, the report first. */
  lastFiles: readonly string[]
  /** The mail of who is invited that waits, by its file. */
  mails: readonly string[]
}

/** What Claude says to bring to a meeting; the quote is checked by the code. */
export type ProposedBring = { key: string; text: string; path: string; quote: string }

/**
 * Claude as the one who reads the meetings of a day, read-only on the project folder: which open
 * points were closed there, which were talked about, which were opened. It never drops a point.
 * Failures are DomainErrors with an `agent_*` code.
 */
export interface MeetingReader {
  closing(
    request: JudgeRequest & {
      day: string
      points: readonly PointToCheck[]
      meetings: readonly MeetingToRead[]
      /** The name of the PM, when known: a point nobody took is not theirs. */
      pm?: string | null
    },
  ): Promise<ProposedClosing>
  /**
   * What to bring to each meeting of the day: what to ask, what will be asked, what to decide.
   * Claude adds to the card the code made; it never takes anything off it.
   */
  prep(
    request: JudgeRequest & { day: string; meetings: readonly MeetingToPrepare[] },
  ): Promise<ProposedBring[]>
}

/** A sentence Claude proposes on the numbers of the tracker; the code checks ids and numbers. */
export type ProposedComment = { text: string; ids: string[] }

/** An item that waits for an answer, as Claude is told it to write the reminder. */
export type ItemToChase = {
  id: string
  type: 'bug' | 'story'
  title: string
  state: string
  assignee: string | null
  askedBy: string
  askedAt: string
  workdays: number
  question: string
}

/** A reminder as Claude drafts it: whom it is for, and the words. Nobody sends it but the PM. */
export type ProposedReminder = { to: string | null; text: string }

/**
 * Claude beside the dashboard, read-only on the project folder: it comments the numbers the code
 * computed and drafts a reminder for an item that waits. It never counts, and never sends.
 * Failures are DomainErrors with an `agent_*` code.
 */
export interface TrackerAdvisor {
  comment(request: JudgeRequest & { figures: unknown }): Promise<ProposedComment[]>
  reminder(
    request: JudgeRequest & { item: ItemToChase; from: string | null },
  ): Promise<ProposedReminder>
}

/** What a sign-in gives: who the person is and what renews the sign-in without asking again. */
export type SignedIn = {
  identity: Identity
  refreshToken: string | null
  /** The token for the API of Octo, when the sign-in was asked for one; it lasts about an hour. */
  accessToken?: string | null
}

/**
 * The organization's own sign-in. Failures are DomainErrors with a `sign_in_*` code; a person of
 * another organization is `sign_in_refused`.
 */
export interface IdentityProvider {
  /** Whether Octo was told where the organization signs in. */
  configured(): Promise<SignInConfig | null>
  /** Asks the person to sign in, in the system's browser. */
  signIn(signal: AbortSignal): Promise<SignedIn>
  /** Renews a sign-in without asking; throws `sign_in_failed` when it cannot. */
  renew(refreshToken: string): Promise<SignedIn>
}

/**
 * Where this computer keeps what its organization gave to let its people sign in: beside the
 * app's own state. Whoever installs Octo for a colleague writes it once.
 */
export interface SignInSetupStore {
  save(setup: SignInSetup): Promise<void>
}

/** Who calls the server, as a verified token says, with the roles the organization gave them. */
export type Caller = { identity: Identity; roles: readonly string[] }

/** The roles people have on the shared projects, from whatever gives one. */
export interface Memberships {
  /** Every role the person has, on every project: none is a person who sees nothing. */
  /** `roles`: those of the app the organization gave the person, when a token said them. */
  of(identity: Identity, roles?: readonly string[]): Promise<Membership[]>
}

/** One decision of the server on what a person asked to do. */
export type AuditEvent = {
  at: Date
  personId: string
  personName: string
  action: Action
  /** Null when the person asked about no project in particular, as for the list. */
  projectId: string | null
  outcome: 'allowed' | 'denied'
}

/** The record of who asked what and what the server answered: written, never changed. */
export interface AuditLog {
  record(event: AuditEvent): Promise<void>
}

/** The projects that live on the server. */
export interface SharedProjects {
  /** The projects with these ids, by name; an id of no project gives nothing. */
  byIds(ids: readonly string[]): Promise<SharedProject[]>
  /** Every project not archived, by name: for what the server does by itself, never a person. */
  all(): Promise<SharedProject[]>
  /** Archives a project, or brings it back; false: no such project. */
  archive(projectId: string, archived: boolean): Promise<boolean>
}

/** The acquisitions of the shared projects and the register of what they published. */
export interface Acquisitions {
  find(projectId: string, id: string): Promise<Acquisition | null>
  /** Keeps a new acquisition, open. */
  open(acquisition: Acquisition): Promise<void>
  /** Keeps a part received; the same path sent again replaces what was announced for it. */
  addPart(projectId: string, acquisitionId: string, part: EvidencePart): Promise<void>
  parts(projectId: string, acquisitionId: string): Promise<EvidencePart[]>
  /** Every file of the project as the register knows it now. */
  register(projectId: string): Promise<RegisteredEvidence[]>
  /** Says who a file of the project may be shown to; false when the register has no such file. */
  classify(projectId: string, path: string, evidenceClass: string): Promise<boolean>
  /** The content a file had at a revision, and the revision it is at now; null: never had it. */
  revision(
    projectId: string,
    path: string,
    revision: number,
  ): Promise<{ sha256: string; current: number } | null>
  /** All or nothing: the revisions enter the register and the acquisition has its outcome. */
  publish(
    acquisition: Acquisition,
    changes: readonly EvidenceChange[],
    outcome: AcquisitionOutcome,
    at: Date,
  ): Promise<void>
}

/**
 * The contents of the evidence of a project, kept by what they are (their SHA-256) outside the
 * folder the agent reads: a content once received stays, whatever replaces it in the folder.
 */
export interface EvidenceContents {
  /** Keeps a content and says what it is; the same content again changes nothing. */
  keep(projectId: string, content: Uint8Array): Promise<{ sha256: string; size: number }>
  /** Puts a content kept at a path of the folder of the project, in place of what is there. */
  place(projectId: string, path: string, sha256: string): Promise<void>
  /** A content kept; null when it never was. */
  read(projectId: string, sha256: string): Promise<Uint8Array | null>
}

/** The kinds of record the people of a project share. */
export type SharedKind = 'open_point' | 'deliverable' | 'day_closing'

/**
 * The state the people of a shared project write together, record by record, each with its
 * version and its history. A writing says the version its author read: it is refused when the
 * record moved on in the meantime.
 */
export interface SharedRecords {
  list(projectId: string, kind: SharedKind): Promise<Versioned<unknown>[]>
  /**
   * Writes the next version when the record is still at `expected` (0: it must not exist yet),
   * with its line of history; null when it is not, and then nothing was written.
   */
  write(
    projectId: string,
    kind: SharedKind,
    record: { id: string; value: unknown; expected: number },
    by: { author: Author; at: Date; how: WritingKind; over: Author | null },
  ): Promise<Versioned<unknown> | null>
  /**
   * Takes a record away when it is still at `expected`; false when it is not, and then it is
   * left. Its history stays, and ends with who took it away and what it was.
   */
  remove(
    projectId: string,
    kind: SharedKind,
    record: { id: string; expected: number },
    by: { author: Author; at: Date },
  ): Promise<boolean>
  /** Adds a line to the history of a record without changing it: a choice that wrote nothing. */
  note(
    projectId: string,
    kind: SharedKind,
    entry: Versioned<unknown>,
    by: { author: Author; at: Date; how: WritingKind; over: Author | null },
  ): Promise<void>
  history(projectId: string, kind: SharedKind, id: string): Promise<HistoryEntry<unknown>[]>
}

/** What the shared state looks like as a text of the project, written after every change. */
export interface ProjectProjection {
  write(projectId: string, path: string, text: string): Promise<void>
}

/** Where the releases of Octo are published. */
export interface ReleaseFeed {
  /** The latest release; null when none was published yet. */
  latest(): Promise<Release | null>
}

/** Brings down the files of a release. */
export interface ReleaseDownloads {
  /** A small file of text, as the list of checksums. */
  text(asset: ReleaseAsset): Promise<string>
  /** A file kept on this computer, with the SHA-256 of what was written. */
  file(
    asset: ReleaseAsset,
    onProgress?: (progress: UpdateProgress) => void,
  ): Promise<{ path: string; sha256: string }>
}

/** Tells whether a text was signed by who publishes Octo. */
export interface ReleaseVerifier {
  /** False when no key is known: without a key nothing can be told to be the publisher's. */
  readonly canVerify: boolean
  /** True when the signature is of one of the publisher's keys over exactly this text. */
  verify(text: string, signature: string): boolean
}

/** Puts a downloaded Octo in place of the running one and starts it. */
export interface UpdateApplier {
  /**
   * Throws a DomainError `update_not_installable` when this Octo cannot be replaced where it
   * is. When it returns, the running Octo is closing.
   */
  apply(filePath: string): Promise<void>
}

/** A question a person asked of a shared project, as it waits for its run. */
export type AskedQuestion = {
  id: string
  projectId: string
  /** Who asked, with the role that let them: the run reaches what that role may consult. */
  person: Author
  role: Role
  question: string
  conversationId: string | null
  compute: boolean
  askedAt: string
}

/** Where a question asked of the server is: waiting, being answered, or with its outcome. */
export type AskedState = {
  asked: AskedQuestion
  /** `stopping`: who asked wants it stopped, and the worker answering it has not let go yet. */
  status: 'queued' | 'running' | 'stopping' | 'done'
  progress: AgentProgress | null
  record: QuestionRecord | null
}

/** A question with no outcome yet, as who asked it finds it when the page is opened again. */
export type PendingQuestion = {
  id: string
  question: string
  conversationId: string | null
  askedAt: string
  status: Exclude<AskedState['status'], 'done'>
  progress: AgentProgress | null
}

/** The questions people ask of the shared projects: each is of who asked it, and of nobody else. */
export interface AskedQuestions {
  queue(asked: AskedQuestion): Promise<void>
  find(projectId: string, id: string): Promise<AskedState | null>
  /**
   * Says the run started, or what it is doing now. False when the question is not there to be
   * run: it has an outcome, or it is being stopped.
   */
  running(projectId: string, id: string, progress: AgentProgress | null): Promise<boolean>
  /** Writes the outcome of a question that has none: an outcome is never written over. */
  finish(projectId: string, id: string, record: QuestionRecord): Promise<void>
  /**
   * Stops a question: one still in line is closed with `record`, one being answered is marked
   * for its worker to let go. Null when it already has an outcome.
   */
  stop(projectId: string, id: string, record: QuestionRecord): Promise<'closed' | 'stopping' | null>
  /** The questions of one person on a project that have an outcome, oldest first. */
  answered(projectId: string, personId: string): Promise<QuestionRecord[]>
  /** The questions of one person on a project that have no outcome yet, oldest first. */
  pending(projectId: string, personId: string): Promise<AskedState[]>
  /** The questions a run left without an outcome: what a worker that stopped was answering. */
  interrupted(): Promise<AskedQuestion[]>
}

/** The register of what the runs of the model used, person by person. */
export interface UsageRegister {
  /**
   * Sets aside the reservation of a run for a person, when what they spent and reserved in the
   * month of `at` leaves room for it: false when it does not, and then nothing is set aside.
   */
  reserve(
    run: { id: string; personId: string; projectId: string; purpose: UsagePurpose; at: Date },
    budget: UsageBudget,
  ): Promise<boolean>
  /** Replaces the reservation of a run with what the run used. */
  settle(runId: string, used: Omit<UsageEntry, 'personId' | 'projectId' | 'purpose'>): Promise<void>
  /** Gives back the reservation of a run that used nothing. */
  release(runId: string): Promise<void>
  /** What a person spent and has reserved in the month of a moment, in dollars. */
  spent(personId: string, at: Date): Promise<number>
}

/** Something a person asked of Claude beside a page of a shared project, waiting in line. */
export type ModelRequest = {
  id: string
  projectId: string
  /** Who asked, whole: the run reads the project as they would. */
  person: Identity
  role: Role
  /** What is asked, and with what: read by who runs it. */
  kind: string
  input: unknown
  askedAt: string
}

/** Where a request is: its result when it went well, the code of why not when it did not. */
export type ModelRequestState = {
  request: ModelRequest
  status: 'queued' | 'running' | 'done'
  result: unknown | null
  error: DomainErrorCode | null
}

/** The requests to Claude that are not questions: each is of who made it, and of nobody else. */
export interface ModelRequests {
  queue(request: ModelRequest): Promise<void>
  find(projectId: string, id: string): Promise<ModelRequestState | null>
  /** Takes a request in line to run it; false when it is no longer in line, and then it is left. */
  running(projectId: string, id: string): Promise<boolean>
  finish(
    projectId: string,
    id: string,
    outcome: { result: unknown } | { error: DomainErrorCode },
  ): Promise<void>
  /** Those a worker that stopped left running. */
  interrupted(): Promise<ModelRequest[]>
  /** The request of a kind for a project that waits or runs, the oldest; null when none does. */
  pending(projectId: string, kind: string): Promise<ModelRequest | null>
  /**
   * Whether a request of a kind for a project is running, or in line since a moment. One in line
   * from before it was never taken by a worker: it holds nobody back for ever.
   */
  waiting(projectId: string, kind: string, since: Date): Promise<boolean>
  /**
   * Closes with a failure those still in line that were asked before a moment: no worker ever
   * took them. Gives back those it closed, and only those: one taken meanwhile is left to its run.
   */
  forget(before: Date, error: DomainErrorCode): Promise<ModelRequest[]>
}

/** The line the runs of the model wait in: few at a time, in the order they were asked. */
export interface RunQueue {
  /** `kind`: what is run; absent, a question of «Chiedi». */
  send(run: { projectId: string; questionId: string; kind?: RunKind }): Promise<void>
}

/** What a worker runs for a person: a question, the writing of a deliverable, an advice. */
/** The transcript of a meeting as read now: its text, and the address of its page. */
export type MeetingTranscript = { text: string; url: string }

export type RunKind = 'ask' | 'deliverable' | 'advice' | 'reading'

/**
 * The folder a run reads instead of the project: the same files at the same paths, without those
 * kept out of the run. What is not there cannot be read, quoted or sent.
 */
export interface RunViews {
  open(projectFolder: string, runId: string, excluded: (path: string) => boolean): Promise<RunView>
}

export type RunView = {
  folder: string
  close(): Promise<void>
}

/**
 * The credentials of the sources, each of the person who gave it for a project. Kept encrypted;
 * never given back to a client and never written in a log.
 */
export interface SourceCredentials {
  /** `account`: the name the person enters the system with, when it is not their own address. */
  set(
    projectId: string,
    source: string,
    person: Identity,
    secret: string,
    account: string | null,
  ): Promise<void>
  get(projectId: string, source: string, personId: string): Promise<string | null>
  account(projectId: string, source: string, personId: string): Promise<string | null>
  remove(projectId: string, source: string, personId: string): Promise<void>
  /** Who gave a credential for the source of the project, the first who did first. */
  holders(projectId: string, source: string): Promise<Identity[]>
}

/** Something a person picks from a list: an id is never typed by hand. */
export type SourceChoice = { id: string; name: string }

/**
 * Brainy as who sets a project up uses it, as one person: what there is to choose from, and the
 * three things Octo writes there. Nothing is ever edited, trashed or deleted.
 */
export interface MeetingWorkspace {
  workspaces(): Promise<SourceChoice[]>
  spaces(workspaceId: string): Promise<SourceChoice[]>
  /** The collections right under a page: a space, or a private page. */
  collections(parentId: string): Promise<SourceChoice[]>
  /** The collections of the private pages of a workspace: where a recorder publishes. */
  archives(workspaceId: string): Promise<SourceChoice[]>
  /** The options of the property «Project» of a collection. */
  projects(collectionId: string): Promise<string[]>
  /** A space only the people of a group see; refused when the group does not exist. */
  createSpace(space: { workspaceId: string; title: string; group: string }): Promise<SourceChoice>
  /** A collection with the properties of another one, and no rows. */
  createCollection(made: { parentId: string; title: string; like: string }): Promise<SourceChoice>
  /** Moves a meeting into a collection, with what it holds. */
  move(meetingId: string, collectionId: string): Promise<void>
}

/** A document of a collection of Galley, as its list tells it. */
export type SourceDocument = {
  id: string
  /** Where it is in the collection: it changes when the document is moved or renamed. */
  path: string
  /** `pdf`, `docx`, `pptx`… */
  kind: string
  size: number
  /** Only an `indexed` document has a text. */
  status: string
  /** When its content arrived. */
  contentAt: string | null
  sha256: string
  version: number
  warnings: string[]
}

/** Galley as the documents of a project are read from it, as one person. */
export interface DocumentSource {
  collections(): Promise<SourceChoice[]>
  documents(collectionId: string): Promise<SourceDocument[]>
  /**
   * Whether anything changed after a cursor, and the cursor to go on from. `reset`: what changed
   * is no longer known, and the documents are to be listed whole.
   */
  changes(
    collectionId: string,
    after: string | null,
  ): Promise<{ changed: number; cursor: string | null; reset: boolean }>
  /** The text of a document, divided where its pages start; `page` null where it has none. */
  parts(documentId: string): Promise<Array<{ page: number | null; text: string }>>
  /** The passages that answer a question, asked of one collection, the best first. */
  search(collectionId: string, question: string): Promise<DocumentPassage[]>
}

/** A passage of a document found for a question: its text, where it is, what opens it. */
export type DocumentPassage = {
  documentId: string
  /** The collection the service says it is of: who asks checks it is the one asked. */
  collectionId: string
  title: string
  path: string
  pageFrom: number | null
  pageTo: number | null
  text: string
  url: string
}

/**
 * The links of the people to the services they sign in to (Brainy, Galley): one per person and
 * service, whatever the project. What a link keeps is a text only its adapter understands,
 * sealed wherever it is written.
 */
export interface ServiceLinks {
  load(service: string, personId: string): Promise<string | null>
  save(
    service: string,
    person: Identity,
    kept: {
      state: string
      /** True once the person signed in. */
      linked: boolean
      /** What comes back with a sign-in under way; null when there is none. */
      pending: string | null
    },
  ): Promise<void>
  remove(service: string, personId: string): Promise<void>
  /** Who signed in to the service, the first who did first. */
  holders(service: string): Promise<Identity[]>
  /** Whose sign-in a state that came back is; null when it is nobody's. */
  signingIn(service: string, state: string): Promise<Identity | null>
}

/** How the last reading of each feed of a project went on the server. */
export interface ReadingLog {
  record(projectId: string, reading: ServerReading): Promise<void>
  last(projectId: string): Promise<ServerReading[]>
}

/**
 * The state of one ticket of the internal Jira, read and changed with the credential of who
 * confirms. The client it uses may reach that ticket only. Failures are `feed_*` DomainErrors.
 */
export interface TicketStates {
  read(
    config: JiraFeedConfig,
    secret: string,
    key: string,
  ): Promise<{ state: string; steps: Array<{ id: string; to: string }> }>
  move(config: JiraFeedConfig, secret: string, key: string, stepId: string): Promise<void>
}

/** The changes of state the people of a project confirmed, each with what the tracker said. */
export interface TicketChangeLog {
  record(projectId: string, change: TicketChange): Promise<void>
  of(projectId: string): Promise<TicketChange[]>
}

/** The delegations the owners of the shared projects gave. */
export interface Delegations {
  give(projectId: string, delegation: Delegation): Promise<void>
  takeBack(projectId: string, delegate: string): Promise<void>
  /** Those that hold: given by somebody who still owns the project. */
  of(projectId: string): Promise<Delegation[]>
}

/** What the remote reader of the company system publishes about the shared projects. */
export interface CompanyRecords {
  /** Who manages each project code of the project, in place of who did: all or nothing. */
  setOwners(projectId: string, owners: readonly string[]): Promise<void>
  /** The economics of the codes of a project for a period, in place of what was there: all or nothing. */
  setEconomics(
    projectId: string,
    period: string,
    codes: readonly CodeEconomics[],
    at: Date,
  ): Promise<void>
  economics(
    projectId: string,
  ): Promise<{ codes: CodeEconomics[]; published: { period: string; at: string } | null }>
  setUnit(projectId: string, unit: string | null): Promise<void>
  /**
   * The rows of the timesheets of a month of a project, with what each cost, in place of what
   * was there: all or nothing. `whole`: the month is over, and nothing of it is missing. They
   * are kept here and nowhere else: never in the folder the model reads.
   */
  setTimesheets(
    projectId: string,
    month: string,
    rows: readonly unknown[],
    whole: boolean,
    at: Date,
  ): Promise<void>
  /** Every row kept of a project, and the months held whole; null: none was ever published. */
  timesheets(projectId: string): Promise<{ rows: unknown[]; wholeMonths: string[] } | null>
  /** The orders of the codes of a project with their books, in place of those there. */
  setOrders(projectId: string, orders: readonly ProjectOrder[], at: Date): Promise<void>
  orders(projectId: string): Promise<ProjectOrder[] | null>
  /**
   * Makes a shared project with its first owner, all or nothing; false when one of its codes
   * is already of another project, and then nothing is made.
   */
  create(project: SharedProject, owner: string): Promise<boolean>
  /** Puts these codes in place of those of a project; false, and nothing changed, for a code of another. */
  setCodes(projectId: string, codes: readonly string[]): Promise<boolean>
  /** When the remote reader last published each thing of a project; null: never. */
  publications(projectId: string): Promise<CompanyPublications>
}

/** When the remote reader last published the timesheets, the orders and the economics of a project. */
export type CompanyPublications = {
  timesheets: string | null
  orders: string | null
  economics: string | null
}

/** A project of this computer that is also shared: where on the server, and what the PM let go. */
export type SharedLink = {
  /** The id of the shared project on the server. */
  sharedId: string
  /** The mails of no dedicated channel the PM chose to share, as paths of the project. */
  sharedMail: string[]
}

/** Which projects of this computer are shared, kept with the app. */
export interface SharedLinks {
  get(projectId: string): Promise<SharedLink | null>
  set(projectId: string, link: SharedLink): Promise<void>
}

/** The server as the desktop app reaches it for a person: to share a project and publish to it. */
export interface SharingServer {
  /** Makes a shared project of the person; gives its id. `project_code_taken` for a code in use. */
  create(name: string, codes: readonly string[]): Promise<string>
  /** What the register of a shared project holds now, by path. */
  register(sharedId: string): Promise<Array<{ path: string; sha256: string }>>
  /** Publishes files whole or not at all; the same files sent again change nothing. */
  publish(
    sharedId: string,
    files: ReadonlyArray<{ path: string; content: Uint8Array }>,
  ): Promise<{ added: number; changed: number; unchanged: number }>
}

/** What the sources said of the tickets of the shared projects, event by event. */
export interface TicketEvents {
  /** Keeps the events not yet known; one already there, by origin and id, is not kept twice. */
  add(projectId: string, events: readonly TicketEvent[]): Promise<number>
  of(projectId: string): Promise<TicketEvent[]>
  /** The origins the project believes most, field by field; null: the default. */
  precedence(projectId: string): Promise<FieldPrecedence | null>
  setPrecedence(projectId: string, precedence: FieldPrecedence): Promise<void>
  /** The addresses the project takes the notifications of its tracker from; none: from nobody. */
  notifiers(projectId: string): Promise<string[]>
  setNotifiers(projectId: string, notifiers: readonly string[]): Promise<void>
}
