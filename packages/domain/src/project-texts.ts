import { EXTRACTED_TEXT_FOLDER, OCTO_FOLDER } from './extracted-document.ts'
import { PAGE_SOURCE_KINDS, PULL_SOURCE_KINDS } from './feed.ts'
import { parseMailDocument, type StoredMail } from './mail/document.ts'
import { MEETING_REPORT_FILE, MEETING_TRANSCRIPT_FILE, MEETINGS_FOLDER } from './meetings/model.ts'
import { isUncitablePath } from './question.ts'
import type { EvidenceClass } from './run-reach.ts'

/**
 * What the server keeps of a project as text, in place of the files of its folder: mails, the
 * reports and the transcripts of meetings, the text of documents, and the records its sources
 * delivered (the tickets of a tracker, the pages of a wiki). Searched, read and cited through the
 * tools of a run, never as files.
 */
export const TEXT_KINDS = ['mail', 'meeting', 'transcript', 'document', 'record'] as const
export type TextKind = (typeof TEXT_KINDS)[number]

/** A range of pages, or of seconds of a recording. */
export type TextRange = { from: number; to: number }

/** One piece of a text, as it is searched and given to a run. */
export type TextPassage = {
  /** Its place in the text, from 0. */
  part: number
  pages: TextRange | null
  seconds: TextRange | null
  text: string
}

/** One text of a project, as it is kept: what it is, who may see it, where it came from. */
export type ProjectText = {
  kind: TextKind
  id: string
  title: string
  /** Who it may be shown to: a result for the client reads only what is `cliente`. */
  class: EvidenceClass
  /** When it was written or held; null when it does not say. */
  at: string | null
  /** Where it opens, in the service it was read from; null: nowhere outside Octo. */
  url: string | null
  /** The file of the folder it was read from, or would have been written to: its class is that file's. */
  path: string
  /** What else is known of it, in words: sender, participants, the document it is the text of. */
  meta: Record<string, string>
}

/** A text as it is kept, with its revision: a text that changes is a new revision. */
export type StoredText = ProjectText & { revision: number }

/** What a file of a project folder is as a text of the server; why not, when it is none. */
export type FileText =
  | { kind: 'text'; text: Omit<ProjectText, 'class' | 'url'>; passages: TextPassage[] }
  | {
      kind: 'skipped'
      reason:
        | 'uncitable'
        | 'not_text'
        | 'meeting_meta'
        | 'company_data'
        | 'tracker_export'
        | 'not_known'
    }

/** The longest passage: what one search gives back stays small enough for a run. */
export const MAX_PASSAGE_CHARS = 4000
const PAGE_HEADING = /^## Pagina (\d+)\s*$/m
const MARKDOWN = '.md'
/** The header of a mail: what it says is in the fields of the text, not in its words. */
const FRONT_MATTER = /^---\n[\s\S]*?\n---\n/

/** A text in passages no longer than the most, cut at a paragraph when it can be. */
export function chunkText(text: string, max = MAX_PASSAGE_CHARS): TextPassage[] {
  const passages: TextPassage[] = []
  let rest = text.trim()
  while (rest !== '') {
    let cut = rest.length <= max ? rest.length : rest.lastIndexOf('\n\n', max)
    if (cut <= 0) cut = Math.min(max, rest.length)
    passages.push({
      part: passages.length,
      pages: null,
      seconds: null,
      text: rest.slice(0, cut).trim(),
    })
    rest = rest.slice(cut).trim()
  }
  return passages
}

/**
 * The text extracted from a document, by page: Octo writes `## Pagina N` before each. Without
 * pages, in passages of the usual length; a long page is cut, and keeps its number.
 */
