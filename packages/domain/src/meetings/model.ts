import { fullNameAmong, namedPeople } from '../attends.ts'
import { DomainError } from '../errors.ts'
import { OCTO_FOLDER } from '../extracted-document.ts'
import { documentHeader, slugOf } from '../mail/document.ts'
import { PRODUCT_TIME_ZONE, romeDateString, romeInstant } from '../rome-time.ts'
import { startOfDay } from '../sources.ts'

/**
 * How the meetings reach a project: from the collection of its own space in Brainy. Every
 * client has a space, shared with its own group; the archive the recorder publishes to holds
 * the meetings of everybody, and Octo moves into the space those of the project.
 */
export type BrainySourceConfig = {
  workspaceId: string
  /** The space of the client: a top-level page of the workspace, shared with its group. */
  spaceId: string
  /** The collection of the space the meetings of the project are read from. */
  collectionId: string
  /** The collection the recorder publishes to, when the meetings are sorted from there. */
  archiveCollectionId: string | null
  /** The option of `Project` that names this project in Brainy. */
  project: string
  /** The first day taken, `YYYY-MM-DD`; null takes every meeting the collection holds. */
  since: string | null
}

/** How the documents reach a project: from its collection in Galley. */
export type GalleySourceConfig = {
  collectionId: string
  /** The name Galley gave the collection when it was chosen: what the page calls it. */
  name?: string | undefined
}

/** Where Octo keeps the meetings of a project, one folder each. */
export const MEETINGS_FOLDER = `${OCTO_FOLDER}/riunioni`
/** What the last reading left out and why, for the PM to read. */
export const MEETINGS_READING_PATH = `${MEETINGS_FOLDER}/_lettura.md`
export const MEETING_META_FILE = '_meta.md'
export const MEETING_REPORT_FILE = 'report.md'
/**
 * The transcript is never kept in the folder of the project: it is read from Brainy into the
 * view a run of Claude is given, under this name, and goes with that view.
 */
export const MEETING_TRANSCRIPT_FILE = 'transcript.md'
/** The files a meeting can have beside its `_meta.md`. */
export const MEETING_TEXT_FILES = [MEETING_TRANSCRIPT_FILE, MEETING_REPORT_FILE] as const

/** A row of the collection of meetings, as Brainy gives it: text, nothing interpreted. */
export type MeetingRow = {
  id: string
  url: string
  title: string
  /** `Date`: the day, `YYYY-MM-DD`. */
  day: string
  /** `Time`: the hour on a clock in Italy, `HH:MM`, with no zone. */
  time: string
  /** `Duration (min)`. */
  minutes: string
  /** `Project`: the option chosen, empty when none. */
  project: string
  /** `People`: names separated by commas, with made-up names for the voices nobody knows. */
  people: string
  summary: string
  /** When the row or its page last changed. */
  editedAt: string | null
}

/** A meeting of Brainy, as far as Octo needs to know. */
export type RecordedMeeting = {
  id: string
  title: string
  /** When it started, as an instant. */
  started: string
  timezone: string
  durationSeconds: number
  /** The people the recorder names; empty when it names nobody. */
  participants: string[]
  /** The page of the meeting in Brainy. */
  url: string
  summary: string
  editedAt: string | null
}

/** The page of a meeting: its report, which revision of it, and where its transcript is. */
export type MeetingReport = {
  text: string
  /** Changes whenever the page changes: a different one is a report written again. */
  revision: string | null
  /** The page «Transcript: …» under the meeting; null for a meeting that has none. */
  transcriptId: string | null
}

export const MEETING_SKIP_REASONS = ['other_project', 'no_date'] as const
export type MeetingSkipReason = (typeof MEETING_SKIP_REASONS)[number]

/** What a row of the collection is: a meeting of the project, or one left out with its reason. */
export type MeetingReading = { id: string; title: string } & (
  | { status: 'complete'; meeting: RecordedMeeting }
  | { status: 'skipped'; reason: MeetingSkipReason; detail: string }
)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** How much of the end of its id names the folder of a meeting. */
const ID_SUFFIX_LENGTH = 8
const SECONDS_PER_MINUTE = 60
const FALLBACK_SLUG = 'riunione'

/**
 * What a row of the collection of a project is for that project. It enters only when it carries
 * the option of the project: a row that sits in the space with another one, or with none, is
 * left out and said. Who took part never brings a row in. `team` gives the names in full to
 * those the recorder wrote in part.
 */
