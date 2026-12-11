import type { AgentProgress, TodayView as View } from '@octo/application'
import {
  CLIENT_TRACKER_NAME,
  type HiddenItem,
  type HistoryEntry,
  type HoursPersonFact,
  isToDo,
  type MailJudgement,
  type MailTurn,
  meetingKey,
  type OpenPoint,
  type OpenPointChange,
  type Project,
  TODAY_LIMIT,
  type TodayItem,
  type TodayKind,
  type TodayMark,
  type TodayTarget,
  TRACKER_SOURCE_NAMES,
  type WeekEntry,
  type WeekView,
} from '@octo/domain'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  type ErrorCode,
  type OctoApi,
  type PointConflict as PointConflictOf,
  servedFor,
  type TodayDecisionChoice,
} from './api.ts'
import {
  type BugFilter,
  GROUP_OF,
  NO_TODAY_FOCUS,
  TODAY_GROUPS,
  type TodayFocus,
} from './context.ts'
import { type DataColumn, DataTable } from './DataTable.tsx'
import { Failure } from './Failure.tsx'
import { dateTimeText, messages, progressText } from './messages.ts'
import { PointConflict } from './PointConflict.tsx'
import { RiskRegister } from './RiskRegister.tsx'
import { BusyButton, Waiting } from './Spinner.tsx'
import type { Section } from './sections.ts'
import { TodayAgenda } from './TodayAgenda.tsx'
import { TodayPoints } from './TodayPoints.tsx'
import { prepSummary, TodayPrep } from './TodayPrep.tsx'
import { TodayWeek } from './TodayWeek.tsx'
import {
  ageText,
  asOfText,
  dayText,
  followWhy,
  hoursNotes,
  hoursText,
  nowText,
  personOf,
  shortDayText,
  signalText,
} from './today-text.ts'
import { type ItemAt, useItemAt } from './use-item-at.ts'
import { useReentry } from './use-reentry.ts'
import { useSelection } from './use-selection.ts'

type TodayApi = Pick<
  OctoApi,
  | 'serves'
  | 'todayView'
  | 'decideToday'
  | 'muteTodayKind'
  | 'setMailTurn'
  | 'evaluateToday'
  | 'closeToday'
  | 'cancelEvaluateToday'
  | 'onTodayProgress'
  | 'onSourcesChanged'
  | 'markTodaySeen'
  | 'nextReading'
  | 'fill'
  | 'openEvidence'
  | 'risks'
  | 'proposeRisks'
  | 'acceptRisk'
  | 'dismissRisk'
  | 'addRisk'
  | 'updateRisk'
  | 'placeMeeting'
  | 'addOpenPoint'
  | 'updateOpenPoint'
  | 'confirmOpenPoint'
  | 'resolveOpenPoint'
  | 'openPointHistory'
>

type Props = {
  api: TodayApi
  project: Project
  /** False when Claude Code is not on this computer: nothing is judged, the page still works. */
  canJudge: boolean
  /** False where asking Claude is paid by use: the page asks only when the person says so. */
  autoJudge?: boolean
  onOpenSection: (section: Section) => void
  /** Opens the dashboard on a part of the bugs; without it the dashboard opens as it was. */
  onOpenBugs?: (filter: BugFilter) => void
  /** Takes a question about a signal to «Chiedi», written and not yet asked. */
  onAsk?: (question: string) => void
  /** The filter and the row in view, kept by who shows the page while the PM is elsewhere. */
  focus?: TodayFocus
  onFocus?: (focus: TodayFocus) => void
  /** Opens the settings of the page, kept with those of the project. */
  onOpenSettings?: () => void
  /** Tells how many things the page asks of the PM, each time it is computed. */
  onCount?: (count: number) => void
  /** How long the page stays open before the PM is taken to have looked at it. */
  visitAfterMs?: number
  /** False while the page stays mounted out of sight: nothing is seen, and it reads again after. */
  active?: boolean
} & ItemAt

const text = messages.today
const MINUTE_MS = 60 * 1000
/** A page passed through is not a page looked at: it counts after these seconds. */
const VISIT_AFTER_MS = 5 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MONDAY = 1
const WEEK_DAYS = 7

/** Where a signal is put right, when that is another section of the project. */
const SECTION_OF: Partial<Record<TodayTarget, Section>> = {
  sources: 'sources',
  hours: 'hours',
  forecast: 'forecast',
  dashboard: 'dashboard',
  deliverables: 'deliverables',
}

/** The names the tracker may have among the sources of the page, whichever it is. */
const TRACKER_SOURCES: readonly string[] = [
  CLIENT_TRACKER_NAME,
  ...Object.values(TRACKER_SOURCE_NAMES),
]

/** What the PM just decided of a signal, while it can still be taken back. */
type Decided = { key: string; title: string; state: Exclude<TodayDecisionChoice, 'open'> }

const plusDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** The Monday after a day: the same day a week later when the day is a Monday. */
function nextMonday(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
  return plusDays(day, (MONDAY - weekday + WEEK_DAYS) % WEEK_DAYS || WEEK_DAYS)
}

const pathOf = (item: TodayItem): string | null =>
  'path' in item.facts && typeof item.facts.path === 'string' ? item.facts.path : null

/** The page the PM opens every morning: what to do today, where it comes from, where it is put right. */
type Clash = {
  conflict: PointConflictOf | null
  change: OpenPointChange
  history: HistoryEntry<OpenPoint>[] | null
}

/** The register of the risks, as the address names it. */
const RISKS_ITEM = 'rischi'

