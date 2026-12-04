import {
  EXTRACTED_TEXT_FOLDER,
  extractedBody,
  extractedDocument,
  extractedHead,
  extractedTextPath,
  type SourceFileStamp,
} from './extracted-document.ts'
import type { Locator } from './extraction.ts'

/** Where the documents of Galley stand among the files of a project: they are not in its folder. */
const GALLEY_FOLDER = 'galley'
/** Where the texts read from Galley are kept, inside the project folder. */
export const GALLEY_TEXT_FOLDER = `${EXTRACTED_TEXT_FOLDER}/${GALLEY_FOLDER}`
/** Who extracted those texts: Galley did, Octo only divides them where the pages start. */
export const GALLEY_EXTRACTOR = 'galley'
/** The only state of a document of Galley that has a text. */
export const GALLEY_READY = 'indexed'
const SLIDES_KIND = 'pptx'

/** What Octo needs of a document of Galley to write its text. */
export type GalleyDocumentStamp = {
  path: string
  kind: string
  size: number
  contentAt: string | null
  warnings: readonly string[]
}
export type GalleyTextPart = { page: number | null; text: string }

/**
 * True for a path of Galley that stays inside the folder of its texts: no empty, `.` or `..`
 * segment, no backslash. The path comes from another system: one that is not safe is not used.
 */
export function isSafeGalleyPath(path: string): boolean {
  if (path === '' || path.includes('\\') || path.includes('\0')) return false
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

export const galleyTextPath = (path: string): string =>
  extractedTextPath(`${GALLEY_FOLDER}/${path}`)

const stampOf = (document: GalleyDocumentStamp): SourceFileStamp => ({
  path: `${GALLEY_FOLDER}/${document.path}`,
  size: document.size,
  modifiedAt: document.contentAt ?? '',
})

/**
 * Where a part of a text is: a slide of a presentation, a page, or nowhere that can be named
 * (Word has no pages in Galley). A page is where the part starts: it may run over the next ones.
 */
function locatorOf(document: GalleyDocumentStamp, part: GalleyTextPart, index: number): Locator {
  if (part.page === null) return { kind: 'paragraph', index }
  return document.kind === SLIDES_KIND
    ? { kind: 'slide', slide: part.page }
    : { kind: 'page', page: part.page }
}

/** The text of a document of Galley as a file of the project the agent can search and quote. */
export function galleyDocumentText(
  document: GalleyDocumentStamp,
  parts: readonly GalleyTextPart[],
): string {
  return extractedDocument(stampOf(document), {
    extractor: GALLEY_EXTRACTOR,
    warnings: document.warnings,
    chunks: parts.map((part, index) => ({
      locator: locatorOf(document, part, index),
      text: part.text,
    })),
  })
}

/**
 * The text of a document that was moved or renamed and not changed: the same text under its new
 * name, without asking Galley for it again. Null when the text kept is not one Octo wrote.
 */
export function movedGalleyText(kept: string, document: GalleyDocumentStamp): string | null {
  const body = extractedBody(kept)
  if (body === null) return null
  return [...extractedHead(stampOf(document), GALLEY_EXTRACTOR, document.warnings), body].join('\n')
}