export function readMeetingRow(
  row: MeetingRow,
  project: string,
  team: readonly string[] = [],
): MeetingReading {
  const title = row.title.trim()
  const skipped = (reason: MeetingSkipReason, detail = ''): MeetingReading => ({
    id: row.id,
    title,
    status: 'skipped',
    reason,
    detail,
  })
  if (row.project.trim() !== project) return skipped('other_project', row.project.trim())
  const started = romeInstant(row.day, row.time)
  if (started === null) return skipped('no_date', `${row.day} ${row.time}`.trim())
  const minutes = Number(row.minutes)
  const people = namedPeople(row.people).map((name) => fullNameAmong(name, team))
  return {
    id: row.id,
    title,
    status: 'complete',
    meeting: {
      id: row.id.toLowerCase(),
      title,
      started: started.toISOString(),
      timezone: PRODUCT_TIME_ZONE,
      durationSeconds: Number.isFinite(minutes) && minutes > 0 ? minutes * SECONDS_PER_MINUTE : 0,
      participants: [...new Set(people)].sort((a, b) => a.localeCompare(b, 'it')),
      url: row.url,
      summary: row.summary.trim(),
      editedAt: row.editedAt,
    },
  }
}

/** The configuration as it is saved: trimmed, every id an id. */
export function cleanBrainySource(config: BrainySourceConfig): BrainySourceConfig {
  const id = (name: string, value: string): string => {
    const clean = value.trim().toLowerCase()
    if (!UUID.test(clean)) throw new DomainError('source_config_invalid', name)
    return clean
  }
  const project = config.project.trim()
  if (project === '') throw new DomainError('source_config_invalid', 'project')
  const since = config.since?.trim() || null
  if (since !== null) startOfDay(since)
  const archive = config.archiveCollectionId?.trim() || null
  return {
    workspaceId: id('workspaceId', config.workspaceId),
    spaceId: id('spaceId', config.spaceId),
    collectionId: id('collectionId', config.collectionId),
    archiveCollectionId: archive === null ? null : id('archiveCollectionId', archive),
    project,
    since,
  }
}

const MAX_COLLECTION_NAME_CHARS = 200

export function cleanGalleySource(config: GalleySourceConfig): GalleySourceConfig {
  const collectionId = config.collectionId.trim().toLowerCase()
  if (!UUID.test(collectionId)) throw new DomainError('source_config_invalid', 'collectionId')
  const name = (config.name ?? '').trim().slice(0, MAX_COLLECTION_NAME_CHARS)
  return name === '' ? { collectionId } : { collectionId, name }
}

/** Whether a meeting is from before the first day taken. */
export function beforeFirstDay(meeting: RecordedMeeting, since: string | null): boolean {
  return since !== null && Date.parse(meeting.started) < startOfDay(since).getTime()
}

export const meetingMinutes = (meeting: Pick<RecordedMeeting, 'durationSeconds'>): number =>
  Math.round(meeting.durationSeconds / SECONDS_PER_MINUTE)

/**
 * The folder of a meeting in the project: its day, its title, the end of its id. The end, because
 * the ids of Brainy begin with the time they were made at: two meetings written seconds apart
 * share their start, and with the same day and title they would share the folder.
 */
export function meetingFolderName(meeting: RecordedMeeting): string {
  const slug = /[\p{L}\p{N}]/u.test(meeting.title) ? slugOf(meeting.title) : FALLBACK_SLUG
  const day = romeDateString(new Date(meeting.started))
  return `${day}_${slug}_${meeting.id.replaceAll('-', '').slice(-ID_SUFFIX_LENGTH)}`
}

const WHEN = new Intl.DateTimeFormat('it-IT', {
  timeZone: PRODUCT_TIME_ZONE,
  dateStyle: 'short',
  timeStyle: 'short',
})
const headerValue = (value: string): string => JSON.stringify(value)

/**
 * What Octo writes beside the report of a meeting: when it was, how long, who spoke and where
 * it comes from. Its header is how the meeting is found again, and how a report written again
 * in Brainy is told from the one already read.
 */