export function TodayView({
  api,
  project,
  canJudge,
  autoJudge = true,
  onOpenSection,
  onOpenBugs,
  onAsk,
  focus: givenFocus,
  onFocus,
  onOpenSettings,
  onCount,
  visitAfterMs = VISIT_AFTER_MS,
  active = true,
  at,
  onAt,
}: Props) {
  const [view, setView] = useState<View | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [all, setAll] = useState(false)
  const [later, setLater] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [judging, setJudging] = useState(false)
  const [step, setStep] = useState<AgentProgress | null>(null)
  const [showRisks, setShowRisks] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const [ownFocus, setOwnFocus] = useState<TodayFocus>(NO_TODAY_FOCUS)
  const [decided, setDecided] = useState<Decided | null>(null)
  const [opening, setOpening] = useState<string | null>(null)
  /** Two versions of a point to choose between, then the history of the point. */
  const [clash, setClash] = useState<Clash | null>(null)
  /** The day and project Claude was already asked for by this page: never twice by itself. */
  const asked = useRef<string | null>(null)
  /** The recorded meetings Claude was already asked to read by this page: never twice by itself. */
  const askedClosing = useRef<string | null>(null)
  /** True while Claude works for this page: it is asked one thing at a time. */
  const busy = useRef(false)
  /** The project on the page now: an answer that comes back for another one is dropped. */
  const live = useRef<string | null>(project.id)
  live.current = project.id
  // When the page goes away nothing that comes back is shown; when it is put back, it is again.
  useEffect(() => {
    live.current = project.id
    return () => {
      live.current = null
    }
  }, [project.id])

  const focus = givenFocus ?? ownFocus
  const setFocus = (next: TodayFocus) => {
    setOwnFocus(next)
    onFocus?.(next)
  }

  const [nextReadingAt, setNextReadingAt] = useState<string | null>(null)
  /** The minute it is now: what is said in minutes is said again when it changes. */
  const [minute, setMinute] = useState(() => Date.now())
  /** The project whose page the PM was already taken to have looked at, since it was opened. */
  const visited = useRef<string | null>(null)

  const show = useCallback(
    (next: View) => {
      setView(next)
      onCount?.(next.count)
    },
    [onCount],
  )

  const askNextReading = useCallback(async () => {
    const projectId = project.id
    const result = await api.nextReading()
    if (live.current === projectId && result.ok) setNextReadingAt(result.value)
  }, [api, project.id])

  useEffect(() => {
    const timer = setInterval(() => setMinute(Date.now()), MINUTE_MS)
    return () => clearInterval(timer)
  }, [])

  // The PM is taken to have looked at the page when it stayed open for a while: then what is
  // on it is no longer new. Once when the page opens, and again whenever something is marked.
  useEffect(() => {
    if (view === null || !active) return
    const projectId = project.id
    if (visited.current === projectId && Object.keys(view.marks).length === 0) return
    const timer = setTimeout(() => {
      if (document.visibilityState !== 'visible') return
      visited.current = projectId
      void api.markTodaySeen(projectId)
    }, visitAfterMs)
    return () => clearTimeout(timer)
  }, [api, project.id, view, visitAfterMs, active])

  /** Asks Claude something about the page, one thing at a time, and shows the page it gives back. */
  const askClaude = useCallback(
    async (ask: (projectId: string) => ReturnType<TodayApi['evaluateToday']>) => {
      const projectId = project.id
      busy.current = true
      setJudging(true)
      setStep(null)
      setError(null)
      const result = await ask(projectId)
      busy.current = false
      if (live.current !== projectId) return
      setJudging(false)
      if (result.ok) show(result.value)
      // Stopped by the PM: nothing to explain.
      else if (result.code !== 'agent_cancelled') setError(result.code)
    },
    [project.id, show],
  )
  const evaluate = useCallback(
    (everything: boolean) => askClaude((projectId) => api.evaluateToday(projectId, everything)),
    [api, askClaude],
  )
  const closeDay = useCallback(
    () => askClaude((projectId) => api.closeToday(projectId)),
    [api, askClaude],
  )

  /**
   * Reads the page again. Claude is asked by the page itself once a day for a project, and again
   * in the day each time a mail it has not weighed waits there: at the opening, or after a
   * reading brought it. A recorded meeting it has not read asks it again too.
   */
  const load = useCallback(async () => {
    const projectId = project.id
    const result = await api.todayView(projectId)
    if (live.current !== projectId) return
    if (!result.ok) return setError(result.code)
    show(result.value)
    void askNextReading()
    if (!canJudge || !autoJudge || busy.current) return
    const mark = `${projectId}:${result.value.day}:${result.value.evaluationKey}`
    if (result.value.evaluationDue && asked.current !== mark) {
      asked.current = mark
      // The evaluation of the day reads the recorded meetings too.
      askedClosing.current = `${projectId}:${result.value.closing.key}`
      return void evaluate(false)
    }
    const closingMark = `${projectId}:${result.value.closing.key}`
    if (result.value.closing.unread === 0 || askedClosing.current === closingMark) return
    askedClosing.current = closingMark
    void closeDay()
  }, [api, project.id, show, canJudge, autoJudge, evaluate, closeDay, askNextReading])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new project starts from its own page.
  useEffect(() => {
    setView(null)
    setError(null)
    setAll(false)
    setLater(null)
    setShowRisks(false)
    setShowHidden(false)
    setReading(false)
    setJudging(false)
    setStep(null)
    setDecided(null)
    setOpening(null)
    setOwnFocus(NO_TODAY_FOCUS)
    void load()
  }, [project.id])
  // The register of the risks is a page inside «Oggi»: the address names it.
  useItemAt({ at, onAt }, showRisks ? RISKS_ITEM : null, (item) =>
    setShowRisks(item === RISKS_ITEM),
  )

  useEffect(
    () =>
      api.onSourcesChanged((projectId) => {
        if (projectId === project.id) void load()
      }),
    [api, project.id, load],
  )
  useReentry(active, () => void load())

  useEffect(
    () =>
      api.onTodayProgress((projectId, progress) => {
        if (projectId === project.id) setStep(progress)
      }),
    [api, project.id],
  )

  async function decide(
    item: Pick<Decided, 'key' | 'title'>,
    state: TodayDecisionChoice,
    until: string | null = null,
  ) {
    const projectId = project.id
    setError(null)
    setLater(null)
    const result = await api.decideToday(projectId, item.key, state, until)
    if (live.current !== projectId) return
    if (!result.ok) return setError(result.code)
    show(result.value)
    // What was put away can be taken back with one click, until something else is decided.
    setDecided(state === 'open' ? null : { ...item, state })
    if (state === 'open') setFocus({ ...focus, key: item.key })
  }

  /** The PM's word on whose turn a conversation of the mail is. */
  async function mailTurn(key: string, turn: MailTurn) {
    const projectId = project.id
    setError(null)
    const result = await api.setMailTurn(projectId, key, turn)
    if (live.current !== projectId) return
    if (result.ok) show(result.value)
    else setError(result.code)
  }

  async function mute(kind: TodayKind, muted: boolean) {
    const projectId = project.id
    setError(null)
    const result = await api.muteTodayKind(projectId, kind, muted)
    if (live.current !== projectId) return
    if (result.ok) show(result.value)
    else setError(result.code)
  }

  async function readNow() {
    const projectId = project.id
    setReading(true)
    setError(null)
    const result = await api.fill(projectId)
    if (live.current !== projectId) return
    setReading(false)
    if (!result.ok) setError(result.code)
    await load()
  }

  /** Changes the register of the open points; the page comes back with it. */
  async function changePoints(change: () => ReturnType<TodayApi['addOpenPoint']>) {
    const projectId = project.id
    setError(null)
    const result = await change()
    if (live.current !== projectId) return
    if (result.ok) show(result.value)
    else setError(result.code)
  }

  /**
   * Changes a point. On a shared project somebody may have changed it meanwhile: then nothing was
   * written, and the two versions are shown for the person to choose.
   */
  async function updatePoint(pointId: string, change: OpenPointChange) {
    const projectId = project.id
    setError(null)
    const result = await api.updateOpenPoint(projectId, pointId, change)
    if (live.current !== projectId) return
    if (result.ok) return show(result.value)
    if (result.conflict) setClash({ conflict: result.conflict, change, history: null })
    else setError(result.code)
  }

  /** Keeps one of the two versions shown, then shows the history of the point: who chose what. */
  async function keepVersion(keep: 'mine' | 'theirs') {
    const projectId = project.id
    if (!clash?.conflict || !api.resolveOpenPoint) return
    const { conflict, change } = clash
    const result = await api.resolveOpenPoint(projectId, conflict, change, keep)
    if (live.current !== projectId) return
    // Somebody wrote again while the person chose: the choice is asked again, on what is there.
    if (!result.ok && result.conflict) return setClash({ ...clash, conflict: result.conflict })
    if (!result.ok) {
      setClash(null)
      return setError(result.code)
    }
    show(result.value)
    const history = await api.openPointHistory?.(projectId, conflict.id)
    if (live.current !== projectId) return
    setClash(history?.ok ? { conflict: null, change, history: history.value } : null)
  }

  /** Hands a file of the project to the system; the row says so while the system takes it. */
  async function openFile(key: string, path: string) {
    const projectId = project.id
    setOpening(key)
    const result = await api.openEvidence(projectId, path)
    if (live.current !== projectId) return
    setOpening((current) => (current === key ? null : current))
    if (!result.ok) setError(result.code)
  }

  /** The PM's word on a meeting left aside: of this project, or not. */
  async function place(meetingId: string, where: 'project' | 'other') {
    const projectId = project.id
    setOpening(meetingId)
    setError(null)
    const result = await api.placeMeeting(projectId, meetingId, where)
    if (live.current !== projectId) return
    setOpening((current) => (current === meetingId ? null : current))
    if (result.ok) show(result.value)
    else setError(result.code)
  }

  function open(item: TodayItem) {
    const section = SECTION_OF[item.target]
    const path = pathOf(item)
    if (item.facts.kind === 'bugs_stuck' && onOpenBugs) onOpenBugs('stuck')
    else if (section) onOpenSection(section)
    else if (item.target === 'risks') setShowRisks(true)
    else if (path) void openFile(item.key, path)
  }

  const allItems = view?.items ?? []
  const first = view?.now ?? []
  // What comes first is told once, above: the lists below go on without it.
  const firstKeys = new Set(first.map((entry) => entry.item.key))
  // The meetings of the day have their own place: the agenda, in the order they are held.
  const toDo = allItems.filter(
    (item) => isToDo(item) && !firstKeys.has(item.key) && item.facts.kind !== 'meeting',
  )
  const inGroup =
    focus.group === 'all' ? toDo : toDo.filter((item) => GROUP_OF[item.facts.kind] === focus.group)
  const shown = all ? inGroup : inGroup.slice(0, TODAY_LIMIT)
  const inView = [...first.map((entry) => entry.item), ...shown]
  // The list has always a row in view; a thing that comes first opens under itself when chosen.
  const selectedKey = useSelection(
    shown.map((item) => item.key),
    focus.key,
  )

  if (showRisks) {
    return (
      <RiskRegister
        api={api}
        project={project}
        canJudge={canJudge}
        onBack={() => {
          setShowRisks(false)
          void load()
        }}
      />
    )
  }
  if (view === null) {
    return error ? (
      <Failure code={error} />
    ) : (
      <div className="page-wait">
        <Waiting>{text.loading}</Waiting>
      </div>
    )
  }

  const prepByKey = new Map(view.prep.map((prep) => [prep.key, prep]))
  const alerts = view.items.filter((item) => item.band === 'alert')
  // What the warning on top already says is not said again among the critical things.
  const alertKeys = new Set(alerts.map((item) => item.key))
  const notWarned = (entry: WeekEntry): boolean =>
    entry.what.kind !== 'signal' || !alertKeys.has(entry.what.item.key)
  const week: WeekView = {
    ...view.week,
    ongoing: view.week.ongoing.filter(notWarned),
    coming: view.week.coming.filter(notWarned),
  }
  // A meeting of today is one row: why it comes first is said in the row of the agenda.
  const agendaKeys = new Set(view.agenda.today.map(meetingKey))
  const nowWhy = new Map(first.map((entry) => [entry.item.key, nowText(entry)]))
  const firstRows = first.filter((entry) => !agendaKeys.has(entry.item.key))
  const hasAgenda = view.agenda.today.length + view.agenda.next.meetings.length > 0
  // A source that is a warning already says how old it is: it is not said twice.
  const warned = new Set(
    alerts.flatMap((item) =>
      item.facts.kind === 'source'
        ? [item.facts.source]
        : item.facts.kind === 'tracker_old'
          ? TRACKER_SOURCES
          : [],
    ),
  )
  const fresh = view.freshness.filter((entry) => !warned.has(entry.source))
  const freshLine = (entry: (typeof fresh)[number]): string =>
    `${entry.source}: ${entry.readAt ? dateTimeText(entry.readAt) : text.freshnessNever}`
  const freshLines = fresh.map(freshLine)
  // With many sources the line is not read: the one read longest ago says how old the page is,
  // and each of them is a pointer away.
  const oldest = [...fresh].sort((a, b) => (a.readAt ?? '').localeCompare(b.readAt ?? ''))[0]
  const freshShort =
    oldest === undefined
      ? []
      : fresh.length === 1
        ? [freshLine(oldest)]
        : [
            text.freshnessOldest(
              fresh.length,
              oldest.source,
              oldest.readAt ? dateTimeText(oldest.readAt) : text.freshnessNever,
            ),
          ]
  // What the week already tells as critical is not told again as only watched.
  const inWeek = new Set(
    [...view.week.ongoing, ...view.week.coming].flatMap((entry) =>
      entry.what.kind === 'signal' ? [entry.what.item.key] : [],
    ),
  )
  const watched = view.items.filter(
    (item) =>
      item.band === 'watch' &&
      !firstKeys.has(item.key) &&
      !inWeek.has(item.key) &&
      item.facts.kind !== 'risk',
  )
  const groups = TODAY_GROUPS.map((group) => ({
    group,
    count: toDo.filter((item) => GROUP_OF[item.facts.kind] === group).length,
  })).filter((entry) => entry.count > 0)
  // What was read in a mail, and the mail that is only followed, are counted apart from what
  // the PM put away themselves.
  const byClaude = view.hiddenItems.filter(
    (hidden) => hidden.state === 'claude' || hidden.state === 'resolved',
  ).length
  const followed = view.hiddenItems.filter((hidden) => hidden.state === 'followed').length
  const selected = shown.find((item) => item.key === selectedKey) ?? null
  const watchActions = {
    marks: view.marks,
    onOpen: open,
    onMute: (item: TodayItem) =>
      void decide({ key: item.key, title: signalText(item).title }, 'muted'),
  }
  const select = (key: string) => {
    setLater(null)
    setFocus({ ...focus, key })
  }
  /** The signal in view with everything the PM can do about it, wherever it is shown. */
  const detailOf = (item: TodayItem) => (
    <SignalDetail
      item={item}
      day={view.day}
      sprintEnd={view.sprintEnd}
      judging={judging}
      opening={opening === item.key}
      choosingLater={later === item.key}
      onOpen={() => open(item)}
      onAsk={onAsk}
      onNotMine={() => void mailTurn(item.key, 'not_mine')}
      onDecide={(state, until) =>
        void decide({ key: item.key, title: signalText(item).title }, state, until)
      }
      onAskLater={() => setLater(later === item.key ? null : item.key)}
      onPoint={
        [...view.points.queued, ...view.points.others].some(
          (entry) => entry.point.signalKey === item.key,
        )
          ? undefined
          : () =>
              void changePoints(() =>
                api.addOpenPoint(project.id, {
                  title: signalText(item).title,
                  signal: { key: item.key, kind: item.facts.kind },
                }),
              )
      }
    />
  )

  return (
    <section className="today" aria-label={messages.todayTab} aria-busy={reading || undefined}>
      <header className="today-head">
        <div className="today-day">
          <h3>{text.title(dayText(view.day))}</h3>
          {(nextReadingAt !== null || fresh.length > 0) && (
            <p className="hint today-freshness" title={freshLines.join('\n')}>
              {[
                ...(nextReadingAt === null
                  ? []
                  : [
                      text.nextReading(Math.ceil((Date.parse(nextReadingAt) - minute) / MINUTE_MS)),
                    ]),
                ...freshShort,
              ].join(' · ')}
            </p>
          )}
        </div>
        <div className="actions">
          <button type="button" onClick={() => setShowRisks(true)}>
            {messages.risks.title}
          </button>
          {/* Where the sources are read by a server at its hours, no reading is asked from here. */}
          {servedFor(api, project.id, 'fill') && (
            <BusyButton
              busy={reading}
              busyLabel={messages.wait.reading}
              onClick={() => void readNow()}
            >
              {text.readNow}
            </BusyButton>
          )}
        </div>
      </header>
      {reading && (
        <p className="hint" role="status">
          {text.refreshing}
        </p>
      )}
      {error && <Failure code={error} onOpen={onOpenSection} />}

      {alerts.map((item) => {
        const words = signalText(item)
        return (
          <div key={item.key} className="notice-bar notice-bar-warning">
            <p role="alert">
              <strong>{words.title}.</strong> {words.detail}
            </p>
            <button type="button" onClick={() => open(item)}>
              {text.open[item.target]}
            </button>
          </div>
        )
      })}

      {decided && (
        <div className="notice-bar">
          <p role="status">{text.decided[decided.state](decided.title)}</p>
          <button type="button" onClick={() => void decide(decided, 'open')}>
            {text.undo}
          </button>
        </div>
      )}

      {clash && (
        <PointConflict
          conflict={clash.conflict}
          history={clash.history}
          onKeep={(keep) => void keepVersion(keep)}
          onClose={() => setClash(null)}
        />
      )}

      <TodayPoints
        brief={view.points}
        day={view.day}
        closing={view.closing}
        canJudge={canJudge}
        judging={judging}
        onClose={() => void closeDay()}
        onAdd={(point) => void changePoints(() => api.addOpenPoint(project.id, point))}
        onUpdate={(pointId, change) => void updatePoint(pointId, change)}
        onConfirm={(pointId, resolved) =>
          void changePoints(() => api.confirmOpenPoint(project.id, pointId, resolved))
        }
        onOpenFile={(key, path) => void openFile(key, path)}
      />

      {(firstRows.length > 0 || hasAgenda) && (
        <section className="today-part" aria-label={text.now}>
          <h4 className="today-title" title={text.nowHint}>
            {text.now}
            <span className="today-count">{view.agenda.today.length + firstRows.length}</span>
          </h4>
          <div className="grouped">
            <TodayAgenda
              agenda={view.agenda}
              now={minute}
              opening={opening}
              onOpen={(key, path) => void openFile(key, path)}
              mark={(meeting) => nowWhy.get(meetingKey(meeting)) ?? null}
              summary={(meeting) => {
                const prep = prepByKey.get(meetingKey(meeting))
                return prep ? prepSummary(prep) : null
              }}
            >
              {(meeting) => {
                const prep = prepByKey.get(meetingKey(meeting))
                return prep ? (
                  <TodayPrep
                    meeting={meeting}
                    prep={prep}
                    judging={judging}
                    onOpenFile={(key, path) => void openFile(key, path)}
                    onOpen={open}
                  />
                ) : null
              }}
            </TodayAgenda>
            {firstRows.length > 0 && (
              <ul className="entries today-now-rows" aria-label={text.nowList}>
                {firstRows.map((entry) => (
                  <li key={entry.item.key}>
                    <SignalRow
                      item={entry.item}
                      mark={view.marks[entry.item.key]}
                      why={nowText(entry)}
                      selected={entry.item.key === focus.key}
                      judging={judging}
                      onSelect={() =>
                        entry.item.key === focus.key
                          ? setFocus({ ...focus, key: null })
                          : select(entry.item.key)
                      }
                    />
                    {entry.item.key === focus.key && (
                      <section className="today-now-detail" aria-label={text.detailTitle}>
                        {detailOf(entry.item)}
                      </section>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {view.nowSummary.length > 0 && (
            <details className="today-now-summary" aria-label={text.nowSummary}>
              <summary className="eyebrow today-now-why">{text.nowSummary}</summary>
              {view.nowSummary.map((sentence) => (
                <p key={sentence.key}>
                  {sentence.text}{' '}
                  <button
                    type="button"
                    className="quiet"
                    title={`«${sentence.quote}»`}
                    aria-label={`${text.nowSource}: ${sentence.path}`}
                    onClick={() => void openFile(sentence.key, sentence.path)}
                  >
                    {text.nowSource}
                  </button>
                </p>
              ))}
            </details>
          )}
        </section>
      )}

      <h4 className="today-title">
        {text.toDo}
        {toDo.length > 0 && (
          <span className="today-count">{text.toDoCount(shown.length, inGroup.length)}</span>
        )}
      </h4>
      {view.items.length === 0 ? (
        <p className="today-empty">{text.nothing}</p>
      ) : inView.length === 0 ? (
        <p className="today-empty">{text.nothingToDo}</p>
      ) : (
        <>
          {groups.length > 1 && (
            <fieldset className="chips" aria-label={text.filters}>
              <FilterChip
                label={text.filterAll}
                count={toDo.length}
                pressed={focus.group === 'all'}
                onPress={() => setFocus({ ...focus, group: 'all' })}
              />
              {groups.map(({ group, count }) => (
                <FilterChip
                  key={group}
                  label={text.groups[group]}
                  count={count}
                  pressed={focus.group === group}
                  onPress={() => setFocus({ ...focus, group })}
                />
              ))}
            </fieldset>
          )}
          <div className="split">
            <div className="split-list">
              {shown.length === 0 ? (
                <p className="today-empty">
                  {toDo.length === 0 ? text.nothingElse : text.noneInFilter}
                </p>
              ) : (
                <ul className="entries" aria-label={text.list}>
                  {shown.map((item) => (
                    <li key={item.key}>
                      <SignalRow
                        item={item}
                        mark={view.marks[item.key]}
                        selected={item.key === selectedKey}
                        judging={judging}
                        onSelect={() => select(item.key)}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {inGroup.length > TODAY_LIMIT && (
                <button type="button" className="quiet" onClick={() => setAll(!all)}>
                  {all ? text.fewer : text.more(inGroup.length - TODAY_LIMIT)}
                </button>
              )}
            </div>
            <section className="panel split-detail" aria-label={text.detailTitle}>
              {selected ? (
                detailOf(selected)
              ) : (
                <p className="hint panel-body">{messages.detail.none}</p>
              )}
            </section>
          </div>
        </>
      )}

      <TodayWeek week={week} onOpen={open} onOpenRisks={() => setShowRisks(true)} />

      {watched.length > 0 && (
        <section className="today-part" aria-label={text.watch}>
          <h4 className="today-title">
            {text.watch}
            <span className="today-count">{watched.length}</span>
          </h4>
          <WatchList label={text.watch} items={watched} {...watchActions} />
        </section>
      )}

      {view.muteOffers.length === 1 &&
        view.muteOffers.map((kind) => (
          <div key={kind} className="notice-bar">
            <p role="status">{text.muteOffer(text.kinds[kind])}</p>
            <button type="button" onClick={() => void mute(kind, true)}>
              {text.muteKind}
            </button>
          </div>
        ))}
      {/* Several kinds at once are one notice, not a notice each. */}
      {view.muteOffers.length > 1 && (
        <div className="notice-bar notice-bar-wrap">
          <p role="status">{text.muteOffers}</p>
          {view.muteOffers.map((kind) => (
            <button
              key={kind}
              type="button"
              aria-label={text.muteKindNamed(text.kinds[kind])}
              onClick={() => void mute(kind, true)}
            >
              {text.kinds[kind]}
            </button>
          ))}
        </div>
      )}
      {view.resolvedToday.length > 0 && (
        <p className="hint" role="status">
          {text.resolvedToday(
            view.resolvedToday.length,
            [...new Set(view.resolvedToday.map((kind) => text.kinds[kind]))].join(', '),
          )}
        </p>
      )}
      {(view.hiddenItems.length > 0 || view.mutedKinds.length > 0) && (
        <>
          <div className="actions">
            <button
              type="button"
              className="quiet"
              aria-expanded={showHidden}
              onClick={() => setShowHidden(!showHidden)}
            >
              {text.hiddenButton(view.hiddenItems.length - byClaude - followed, byClaude, followed)}
            </button>
          </div>
          {showHidden && (
            <HiddenList
              items={view.hiddenItems}
              mutedKinds={view.mutedKinds}
              onRestore={(item) =>
                void decide({ key: item.key, title: signalText(item).title }, 'open')
              }
              onMine={(item) => void mailTurn(item.key, 'mine')}
              onUnmute={(kind) => void mute(kind, false)}
            />
          )}
        </>
      )}

      {view.toAssign.length > 0 && (
        <details className="today-aside">
          <summary>{text.aside.title(view.toAssign.length)}</summary>
          <p className="hint">{text.aside.hint}</p>
          <ul className="today-muted" aria-label={text.aside.list}>
            {view.toAssign.map((meeting) => (
              <li key={meeting.id} className="today-aside-row">
                <span>
                  <strong>{meeting.title}</strong>{' '}
                  <span className="hint">
                    {dateTimeText(meeting.start)} · {text.aside.invited}
                    {meeting.said && meeting.said.place !== 'project' && (
                      <>
                        {' '}
                        · {text.aside.claude[meeting.said.place]}
                        {meeting.said.reason !== '' && ` («${meeting.said.reason}»)`}
                      </>
                    )}
                    {meeting.outside && <> · {text.aside.outside}</>}
                  </span>
                </span>
                <span className="actions">
                  <BusyButton
                    className="quiet"
                    busy={opening === meeting.id}
                    busyLabel={messages.wait.assigning}
                    onClick={() => void place(meeting.id, 'project')}
                  >
                    {text.aside.mine}
                  </BusyButton>
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => void place(meeting.id, 'other')}
                  >
                    {text.aside.notMine}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Judgement
        view={view}
        canJudge={canJudge}
        judging={judging}
        step={step}
        hasMail={view.items.some((item) => item.facts.kind === 'mail_reply')}
        onUpdate={() => void evaluate(false)}
        onAll={() => void evaluate(true)}
        onStop={() => void api.cancelEvaluateToday(project.id)}
        onOpenSettings={onOpenSettings}
      />
    </section>
  )
}

function FilterChip(props: {
  label: string
  count: number
  pressed: boolean
  onPress: () => void
}) {
  return (
    <button
      type="button"
      className={props.pressed ? 'chip chip-selected' : 'chip'}
      aria-pressed={props.pressed}
      onClick={props.onPress}
    >
      {props.label} <span className="chip-count">{props.count}</span>
    </button>
  )
}

/** The kinds that name the source a signal comes from: only these are marked in blue. */
const SOURCE_KINDS: ReadonlySet<TodayKind> = new Set([
  'meeting',
  'mail_reply',
  'mail_follow',
  'mail_waiting',
])

function KindMark({ kind }: { kind: TodayKind }) {
  return (
    <span className={SOURCE_KINDS.has(kind) ? 'pill pill-source' : 'pill'}>{text.kinds[kind]}</span>
  )
}

/** What is only watched, a row each: what it is, what is known of it, the ways out. */
function WatchList(props: {
  label: string
  items: TodayItem[]
  marks: View['marks']
  onOpen: (item: TodayItem) => void
  onMute: (item: TodayItem) => void
}) {
  return (
    <ul className="entries" aria-label={props.label}>
      {props.items.map((item) => {
        const words = signalText(item)
        const mark = props.marks[item.key]
        return (
          <li key={item.key} className="list-row">
            <span className="list-row-text">
              {mark && <span className="pill pill-new">{text.marks[mark]}</span>}{' '}
              <strong>{words.title}</strong>
              {words.detail !== '' && <span className="hint"> · {words.detail}</span>}
            </span>
            <button type="button" className="quiet" onClick={() => props.onOpen(item)}>
              {text.open[item.target]}
            </button>
            <button
              type="button"
              className="quiet"
              aria-label={`${text.mute}: ${words.title}`}
              onClick={() => props.onMute(item)}
            >
              ×
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** One thing to do in the list: what it is, where it comes from, how long it has waited. */
function SignalRow(props: {
  item: TodayItem
  /** Why the signal comes first now, when it does: said before anything else. */
  why?: string
  /** What changed in it since the PM last looked at the page. */
  mark?: TodayMark | undefined
  selected: boolean
  judging: boolean
  onSelect: () => void
}) {
  const { item } = props
  const judgement = item.facts.kind === 'mail_reply' ? item.facts.judgement : null
  // Why it is here comes before what it is; without a why, what it is leads the row.
  const why = props.why ?? (item.dueBecause ? text.dueShort[item.dueBecause] : undefined)
  const kind = <KindMark kind={item.facts.kind} />
  const facts = [
    ...[ageText(item)].filter((age) => age !== ''),
    ...(judgement ? [`Claude: ${text.judgement.importance[judgement.importance]}`] : []),
    ...(item.facts.kind === 'mail_reply' && !judgement && props.judging ? [text.judging] : []),
  ]
  return (
    <button
      type="button"
      className={props.selected ? 'entry list-row entry-selected' : 'entry list-row'}
      aria-pressed={props.selected}
      onClick={props.onSelect}
    >
      <span className="list-row-lead">
        {props.mark && <span className="pill pill-new">{text.marks[props.mark]}</span>}
        {why === undefined ? kind : <span className="pill pill-warning">{why}</span>}
      </span>
      <span className="list-row-text">
        <strong className="entry-title">{signalText(item).title}</strong>
        {facts.length > 0 && <span className="hint"> · {facts.join(' · ')}</span>}
      </span>
      {why !== undefined && kind}
    </button>
  )
}

/** What was put away, to be read and taken back: the signals, then the kinds not shown at all. */
function HiddenList(props: {
  items: HiddenItem[]
  mutedKinds: TodayKind[]
  onRestore: (item: TodayItem) => void
  /** Takes back a mail Claude keeps away: the PM says it is theirs. */
  onMine: (item: TodayItem) => void
  onUnmute: (kind: TodayKind) => void
}) {
  /** The states of a mail that is away without the PM having said so: taken back as theirs. */
  const notByPm = (hidden: HiddenItem): boolean =>
    hidden.state === 'claude' || hidden.state === 'resolved' || hidden.state === 'followed'
  const judgementOf = (hidden: HiddenItem): MailJudgement | null =>
    hidden.item.facts.kind === 'mail_reply' || hidden.item.facts.kind === 'mail_follow'
      ? hidden.item.facts.judgement
      : null
  /**
   * Why a mail is away when the PM did not say so: Claude's words and those of the mail, the
   * words of the answer of a colleague, or why it is only followed.
   */
  const whyOf = (hidden: HiddenItem): string | null => {
    const judged = judgementOf(hidden)
    if (hidden.state === 'claude' && judged) return text.hiddenWhy(judged.reason, judged.quote)
    if (hidden.state === 'resolved' && judged?.resolution) {
      return text.hiddenResolvedWhy(judged.resolution.quote)
    }
    return hidden.state === 'followed' && hidden.item.facts.kind === 'mail_follow'
      ? followWhy(hidden.item.facts)
      : null
  }
  const stateText = (hidden: HiddenItem): string => {
    if (hidden.state === 'later') {
      return text.hiddenStates.later(hidden.until ? shortDayText(hidden.until) : null)
    }
    if (hidden.state === 'resolved') {
      return text.hiddenStates.resolved(personOf(judgementOf(hidden)?.resolution?.by ?? ''))
    }
    return text.hiddenStates[hidden.state]
  }
  const columns: DataColumn<HiddenItem>[] = [
    {
      key: 'what',
      label: text.hiddenWhat,
      cell: (hidden) => {
        const why = whyOf(hidden)
        return (
          <>
            <strong>{signalText(hidden.item).title}</strong>
            {why !== null && <span className="hint"> {why}</span>}
          </>
        )
      },
      sort: (hidden) => signalText(hidden.item).title,
      text: (hidden) => signalText(hidden.item).title,
    },
    {
      key: 'state',
      label: text.hiddenState,
      width: '24%',
      cell: stateText,
      sort: stateText,
      text: stateText,
    },
    {
      key: 'since',
      label: text.hiddenSince,
      width: '120px',
      cell: (hidden) => shortDayText(hidden.at),
      sort: (hidden) => hidden.at,
      text: (hidden) => shortDayText(hidden.at),
    },
    {
      key: 'actions',
      label: '',
      name: text.hiddenActions,
      kind: 'actions',
      width: '120px',
      cell: (hidden) => (
        <button
          type="button"
          className="quiet"
          aria-label={`${text.restore}: ${signalText(hidden.item).title}`}
          title={notByPm(hidden) ? text.restoreMailHint : undefined}
          onClick={() =>
            notByPm(hidden) ? props.onMine(hidden.item) : props.onRestore(hidden.item)
          }
        >
          {text.restore}
        </button>
      ),
    },
  ]
  return (
    <section className="today-hidden" aria-label={text.hiddenTitle}>
      {props.items.length === 0 ? (
        <p className="hint">{text.hiddenNone}</p>
      ) : (
        <DataTable
          label={text.hiddenTitle}
          columns={columns}
          rows={props.items}
          rowKey={(hidden) => hidden.item.key}
        />
      )}
      {props.mutedKinds.length > 0 && (
        <>
          <h5 className="today-title">{text.mutedTitle}</h5>
          <ul className="today-muted" aria-label={text.mutedTitle}>
            {props.mutedKinds.map((kind) => (
              <li key={kind}>
                <span>{text.kinds[kind]}</span>
                <button
                  type="button"
                  className="quiet"
                  aria-label={`${text.unmute}: ${text.kinds[kind]}`}
                  onClick={() => props.onUnmute(kind)}
                >
                  {text.unmute}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** The people whose hours do not add up: what each wrote, and what the tracker says. */
const HOURS_COLUMNS: DataColumn<HoursPersonFact>[] = [
  { key: 'person', label: text.hoursPerson, cell: (person) => person.person },
  {
    key: 'timesheet',
    label: text.hoursTimesheet,
    kind: 'number',
    cell: (person) =>
      person.status === 'no_timesheet' ? (
        <span className="hint">{text.hoursNoTimesheet}</span>
      ) : (
        hoursText(person.timesheetHours)
      ),
  },
  {
    key: 'tracker',
    label: text.hoursTracker,
    kind: 'number',
    cell: (person) =>
      person.status === 'no_worklog' ? (
        <span className="hint">{text.hoursNoWorklog}</span>
      ) : (
        hoursText(person.worklogHours)
      ),
  },
]

type DetailProps = {
  item: TodayItem
  day: string
  /** The last day of the sprint, when it is still to come: a day to put things off until. */
  sprintEnd: string | null
  judging: boolean
  opening: boolean
  choosingLater: boolean
  onOpen: () => void
  onAsk: ((question: string) => void) | undefined
  /** Says the conversation of this mail is not the PM's to answer. */
  onNotMine: () => void
  onDecide: (state: TodayDecisionChoice, until?: string | null) => void
  onAskLater: () => void
  /** Opens a point from the signal; absent when one is already open on it. */
  onPoint: (() => void) | undefined
}

/** The signal in view: why it is here, what it stands on, and what the PM can do about it. */
function SignalDetail(props: DetailProps) {
  const { item, day } = props
  const [laterDay, setLaterDay] = useState('')
  const tomorrow = plusDays(day, 1)
  const words = signalText(item)
  const facts = item.facts
  const asOf = asOfText(item)
  const returned = item.returned
  return (
    <>
      <div className="panel-head">
        <span className="eyebrow">{text.computed}</span>
        <KindMark kind={facts.kind} />
      </div>
      <div className="panel-body">
        <h4 className="detail-title">{words.title}</h4>
        {facts.kind === 'hours' && facts.people.length > 0 ? (
          <>
            <DataTable
              label={text.hoursPeople}
              columns={HOURS_COLUMNS}
              rows={facts.people}
              rowKey={(person) => person.person}
            />
            {(hoursNotes(facts).length > 0 || asOf !== '') && (
              <p className="hint">{[...hoursNotes(facts), asOf].filter(Boolean).join(' · ')}</p>
            )}
          </>
        ) : (
          <p className="today-item-detail">
            {words.detail}
            {asOf !== '' && <span className="hint"> · {asOf}</span>}
          </p>
        )}
        {item.dueBecause && (
          <p className="box box-warning">
            <strong>{text.dueShort[item.dueBecause]}.</strong> {text.because[item.dueBecause]}
          </p>
        )}
        {returned && (
          <p className="hint" role="note">
            {returned.why === 'later'
              ? text.returned.later
              : returned.why === 'still'
                ? text.returned.still(shortDayText(returned.since))
                : returned.why === 'new_mail'
                  ? text.returned.newMail
                  : text.returned.worse(returned.was, returned.now)}
          </p>
        )}
        {facts.kind === 'mail_reply' && (
          <div className="box today-judgement">
            {facts.judgement ? (
              <>
                <p>
                  <strong>{text.judgement.title}:</strong>{' '}
                  {text.judgement.importance[facts.judgement.importance]}. {facts.judgement.reason}
                </p>
                <blockquote>«{facts.judgement.quote}»</blockquote>
                <p>
                  <span
                    className={
                      facts.judgement.quoteVerified ? 'badge badge-ok' : 'badge badge-warning'
                    }
                  >
                    {facts.judgement.quoteVerified
                      ? text.judgement.verified
                      : text.judgement.unverified}
                  </span>
                  {facts.judgement.deadline && (
                    <span className="hint">
                      {' '}
                      {text.judgement.deadline(dayText(facts.judgement.deadline))}
                    </span>
                  )}
                </p>
              </>
            ) : props.judging ? (
              <Waiting>{text.judging}</Waiting>
            ) : (
              <span className="hint">
                {text.judgement.title}: {text.judgement.none}
              </span>
            )}
          </div>
        )}
        <div className="actions today-item-actions">
          <BusyButton
            className="primary"
            busy={props.opening}
            busyLabel={messages.wait.opening}
            onClick={props.onOpen}
          >
            {text.open[item.target]}
          </BusyButton>
          {facts.kind === 'mail_reply' && props.onAsk && (
            <button
              type="button"
              onClick={() => props.onAsk?.(text.mailSeed(personOf(facts.from), facts.subject))}
            >
              {text.askAboutMail}
            </button>
          )}
          <button type="button" onClick={() => props.onDecide('done')}>
            {text.done}
          </button>
        </div>
        <div className="actions today-decisions">
          <button
            type="button"
            className="quiet"
            aria-expanded={props.choosingLater}
            onClick={props.onAskLater}
          >
            {text.later}
          </button>
          {facts.kind === 'mail_reply' && (
            <button
              type="button"
              className="quiet"
              title={text.notMineHint}
              onClick={props.onNotMine}
            >
              {text.notMine}
            </button>
          )}
          {props.onPoint && (
            <button
              type="button"
              className="quiet"
              title={text.points.fromSignalHint}
              onClick={props.onPoint}
            >
              {text.points.fromSignal}
            </button>
          )}
          <button type="button" className="quiet" onClick={() => props.onDecide('muted')}>
            {facts.kind === 'mail_reply' ? text.noAnswerNeeded : text.mute}
          </button>
        </div>
        {props.choosingLater && (
          <fieldset className="actions today-later">
            <legend className="hint">{text.laterTitle}</legend>
            <button type="button" onClick={() => props.onDecide('later', tomorrow)}>
              {text.laterTomorrow}
            </button>
            <button type="button" onClick={() => props.onDecide('later', nextMonday(day))}>
              {text.laterMonday}
            </button>
            <button type="button" onClick={() => props.onDecide('later', plusDays(day, WEEK_DAYS))}>
              {text.laterWeek}
            </button>
            {props.sprintEnd && (
              <button type="button" onClick={() => props.onDecide('later', props.sprintEnd)}>
                {text.laterSprintEnd(shortDayText(props.sprintEnd))}
              </button>
            )}
            <label className="today-later-date">
              <span className="hint">{text.laterDate}</span>
              <input
                type="date"
                min={tomorrow}
                value={laterDay}
                onChange={(event) => setLaterDay(event.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={laterDay < tomorrow}
              onClick={() => props.onDecide('later', laterDay)}
            >
              {text.laterDateConfirm}
            </button>
            <button type="button" className="quiet" onClick={props.onAskLater}>
              {text.laterCancel}
            </button>
          </fieldset>
        )}
      </div>
    </>
  )
}

type JudgementProps = {
  view: View
  canJudge: boolean
  judging: boolean
  step: AgentProgress | null
  hasMail: boolean
  onUpdate: () => void
  onAll: () => void
  onStop: () => void
  /** Opens the settings of the page; absent where there are none to open. */
  onOpenSettings: (() => void) | undefined
}

/** What Claude judged, apart from what the code computed: when, with which model, and how to ask again. */
function Judgement({ view, canJudge, judging, step, hasMail, ...actions }: JudgementProps) {
  const { at, model } = view.evaluation
  const settings = actions.onOpenSettings && (
    <button type="button" className="quiet" onClick={actions.onOpenSettings}>
      {text.settings}
    </button>
  )
  if (!hasMail && at === null && !judging) {
    return settings ? <div className="actions">{settings}</div> : null
  }
  return (
    <aside className="today-evaluation" aria-label={text.judgement.title}>
      <div className="list-row">
        <strong className="list-row-text">
          {at ? text.judgement.when(dateTimeText(at), model) : text.judgement.never}
        </strong>
        {judging ? (
          <>
            <Waiting>{step ? progressText(step) : text.judgement.running}</Waiting>
            <button type="button" onClick={actions.onStop}>
              {text.judgement.stop}
            </button>
          </>
        ) : (
          canJudge && (
            <>
              <button type="button" onClick={actions.onUpdate}>
                {text.judgement.update}
              </button>
              {hasMail && at !== null && (
                <button type="button" className="quiet" onClick={actions.onAll}>
                  {text.judgement.all}
                </button>
              )}
            </>
          )
        )}
      </div>
      <div className="list-row today-evaluation-more">
        <details>
          <summary className="hint">{text.judgement.details}</summary>
          <p className="hint">{text.judgement.explain}</p>
          <p className="hint">{text.judgement.filterToo}</p>
          <p className="hint">{text.judgement.risksToo}</p>
        </details>
        {settings}
      </div>
    </aside>
  )
}
