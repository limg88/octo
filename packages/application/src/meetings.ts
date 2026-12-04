import {
  applyGlossary,
  type BrainySourceConfig,
  beforeFirstDay,
  cleanBrainySource,
  DomainError,
  type GlossaryEntry,
  MEETING_META_FILE,
  MEETING_REPORT_FILE,
  MEETINGS_FOLDER,
  MEETINGS_READING_PATH,
  type MeetingReading,
  type MeetingRow,
  meetingFolderName,
  meetingMeta,
  meetingsReadingNote,
  type Project,
  type ProjectTeam,
  parseMeetingMeta,
  type Reader,
  readMeetingRow,
  type SourceRun,
  type SourceState,
  type StoredMeeting,
} from '@octo/domain'
import type { Clock, MeetingSource, MemoryWriter, ProjectFiles, SourceSettings } from './ports.ts'
import type { ReadingKind, ReadingOptions, ReadingResult, Readings } from './readings.ts'

/** The meetings of a project are in Brainy: any computer that may read them takes the turn. */
const MEETINGS: ReadingKind = { source: 'meetings' }
const SOURCE = 'meetings'

export type MeetingsDeps = {
  settings: SourceSettings
  /** The turns of the readings, between who reads for the same project. */
  readings: Readings
  /** Brainy, as the person the meetings are read as. */
  source: MeetingSource
  files: Pick<ProjectFiles, 'under' | 'readText' | 'remove'>
  writer: Pick<MemoryWriter, 'write'>
  clock: Clock
  /** The people of the project: who the recorder named in part is given their full name. */
  team?: (project: Project) => Promise<ProjectTeam>
  /** The words a recorder hears badly, with their right form: put right as a report enters. */
  glossary?: (project: Project) => Promise<GlossaryEntry[]>
  /** What else of a project came from a meeting, to take away with it: its open points. */
  forget?: (project: Project, meeting: { id: string; folder: string }) => Promise<unknown>
}

/** What the Sources page shows for the meetings of a project. */
export type MeetingsSourceView = {
  config: BrainySourceConfig | null
  /** Where the meetings are written, inside the project folder. */
  targetFolder: string
  /** The last reading. */
  state: SourceState
  /** Who made that reading, when it was made from another computer. */
  readBy: Reader | null
  /** Who is writing the meetings of the project from another computer right now. */
  readingBy: Reader | null
}

export type Meetings = {
  view(project: Project): Promise<MeetingsSourceView>
  /** Null switches the meetings of the project off; what was read stays. */
  save(project: Project, config: BrainySourceConfig | null): Promise<MeetingsSourceView>
  /**
   * Brings in the meetings of the collection of the project that carry its option, and takes
   * away those that no longer do. One reading per project at a time.
   */
  sync(project: Project, options?: ReadingOptions): Promise<SourceRun>
  configured(project: Project): Promise<boolean>
  /** The meetings the project holds, the newest first. */
  imported(project: Project): Promise<StoredMeeting[]>
}

type Skipped = Extract<MeetingReading, { status: 'skipped' }>

/**
 * Where the next reading starts: when the last one asked Brainy, when every row was last looked
 * at, and what was left out, so that the note of the reading is whole after a partial one.
 */
type Cursor = { readAt: string; fullAt: string; skipped: Skipped[] }

/** A change is stamped when its write began: asking from a minute earlier misses none. */
const OVERLAP_MS = 60_000
/**
 * How long the rows changed are enough. After it every row is looked at again: a meeting sent to
 * the trash, or moved out of the collection, leaves no change behind to be asked for.
 */
export const FULL_READING_MS = 24 * 60 * 60 * 1000

function cursorOf(text: string | null): Cursor | null {
  if (text === null) return null
  try {
    const parsed = JSON.parse(text) as Partial<Cursor>
    const dated = typeof parsed.readAt === 'string' && typeof parsed.fullAt === 'string'
    return dated && Array.isArray(parsed.skipped) ? (parsed as Cursor) : null
  } catch {
    // A cursor of another form: the collection is read from the start.
    return null
  }
}

/**
 * The meetings a project holds, the newest first, read from its folder: also where nothing
 * brings meetings in, and they are those another computer shared.
 */
export async function importedMeetings(
  files: Pick<ProjectFiles, 'under' | 'readText'>,
  project: Project,
): Promise<StoredMeeting[]> {
  const found: StoredMeeting[] = []
  for (const path of await files.under(project.folder, MEETINGS_FOLDER)) {
    if (!path.endsWith(`/${MEETING_META_FILE}`)) continue
    const content = await files.readText(project.folder, path)
    const meeting = content === null ? null : parseMeetingMeta(path, content)
    if (meeting) found.push(meeting)
  }
  return found.sort((a, b) => b.started.localeCompare(a.started))
}

/** The meetings of a project as its folder holds them: what is shown where nothing reads Brainy. */
export type HeldMeetings = Pick<Meetings, 'view' | 'configured' | 'imported'>