export function pagedPassages(text: string): TextPassage[] {
  const parts = text.split(/^(?=## Pagina \d+\s*$)/m)
  if (!parts.some((part) => PAGE_HEADING.test(part))) return chunkText(text)
  const passages: TextPassage[] = []
  for (const part of parts) {
    const page = Number(PAGE_HEADING.exec(part)?.[1] ?? Number.NaN)
    const body = part.replace(PAGE_HEADING, '').trim()
    if (body === '') continue
    for (const piece of chunkText(body)) {
      passages.push({
        ...piece,
        part: passages.length,
        pages: Number.isNaN(page) ? null : { from: page, to: page },
      })
    }
  }
  return passages
}

const CARD_LINE = /^([A-Za-z]+): (.+)$/

/** The words of the card Octo writes before a delivery, by name; those that are not words are left. */
function cardOf(content: string): Map<string, string> {
  const fields = new Map<string, string>()
  const card = FRONT_MATTER.exec(content)?.[0] ?? ''
  for (const line of card.split('\n')) {
    const found = CARD_LINE.exec(line)
    if (!found) continue
    try {
      const value: unknown = JSON.parse(found[2] as string)
      if (typeof value === 'string' || typeof value === 'number') {
        fields.set(found[1] as string, String(value))
      }
    } catch {
      // A line that is not JSON says nothing of the delivery.
    }
  }
  return fields
}

/** The systems whose deliveries are texts of a run: trackers and wikis, never the company system. */
const RECORD_SYSTEMS: readonly string[] = [...PULL_SOURCE_KINDS, ...PAGE_SOURCE_KINDS]
const isTracker = (system: string): boolean =>
  (PULL_SOURCE_KINDS as readonly string[]).includes(system)
/** How the card names one ticket, as against an export of many. */
const RECORD_TYPE = 'record'

/**
 * What a source of the project delivered, from the card Octo wrote before it: a ticket or a page
 * is a record; what the company system published is left out, since its figures (and what people
 * cost) reach a run only through the tools that tell them. Null: the file is no delivery.
 */
function deliveryOf(path: string, content: string): FileText | null {
  const header = cardOf(content)
  const system = header.get('system')
  if (!header.has('octobrief') || system === undefined) return null
  if (!RECORD_SYSTEMS.includes(system)) return { kind: 'skipped', reason: 'company_data' }
  // An export of a tracker repeats, as they were that day, tickets that are records of their own.
  if (isTracker(system) && header.get('type') !== RECORD_TYPE) {
    return { kind: 'skipped', reason: 'tracker_export' }
  }
  const externalId = header.get('externalId') ?? ''
  // The number of a ticket leads its text: it is what a ticket is asked by.
  const body = `${system} ${externalId}\n\n${content.replace(FRONT_MATTER, '').trim()}`
  const at = header.get('originAt') ?? ''
  return {
    kind: 'text',
    text: {
      kind: 'record',
      id: path,
      title: header.get('title') || nameOf(path),
      at: Number.isNaN(Date.parse(at)) ? null : at,
      path,
      meta: {
        system,
        externalId,
        url: header.get('url') ?? '',
      },
    },
    passages: chunkText(body),
  }
}

const ASKS = { yes: 'yes', no: 'no' } as const

/** What the page of the day needs of a mail beside who wrote it and when, as words of its text. */
function mailThreadMeta(mail: StoredMail): Record<string, string> {
  return {
    asks: mail.asks ? ASKS.yes : ASKS.no,
    ...(mail.inReplyTo ? { inReplyTo: mail.inReplyTo } : {}),
    ...(mail.references.length ? { references: mail.references.join(' ') } : {}),
    ...(mail.invite ? { invite: mail.invite } : {}),
    ...(mail.meeting ? { meeting: JSON.stringify(mail.meeting) } : {}),
  }
}

/** The meeting of an invitation as it was kept; null when what is there is not one. */
function keptMeeting(kept: string | undefined): StoredMail['meeting'] {
  if (kept === undefined) return null
  try {
    const meeting = JSON.parse(kept) as StoredMail['meeting']
    return meeting && typeof meeting.uid === 'string' && !Number.isNaN(Date.parse(meeting.start))
      ? meeting
      : null
  } catch {
    return null
  }
}

/**
 * The mail a text of the server holds, as its file would be read back. Null for a text that is
 * no mail, and for one kept before the server held what the page of the day needs of a mail: it
 * comes back when the project is brought in again.
 */
export function storedMailOf(text: Omit<ProjectText, 'class' | 'url'>): StoredMail | null {
  const { meta } = text
  if (text.kind !== 'mail' || text.at === null || !meta.messageId || meta.asks === undefined) {
    return null
  }
  return {
    id: meta.messageId,
    path: text.path,
    subject: text.title,
    from: meta.from ?? '',
    to: meta.to ?? '',
    cc: meta.cc ?? '',
    date: text.at,
    inReplyTo: meta.inReplyTo ?? null,
    references: (meta.references ?? '').split(' ').filter((entry) => entry !== ''),
    invite: meta.invite ?? null,
    meeting: keptMeeting(meta.meeting),
    asks: meta.asks === ASKS.yes,
  }
}

const nameOf = (path: string): string => path.split('/').at(-1) ?? path
const titleOf = (text: string, fallback: string): string =>
  /^#\s+(.+)$/m.exec(text)?.[1]?.trim() || fallback

const FOLDER_DAY = /^\d{4}-\d{2}-\d{2}(?=_)/

/** The day a meeting was held, as its folder is named after it; null when it starts with none. */
function dayOfFolder(folder: string): string | null {
  const day = FOLDER_DAY.exec(folder)?.[0]
  if (day === undefined) return null
  const at = new Date(`${day}T00:00:00.000Z`)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

/**
 * What a file of the folder is as a text: a mail, the report or the transcript of a meeting, the
 * text of a document, a record of a source, a note of the PM. What is never a source stays out,
 * as on the desktop.
 */
export function textOfFile(path: string, content: string): FileText {
  if (isUncitablePath(path)) return { kind: 'skipped', reason: 'uncitable' }
  if (!path.endsWith(MARKDOWN)) return { kind: 'skipped', reason: 'not_text' }
  if (path.startsWith(`${MEETINGS_FOLDER}/`)) {
    const [folder, file] = path.slice(MEETINGS_FOLDER.length + 1).split('/')
    if (!folder || (file !== MEETING_REPORT_FILE && file !== MEETING_TRANSCRIPT_FILE)) {
      return { kind: 'skipped', reason: 'meeting_meta' }
    }
    const kind = file === MEETING_REPORT_FILE ? 'meeting' : 'transcript'
    return {
      kind: 'text',
      text: {
        kind,
        id: folder,
        title: titleOf(content, folder),
        at: dayOfFolder(folder),
        path,
        meta: {},
      },
      passages: chunkText(content),
    }
  }
  if (path.startsWith(`${EXTRACTED_TEXT_FOLDER}/`)) {
    const source = path.slice(EXTRACTED_TEXT_FOLDER.length + 1, -MARKDOWN.length)
    return {
      kind: 'text',
      text: {
        kind: 'document',
        id: source,
        title: titleOf(content, nameOf(source)),
        at: null,
        path,
        meta: { source },
      },
      passages: pagedPassages(content),
    }
  }
  const mail = parseMailDocument(path, content)
  if (mail) {
    return {
      kind: 'text',
      text: {
        kind: 'mail',
        // The file names a mail: its Message-ID is chosen by the sender, and could be another's.
        id: path,
        title: mail.subject,
        at: mail.date,
        path,
        meta: {
          from: mail.from,
          to: mail.to,
          messageId: mail.id,
          ...(mail.cc ? { cc: mail.cc } : {}),
          ...mailThreadMeta(mail),
        },
      },
      passages: chunkText(content.replace(FRONT_MATTER, '')),
    }
  }
  const delivery = deliveryOf(path, content)
  if (delivery) return delivery
  // What the PM keeps in the folder beside what Octo wrote: a note is a document of the project.
  if (!path.startsWith(`${OCTO_FOLDER}/`)) {
    return {
      kind: 'text',
      text: {
        kind: 'document',
        id: path,
        title: titleOf(content, nameOf(path)),
        at: null,
        path,
        meta: {},
      },
      passages: pagedPassages(content),
    }
  }
  return { kind: 'skipped', reason: 'not_known' }
}

/**
 * The id the tools of the desk name the text of a file by, from its path alone: the report or the
 * transcript of a meeting, the text of a document, a mail. Null for what is never a text of a run.
 */
export function documentIdOfPath(path: string): string | null {
  if (isUncitablePath(path)) return null
  if (path.startsWith(`${MEETINGS_FOLDER}/`)) {
    const [folder, file] = path.slice(MEETINGS_FOLDER.length + 1).split('/')
    if (!folder) return null
    if (file === MEETING_REPORT_FILE) return `meeting:${folder}`
    return file === MEETING_TRANSCRIPT_FILE ? `transcript:${folder}` : null
  }
  if (path.startsWith(`${EXTRACTED_TEXT_FOLDER}/`) && path.endsWith(MARKDOWN)) {
    return `document:${path.slice(EXTRACTED_TEXT_FOLDER.length + 1, -MARKDOWN.length)}`
  }
  return path.endsWith(MARKDOWN) ? `mail:${path}` : `document:${path}`
}
