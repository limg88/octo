import type {
  AgentProgress,
  PendingQuestion,
  SessionView,
  SharedDeliverable,
  SharedProjectView,
  SourcePassage,
  TodayView,
} from '@octo/application'
import {
  cleanPreferences,
  DEFAULT_PREFERENCES,
  type Deliverable,
  type DeliverableKind,
  DOMAIN_ERROR_CODES,
  type DomainErrorCode,
  type HistoryEntry,
  type OpenPoint,
  type Preferences,
  type Project,
  type QuestionRecord,
  type Versioned,
} from '@octo/domain'
import {
  type AskStanding,
  type ErrorCode,
  type OctoApi,
  type PointConflict,
  type ReadingWait,
  type Result,
  SERVER_UNREACHABLE,
  UNEXPECTED_ERROR,
} from './api.ts'
import type { WebSignIn } from './web-sign-in.ts'

/**
 * The operations the server answers for a shared project. Everything else of `OctoApi` is of the
 * desktop app, on the folders of the computer: asked of the server, it is `not_served`.
 */
export type ServerApi = Pick<
  OctoApi,
  | 'session'
  | 'signIn'
  | 'signOut'
  | 'onSessionEnded'
  | 'signInFailure'
  | 'serves'
  | 'cancelSignIn'
  | 'listProjects'
  | 'archivedProjects'
  | 'todayOverview'
  | 'agentStatus'
  | 'projectTiers'
  | 'saveProjectTiers'
  | 'removeProject'
  | 'restoreProject'
  | 'todayView'
  | 'nextReading'
  | 'addOpenPoint'
  | 'updateOpenPoint'
  | 'resolveOpenPoint'
  | 'confirmOpenPoint'
  | 'closeToday'
  | 'openPointHistory'
  | 'listQuestions'
  | 'ask'
  | 'cancelAsk'
  | 'pendingQuestions'
  | 'followQuestion'
  | 'onAskState'
  | 'onProgress'
  | 'readEvidence'
  | 'openEvidence'
  | 'sourceAt'
  | 'deliverableCatalog'
  | 'listDeliverables'
  | 'startDeliverable'
  | 'reviseDeliverable'
  | 'approveDeliverable'
  | 'deliverableWord'
  | 'retryDeliverable'
  | 'removeDeliverable'
  | 'deliverableInstructions'
  | 'preferences'
  | 'savePreferences'
  | 'projectIndicators'
  | 'projectSheets'
  | 'decideToday'
  | 'muteTodayKind'
  | 'setMailTurn'
  | 'saveOwnAddresses'
  | 'setTodayNotify'
  | 'markTodaySeen'
  | 'dashboardView'
  | 'commentDashboard'
  | 'tickets'
  | 'previewTicketExport'
  | 'takeTicketExport'
  | 'evidenceClasses'
  | 'engineSettings'
  | 'saveEngineSettings'
  | 'projectRules'
  | 'saveProjectRules'
  | 'classifyEvidence'
  | 'placeMeeting'
  | 'forecastView'
  | 'forecastSettings'
  | 'saveForecastSettings'
  | 'readForecastOrders'
  | 'forecastCandidates'
  | 'hoursView'
  | 'hoursSettings'
  | 'saveHoursSettings'
  | 'hoursCandidates'
  | 'projectCompany'
  | 'mailRules'
  | 'saveMailRules'
  | 'uploadMail'
  | 'uploadDocument'
  | 'uploadMeeting'
  | 'saveProjectCodes'
  | 'risks'
  | 'addRisk'
  | 'updateRisk'
  | 'acceptRisk'
  | 'dismissRisk'
  | 'proposeRisks'
  | 'evaluateToday'
  | 'draftReminder'
  | 'dashboardSettings'
  | 'saveDashboardSettings'
  | 'openTrackerItem'
  | 'dashboardCandidates'
  | 'refreshTrackerSnapshot'
  | 'serverFeeds'
  | 'keepFeedCredential'
  | 'forgetFeedCredential'
  | 'feed'
  | 'saveFeed'
  | 'feedChoices'
  | 'syncFeed'
  | 'feedingStatus'
  | 'fill'
  | 'readTrackerSnapshot'
  | 'trackerReading'
  | 'readTrackerHours'
  | 'onReadingState'
  | 'team'
  | 'saveTeam'
  | 'glossary'
  | 'saveGlossary'
  | 'proposeGlossary'
  | 'linkedSources'
  | 'linkService'
  | 'unlinkService'
  | 'linkedChoices'
  | 'saveBrainySource'
  | 'saveGalleySource'
  | 'createClientSpace'
  | 'sortMeetings'
  | 'readLinkedSources'
  | 'delegations'
  | 'delegate'
  | 'takeBackDelegation'
  | 'nameUnit'
  | 'projectUnits'
  | 'createSharedProject'
  | 'importArchive'
