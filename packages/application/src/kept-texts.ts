import {
  type Evidence,
  isUncitablePath,
  type StoredMail,
  type StoredMeeting,
  storedMailOf,
} from '@octo/domain'
import type { EvidenceReader, ProjectFiles, ProjectTexts } from './ports.ts'

/** What reads the texts a server keeps of a project in place of the files of its folder. */
export type KeptTexts = Pick<ProjectTexts, 'list' | 'within' | 'ofFile'>

/**
 * A text the server keeps with no file beside it (read from a service, or brought in as a text):
 * what was kept of it, laid out to be read. Null when there is none, or it is never a source.
 */
export async function keptTextOf(
  texts: Pick<ProjectTexts, 'ofFile'>,
  projectId: string,
  path: string,
): Promise<string | null> {
  if (isUncitablePath(path)) return null
  const kept = await texts.ofFile(projectId, path)
  if (kept.length === 0) return null
  return kept
    .map(({ text, passages }) => {
      const parts = passages.map((passage) => passage.text.trim())
      // A text that opens with its own heading is not given a second one.
      return (parts[0]?.startsWith('#') ? parts : [`# ${text.title}`, ...parts]).join('\n\n')
    })
    .join('\n\n')
    .concat('\n')
}

/** The first instant of the month after a month (`YYYY-MM`), in UTC. */
function monthAfter(month: string): string {
  const [year = 0, number = 0] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number, 1)).toISOString()
}

/**
 * The mails kept of a project that were sent in some months (`YYYY-MM`): all of them, asked of
 * the database for the span the months cover, never a page of the most recent.
 */
export async function keptMails(
  texts: Pick<ProjectTexts, 'within'>,
  projectId: string,
  months: readonly string[],
): Promise<StoredMail[]> {
  if (months.length === 0) return []
  const wanted = new Set(months)
  const ordered = [...wanted].sort()
  const span = {
    from: `${ordered[0]}-01T00:00:00.000Z`,
    to: monthAfter(ordered[ordered.length - 1] ?? ''),
  }
  return (await texts.within(projectId, 'mail', span)).flatMap((text) => {
    const mail = text.at !== null && wanted.has(text.at.slice(0, 7)) ? storedMailOf(text) : null
    return mail ? [mail] : []
  })
}

/**
 * The recorded meetings kept of a project, as far as their report tells, or their transcript
 * where there is no report (a meeting sent from a page, a recording Verbale did not sum up): the
 * day, not the hour, and neither how long they lasted nor who was there.
 */
export async function keptMeetings(
  texts: Pick<ProjectTexts, 'list'>,
  projectId: string,
): Promise<StoredMeeting[]> {
  const byFolder = new Map<string, StoredMeeting>()
  // The reports first: a meeting that has both is the one its report tells.
  for (const kind of ['meeting', 'transcript'] as const) {
    for (const text of await texts.list(projectId, kind)) {
      const folder = text.path.split('/').slice(0, -1).join('/')
      if (text.at === null || byFolder.has(folder)) continue
      byFolder.set(folder, {
        id: text.id,
        title: text.title,
        started: text.at,
        minutes: 0,
        participants: [],
        folder,
        revision: null,
        transcriptId: null,
        editedAt: null,
      })
    }
  }
  return [...byFolder.values()].sort((a, b) => b.started.localeCompare(a.started))
}

/** The recorded meetings of the folder, then those only the server keeps: the folder knows more. */
export function withKeptMeetings(
  inFolder: StoredMeeting[],
  kept: StoredMeeting[],
): StoredMeeting[] {
  const folders = new Set(inFolder.map((meeting) => meeting.folder))
  return [...inFolder, ...kept.filter((meeting) => !folders.has(meeting.folder))].sort((a, b) =>
    b.started.localeCompare(a.started),
  )
}

/** The files of a project, read from what the server keeps where the folder has no such file. */
export function filesWithKept<Files extends Pick<ProjectFiles, 'readText'>>(
  files: Files,
  texts: Pick<ProjectTexts, 'ofFile'>,
  projectIdOf: (folder: string) => string | null,
): Files {
  return {
    ...files,
    async readText(folder: string, path: string) {
      const read = await files.readText(folder, path)
      const projectId = read === null ? projectIdOf(folder) : null
      return projectId === null ? read : keptTextOf(texts, projectId, path)
    },
  }
}

/** The evidence of a project, checked on what the server keeps where the folder has no such file. */
export function evidenceWithKept(
  evidence: EvidenceReader,
  texts: Pick<ProjectTexts, 'ofFile'>,
  projectIdOf: (folder: string) => string | null,
): EvidenceReader {
  return {
    ...evidence,
    async read(folder, path): Promise<Evidence> {
      const read = await evidence.read(folder, path)
      const projectId = read.kind === 'missing' ? projectIdOf(folder) : null
      if (projectId === null) return read
      const text = await keptTextOf(texts, projectId, path)
      return text === null ? read : { kind: 'found', text, modifiedAt: '' }
    },
  }
}