export function meetingMeta(
  meeting: RecordedMeeting,
  collection: string,
  report: Pick<MeetingReport, 'revision' | 'transcriptId'>,
): string {
  const people = meeting.participants.join(', ')
  const minutes = meetingMinutes(meeting)
  const header = [
    '---',
    'tipo: "riunione"',
    `id: ${headerValue(meeting.id)}`,
    `titolo: ${headerValue(meeting.title)}`,
    `data: ${headerValue(meeting.started)}`,
    `durata-minuti: ${headerValue(String(minutes))}`,
    `partecipanti: ${headerValue(people)}`,
    `origine: ${headerValue(`Brainy · ${collection}`)}`,
    `pagina: ${headerValue(meeting.url)}`,
    `revisione: ${headerValue(report.revision ?? '')}`,
    `modificata: ${headerValue(meeting.editedAt ?? '')}`,
    `trascrizione: ${headerValue(report.transcriptId ?? '')}`,
    '---',
  ]
  const body = [
    `# ${meeting.title}`,
    '',
    `- Data: ${WHEN.format(new Date(meeting.started))} (ora italiana)`,
    `- Durata: ${minutes} minuti`,
    ...(people === '' ? [] : [`- Partecipanti: ${people}`]),
    `- Origine: Brainy, collection «${collection}»: ${meeting.url}`,
    ...(meeting.summary === '' ? [] : ['', meeting.summary]),
    '',
    '## File',
    '',
    `- \`${MEETING_REPORT_FILE}\`: il resoconto della riunione, con decisioni e azioni: è la fonte, si cita per frase`,
    report.transcriptId === null
      ? '- Trascrizione: questa riunione non ne ha'
      : `- \`${MEETING_TRANSCRIPT_FILE}\`: la trascrizione, a turni «persona · mm:ss». Non è in questa cartella: Octo la legge da Brainy quando serve`,
  ]
  return `${[...header, '', ...body].join('\n')}\n`
}

/** A meeting of the memory read back from its `_meta.md`. */
export type StoredMeeting = {
  id: string
  title: string
  started: string
  minutes: number
  participants: string[]
  /** Its folder, inside the project folder. */
  folder: string
  /** The revision of the report the folder holds; null when Brainy gave none. */
  revision: string | null
  /** The page of its transcript in Brainy; null when it has none. */
  transcriptId: string | null
  /** When Brainy last changed it, as far as the folder knows: a later time is read again. */
  editedAt: string | null
}

/** The meeting a `_meta.md` describes, or null when the file is not one Octo wrote. */
export function parseMeetingMeta(path: string, content: string): StoredMeeting | null {
  const header = documentHeader(content)?.fields
  const id = header?.get('id')
  const started = header?.get('data')
  if (header?.get('tipo') !== 'riunione' || !id || !started || Number.isNaN(Date.parse(started))) {
    return null
  }
  return {
    id,
    title: header.get('titolo') ?? '',
    started,
    minutes: Number(header.get('durata-minuti') ?? 0) || 0,
    participants: (header.get('partecipanti') ?? '').split(', ').filter((name) => name !== ''),
    folder: path.split('/').slice(0, -1).join('/'),
    revision: header.get('revisione') || null,
    transcriptId: header.get('trascrizione') || null,
    editedAt: header.get('modificata') || null,
  }
}

const SKIP_WORDS: Readonly<Record<MeetingSkipReason, string>> = {
  other_project: 'il suo `Project` in Brainy non è quello di questo progetto',
  no_date: 'data o ora non leggibili',
}

/**
 * What the last reading of the collection left out, in words. No date in it: the file changes
 * only when what it says changes.
 */
export function meetingsReadingNote(
  collection: string,
  project: string,
  skipped: readonly Extract<MeetingReading, { status: 'skipped' }>[],
): string {
  const lines = skipped.map(
    ({ title, reason, detail }) =>
      `- «${title}»: ${SKIP_WORDS[reason]}${detail === '' ? '' : ` (${detail})`}`,
  )
  return `${[
    '# Riunioni di Brainy: che cosa non è entrato',
    '',
    `Collection letta: «${collection}». Entrano solo le riunioni il cui \`Project\` è «${project}»: chi ha partecipato non ne porta dentro nessuna.`,
    '',
    '## Riunioni lasciate fuori',
    '',
    ...(lines.length > 0 ? lines : ['Nessuna.']),
    '',
    'Per farne entrare una, correggi il suo `Project` in Brainy: entra alla lettura successiva.',
  ].join('\n')}\n`
}