export function createHeldMeetings(
  deps: Pick<MeetingsDeps, 'settings' | 'readings'> & {
    files: Pick<ProjectFiles, 'under' | 'readText'>
  },
): HeldMeetings {
  const configOf = async (project: Project): Promise<BrainySourceConfig | null> =>
    (await deps.settings.load(project.folder)).brainy
  return {
    async view(project) {
      return {
        config: await configOf(project),
        targetFolder: MEETINGS_FOLDER,
        ...(await deps.readings.view(project, SOURCE)),
      }
    },
    configured: async (project) => (await configOf(project)) !== null,
    imported: (project) => importedMeetings(deps.files, project),
  }
}

export function createMeetings(deps: MeetingsDeps): Meetings {
  const held = createHeldMeetings(deps)
  const { view, imported } = held

  /** Takes a meeting away from the project, with what came from it. */
  async function drop(project: Project, held: StoredMeeting): Promise<void> {
    for (const path of await deps.files.under(project.folder, held.folder)) {
      await deps.files.remove(project.folder, path)
    }
    await deps.forget?.(project, { id: held.id, folder: held.folder })
  }

  /** Writes a meeting in the project: its report as Brainy has it now, and what describes it. */
  async function write(
    project: Project,
    collection: string,
    reading: Extract<MeetingReading, { status: 'complete' }>,
    held: StoredMeeting | undefined,
  ): Promise<'written' | 'unchanged'> {
    const { meeting } = reading
    const report = await deps.source.report(meeting.id)
    const folder = `${MEETINGS_FOLDER}/${meetingFolderName(meeting)}`
    // A meeting whose day or title changed changes folder: the old one would be a second meeting.
    if (held && held.folder !== folder) {
      for (const path of await deps.files.under(project.folder, held.folder)) {
        await deps.files.remove(project.folder, path)
      }
    }
    const heard = (await deps.glossary?.(project)) ?? []
    const outcomes = [
      await deps.writer.write(
        project.folder,
        `${folder}/${MEETING_REPORT_FILE}`,
        applyGlossary(report.text, heard),
      ),
      await deps.writer.write(
        project.folder,
        `${folder}/${MEETING_META_FILE}`,
        meetingMeta(meeting, collection, report),
      ),
    ]
    return outcomes.includes('written') ? 'written' : 'unchanged'
  }

  async function read(
    project: Project,
    config: BrainySourceConfig,
    before: Cursor | null,
  ): Promise<ReadingResult> {
    const now = deps.clock.now()
    const whole = before === null || now.getTime() - Date.parse(before.fullAt) >= FULL_READING_MS
    const after = whole ? null : new Date(Date.parse(before.readAt) - OVERLAP_MS).toISOString()
    const { collection, rows } = await deps.source.list(config, after)
    const team = (await deps.team?.(project).catch(() => null))?.people.map(({ name }) => name)
    const kept = new Map((await imported(project)).map((meeting) => [meeting.id, meeting]))
    const counts = { written: 0, unchanged: 0 }
    const skipped = new Map(whole ? [] : before.skipped.map((skip) => [skip.id, skip]))
    const seen = new Set<string>()

    const one = async (row: MeetingRow): Promise<void> => {
      const reading = readMeetingRow(row, config.project, team)
      const mine = kept.get(row.id.toLowerCase())
      seen.add(row.id.toLowerCase())
      if (reading.status === 'skipped') {
        skipped.set(reading.id, reading)
        // No longer of the project in Brainy: it leaves the project here too.
        if (mine) await drop(project, mine)
        return
      }
      skipped.delete(reading.id)
      if (beforeFirstDay(reading.meeting, config.since)) return
      const same = mine?.editedAt != null && mine.editedAt === reading.meeting.editedAt
      counts[same ? 'unchanged' : await write(project, collection, reading, mine)] += 1
    }
    for (const row of rows) await one(row)

    // Every row was looked at: what the project holds and the collection no longer has is gone.
    if (whole) {
      for (const meeting of kept.values()) {
        if (!seen.has(meeting.id)) await drop(project, meeting)
      }
    }
    const left = [...skipped.values()]
    const note = meetingsReadingNote(collection, config.project, left)
    await deps.writer.write(project.folder, MEETINGS_READING_PATH, note)
    const cursor: Cursor = {
      readAt: now.toISOString(),
      fullAt: whole ? now.toISOString() : before.fullAt,
      skipped: left,
    }
    return { ...counts, cursor: JSON.stringify(cursor) }
  }

  return {
    ...held,

    async save(project, config) {
      const current = await deps.settings.load(project.folder)
      const brainy = config ? cleanBrainySource(config) : null
      await deps.settings.save(project.folder, { ...current, brainy })
      return view(project)
    },

    async sync(project, options = {}) {
      const config = (await deps.settings.load(project.folder)).brainy
      if (!config) throw new DomainError('source_not_configured', SOURCE)
      return deps.readings.run(project, MEETINGS, options, ({ cursor }) =>
        read(project, config, cursorOf(cursor)),
      )
    },
  }
}