>

/** The page of the day as the server sends it: with the version each open point is at. */
type ServedToday = TodayView & { pointVersions?: Record<string, number> }

/** The name a Word file is saved with when the server gives none. */
const WORD_FILE_NAME = 'deliverable.docx'

/** A deliverable as the server sends it: with the version it is at. */
type SharedVersion = Versioned<SharedDeliverable>
/** How often a writing in line is looked at again. */
const WRITING_POLL_MS = 700
/** How long before the line of a question that dropped is taken up again, and how many times. */
const REATTACH_MS = 2_000
const REATTACH_TIMES = 5
/** The answers of a server that is starting, or of what stands before it while it does. */
const SERVER_ERROR = 500
const WEB_ADDRESS = /^https?:\/\//i

export type HttpApiDeps = {
  /** Where the server is; empty: where the page itself comes from. */
  origin: string
  signIn: WebSignIn
  fetch: typeof fetch
  /** How often a writing in line is looked at again; for the tests. */
  pollMs?: number
  /** Opens an address of a tracker for the person: in a new page of the browser. */
  open?: (address: string) => void
  /** Hands a file to the person to be saved; absent: nothing can be saved from here. */
  save?: (name: string, file: Blob) => void
  /** What the browser keeps for this site between openings: the preferences of the app. */
  kept?: Pick<Storage, 'getItem' | 'setItem'>
}

/** Under which name the browser keeps the preferences of the app. */
const PREFERENCES_KEY = 'octo.preferences'

const UNAUTHORIZED = 401
const NOBODY: SessionView = { identity: null, configured: true }
const isDomainCode = (code: unknown): code is DomainErrorCode =>
  DOMAIN_ERROR_CODES.includes(code as DomainErrorCode)

/** A shared project as the interface lists a project; its folder is the server's, not shown. */
const ARCHIVE_TYPE = 'application/zip'
/** A mail as a mail program saves it. */
const MAIL_TYPE = 'message/rfc822'
/** A document as it is: the server reads its text. */
const BYTES_TYPE = 'application/octet-stream'

/** A file goes as a mail when it was made one, as a zip otherwise: whatever the browser guessed. */
const fileTypeOf = (file: Blob): string =>
  file.type === MAIL_TYPE || file.type === BYTES_TYPE ? file.type : ARCHIVE_TYPE

const listed = (project: Pick<SharedProjectView, 'id' | 'name' | 'role'>): Project => ({
  id: project.id,
  name: project.name,
  folder: '',
  addedAt: '',
  shared: true,
  role: project.role,
})

/**
 * `OctoApi` over HTTP, for the web app and for the shared projects of the desktop app. What the
 * server does not answer yet says so; what the app would be told while it runs is never told.
 */
