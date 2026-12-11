import type { AgentStatus, SessionView } from '@octo/application'
import type { Assignment, Project, RestoreOutcome } from '@octo/domain'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { AllProjectsView } from './AllProjectsView.tsx'
import { AskView } from './AskView.tsx'
import type { ErrorCode, OctoApi } from './api.ts'
import { watchedApi } from './busy-api.ts'
import {
  type DashboardFocus,
  type Handoff,
  NO_DASHBOARD_FOCUS,
  NO_TODAY_FOCUS,
  type TodayFocus,
} from './context.ts'
import { DashboardView } from './DashboardView.tsx'
import { DeliverablesView } from './DeliverablesView.tsx'
import { draftsOf, forgetDrafts } from './kept-draft.ts'
import { Logo } from './Logo.tsx'
import { errorText, messages } from './messages.ts'
import { NoProjectEngine } from './NoProjectEngine.tsx'
import { type SystemNotify, systemNotify } from './notify.ts'
import {
  AddProjectDialog,
  ManageProjectsDialog,
  ManageSharedProjectsDialog,
  NewSharedProjectDialog,
} from './ProjectDialogs.tsx'
import { ProjectSettings, type SettingsPart } from './ProjectSettings.tsx'
import { ProjectSheetView } from './ProjectSheetView.tsx'
import { ProjectSwitcher } from './ProjectSwitcher.tsx'
import {
  type Addresses,
  leadsNowhere,
  memoryAddresses,
  placeOf,
  placePath,
  placeTitle,
} from './place.ts'
import { ReadingWaitLine } from './ReadingWaitLine.tsx'
import { SECTION_PANEL_ID, SectionNav, tabId } from './SectionNav.tsx'
import { configures, ServerSettings, type ServerSettingsPart } from './ServerSettings.tsx'
import { ServerSheetView } from './ServerSheetView.tsx'
import { SignIn } from './SignIn.tsx'
import { type SourceAsked, SourceReader } from './SourceReader.tsx'
import {
  KEPT_SECTIONS,
  listedSection,
  SECTION_LABELS,
  SECTIONS,
  SERVED_ON_DESKTOP,
  type Section,
  type Served,
  servedByServerAs,
} from './sections.ts'
import { readableHere } from './source-text.ts'
import { ThemeToggle } from './ThemeToggle.tsx'
import { TodayView } from './TodayView.tsx'
import { signalText } from './today-text.ts'
import { UpdateNotice } from './UpdateNotice.tsx'
import { useTheme } from './use-theme.ts'

type Props = {
  api: OctoApi
  /** How a notice of the system is shown: the system's own, unless a test says otherwise. */
  notify?: SystemNotify
  /** What is offered here; everything, on this computer, unless told otherwise. */
  served?: Served
  /** The address bar the places are written in; none, as in the desktop app, unless given. */
  addresses?: Addresses
}

const SHEET_PLACES_OF_SERVER: readonly Section[] = ['sheet', 'hours', 'forecast']

/** How many projects the number keys reach. */
const SHORTCUT_PROJECTS = 9
/** Where the page starts: what the way past the menu leads to. */
const CONTENT_ID = 'contenuto'
/** The part of the settings of a shared project where the evidence is marked for the client. */
const EVIDENCE_PART: ServerSettingsPart = 'evidenze'

/** The sections of a project the PM already opened: they stay as they were left, out of sight. */
type Opened = { projectId: string | null; sections: readonly Section[] }
const NONE_OPENED: Opened = { projectId: null, sections: [] }
const busyKey = (projectId: string, section: Section): string => `${projectId}/${section}`
/** What is open in each section of each project, as the address names it. */
type Items = Readonly<Record<string, string | null>>

/** The dialogs of the list of projects: of the computer, and of the server. */
type Dialogs = 'add' | 'manage' | 'shared' | 'manageShared'

