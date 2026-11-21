import type { AgentProgress, FeedingStep, SheetStep } from '@octo/application'
import type { Deliverable, UpdateProgress } from '@octo/domain'
import { CHANNELS, type OctoApi, type ServerBridge } from '@octo/ui/api'
import { contextBridge, ipcRenderer } from 'electron'

const api: OctoApi = {
  agentStatus: () => ipcRenderer.invoke(CHANNELS.agentStatus),
  listProjects: () => ipcRenderer.invoke(CHANNELS.projectsList),
  addProject: () => ipcRenderer.invoke(CHANNELS.projectsAdd),
  removeProject: (projectId) => ipcRenderer.invoke(CHANNELS.projectsRemove, { projectId }),
  restoreProject: (projectId) => ipcRenderer.invoke(CHANNELS.projectsRestore, { projectId }),
  relocateProject: (projectId) => ipcRenderer.invoke(CHANNELS.projectsRelocate, { projectId }),
  chooseProjectPath: (projectId, what, extensions) =>
    ipcRenderer.invoke(CHANNELS.projectsChoosePath, { projectId, what, extensions }),
  listQuestions: (projectId) => ipcRenderer.invoke(CHANNELS.questionsList, { projectId }),
  checkForUpdate: () => ipcRenderer.invoke(CHANNELS.updateCheck),
  installUpdate: () => ipcRenderer.invoke(CHANNELS.updateInstall),
  onUpdateProgress: (listener) => {
    const handler = (_event: unknown, progress: UpdateProgress) => listener(progress)
    ipcRenderer.on(CHANNELS.updateProgress, handler)
    return () => {
      ipcRenderer.removeListener(CHANNELS.updateProgress, handler)
    }
  },
  updateJustDone: () => ipcRenderer.invoke(CHANNELS.updateJustDone),
  openDiskAccessSettings: () => ipcRenderer.invoke(CHANNELS.diskAccessOpen),
  ask: (projectId, question, conversationId, compute) =>
    ipcRenderer.invoke(CHANNELS.questionsAsk, { projectId, question, conversationId, compute }),
  attachToChat: (projectId, conversationId) =>
    ipcRenderer.invoke(CHANNELS.questionsAttach, { projectId, conversationId }),
  chatFiles: (projectId, conversationId) =>
    ipcRenderer.invoke(CHANNELS.questionsAttached, { projectId, conversationId }),
  keepWork: (projectId, questionId) =>
    ipcRenderer.invoke(CHANNELS.questionsKeepWork, { projectId, questionId }),
  scriptedDeliverables: (projectId) => ipcRenderer.invoke(CHANNELS.scriptedList, { projectId }),
  installScripted: (projectId, slug) =>
    ipcRenderer.invoke(CHANNELS.scriptedInstall, { projectId, slug }),
  runScripted: (projectId, slug, parameters) =>
    ipcRenderer.invoke(CHANNELS.scriptedRun, { projectId, slug, parameters }),
  keepScripted: (projectId, slug, runId) =>
    ipcRenderer.invoke(CHANNELS.scriptedKeep, { projectId, slug, runId }),
  correctScripted: (projectId, slug, words) =>
    ipcRenderer.invoke(CHANNELS.scriptedCorrect, { projectId, slug, words }),
  missingTickets: (projectId, runId) =>
    ipcRenderer.invoke(CHANNELS.ticketsMissing, { projectId, runId }),
  createTickets: (projectId, runId, summaries, projectKey) =>
    ipcRenderer.invoke(CHANNELS.ticketsCreate, { projectId, runId, summaries, projectKey }),
  approveScripted: (projectId, slug, runId) =>
    ipcRenderer.invoke(CHANNELS.scriptedApprove, { projectId, slug, runId }),
  cancelAsk: (projectId) => ipcRenderer.invoke(CHANNELS.questionsCancel, { projectId }),
  openEvidence: (projectId, path) => ipcRenderer.invoke(CHANNELS.evidenceOpen, { projectId, path }),
  readEvidence: (projectId, path) => ipcRenderer.invoke(CHANNELS.evidenceRead, { projectId, path }),
  mailSource: (projectId) => ipcRenderer.invoke(CHANNELS.mailGet, { projectId }),
  saveMailSource: (projectId, config) =>
    ipcRenderer.invoke(CHANNELS.mailSave, { projectId, config }),
  syncMail: (projectId) => ipcRenderer.invoke(CHANNELS.mailSync, { projectId }),
  previewMail: (projectId, config) =>
    ipcRenderer.invoke(CHANNELS.mailPreview, { projectId, config }),
  feedingStatus: (projectId) => ipcRenderer.invoke(CHANNELS.feedingStatus, { projectId }),
  meetingsSource: (projectId) => ipcRenderer.invoke(CHANNELS.meetingsGet, { projectId }),
  saveMeetingsSource: (projectId, config) =>
    ipcRenderer.invoke(CHANNELS.meetingsSave, { projectId, config }),
  syncMeetings: (projectId) => ipcRenderer.invoke(CHANNELS.meetingsSync, { projectId }),
  chooseMeetingsRoot: () => ipcRenderer.invoke(CHANNELS.meetingsChooseRoot),
  importedMeetings: (projectId) => ipcRenderer.invoke(CHANNELS.meetingsImported, { projectId }),
  placeMeeting: (projectId, meetingId, place) =>
    ipcRenderer.invoke(CHANNELS.meetingsPlace, { projectId, meetingId, place }),
  meetingDestinations: (projectId) =>
    ipcRenderer.invoke(CHANNELS.meetingsDestinations, { projectId }),
  moveMeeting: (projectId, meetingId, targetProjectId) =>
    ipcRenderer.invoke(CHANNELS.meetingsMove, { projectId, meetingId, targetProjectId }),
  fill: (projectId) => ipcRenderer.invoke(CHANNELS.feedingFill, { projectId }),
  onFeedingStep: (listener) => {
    const handler = (_event: unknown, projectId: string, step: FeedingStep) =>
      listener(projectId, step)
    ipcRenderer.on(CHANNELS.feedingStep, handler)
    return () => ipcRenderer.removeListener(CHANNELS.feedingStep, handler)
  },
  feedChoices: (projectId, feed, config, secret) =>
    ipcRenderer.invoke(CHANNELS.feedChoices, { projectId, feed, config, secret }),
  feed: (projectId, feed) => ipcRenderer.invoke(CHANNELS.feedGet, { projectId, feed }),
  saveFeed: (projectId, feed, config, secret) =>
    ipcRenderer.invoke(CHANNELS.feedSave, { projectId, feed, config, secret }),
  syncFeed: (projectId, feed) => ipcRenderer.invoke(CHANNELS.feedSync, { projectId, feed }),
  documentsState: (projectId) => ipcRenderer.invoke(CHANNELS.documentsGet, { projectId }),
  convertDocuments: (projectId) => ipcRenderer.invoke(CHANNELS.documentsConvert, { projectId }),
  onSourcesChanged: (listener) => {
    const handler = (_event: unknown, projectId: string) => listener(projectId)
    ipcRenderer.on(CHANNELS.sourcesChanged, handler)
    return () => ipcRenderer.removeListener(CHANNELS.sourcesChanged, handler)
  },
  deliverableCatalog: (projectId) =>
    ipcRenderer.invoke(CHANNELS.deliverablesCatalog, { projectId }),
  saveDeliverableKind: (projectId, input) =>
    ipcRenderer.invoke(CHANNELS.kindSave, { projectId, input }),
  removeDeliverableKind: (projectId, kindId) =>
    ipcRenderer.invoke(CHANNELS.kindRemove, { projectId, kindId }),
  listDeliverables: (projectId) => ipcRenderer.invoke(CHANNELS.deliverablesList, { projectId }),
  startDeliverable: (projectId, kindId, inputs) =>
    ipcRenderer.invoke(CHANNELS.deliverablesStart, { projectId, kindId, inputs }),
  reviseDeliverable: (projectId, deliverableId, request) =>
    ipcRenderer.invoke(CHANNELS.deliverablesRevise, { projectId, deliverableId, request }),
  approveDeliverable: (projectId, deliverableId) =>
    ipcRenderer.invoke(CHANNELS.deliverablesApprove, { projectId, deliverableId }),
  deliverableInstructions: (projectId, kindId) =>
    ipcRenderer.invoke(CHANNELS.instructionsGet, { projectId, kindId }),
  saveDeliverableInstructions: (projectId, kindId, text) =>
    ipcRenderer.invoke(CHANNELS.instructionsSave, { projectId, kindId, text }),
  correctKind: (projectId, kindId, words) =>
    ipcRenderer.invoke(CHANNELS.kindCorrect, { projectId, kindId, words }),
  approveKindCorrection: (projectId, kindId, correctionId) =>
    ipcRenderer.invoke(CHANNELS.kindCorrectionApprove, { projectId, kindId, correctionId }),
  restoreKind: (projectId, kindId) =>
    ipcRenderer.invoke(CHANNELS.kindRestore, { projectId, kindId }),
  kindTemplates: (projectId) => ipcRenderer.invoke(CHANNELS.kindTemplates, { projectId }),
  chooseKindTemplate: (projectId, kindId) =>
    ipcRenderer.invoke(CHANNELS.kindTemplateChoose, { projectId, kindId }),
  removeKindTemplate: (projectId, kindId, format) =>
    ipcRenderer.invoke(CHANNELS.kindTemplateRemove, { projectId, kindId, format }),
  hasLetterhead: (projectId) => ipcRenderer.invoke(CHANNELS.letterheadGet, { projectId }),
  chooseLetterhead: (projectId) => ipcRenderer.invoke(CHANNELS.letterheadChoose, { projectId }),
  removeLetterhead: (projectId) => ipcRenderer.invoke(CHANNELS.letterheadRemove, { projectId }),
  hasDeckModel: (projectId) => ipcRenderer.invoke(CHANNELS.deckModelGet, { projectId }),
  chooseDeckModel: (projectId) => ipcRenderer.invoke(CHANNELS.deckModelChoose, { projectId }),
  removeDeckModel: (projectId) => ipcRenderer.invoke(CHANNELS.deckModelRemove, { projectId }),
  hoursSettings: (projectId) => ipcRenderer.invoke(CHANNELS.hoursSettingsGet, { projectId }),
  saveHoursSettings: (projectId, settings) =>
    ipcRenderer.invoke(CHANNELS.hoursSettingsSave, { projectId, settings }),
  hoursCandidates: (projectId) => ipcRenderer.invoke(CHANNELS.hoursCandidates, { projectId }),
  hoursView: (projectId, period) => ipcRenderer.invoke(CHANNELS.hoursView, { projectId, period }),
  readTrackerHours: (projectId, period) =>
    ipcRenderer.invoke(CHANNELS.hoursReadTracker, { projectId, period }),
  forecastSettings: (projectId) => ipcRenderer.invoke(CHANNELS.forecastSettingsGet, { projectId }),
  saveForecastSettings: (projectId, settings) =>
    ipcRenderer.invoke(CHANNELS.forecastSettingsSave, { projectId, settings }),
  forecastCandidates: (projectId) => ipcRenderer.invoke(CHANNELS.forecastCandidates, { projectId }),
  forecastView: (projectId, month) =>
    ipcRenderer.invoke(CHANNELS.forecastView, { projectId, month }),
  compileForecast: (projectId, month) =>
    ipcRenderer.invoke(CHANNELS.forecastCompile, { projectId, month }),
  readForecastOrders: (projectId) => ipcRenderer.invoke(CHANNELS.forecastOrdersRead, { projectId }),
  projectSheets: (projectId) => ipcRenderer.invoke(CHANNELS.projectSheets, { projectId }),
  onSheetStep: (listener) => {
    const handler = (_event: unknown, projectId: string, step: SheetStep) =>
      listener(projectId, step)
    ipcRenderer.on(CHANNELS.sheetStep, handler)
    return () => ipcRenderer.removeListener(CHANNELS.sheetStep, handler)
  },
  team: (projectId) => ipcRenderer.invoke(CHANNELS.teamGet, { projectId }),
  saveTeam: (projectId, team) => ipcRenderer.invoke(CHANNELS.teamSave, { projectId, team }),
  glossary: (projectId) => ipcRenderer.invoke(CHANNELS.glossaryGet, { projectId }),
  saveGlossary: (projectId, glossary) =>
    ipcRenderer.invoke(CHANNELS.glossarySave, { projectId, glossary }),
  proposeGlossary: (projectId) => ipcRenderer.invoke(CHANNELS.glossaryPropose, { projectId }),
  modelSettings: (projectId) => ipcRenderer.invoke(CHANNELS.modelsGet, { projectId }),
  saveModelSettings: (projectId, settings) =>
    ipcRenderer.invoke(CHANNELS.modelsSave, { projectId, settings }),
  preferences: () => ipcRenderer.invoke(CHANNELS.preferencesGet),
  savePreferences: (preferences) => ipcRenderer.invoke(CHANNELS.preferencesSave, preferences),
  createProject: (name) => ipcRenderer.invoke(CHANNELS.projectsCreate, { name }),
  readTimesheets: (projectId, period) =>
    ipcRenderer.invoke(CHANNELS.hoursReadTimesheets, { projectId, period }),
  readTrackerSnapshot: (projectId) =>
    ipcRenderer.invoke(CHANNELS.dashboardReadTracker, { projectId }),
  saveBackup: () => ipcRenderer.invoke(CHANNELS.backupSave),
  restoreBackup: () => ipcRenderer.invoke(CHANNELS.backupRestore),
  dashboardSettings: (projectId) =>
    ipcRenderer.invoke(CHANNELS.dashboardSettingsGet, { projectId }),
  saveDashboardSettings: (projectId, settings) =>
    ipcRenderer.invoke(CHANNELS.dashboardSettingsSave, { projectId, settings }),
  dashboardCandidates: (projectId) =>
    ipcRenderer.invoke(CHANNELS.dashboardCandidates, { projectId }),
  dashboardView: (projectId, range, sprint) =>
    ipcRenderer.invoke(CHANNELS.dashboardView, { projectId, range, sprint: sprint ?? null }),
  openTrackerItem: (projectId, id) =>
    ipcRenderer.invoke(CHANNELS.dashboardOpenItem, { projectId, id }),
  commentDashboard: (projectId, range) =>
    ipcRenderer.invoke(CHANNELS.dashboardComment, { projectId, range }),
  draftReminder: (projectId, id) =>
    ipcRenderer.invoke(CHANNELS.dashboardReminder, { projectId, id }),
  refreshTrackerSnapshot: (projectId) =>
    ipcRenderer.invoke(CHANNELS.dashboardRefresh, { projectId }),
  onDeliverableDraft: (listener) => {
    const handler = (_event: unknown, projectId: string, deliverable: Deliverable) =>
      listener(projectId, deliverable)
    ipcRenderer.on(CHANNELS.deliverablesDraft, handler)
    return () => ipcRenderer.removeListener(CHANNELS.deliverablesDraft, handler)
  },
  onDeliverableProgress: (listener) => {
    const handler = (_event: unknown, projectId: string, progress: AgentProgress) =>
      listener(projectId, progress)
    ipcRenderer.on(CHANNELS.deliverablesProgress, handler)
    return () => ipcRenderer.removeListener(CHANNELS.deliverablesProgress, handler)
  },
  session: () => ipcRenderer.invoke(CHANNELS.sessionGet),
  signIn: () => ipcRenderer.invoke(CHANNELS.sessionSignIn),
  configureSignIn: (tenantId, clientId) =>
    ipcRenderer.invoke(CHANNELS.sessionConfigure, { tenantId, clientId }),
  cancelSignIn: () => ipcRenderer.invoke(CHANNELS.sessionCancel),
  signOut: () => ipcRenderer.invoke(CHANNELS.sessionSignOut),
  todayView: (projectId) => ipcRenderer.invoke(CHANNELS.todayView, { projectId }),
  decideToday: (projectId, key, state, until) =>
    ipcRenderer.invoke(CHANNELS.todayDecide, { projectId, key, state, until }),
  muteTodayKind: (projectId, kind, muted) =>
    ipcRenderer.invoke(CHANNELS.todayMute, { projectId, kind, muted }),
  setMailTurn: (projectId, key, turn) =>
    ipcRenderer.invoke(CHANNELS.todayMailTurn, { projectId, key, turn }),
  saveOwnAddresses: (projectId, addresses) =>
    ipcRenderer.invoke(CHANNELS.todayAddresses, { projectId, addresses }),
  evaluateToday: (projectId, all) => ipcRenderer.invoke(CHANNELS.todayEvaluate, { projectId, all }),
  closeToday: (projectId) => ipcRenderer.invoke(CHANNELS.todayClose, { projectId }),
  cancelEvaluateToday: (projectId) => ipcRenderer.invoke(CHANNELS.todayCancel, { projectId }),
  onTodayProgress: (listener) => {
    const handler = (_event: unknown, projectId: string, progress: AgentProgress) =>
      listener(projectId, progress)
    ipcRenderer.on(CHANNELS.todayProgress, handler)
    return () => ipcRenderer.removeListener(CHANNELS.todayProgress, handler)
  },
  todayOverview: () => ipcRenderer.invoke(CHANNELS.todayOverview),
  markTodaySeen: (projectId) => ipcRenderer.invoke(CHANNELS.todayVisited, { projectId }),
  setTodayNotify: (projectId, notify) =>
    ipcRenderer.invoke(CHANNELS.todayNotify, { projectId, notify }),
  onTodayEntered: (listener) => {
    const handler = (_event: unknown, entered: Parameters<typeof listener>[0]) => listener(entered)
    ipcRenderer.on(CHANNELS.todayEntered, handler)
    return () => ipcRenderer.removeListener(CHANNELS.todayEntered, handler)
  },
  nextReading: () => ipcRenderer.invoke(CHANNELS.nextReading),
  focusWindow: () => ipcRenderer.invoke(CHANNELS.windowFocus),
  addOpenPoint: (projectId, point) => ipcRenderer.invoke(CHANNELS.pointsAdd, { projectId, point }),
  updateOpenPoint: (projectId, pointId, change) =>
    ipcRenderer.invoke(CHANNELS.pointsUpdate, { projectId, pointId, change }),
  confirmOpenPoint: (projectId, pointId, resolved) =>
    ipcRenderer.invoke(CHANNELS.pointsConfirm, { projectId, pointId, resolved }),
  risks: (projectId) => ipcRenderer.invoke(CHANNELS.risksGet, { projectId }),
  proposeRisks: (projectId) => ipcRenderer.invoke(CHANNELS.risksPropose, { projectId }),
  acceptRisk: (projectId, candidateId, title) =>
    ipcRenderer.invoke(CHANNELS.risksAccept, { projectId, candidateId, title }),
  dismissRisk: (projectId, candidateId) =>
    ipcRenderer.invoke(CHANNELS.risksDismiss, { projectId, candidateId }),
  addRisk: (projectId, title) => ipcRenderer.invoke(CHANNELS.risksAdd, { projectId, title }),
  updateRisk: (projectId, riskId, change) =>
    ipcRenderer.invoke(CHANNELS.risksUpdate, { projectId, riskId, change }),
  assignment: (projectId) => ipcRenderer.invoke(CHANNELS.assignmentGet, { projectId }),
  sharing: (projectId) => ipcRenderer.invoke(CHANNELS.sharingView, { projectId }),
  shareProject: (projectId, codes) =>
    ipcRenderer.invoke(CHANNELS.sharingShare, { projectId, codes }),
  shareMail: (projectId, path) => ipcRenderer.invoke(CHANNELS.sharingMail, { projectId, path }),
  onProgress: (listener) => {
    const handler = (_event: unknown, projectId: string, progress: AgentProgress) =>
      listener(projectId, progress)
    ipcRenderer.on(CHANNELS.questionsProgress, handler)
    return () => ipcRenderer.removeListener(CHANNELS.questionsProgress, handler)
  },
}

/** The server of Octo, reached through the main process: the token never comes here. */
const server: ServerBridge = {
  origin: () => ipcRenderer.invoke(CHANNELS.serverOrigin),
  call: (method, path, body) => ipcRenderer.invoke(CHANNELS.serverCall, { method, path, body }),
  async stream(path, onChunk) {
    const id = crypto.randomUUID()
    const handler = (_event: unknown, stream: string, text: string) => {
      if (stream === id) onChunk(text)
    }
    ipcRenderer.on(CHANNELS.serverChunk, handler)
    try {
      return await ipcRenderer.invoke(CHANNELS.serverStream, { id, path })
    } finally {
      ipcRenderer.removeListener(CHANNELS.serverChunk, handler)
    }
  },
}

contextBridge.exposeInMainWorld('octo', api)
contextBridge.exposeInMainWorld('octoServer', server)