export function createHttpApi(deps: HttpApiDeps): OctoApi {
  /** The version of each open point as the page last read it, by project: a change says it. */
  const versions = new Map<string, Record<string, number>>()
  /** Who is told that the sign-in ended while the person was working. */
  const watchingSession = new Set<() => void>()
  // Signed out in another tab: the pages of this one close as when the server refuses the token.
  deps.signIn.onEnded(() => {
    for (const told of watchingSession) told()
  })

  /** What the server answers, or the reason nothing was asked or nothing came back. */
  async function send(
    method: string,
    path: string,
    body?: object,
  ): Promise<Response | { ok: false; code: ErrorCode }> {
    // A file is sent as it is, a mail or a zip; anything else as JSON.
    const archive = body instanceof Blob
    const token = deps.signIn.token()
    if (token === null) return { ok: false, code: 'not_signed_in' }
    try {
      const response = await deps.fetch(`${deps.origin}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body === undefined
            ? {}
            : { 'content-type': archive ? fileTypeOf(body) : 'application/json' }),
        },
        ...(body === undefined ? {} : { body: archive ? body : JSON.stringify(body) }),
      })
      // A token the server no longer takes is a sign-in that ended: said once, to who listens.
      if (response.status === UNAUTHORIZED) {
        deps.signIn.signOut()
        for (const told of watchingSession) told()
        return { ok: false, code: 'not_signed_in' }
      }
      return response
    } catch {
      return { ok: false, code: SERVER_UNREACHABLE }
    }
  }

  async function call<T>(method: string, path: string, body?: object): Promise<Result<T>> {
    const response = await send(method, path, body)
    if (!(response instanceof Response)) return response
    const answer = (await response.json().catch(() => null)) as {
      error?: unknown
      conflict?: PointConflict
    } | null
    if (response.ok) return { ok: true, value: answer as T }
    const code: ErrorCode = isDomainCode(answer?.error) ? answer.error : UNEXPECTED_ERROR
    return { ok: false, code, ...(answer?.conflict ? { conflict: answer.conflict } : {}) }
  }
  const get = <T>(path: string): Promise<Result<T>> => call<T>('GET', path)
  const of = (projectId: string): string => `/api/projects/${encodeURIComponent(projectId)}`

  /** The page of the day of an answer, with the versions of its points kept for the next change. */
  async function page(projectId: string, asked: Promise<Result<ServedToday>>) {
    const result = await asked
    if (!result.ok) return result
    const { pointVersions = {}, ...view } = result.value
    versions.set(projectId, pointVersions)
    return { ok: true as const, value: view as TodayView }
  }
  const pointAt = (projectId: string, pointId: string): string =>
    `${of(projectId)}/open-points/${encodeURIComponent(pointId)}`

  /** A file the server gives to be saved: its bytes, and its name as the server says it. */
  async function download(
    path: string,
    nameless: string,
  ): Promise<Result<{ name: string; file: Blob }>> {
    const response = await send('GET', path)
    if (!(response instanceof Response)) return response
    if (!response.ok) {
      const answer = (await response.json().catch(() => null)) as { error?: unknown } | null
      return { ok: false, code: isDomainCode(answer?.error) ? answer.error : UNEXPECTED_ERROR }
    }
    const named = /filename\*=UTF-8''([^;]+)/.exec(
      response.headers.get('content-disposition') ?? '',
    )
    const name = named?.[1] ? decodeURIComponent(named[1]) : nameless
    return { ok: true, value: { name, file: await response.blob() } }
  }

  const listening = new Set<(projectId: string, progress: AgentProgress) => void>()
  const SOURCES = (projectId: string, path: string, revision?: number): string =>
    `${of(projectId)}/sources?path=${encodeURIComponent(path)}${revision === undefined ? '' : `&revision=${revision}`}`

  const standing = new Set<(projectId: string, state: AskStanding) => void>()
  /** The question followed in each project: what «Ferma» stops. */
  const following = new Map<string, string>()
  const QUESTION = (projectId: string, id: string): string =>
    `${of(projectId)}/questions/${encodeURIComponent(id)}`
  /** The line dropped before the outcome was told: the question may still be answered. */
  const DROPPED = Symbol('dropped')

  /** Listens to a question until its outcome is told, or the line drops. */
  async function told(
    projectId: string,
    id: string,
  ): Promise<Result<QuestionRecord> | typeof DROPPED> {
    const response = await send('GET', `${QUESTION(projectId, id)}/events`)
    if (!(response instanceof Response)) {
      return response.code === SERVER_UNREACHABLE ? DROPPED : response
    }
    if (response.status >= SERVER_ERROR) return DROPPED
    if (!response.ok || response.body === null) return { ok: false, code: UNEXPECTED_ERROR }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let pending = ''
    for (;;) {
      const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }))
      if (done) return DROPPED
      pending += value
      const events = pending.split('\n\n')
      pending = events.pop() ?? ''
      for (const event of events) {
        const name = /^event: (.+)$/m.exec(event)?.[1]
        const data = JSON.parse(/^data: (.+)$/m.exec(event)?.[1] ?? 'null')
        if (name === 'progress') for (const listener of listening) listener(projectId, data)
        if (name === 'state') for (const listener of standing) listener(projectId, data)
        if (name === 'done') return { ok: true, value: data as QuestionRecord }
        if (name === 'failed') {
          return { ok: false, code: isDomainCode(data?.error) ? data.error : UNEXPECTED_ERROR }
        }
      }
    }
  }

  /**
   * Follows a question in line until its outcome: where it is and the steps of its run are told
   * to who listens, the outcome is the answer. The question is on the server: a line that drops
   * (the network, a server that restarts) is taken up again a few times before it is a failure.
   */
  async function outcomeOf(projectId: string, id: string): Promise<Result<QuestionRecord>> {
    following.set(projectId, id)
    try {
      for (let dropped = 0; ; dropped += 1) {
        const outcome = await told(projectId, id)
        if (outcome !== DROPPED) return outcome
        if (dropped === REATTACH_TIMES) return { ok: false, code: UNEXPECTED_ERROR }
        await new Promise((resolve) => setTimeout(resolve, deps.pollMs ?? REATTACH_MS))
      }
    } finally {
      if (following.get(projectId) === id) following.delete(projectId)
    }
  }

  /** The version of each deliverable as the page last read it: an approval or a change says it. */
  const deliverableVersions = new Map<string, number>()
  const DELIVERABLES = (projectId: string, id = ''): string =>
    `${of(projectId)}/deliverables${id === '' ? '' : `/${encodeURIComponent(id)}`}`
  const read = (projectId: string, shared: SharedVersion): Deliverable => {
    deliverableVersions.set(`${projectId}/${shared.id}`, shared.version)
    return shared.value.deliverable
  }
  const readOne = (projectId: string, result: Result<SharedVersion>): Result<Deliverable> =>
    result.ok ? { ok: true, value: read(projectId, result.value) } : result
  const versionOf = (projectId: string, id: string): number =>
    deliverableVersions.get(`${projectId}/${id}`) ?? 0

  /** Follows a writing in line until it ends: the draft to review, or why there is none. */
  async function writtenOf(
    projectId: string,
    queued: Result<SharedVersion>,
  ): Promise<Result<Deliverable>> {
    let last = queued
    while (last.ok && last.value.value.deliverable.status === 'writing') {
      await new Promise((resolve) => setTimeout(resolve, deps.pollMs ?? WRITING_POLL_MS))
      last = await get<SharedVersion>(DELIVERABLES(projectId, last.value.id))
    }
    return readOne(projectId, last)
  }

  /** Follows what Claude was asked beside a page until its outcome: what it gave, or why not. */
  async function advised<T>(projectId: string, sent: Promise<Result<unknown>>): Promise<Result<T>> {
    const queued = (await sent) as Result<{ id: string }>
    if (!queued.ok) return queued
    type State = { status: string; result: T | null; error: ErrorCode | null }
    for (;;) {
      const state = await get<State>(`${of(projectId)}/advice/${queued.value.id}`)
      if (!state.ok) return state
      if (state.value.status === 'done') {
        return state.value.error === null
          ? { ok: true, value: state.value.result as T }
          : { ok: false, code: state.value.error }
      }
      await new Promise((resolve) => setTimeout(resolve, deps.pollMs ?? WRITING_POLL_MS))
    }
  }

  const watchingReadings = new Set<(projectId: string, state: ReadingWait | null) => void>()
  /**
   * Follows a reading the server put in line until its outcome: what it read, or why not. Where
   * it is (in line for a worker, being made) is told to who listens, and that it is over.
   */
  async function readNow<T>(
    projectId: string,
    path: string,
    body?: object,
    /** A reading the page asks by itself is waited for without a word: nobody pressed anything. */
    unasked = false,
  ): Promise<Result<T>> {
    const asked = await call<{ reading: string }>('POST', `${of(projectId)}/${path}`, body)
    if (!asked.ok) return asked
    type State = { status: string; by: string; result: T | null; error: ErrorCode | null }
    const tell = (state: ReadingWait | null) => {
      if (unasked) return
      for (const listener of watchingReadings) listener(projectId, state)
    }
    try {
      for (;;) {
        const state = await get<State>(`${of(projectId)}/readings/${asked.value.reading}`)
        if (!state.ok) return state
        const { status, result, error, by } = state.value
        if (status === 'done') {
          return error === null ? { ok: true, value: result as T } : { ok: false, code: error }
        }
        tell({ status: status === 'running' ? 'running' : 'queued', by })
        await new Promise((resolve) => setTimeout(resolve, deps.pollMs ?? WRITING_POLL_MS))
      }
    } finally {
      tell(null)
    }
  }

  /** What this browser keeps of the preferences; one that keeps nothing follows the system. */
  function keptHere(): Preferences {
    try {
      const kept = deps.kept?.getItem(PREFERENCES_KEY) ?? null
      return cleanPreferences(kept === null ? null : JSON.parse(kept))
    } catch {
      return DEFAULT_PREFERENCES
    }
  }
  function keepHere(preferences: Preferences): void {
    try {
      deps.kept?.setItem(PREFERENCES_KEY, JSON.stringify(preferences))
    } catch {
      // The choice still holds for the page that is open.
    }
  }

  async function projectsWhere(
    wanted: (project: SharedProjectView) => boolean,
  ): Promise<Result<Project[]>> {
    const projects = await get<SharedProjectView[]>('/api/projects')
    return projects.ok ? { ok: true, value: projects.value.filter(wanted).map(listed) } : projects
  }

  const served: ServerApi = {
    serves: (_projectId, operation) => operation in served,
    async session() {
      if (deps.signIn.token() === null) return { ok: true, value: NOBODY }
      const session = await get<SessionView>('/api/session')
      // A sign-in that ended is nobody signed in, not a failure to explain.
      return session.ok || deps.signIn.token() !== null ? session : { ok: true, value: NOBODY }
    },
    onSessionEnded(listener) {
      watchingSession.add(listener)
      return () => watchingSession.delete(listener)
    },
    async signIn() {
      try {
        await deps.signIn.start()
      } catch {
        // The sign-in of the organization could not be reached: the page stays, and says so.
        return { ok: false, code: 'sign_in_failed' }
      }
      // The page is leaving for the sign-in: nothing is answered here.
      return new Promise(() => undefined)
    },
    async signOut() {
      deps.signIn.signOut()
      return { ok: true, value: NOBODY }
    },
    cancelSignIn: async () => ({ ok: true, value: null }),
    async signInFailure() {
      const failure = deps.signIn.failure?.() ?? null
      if (failure === null) return null
      const code = failure.kind === 'cancelled' ? 'sign_in_cancelled' : 'sign_in_turned_down'
      return { code, reason: failure.reason }
    },
    // What its owner archived is off the list, and given apart to bring it back.
    listProjects: () => projectsWhere((project) => project.archived !== true),
    archivedProjects: () => projectsWhere((project) => project.archived === true),
    todayOverview: () => get('/api/today/overview'),
    agentStatus: () => get('/api/agent'),
    projectTiers: (projectId) => get(`${of(projectId)}/model`),
    saveProjectTiers: (projectId, tiers) => call('PUT', `${of(projectId)}/model`, tiers),
    async removeProject(projectId) {
      const archived = await call('POST', `${of(projectId)}/archive`)
      return archived.ok ? { ok: true, value: null } : archived
    },
    async restoreProject(projectId) {
      const restored = await call<SharedProjectView>('POST', `${of(projectId)}/restore`)
      return restored.ok ? { ok: true, value: listed(restored.value) } : restored
    },
    todayView: (projectId) => page(projectId, get(`${of(projectId)}/today`)),
    decideToday: (projectId, key, state, until) =>
      page(projectId, call('POST', `${of(projectId)}/today/decisions`, { key, state, until })),
    muteTodayKind: (projectId, kind, muted) =>
      page(projectId, call('PUT', `${of(projectId)}/today/muted`, { kind, muted })),
    setMailTurn: (projectId, key, turn) =>
      page(projectId, call('PUT', `${of(projectId)}/today/mail-turns`, { key, turn })),
    saveOwnAddresses: (projectId, addresses) =>
      page(projectId, call('PUT', `${of(projectId)}/today/addresses`, { addresses })),
    setTodayNotify: (projectId, notify) =>
      page(projectId, call('PUT', `${of(projectId)}/today/notify`, { notify })),
    markTodaySeen: (projectId) => call('POST', `${of(projectId)}/today/seen`),
    addOpenPoint: (projectId, point) =>
      page(projectId, call('POST', `${of(projectId)}/open-points`, point)),
    updateOpenPoint: (projectId, pointId, change) =>
      page(
        projectId,
        call('PATCH', pointAt(projectId, pointId), {
          change,
          // A point the page never read is a point at no version: the server will say so.
          expected: versions.get(projectId)?.[pointId] ?? 0,
        }),
      ),
    confirmOpenPoint: (projectId, pointId, resolved) =>
      page(
        projectId,
        call('POST', `${pointAt(projectId, pointId)}/confirmation`, {
          resolved,
          expected: versions.get(projectId)?.[pointId] ?? 0,
        }),
      ),
    resolveOpenPoint: (projectId, conflict, change, keep) =>
      page(
        projectId,
        keep === 'mine'
          ? call('PATCH', pointAt(projectId, conflict.id), {
              change,
              expected: conflict.theirs.version,
              resolving: true,
            })
          : call('POST', `${pointAt(projectId, conflict.id)}/kept`, {
              version: conflict.theirs.version,
            }),
      ),
    openPointHistory: (projectId, pointId) =>
      get<HistoryEntry<OpenPoint>[]>(`${pointAt(projectId, pointId)}/history`),
    listQuestions: (projectId) => get<QuestionRecord[]>(`${of(projectId)}/questions`),
    async ask(projectId, question, conversationId, compute) {
      const queued = await call<{ id: string }>('POST', `${of(projectId)}/questions`, {
        question,
        conversationId,
        compute: compute ?? false,
      })
      return queued.ok ? outcomeOf(projectId, queued.value.id) : queued
    },
    pendingQuestions: (projectId) => get<PendingQuestion[]>(`${of(projectId)}/questions/pending`),
    followQuestion: outcomeOf,
    async cancelAsk(projectId) {
      const id = following.get(projectId)
      // Nothing is being followed: there is nothing to stop.
      if (id === undefined) return { ok: true, value: null }
      const stopped = await call('POST', `${QUESTION(projectId, id)}/stop`)
      return stopped.ok ? { ok: true, value: null } : stopped
    },
    onAskState(listener) {
      standing.add(listener)
      return () => standing.delete(listener)
    },
    onProgress(listener) {
      listening.add(listener)
      return () => listening.delete(listener)
    },
    // In a browser a source is not opened with a program of the computer: its file is saved.
    async openEvidence(projectId, path) {
      if (!deps.save) return { ok: false, code: 'not_served' }
      const address = `${of(projectId)}/sources/original?path=${encodeURIComponent(path)}`
      const found = await download(address, path.slice(path.lastIndexOf('/') + 1))
      if (!found.ok) return found
      deps.save(found.value.name, found.value.file)
      return { ok: true, value: null }
    },
    async readEvidence(projectId, path) {
      const source = await get<SourcePassage>(SOURCES(projectId, path))
      return source.ok ? { ok: true, value: source.value.text } : source
    },
    sourceAt: (projectId, path, revision) => get<SourcePassage>(SOURCES(projectId, path, revision)),
    deliverableCatalog: () => get<DeliverableKind[]>('/api/deliverable-kinds'),
    async listDeliverables(projectId) {
      const listed = await get<SharedVersion[]>(DELIVERABLES(projectId))
      if (!listed.ok) return listed
      const newest = [...listed.value].sort((one, other) =>
        other.value.deliverable.createdAt.localeCompare(one.value.deliverable.createdAt),
      )
      return { ok: true, value: newest.map((shared) => read(projectId, shared)) }
    },
    async startDeliverable(projectId, kindId, inputs) {
      return writtenOf(projectId, await call('POST', DELIVERABLES(projectId), { kindId, inputs }))
    },
    async reviseDeliverable(projectId, deliverableId, request) {
      const expected = versionOf(projectId, deliverableId)
      const path = `${DELIVERABLES(projectId, deliverableId)}/revisions`
      return writtenOf(projectId, await call('POST', path, { request, expected }))
    },
    deliverableWord: (projectId, deliverableId) =>
      download(`${DELIVERABLES(projectId, deliverableId)}/word`, WORD_FILE_NAME),
    async retryDeliverable(projectId, deliverableId) {
      const expected = versionOf(projectId, deliverableId)
      const path = `${DELIVERABLES(projectId, deliverableId)}/retry`
      return writtenOf(projectId, await call('POST', path, { expected }))
    },
    async removeDeliverable(projectId, deliverableId) {
      const expected = versionOf(projectId, deliverableId)
      const left = await call('DELETE', DELIVERABLES(projectId, deliverableId), { expected })
      return left.ok ? { ok: true, value: null } : left
    },
    async approveDeliverable(projectId, deliverableId) {
      const expected = versionOf(projectId, deliverableId)
      const path = `${DELIVERABLES(projectId, deliverableId)}/approval`
      return readOne(projectId, await call<SharedVersion>('POST', path, { expected }))
    },
    dashboardView(projectId, range, sprint) {
      const query = new URLSearchParams({ ...range, ...(sprint ? { sprint } : {}) })
      return get(`${of(projectId)}/dashboard?${query}`)
    },
    // The server reads the tracker at its hours; a page that finds its reading old asks again,
    // and who has a credential of their own for it may read it now.
    refreshTrackerSnapshot: (projectId) => readNow(projectId, 'dashboard/refresh', undefined, true),
    readTrackerSnapshot: (projectId) => readNow(projectId, 'dashboard/readings'),
    async trackerReading(projectId) {
      const told = await get<{ reading: { by: string } | null }>(
        `${of(projectId)}/dashboard/readings`,
      )
      return told.ok ? { ok: true, value: told.value.reading } : told
    },
    readTrackerHours: (projectId, period) => readNow(projectId, 'hours/readings', period),
    // The true answer, not a stand-in: on the server the picture of the tracker is its own reading,
    // and an import leaves the exports out (they repeat, as they were that day, tickets it keeps).
    dashboardCandidates: async () => ({ ok: true, value: { exports: [], histories: [] } }),
    dashboardSettings: (projectId) => get(`${of(projectId)}/dashboard/settings`),
    saveDashboardSettings: (projectId, settings) =>
      call('PUT', `${of(projectId)}/dashboard/settings`, settings),
    async openTrackerItem(projectId, id) {
      const found = await get<{ url: string | null }>(
        `${of(projectId)}/dashboard/items/${encodeURIComponent(id)}`,
      )
      if (!found.ok) return found
      // Only an address of the web is opened: what a tracker is reached at.
      const address =
        found.value.url !== null && WEB_ADDRESS.test(found.value.url) ? found.value.url : null
      if (address !== null) deps.open?.(address)
      return { ok: true, value: address !== null }
    },
    projectSheets: (projectId) => get(`${of(projectId)}/sheets`),
    placeMeeting: (projectId, meetingId, place) =>
      page(
        projectId,
        call('PUT', `${of(projectId)}/today/meetings/${encodeURIComponent(meetingId)}`, { place }),
      ),
    // The recorded meetings are read by a run in line; the page is read again when it ends.
    async closeToday(projectId) {
      const done = await advised<unknown>(
        projectId,
        call('POST', `${of(projectId)}/today/closings`),
      )
      return done.ok ? served.todayView(projectId) : done
    },
    // The mail is weighed by a run in line; the page is read again when it ends.
    async evaluateToday(projectId, all) {
      const done = await advised<null>(
        projectId,
        call('POST', `${of(projectId)}/today/evaluations`, { all }),
      )
      return done.ok ? served.todayView(projectId) : done
    },
    hoursView: (projectId, period) =>
      get(`${of(projectId)}/hours?from=${period.from}&to=${period.to}`),
    hoursSettings: (projectId) => get(`${of(projectId)}/hours/settings`),
    saveHoursSettings: (projectId, settings) =>
      call('PUT', `${of(projectId)}/hours/settings`, settings),
    // Where the hours are is the server's to know: nothing is proposed.
    hoursCandidates: async () => ({ ok: true, value: { timesheets: [], worklogs: [] } }),
    projectCompany: (projectId) => get(`${of(projectId)}/company`),
    mailRules: (projectId) => get(`${of(projectId)}/mail/rules`),
    saveMailRules: (projectId, rules) => call('PUT', `${of(projectId)}/mail/rules`, rules),
    uploadDocument: (projectId, file) =>
      call(
        'POST',
        `${of(projectId)}/documents?name=${encodeURIComponent(file.name)}`,
        new Blob([file], { type: BYTES_TYPE }),
      ),
    uploadMeeting: (projectId, meeting) => call('POST', `${of(projectId)}/meetings`, meeting),
    uploadMail: (projectId, file) =>
      call('POST', `${of(projectId)}/mail`, new Blob([file], { type: MAIL_TYPE })),
    saveProjectCodes: (projectId, codes) => call('PUT', `${of(projectId)}/codes`, { codes }),
    forecastView: (projectId, month) => get(`${of(projectId)}/forecast?month=${month}`),
    forecastSettings: (projectId) => get(`${of(projectId)}/forecast/settings`),
    saveForecastSettings: (projectId, settings) =>
      call('PUT', `${of(projectId)}/forecast/settings`, settings),
    readForecastOrders: (projectId) => call('POST', `${of(projectId)}/forecast/orders`),
    // The spreadsheet of the administration is filled from the app on the computer.
    forecastCandidates: async () => ({ ok: true, value: [] }),
    tickets: (projectId) => get(`${of(projectId)}/tickets`),
    previewTicketExport: (projectId, text, mapping) =>
      call('POST', `${of(projectId)}/ticket-exports/preview`, { text, mapping }),
    takeTicketExport: (projectId, text, mapping) =>
      call('POST', `${of(projectId)}/ticket-exports`, { text, mapping }),
    evidenceClasses: (projectId) => get(`${of(projectId)}/evidence/classes`),
    engineSettings: () => get('/api/engine'),
    saveEngineSettings: (settings) => call('PUT', '/api/engine', settings),
    projectRules: (projectId) => get(`/api/projects/${encodeURIComponent(projectId)}/rules`),
    saveProjectRules: (projectId, rules) =>
      call('PUT', `/api/projects/${encodeURIComponent(projectId)}/rules`, { rules }),
    classifyEvidence: (projectId, path, as) =>
      call('PUT', `${of(projectId)}/evidence/class`, { path, class: as }),
    risks: (projectId) => get(`${of(projectId)}/risks`),
    addRisk: (projectId, title) => call('POST', `${of(projectId)}/risks`, { title }),
    updateRisk: (projectId, riskId, change) =>
      call('PATCH', `${of(projectId)}/risks/${encodeURIComponent(riskId)}`, change),
    acceptRisk: (projectId, candidateId, title) =>
      call('POST', `${of(projectId)}/risks/candidates/${encodeURIComponent(candidateId)}`, {
        title,
      }),
    dismissRisk: (projectId, candidateId) =>
      call('DELETE', `${of(projectId)}/risks/candidates/${encodeURIComponent(candidateId)}`),
    // What Claude finds is left in the register by a run in line: the register is read again.
    async proposeRisks(projectId) {
      const done = await advised<null>(projectId, call('POST', `${of(projectId)}/risks/proposals`))
      return done.ok ? served.risks(projectId) : done
    },
    commentDashboard: (projectId, range) =>
      advised(projectId, call('POST', `${of(projectId)}/dashboard/comments`, range)),
    draftReminder: (projectId, itemId) =>
      advised(projectId, call('POST', `${of(projectId)}/dashboard/reminders`, { itemId })),
    projectIndicators: (projectId) => get(`${of(projectId)}/indicators`),
    serverFeeds: (projectId) => get(`${of(projectId)}/feeds`),
    keepFeedCredential: (projectId, feed, secret, account) =>
      call('PUT', `${of(projectId)}/feeds/${encodeURIComponent(feed)}/credential`, {
        secret,
        account,
      }),
    forgetFeedCredential: (projectId, feed) =>
      call('DELETE', `${of(projectId)}/feeds/${encodeURIComponent(feed)}/credential`),
    feed: (projectId, feed) => get(`${of(projectId)}/feeds/${feed}`),
    saveFeed: (projectId, feed, config, secret) =>
      call('PUT', `${of(projectId)}/feeds/${feed}`, { config, secret }),
    feedChoices: (projectId, feed, config, secret) =>
      call('POST', `${of(projectId)}/feeds/${feed}/choices`, { config, secret }),
    syncFeed: (projectId, feed) => readNow(projectId, `feeds/${feed}/readings`),
    team: (projectId) => get(`${of(projectId)}/team`),
    saveTeam: (projectId, team) => call('PUT', `${of(projectId)}/team`, team),
    glossary: (projectId) => get(`${of(projectId)}/glossary`),
    saveGlossary: (projectId, glossary) => call('PUT', `${of(projectId)}/glossary`, glossary),
    // The model proposes in line; the glossary, with what it proposed, is read again after.
    async proposeGlossary(projectId) {
      const done = await advised<null>(
        projectId,
        call('POST', `${of(projectId)}/glossary/proposals`),
      )
      return done.ok ? served.glossary(projectId) : done
    },
    feedingStatus: (projectId) => get(`${of(projectId)}/feeding`),
    fill: (projectId) => readNow(projectId, 'feeding'),
    onReadingState(listener) {
      watchingReadings.add(listener)
      return () => watchingReadings.delete(listener)
    },
    linkedSources: (projectId) => get(`${of(projectId)}/linked`),
    linkService: (projectId, service) =>
      call('POST', `${of(projectId)}/linked/${encodeURIComponent(service)}/link`),
    unlinkService: (projectId, service) =>
      call('DELETE', `${of(projectId)}/linked/${encodeURIComponent(service)}/link`),
    linkedChoices: (projectId, ask) =>
      get(`${of(projectId)}/linked/choices?${new URLSearchParams(ask).toString()}`),
    saveBrainySource: (projectId, config) =>
      call('PUT', `${of(projectId)}/linked/brainy`, { config }),
    saveGalleySource: (projectId, config) =>
      call('PUT', `${of(projectId)}/linked/galley`, { config }),
    createClientSpace: (projectId, space) =>
      call('POST', `${of(projectId)}/linked/brainy/space`, space),
    sortMeetings: (projectId, dryRun) =>
      call('POST', `${of(projectId)}/linked/brainy/sort`, { dryRun }),
    async readLinkedSources(projectId) {
      const read = await readNow<unknown>(projectId, 'linked/read')
      return read.ok ? get(`${of(projectId)}/linked`) : read
    },
    delegations: (projectId) => get(`${of(projectId)}/delegations`),
    delegate: (projectId, address) =>
      call('POST', `${of(projectId)}/delegations`, { delegate: address }),
    takeBackDelegation: (projectId, address) =>
      call('DELETE', `${of(projectId)}/delegations/${encodeURIComponent(address)}`),
    nameUnit: (projectId, unit) => call('PUT', `${of(projectId)}/unit`, { unit }),
    projectUnits: () => get('/api/units'),
    async createSharedProject(name, codes) {
      const made = await call<{ id: string; name: string }>('POST', '/api/projects', {
        name,
        codes: [...codes],
      })
      // Who makes a project owns it until the company system says who manages its codes.
      return made.ok ? { ok: true, value: listed({ ...made.value, role: 'owner' }) } : made
    },
    async importArchive(projectId, archive) {
      const report = await call<{
        added: number
        changed: number
        unchanged: number
        skipped: unknown[]
      }>('POST', `${of(projectId)}/import`, archive)
      if (!report.ok) return report
      const { added, changed, unchanged, skipped } = report.value
      return { ok: true, value: { added, changed, unchanged, skipped: skipped.length } }
    },
    // The server keeps the preferences of the person; the browser a copy, for the first paint
    // and for when the server does not answer. Never chosen on the server: the browser's choice.
    async preferences() {
      const local = keptHere()
      const kept = await get<unknown>('/api/preferences')
      if (!kept.ok || kept.value === null) return { ok: true, value: local }
      const value = cleanPreferences(kept.value)
      keepHere(value)
      return { ok: true, value }
    },
    async savePreferences(preferences) {
      const value = cleanPreferences(preferences)
      keepHere(value)
      // Not kept on the server, the choice still holds in this browser.
      await call('PUT', '/api/preferences', value)
      return { ok: true, value }
    },
    // What a person adds to how a kind is written is of a computer, for now: here, nothing.
    deliverableInstructions: async () => ({ ok: true, value: '' }),
    // The worker reads the sources by a clock: the server says when the next reading is.
    async nextReading() {
      const next = await get<{ at: string | null }>('/api/readings/next')
      return next.ok ? { ok: true, value: next.value.at } : next
    },
  }

  const notServed = async (): Promise<Result<never>> => ({ ok: false, code: 'not_served' })
  const neverTold = () => () => undefined
  return new Proxy(served as OctoApi, {
    get(target, name: string) {
      if (name in target) return target[name as keyof OctoApi]
      return name.startsWith('on') ? neverTold : notServed
    },
  })
}
