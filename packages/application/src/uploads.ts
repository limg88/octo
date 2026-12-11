import {
  DomainError,
  type Extraction,
  extractedDocument,
  extractedTextPath,
  MEETING_REPORT_FILE,
  MEETING_TRANSCRIPT_FILE,
  MEETINGS_FOLDER,
  slugOf,
} from '@octo/domain'
import type { UploadKeeper } from './mail-upload.ts'
import type { Clock } from './ports.ts'

/** Where a document sent from a page goes, inside the folder of the project. */
export const UPLOADED_DOCUMENTS_FOLDER = 'documenti'
/** What cannot be read at all: nothing of it is kept. A file with no text is kept, with its warning. */
const UNREADABLE = ['unsupported_format', 'encrypted']
const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_TITLE_CHARS = 200
/** Characters a name of a file may not have on any system the folder goes to. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is taken out of the name.
const UNSAFE_NAME = /[\\/:*?"<>|\u0000-\u001f]/g

export type DocumentUploadDeps = {
  extract: (bytes: Uint8Array, fileName: string) => Promise<Extraction>
  keep: UploadKeeper
  clock: Pick<Clock, 'now'>
}

/** The name of a file as sent, without the folders a browser may put before it. */
const fileNameOf = (sent: string): string =>
  (sent.split(/[\\/]/).pop() ?? '').replace(UNSAFE_NAME, '').trim()

/**
 * A document sent to a shared project from a page: the original in the folder of the project and
 * its text beside, as the desktop app converts the documents of its folder.
 */
export function createDocumentUpload(deps: DocumentUploadDeps) {
  return async (
    projectId: string,
    sentName: string,
    bytes: Uint8Array,
  ): Promise<{ name: string; warnings: string[] }> => {
    const name = fileNameOf(sentName)
    if (name === '' || name.startsWith('.')) throw new DomainError('document_invalid')
    const extraction = await deps.extract(bytes, name)
    if (extraction.warnings.some((warning) => UNREADABLE.includes(warning))) {
      throw new DomainError('document_invalid')
    }
    const path = `${UPLOADED_DOCUMENTS_FOLDER}/${name}`
    const stamp = { path, size: bytes.length, modifiedAt: deps.clock.now().toISOString() }
    await deps.keep(projectId, [
      { path, content: bytes },
      { path: extractedTextPath(path), content: extractedDocument(stamp, extraction) },
    ])
    return { name, warnings: [...extraction.warnings] }
  }
}

/** A meeting as a page sends it: its title, its day, and its report or its transcript. */
export type MeetingSent = {
  title: string
  day: string
  kind: 'report' | 'transcript'
  text: string
}

/**
 * A meeting sent to a shared project from a page, for who does not use Brainy: kept as the
 * desktop app keeps the meetings of Verbale, one folder per meeting named by its day.
 */
export function createMeetingUpload(deps: { keep: UploadKeeper }) {
  return async (projectId: string, sent: MeetingSent): Promise<{ folder: string }> => {
    const title = sent.title.trim().slice(0, MAX_TITLE_CHARS)
    const slug = slugOf(title)
    if (title === '' || slug === '' || !DAY.test(sent.day) || sent.text.trim() === '') {
      throw new DomainError('meeting_invalid')
    }
    const folder = `${sent.day}_${slug}`
    const file = sent.kind === 'report' ? MEETING_REPORT_FILE : MEETING_TRANSCRIPT_FILE
    await deps.keep(projectId, [
      {
        path: `${MEETINGS_FOLDER}/${folder}/${file}`,
        content: `# ${title}\n\n${sent.text.trim()}\n`,
      },
    ])
    return { folder }
  }
}