export function App({
  api,
  notify = systemNotify,
  served = SERVED_ON_DESKTOP,
  addresses: givenAddresses,
}: Props) {
  // With no address bar the places are kept by this page alone.
  const addresses = useMemo(() => givenAddresses ?? memoryAddresses(), [givenAddresses])
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [agent, setAgent] = useState<AgentStatus | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  /** What the organization answered to a sign-in that did not hold, for who looks after it. */
  const [reason, setReason] = useState<string | null>(null)
  const [tab, setTabNow] = useState<Section>('today')
  const [session, setSession] = useState<SessionView | null>(null)
  /** The page above the projects, shown in place of a project. */
  const [overview, setOverview] = useState(false)
  const [assignment, setAssignment] = useState<Assignment>('unknown')
  const [dialog, setDialog] = useState<Dialogs | null>(null)
  const [archived, setArchived] = useState<Project[]>([])
  const [backupNotes, setBackupNotes] = useState<string[]>([])
  /** The project just taken off the list, while it can still be put back with one click. */
  const [removed, setRemoved] = useState<Project | null>(null)
  const theme = useTheme(api)
  /** What goes with the PM from a section to the next one, inside the same project. */
  const [askSeed, setAskSeed] = useState<string | null>(null)
  const [handoff, setHandoff] = useState<Handoff | null>(null)
  const [todayFocus, setTodayFocus] = useState<TodayFocus>(NO_TODAY_FOCUS)
  /** How many things the page of the day asks of the PM, said beside its name. */
  const [todayCount, setTodayCount] = useState(0)
  /** The section in view now, for what is told later: a reading that ends, a notice. */
  const tabNow = useRef(tab)
  tabNow.current = tab
  const [dashboardFocus, setDashboardFocus] = useState<DashboardFocus>(NO_DASHBOARD_FOCUS)
  /** The part of the settings a page sent the PM to; null: the settings open as usual. */
  const [settingsPart, setSettingsPart] = useState<SettingsPart | null>(null)
  const [opened, setOpened] = useState<Opened>(NONE_OPENED)
  /** What is open inside the sections: a conversation, a deliverable, a part of a page. */
  const [items, setItems] = useState<Items>({})
  /** False until the address was read once: before, it is not written. */
  const [placed, setPlaced] = useState(false)
  /** The part of «Commessa» last in view: it stays the same while the PM is elsewhere. */
  const sheetPlace = useRef<'sheet' | 'hours' | 'forecast'>('sheet')
  /** Where Claude is working now, as project and section. */
  const [busy, setBusy] = useState<readonly string[]>([])
  /** The source being read inside Octo; null when none is. */
  const [reading, setReading] = useState<SourceAsked | null>(null)
  /** The api the sections use: a text source is read here, anything else goes to the system. */
  const shown = useMemo<OctoApi>(() => {
    const openEvidence: OctoApi['openEvidence'] = async (projectId, path, quote, revision) => {
      if (!readableHere(path)) return api.openEvidence(projectId, path)
      setReading({ projectId, path, quote: quote ?? null, revision: revision ?? null })
      return { ok: true, value: null }
    }
    // An object standing on the api, not a copy: an api may answer by name what it does not list.
    // Defined, not assigned: what the bridge of the desktop app exposes is frozen.
    return Object.create(api, { openEvidence: { value: openEvidence } })
  }, [api])
  /** One api for each section that stays open: it tells when Claude works for that section. */
  const apis = useMemo(
    () =>
      Object.fromEntries(
        KEPT_SECTIONS.map((section) => [
          section,
          watchedApi(shown, (projectId, working) => {
            const key = busyKey(projectId, section)
            setBusy((now) => (working ? [...now, key] : now.filter((other) => other !== key)))
          }),
        ]),
      ) as Record<Section, OctoApi>,
    [shown],
  )

  // Nothing of a project follows the PM into another one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the project is what is watched.
  useEffect(() => {
    setAskSeed(null)
    setHandoff(null)
    setTodayFocus(NO_TODAY_FOCUS)
    setDashboardFocus(NO_DASHBOARD_FOCUS)
  }, [selectedId])

  useEffect(() => {
    void api.session().then(async (result) => {
      if (!result.ok) return setError(result.code)
      setSession(result.value)
      // Back from a sign-in that did not hold: the way in says why.
      const failure = result.value.identity == null ? await api.signInFailure?.() : null
      setError(failure?.code ?? null)
      setReason(failure?.reason ?? null)
    })
  }, [api])

  const signedIn = session?.identity != null
  const personId = session?.identity?.id ?? null
  // What was being written in this tab is of who wrote it: another person starts with nothing.
  if (personId !== null) draftsOf(personId)
  /** True when the address named a page that is not there, or not of who is signed in. */
  const [misplaced, setMisplaced] = useState(false)
  /** True when the sign-in ended while the person was working: the sign-in page says so. */
  const [ended, setEnded] = useState(false)
  // A sign-in the server no longer takes closes the pages: they would explain it wrongly.
  useEffect(
    () =>
      api.onSessionEnded?.(() => {
        setEnded(true)
        setSession((known) => (known === null ? known : { ...known, identity: null }))
      }),
    [api],
  )

  /** What the project in view offers: one of the server, only what the server serves. */
  const inView = projects.find((project) => project.id === selectedId)
  const servedNow = inView?.shared ? servedByServerAs(inView.role) : served
  // A project that does not offer the section in view opens on the first it offers.
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked when the project changes.
  useEffect(() => {
    if (!servedNow.sections.includes(listedSection(tab))) {
      setTabNow(servedNow.sections[0] ?? 'today')
    }
  }, [selectedId, inView?.role])

  /** What a project offers to who looks at it from here. */
  // Who works on a server makes the projects there from a page, and owns them.
  const canCreateShared = !served.local && api.createSharedProject !== undefined
  const servedOf = (project: Project): Served =>
    project.shared ? servedByServerAs(project.role) : served

  /** The sections an address may name for a project: each one offered, under any of its names. */
  const offeredTo = (project: Project): Section[] =>
    SECTIONS.filter((name) => servedOf(project).sections.includes(listedSection(name)))

  /** Opens a section of a project on what an address names; a section not offered is left out. */
  function goTo(project: Project, section: Section | null, item: string | null) {
    if (section === null || !servedOf(project).sections.includes(listedSection(section))) return
    setTabNow(section)
    setItems((known) => ({ ...known, [busyKey(project.id, listedSection(section))]: item }))
  }

  /** Goes to a section, when it is offered here; a page that points elsewhere is told why not. */
  function setTab(next: Section) {
    if (servedNow.sections.includes(listedSection(next))) setTabNow(next)
    else setError('not_served')
  }

  /** Asks again whether Claude Code answers: after the PM installed it, without reopening Octo. */
  function checkAgent() {
    void api.agentStatus().then((result) => {
      if (result.ok) setAgent(result.value)
    })
  }
  // Nothing is asked of Octo before somebody is signed in: it would be refused.
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked once for each sign-in.
  useEffect(() => {
    if (!signedIn) return
    // Claude Code is of the computer; on a server, the model is the server's.
    checkAgent()
    void api.listProjects().then((result) => {
      if (!result.ok) return setError(result.code)
      setProjects(result.value)
      const asked = placeOf(addresses.path())
      const named = result.value.find((project) => project.id === asked?.projectId)
      setSelectedId((named ?? result.value[0])?.id ?? null)
      setMisplaced(leadsNowhere(asked, named ? offeredTo(named) : null))
      if (named && asked) goTo(named, asked.section, asked.item)
      setPlaced(true)
    })
  }, [api, signedIn])

  // What the page of the day asks is counted for the project in view. While the page is open
  // it says so itself; elsewhere it is asked at the start and after every reading.
  useEffect(() => {
    setTodayCount(0)
    if (!signedIn || selectedId === null) return
    let current = true
    const count = () =>
      void api.todayView(selectedId).then((result) => {
        if (current && result.ok) setTodayCount(result.value.count)
      })
    if (tabNow.current !== 'today') count()
    const stop = api.onSourcesChanged((projectId) => {
      if (projectId === selectedId && tabNow.current !== 'today') count()
    })
    return () => {
      current = false
      stop()
    }
  }, [api, signedIn, selectedId])

  // A signal that comes first after a reading is told by the system, unless the PM is looking
  // at that very page; a click on the notice opens it.
  useEffect(
    () =>
      api.onTodayEntered((entered) => {
        const watching =
          document.hasFocus() && !overview && tab === 'today' && selectedId === entered.projectId
        if (watching) return
        notify(
          signalText(entered.item).title,
          entered.meeting
            ? messages.today.prep.notifyBody(
                entered.projectName,
                entered.meeting.minutes,
                entered.meeting.toBring,
              )
            : messages.today.notifyBody(entered.projectName),
          () => {
            void api.focusWindow()
            setOverview(false)
            setSelectedId(entered.projectId)
            // The page of the day is offered everywhere: no need to ask whether it is.
            setTabNow('today')
          },
        )
      }),
    [api, notify, overview, tab, selectedId],
  )

  // Whether the project is the person's in the company system: asked once per project.
  useEffect(() => {
    setAssignment('unknown')
    if (!signedIn || selectedId === null) return
    let current = true
    void api.assignment(selectedId).then((result) => {
      if (current && result.ok) setAssignment(result.value)
    })
    return () => {
      current = false
    }
  }, [api, signedIn, selectedId])

  async function signOut() {
    setError(null)
    const result = await api.signOut()
    if (!result.ok) return setError(result.code)
    forgetDrafts()
    // Neither the address nor the tab say where who signed out was: the next person starts clean.
    addresses.go(placePath({ projectId: null, section: 'today', item: null }), 'replace')
    addresses.title(placeTitle(null, null))
    setMisplaced(false)
    setProjects([])
    setSelectedId(null)
    setOverview(false)
    setTab('today')
    setSession(result.value)
  }

  /** Choosing a project leaves the page of all the projects. */
  function selectProject(projectId: string) {
    setOverview(false)
    setSelectedId(projectId)
  }

  // Command or Control with a number goes to the project in that place of the list.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      const place = Number(event.key)
      if (!Number.isInteger(place) || place < 1 || place > SHORTCUT_PROJECTS) return
      const project = projects[place - 1]
      if (!project) return
      event.preventDefault()
      setOverview(false)
      setSelectedId(project.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [projects])

  function openDialog(next: Dialogs) {
    setError(null)
    setDialog(next)
    if (next === 'manageShared') void loadArchived()
  }

  async function loadArchived() {
    if (!api.archivedProjects) return
    const archived = await api.archivedProjects()
    if (!archived.ok) return setError(archived.code)
    setArchived(archived.value)
  }

  /** On the server: the project goes off the list of everyone, and among the archived. */
  async function archiveProject(project: Project) {
    setError(null)
    const result = await api.removeProject(project.id)
    if (!result.ok) return setError(result.code)
    const remaining = projects.filter((candidate) => candidate.id !== project.id)
    setProjects(remaining)
    if (project.id === selectedId) setSelectedId(remaining[0]?.id ?? null)
    setArchived((previous) => [...previous, project])
  }

  async function restoreArchived(project: Project) {
    setError(null)
    const result = await api.restoreProject(project.id)
    if (!result.ok) return setError(result.code)
    setArchived((previous) => previous.filter((candidate) => candidate.id !== project.id))
    setProjects((previous) => [...previous, result.value])
    setSelectedId((current) => current ?? result.value.id)
  }

  function closeDialog() {
    setError(null)
    setDialog(null)
  }

  /** A project that enters the list is opened on what feeds it. */
  function enter(project: Project) {
    setDialog(null)
    setRemoved(null)
    setProjects((previous) => [...previous, project])
    setOverview(false)
    setSelectedId(project.id)
    setTab('sources')
  }

  async function addProject() {
    setError(null)
    const result = await api.addProject()
    if (!result.ok) return setError(result.code)
    if (result.value !== null) enter(result.value)
  }

  /** On the server: the project is made, its folder brought in if one was chosen, then opened. */
  async function createSharedProject(name: string, codes: string[], archive: File | null) {
    if (!api.createSharedProject) return
    setError(null)
    const made = await api.createSharedProject(name, codes)
    if (!made.ok) return setError(made.code)
    if (archive !== null && api.importArchive) {
      const imported = await api.importArchive(made.value.id, archive)
      // The project exists all the same: it is listed, and the failure is said where it was asked.
      if (!imported.ok) {
        setProjects((previous) => [...previous, made.value])
        return setError(imported.code)
      }
    }
    enter(made.value)
  }

  async function createProject(name: string) {
    setError(null)
    const result = await api.createProject(name)
    if (!result.ok) return setError(result.code)
    if (result.value !== null) enter(result.value)
  }

  async function saveBackup() {
    setError(null)
    setBackupNotes([])
    const result = await api.saveBackup()
    if (!result.ok) return setError(result.code)
    if (result.value === null) return
    setDialog(null)
    setBackupNotes([messages.backup.saved(result.value.file, result.value.projects)])
  }

  async function restoreBackup() {
    setError(null)
    setBackupNotes([])
    const result = await api.restoreBackup()
    if (!result.ok) return setError(result.code)
    if (result.value === null) return
    setDialog(null)
    setBackupNotes(restoreNotes(result.value))
    const listed = await api.listProjects()
    if (!listed.ok) return setError(listed.code)
    setProjects(listed.value)
    setSelectedId((current) => current ?? listed.value[0]?.id ?? null)
  }

  async function removeProject(project: Project) {
    setError(null)
    const result = await api.removeProject(project.id)
    if (!result.ok) return setError(result.code)
    const remaining = projects.filter((candidate) => candidate.id !== project.id)
    setProjects(remaining)
    if (project.id === selectedId) setSelectedId(remaining[0]?.id ?? null)
    setDialog(null)
    setRemoved(project)
  }

  async function relocateProject(project: Project) {
    setError(null)
    const result = await api.relocateProject(project.id)
    if (!result.ok) return setError(result.code)
    const moved = result.value
    if (moved === null) return
    setProjects((previous) => previous.map((other) => (other.id === moved.id ? moved : other)))
  }

  async function putBack(project: Project) {
    setError(null)
    const result = await api.restoreProject(project.id)
    if (!result.ok) return setError(result.code)
    setRemoved(null)
    setProjects((previous) => [...previous, result.value])
    setSelectedId(result.value.id)
  }

  /** A section chosen from the menu opens as usual, not on what another page asked of it. */
  function openSection(section: Section) {
    setSettingsPart(null)
    setTab(section)
  }

  // What the project is like is asked again at every section: saving its settings changes it.
  const selected = projects.find((project) => project.id === selectedId) ?? null

  /** Opens «Chiedi» with a question about something of the project, for the PM to send. */
  function askAbout(question: string) {
    setAskSeed(question)
    setTab('ask')
  }

  // A section opened once stays mounted while the project is the same: a request to Claude that
  // runs there is still received when the PM comes back. Another project starts from nothing.
  const section = listedSection(tab)
  if (tab === 'sheet' || tab === 'hours' || tab === 'forecast') sheetPlace.current = tab
  const sameProject = opened.projectId === selectedId
  if (
    selected &&
    KEPT_SECTIONS.includes(section) &&
    !(sameProject && opened.sections.includes(section))
  ) {
    setOpened({
      projectId: selected.id,
      sections: sameProject ? [...opened.sections, section] : [section],
    })
  }

  // The address names the place in view, and the tab says it; the first time nothing is left
  // behind to come back to.
  const item = selected ? (items[busyKey(selected.id, section)] ?? null) : null
  const inProject = selected !== null && !overview
  const path =
    placed && signedIn
      ? placePath({ projectId: inProject ? selected.id : null, section: tab, item })
      : null
  const title = placeTitle(
    inProject ? SECTION_LABELS[section] : null,
    inProject ? selected.name : null,
  )
  const written = useRef(false)
  useEffect(() => {
    if (path === null) return
    if (addresses.path() !== path) addresses.go(path, written.current ? 'push' : 'replace')
    written.current = true
    addresses.title(title)
  }, [addresses, path, title])
  // Back and forward of the browser lead to the place their address names.
  // biome-ignore lint/correctness/useExhaustiveDependencies: listened again when the projects change.
  useEffect(
    () =>
      addresses.onBack((asked) => {
        const place = placeOf(asked)
        const named = projects.find((project) => project.id === place?.projectId)
        setMisplaced(leadsNowhere(place, named ? offeredTo(named) : null))
        if (!named || !place) return
        setOverview(false)
        setSelectedId(named.id)
        goTo(named, place.section, place.item)
      }),
    [addresses, projects],
  )
  /** What a section has open, and how it says so: the address follows. */
  const itemOf = (project: Project, name: Section) => ({
    at: items[busyKey(project.id, name)] ?? null,
    onAt: (next: string | null) =>
      setItems((known) => ({ ...known, [busyKey(project.id, name)]: next })),
  })

  /** A section of the project in view; `active` is false while it waits out of sight. */
  function sectionView(project: Project, name: Section, active: boolean): ReactNode {
    // Of a shared project the sheet is what the company system published, read from the server.
    if (project.shared && SHEET_PLACES_OF_SERVER.includes(name)) {
      // Who is responsible for a unit sees the indicators only; who works on the project, the
      // figures and the invoices of each code as the server computes them.
      return project.role === 'bu_manager' ? (
        <ServerSheetView api={api} project={project} />
      ) : (
        <ProjectSheetView
          api={shown}
          project={project}
          active={active}
          place="sheet"
          onOpenSection={setTab}
          shared
          {...itemOf(project, 'sheet')}
        />
      )
    }
    if (name === 'today') {
      return (
        <TodayView
          api={apis.today}
          project={project}
          active={active}
          // Of a shared project Claude is asked by the server: never by itself, it is paid by use.
          canJudge={project.shared === true || agent?.available === true}
          autoJudge={!project.shared}
          onOpenSection={setTab}
          onOpenBugs={(filter) => {
            setDashboardFocus({ ...NO_DASHBOARD_FOCUS, filter })
            setTab('dashboard')
          }}
          onAsk={askAbout}
          focus={todayFocus}
          onFocus={setTodayFocus}
          onCount={setTodayCount}
          {...itemOf(project, 'today')}
          // The settings of the page of the day are of a folder: a shared project has none.
          {...(project.shared
            ? {}
            : {
                onOpenSettings: () => {
                  setSettingsPart('today')
                  setTab('sources')
                },
              })}
        />
      )
    }
    if (name === 'ask') {
      return (
        <AskView
          api={apis.ask}
          project={project}
          canCompute={agent?.available === true && agent.computes === true}
          seed={askSeed}
          onSeedUsed={() => setAskSeed(null)}
          canAttach={servedNow.local}
          {...itemOf(project, 'ask')}
          {...(servedNow.sections.includes('deliverables')
            ? {
                onDraft: (next: Handoff) => {
                  setHandoff(next)
                  setTab('deliverables')
                },
              }
            : {})}
        />
      )
    }
    if (name === 'deliverables') {
      return (
        <DeliverablesView
          api={apis.deliverables}
          project={project}
          active={active}
          handoff={handoff}
          onHandoffDone={() => setHandoff(null)}
          {...(project.shared && configures(project)
            ? { onOpenEvidence: () => goTo(project, 'sources', EVIDENCE_PART) }
            : {})}
          {...itemOf(project, 'deliverables')}
        />
      )
    }
    if (name === 'dashboard') {
      return (
        <DashboardView
          api={apis.dashboard}
          project={project}
          active={active}
          canAsk={project.shared === true || agent?.available === true}
          local={!project.shared}
          onOpenSources={() => setTab('sources')}
          onAsk={askAbout}
          focus={dashboardFocus}
          onFocus={setDashboardFocus}
        />
      )
    }
    return (
      <ProjectSheetView
        api={shown}
        project={project}
        active={active}
        place={sheetPlace.current}
        onOpenSection={setTab}
        {...itemOf(project, 'sheet')}
      />
    )
  }

  if (!signedIn) {
    return (
      <SignIn
        api={api}
        session={session}
        error={error}
        reason={reason}
        ended={ended}
        onSignedIn={(next) => {
          setEnded(false)
          setError(null)
          setSession(next)
        }}
      />
    )
  }

  return (
    <div className="shell">
      <a
        className="skip-link"
        href={`#${CONTENT_ID}`}
        onClick={(event) => {
          // The address is the place: the page is reached without changing it.
          event.preventDefault()
          document.getElementById(CONTENT_ID)?.focus()
        }}
      >
        {messages.skipToContent}
      </a>
      <nav className="sidebar" aria-label={messages.projects}>
        <div className="brand">
          <Logo />
          <h1>{messages.brand}</h1>
          <ThemeToggle shown={theme.shown} onChoose={theme.choose} />
        </div>
        <h2>{messages.project}</h2>
        <ProjectSwitcher
          projects={projects}
          selectedId={selectedId}
          onSelect={selectProject}
          {...(served.local
            ? {
                onAdd: () => openDialog('add'),
                onManage: () => openDialog('manage'),
                onOverview: () => setOverview(true),
              }
            : {
                ...(canCreateShared ? { onAdd: () => openDialog('shared') } : {}),
                ...(api.archivedProjects ? { onManage: () => openDialog('manageShared') } : {}),
                onOverview: () => setOverview(true),
              })}
        />
        {selected && !overview && (
          <SectionNav
            current={tab}
            onSelect={openSection}
            offered={servedNow.sections}
            counts={{
              today: { count: todayCount, label: messages.today.countLabel(todayCount) },
            }}
            working={KEPT_SECTIONS.filter((name) => busy.includes(busyKey(selected.id, name)))}
          />
        )}
        <div className="sidebar-foot">
          {session?.identity && (
            <p className="agent">
              <span className="who">{messages.session.signedInAs(session.identity.name)} </span>
              <button type="button" className="quiet" onClick={() => void signOut()}>
                {messages.session.signOut}
              </button>
            </p>
          )}
          {agent?.available && (
            <p className="agent">
              {served.local
                ? messages.agentReady(agent.version)
                : messages.serverModelReady(agent.version)}
            </p>
          )}
        </div>
      </nav>
      <main id={CONTENT_ID} tabIndex={-1}>
        {served.local && <UpdateNotice api={api} />}
        {error && dialog === null && (
          <div className="notice-bar notice-bar-warning">
            <p role="alert">{errorText(error)}</p>
            <CloseButton onClose={() => setError(null)} />
          </div>
        )}
        {misplaced && (
          <div className="notice-bar notice-bar-warning">
            <p role="status">{messages.placeMissing}</p>
            <CloseButton onClose={() => setMisplaced(false)} />
          </div>
        )}
        {backupNotes.length > 0 && (
          <div className="notice-bar">
            <div role="status">
              {backupNotes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
            <CloseButton onClose={() => setBackupNotes([])} />
          </div>
        )}
        {removed && (
          <div className="notice-bar">
            <p role="status">{messages.manage.removed(removed.name)}</p>
            <button type="button" onClick={() => void putBack(removed)}>
              {messages.manage.undo}
            </button>
            <CloseButton onClose={() => setRemoved(null)} />
          </div>
        )}
        {agent?.available === false && (
          <div className="notice-bar notice-bar-warning">
            <p role="alert">
              <strong>
                {served.local ? messages.agentMissingTitle : messages.serverModelMissingTitle}
              </strong>
              . {served.local ? messages.agentMissingBody : messages.serverModelMissingBody}
            </p>
            <button type="button" onClick={checkAgent}>
              {messages.agentRetry}
            </button>
          </div>
        )}
        {overview && (
          <AllProjectsView
            api={api}
            onOpen={(projectId) => {
              selectProject(projectId)
              setTab('today')
            }}
          />
        )}
        {selected ? (
          <div
            className="section-view"
            hidden={overview}
            role="tabpanel"
            id={SECTION_PANEL_ID}
            aria-labelledby={tabId(listedSection(tab))}
          >
            <header className="project-header">
              <div className="page-title">
                <h2 className="eyebrow">{selected.name}</h2>
                <h3 className="page-heading">{SECTION_LABELS[listedSection(tab)]}</h3>
              </div>
              {servedNow.local && (
                <details className="folder-detail">
                  <summary>{messages.shell.folder}</summary>
                  <p className="folder mono">{selected.folder}</p>
                </details>
              )}
            </header>
            <ReadingWaitLine api={api} projectId={selected.id} />
            {assignment === 'not_assigned' && (
              <p className="warning" role="status">
                {messages.assignment.notAssigned}
              </p>
            )}
            {opened.projectId === selected.id &&
              opened.sections.map((name) => (
                <div
                  key={`${selected.id}/${name}`}
                  className="section-view"
                  hidden={name !== section}
                >
                  {sectionView(selected, name, name === section && !overview)}
                </div>
              ))}
            {section === 'sources' && selected.shared && (
              <ServerSettings
                api={api}
                project={selected}
                ownAddress={session?.identity?.email || session?.identity?.username}
                {...itemOf(selected, 'sources')}
              />
            )}
            {section === 'sources' && !selected.shared && (
              <ProjectSettings api={api} project={selected} part={settingsPart} />
            )}
          </div>
        ) : (
          !overview && (
            <NoProjectEngine api={api}>
              {(engineLink) => (
                <div className="notice">
                  <h2>{messages.noProjectTitle}</h2>
                  <p>{served.local ? messages.noProjectBody : messages.noSharedProjectBody}</p>
                  {(served.local || canCreateShared) && (
                    <div className="actions">
                      <button
                        type="button"
                        className="primary"
                        onClick={() => openDialog(served.local ? 'add' : 'shared')}
                      >
                        {messages.addProject}
                      </button>
                    </div>
                  )}
                  {engineLink}
                </div>
              )}
            </NoProjectEngine>
          )
        )}
      </main>
      {reading && <SourceReader api={api} source={reading} onClose={() => setReading(null)} />}
      {dialog === 'add' && (
        <AddProjectDialog
          error={error}
          onClose={closeDialog}
          onAddFolder={() => void addProject()}
          onCreate={(name) => void createProject(name)}
        />
      )}
      {dialog === 'shared' && (
        <NewSharedProjectDialog
          error={error}
          onClose={closeDialog}
          onCreate={(name, codes, archive) => void createSharedProject(name, codes, archive)}
        />
      )}
      {dialog === 'manageShared' && (
        <ManageSharedProjectsDialog
          projects={projects}
          archived={archived}
          error={error}
          onClose={closeDialog}
          onArchive={(project) => void archiveProject(project)}
          onRestore={(project) => void restoreArchived(project)}
        />
      )}
      {dialog === 'manage' && (
        <ManageProjectsDialog
          // Only the folders of this computer are moved, removed and saved from here.
          projects={projects.filter((project) => !project.shared)}
          error={error}
          onClose={closeDialog}
          onRemove={(project) => void removeProject(project)}
          onRelocate={(project) => void relocateProject(project)}
          onSaveBackup={() => void saveBackup()}
          onRestoreBackup={() => void restoreBackup()}
        />
      )}
    </div>
  )
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="quiet" aria-label={messages.close} onClick={onClose}>
      ×
    </button>
  )
}

/** What a restore did, one line for each thing the PM has to know. */
function restoreNotes(outcome: RestoreOutcome): string[] {
  const { restored, alreadyHere, skipped } = outcome
  if (restored.length + alreadyHere.length + skipped.length === 0) return [messages.backup.nothing]
  return [
    ...(restored.length > 0 ? [messages.backup.restored(restored)] : []),
    ...(alreadyHere.length > 0 ? [messages.backup.alreadyHere(alreadyHere)] : []),
    ...(skipped.length > 0 ? [messages.backup.skipped(skipped)] : []),
    ...(restored.length > 0 ? [messages.backup.credentials] : []),
  ]
}
