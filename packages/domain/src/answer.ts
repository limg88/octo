/** A citation of a file of the project folder, as on the desktop: absent `kind` is this. */
export type FileCitation = {
  kind?: 'file' | undefined
  n: number
  path: string
  quote: string
}

/**
 * Where a passage is in a document read through a tool: its page, or its minute in a recording
 * (`m:ss`). With neither, anywhere in what the run read of the document.
 */
export type DocumentPlace = {
  document: string
  page?: number | undefined
  minute?: string | undefined
}

/** A citation of a document the tools of the run read, as on the server: no file, no folder. */
export type DocumentCitation = DocumentPlace & {
  kind: 'document'
  n: number
  quote: string
}

/** What the model proposes: a text with [n] markers, and for each marker a source and a quote. */
export type Citation = FileCitation | DocumentCitation

export const isDocumentCitation = (citation: Citation): citation is DocumentCitation =>
  citation.kind === 'document'

/** The file a citation names, or null for one of a document read through a tool. */
export const citedPath = (citation: Citation): string | null =>
  isDocumentCitation(citation) ? null : citation.path

const placeText = ({ page, minute }: Omit<DocumentPlace, 'document'>): string =>
  page !== undefined ? `, p. ${page}` : minute !== undefined ? `, ${minute}` : ''

/** What a citation names, as one line: its file, or its document with the page or the minute. */
export const citedSource = (citation: Citation): string =>
  isDocumentCitation(citation) ? `${citation.document}${placeText(citation)}` : citation.path

/**
 * A table the model computed inside its fence: its figures come from a calculation it ran on
 * files of the project, not from a quote. It always says which files.
 */
export type AnswerTable = {
  title: string
  columns: string[]
  rows: string[][]
  /** The files of the project the figures were computed from, as paths from its folder. */
  sources: string[]
  /** The file of the work folder that holds the table whole; empty when only the answer has it. */
  file: string
}

export type DraftAnswer = {
  text: string
  citations: Citation[]
  /** What the model looked for and did not find. */
  missing: string[]
  /** Only in an answer with calculations. */
  tables?: AnswerTable[] | undefined
  /** On the server: what the tools of the run gave it, the only thing its documents are cited from. */
  read?: ReadPassage[] | undefined
}

/** A computed table as the code found it: which of its sources are there, whether its file is. */
export type CheckedTable = Omit<AnswerTable, 'sources'> & {
  sources: Array<{ path: string; found: boolean }>
  /** False when the table names a file the run did not write in the work folder. */
  fileWritten: boolean
}

/** What the code found when it opened the cited file. */
export type Evidence =
  | { kind: 'found'; text: string; modifiedAt: string }
  | { kind: 'missing' }
  | { kind: 'outside' }
  | { kind: 'too_large' }

export const CITATION_STATUSES = [
  'verified',
  'quote_not_found',
  'quote_too_short',
  'file_not_found',
  'file_too_large',
  'outside_project',
  /** A document citation of a document no tool gave back in this run. */
  'document_not_read',
  /** A document citation of a page or a minute the tools did not give back in this run. */
  'passage_not_read',
] as const

export type CitationStatus = (typeof CITATION_STATUSES)[number]

/**
 * Where a passage is, when it was read outside the project for one answer: the quote was checked
 * on a text that was not kept, so there is no file to open, only the place it came from.
 */
export type PassageOrigin = { name: string; url: string }

const WEB_ADDRESS = /^https?:\/\//i

/** Whether an address a service gave can be offered as a link: of the web, and nothing else. */
export const isWebAddress = (url: string): boolean => WEB_ADDRESS.test(url)

export type CheckedCitation = Citation & {
  status: CitationStatus
  modifiedAt: string | null
  /**
   * Only on the server: the evidence the quote was checked against and the revision it was at.
   * The passage opens on that revision, whatever the file became since.
   */
  evidence?: { id: string; revision: number } | undefined
  /** Only on a passage read outside the project for this answer: where it is. */
  origin?: PassageOrigin | undefined
  /** Only on a document the run read: its title, to show in place of its id. */
  name?: string | undefined
  /** Only on a document the run read from a file of the project, when the quote holds: that file. */
  file?: string | undefined
}

/**
 * The file of the project a citation opens: the one it names, or the one its passage was read
 * from; null for a document read outside the project, and for a document citation that does not
 * hold.
 */
export const openablePath = (citation: CheckedCitation): string | null =>
  citedPath(citation) ?? citation.file ?? null

export type CheckedAnswer = {
  text: string
  citations: CheckedCitation[]
  missing: string[]
  /** Markers in the text that no citation backs. */
  markersWithoutCitation: number[]
  /** The tables computed, checked; absent in an answer with no calculation. */
  tables?: CheckedTable[] | undefined
}

/** Shorter quotes match almost any file, so they prove nothing. */
export const MIN_QUOTE_LENGTH = 12

const MARKER = /\[(\d+)\]/g

/** Quotes are compared ignoring line breaks, runs of spaces and Unicode composition. */
export function normalizeForMatch(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim()
}

export function checkCitation(citation: FileCitation, evidence: Evidence): CheckedCitation {
  if (evidence.kind === 'outside') {
    return { ...citation, status: 'outside_project', modifiedAt: null }
  }
  if (evidence.kind === 'missing') {
    return { ...citation, status: 'file_not_found', modifiedAt: null }
  }
  if (evidence.kind === 'too_large') {
    return { ...citation, status: 'file_too_large', modifiedAt: null }
  }
  const status = quoteStatus(normalizeForMatch(citation.quote), evidence)
  return { ...citation, status, modifiedAt: evidence.modifiedAt }
}

type FoundEvidence = Extract<Evidence, { kind: 'found' }>

function quoteStatus(quote: string, evidence: FoundEvidence): CitationStatus {
  if (quote.length < MIN_QUOTE_LENGTH) return 'quote_too_short'
  const { plain, decoded } = searchable(evidence)
  // A JSON export may write "—" as \u2014: the model quotes the character it read.
  return plain.includes(quote) || decoded().includes(quote) ? 'verified' : 'quote_not_found'
}

type Searchable = { plain: string; decoded: () => string }

/** One file is often cited many times: its text is prepared for matching only once. */
const searchableByEvidence = new WeakMap<FoundEvidence, Searchable>()

function searchable(evidence: FoundEvidence): Searchable {
  const known = searchableByEvidence.get(evidence)
  if (known) return known
  let decoded: string | null = null
  const prepared: Searchable = {
    plain: normalizeForMatch(evidence.text),
    decoded: () => {
      decoded ??= normalizeForMatch(decodeUnicodeEscapes(evidence.text))
      return decoded
    },
  }
  searchableByEvidence.set(evidence, prepared)
  return prepared
}

const UNICODE_ESCAPE = /\\u([0-9a-fA-F]{4})/g

export function decodeUnicodeEscapes(text: string): string {
  return text.replace(UNICODE_ESCAPE, (_match, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  )
}

/**
 * A passage a tool gave back to a run, as the run register keeps it: of which document, where in
 * it, its text, and where it can be opened. Kept for the run only, never as a file.
 */
export type ReadPassage = {
  /** The id of the document, as the tool named it to the model. */
  document: string
  /** The title of the document, to show. */
  name: string
  /** The pages the passage is on; null when the document has none. */
  pages: { from: number; to: number } | null
  /** The seconds of a recording the passage is in; null when it is not a recording. */
  seconds: { from: number; to: number } | null
  text: string
  origin: PassageOrigin | null
  /** The file of the project folder the text was read from, when it was one. */
  path?: string
  /** When the text was written or held, when it says. */
  at?: string | null
}

const MINUTE = /^(\d{1,4}):([0-5]\d)$/

/** A minute as the model writes it, `m:ss`, in seconds; null when it is not one. */
export function secondsOf(minute: string): number | null {
  const found = MINUTE.exec(minute.trim())
  return found ? Number(found[1]) * 60 + Number(found[2]) : null
}

const within = (range: { from: number; to: number } | null, at: number): boolean =>
  range !== null && at >= range.from && at <= range.to

const sameDocument = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

/** The passages of the run a document citation can stand on: of its document, at its place. */
function passagesAt(citation: DocumentPlace, passages: readonly ReadPassage[]): ReadPassage[] {
  const ofDocument = passages.filter((passage) => sameDocument(passage.document, citation.document))
  if (citation.page !== undefined) {
    const page = citation.page
    return ofDocument.filter((passage) => within(passage.pages, page))
  }
  if (citation.minute !== undefined) {
    const at = secondsOf(citation.minute)
    return at === null ? [] : ofDocument.filter((passage) => within(passage.seconds, at))
  }
  return ofDocument
}

/**
 * The model proposes, the code checks: a document citation holds only on the text the tools of
 * this run gave back, at the page or the minute it names. A verified one says where it opens.
 */
export function checkDocumentCitation(
  citation: DocumentCitation,
  passages: readonly ReadPassage[],
): CheckedCitation {
  const read = passages.find((passage) => sameDocument(passage.document, citation.document))
  if (read === undefined) return { ...citation, status: 'document_not_read', modifiedAt: null }
  // The document is one the run read: whatever the check finds, its title and date are known.
  const checked = (status: CitationStatus): CheckedCitation => ({
    ...citation,
    status,
    modifiedAt: read.at ?? null,
    name: read.name,
  })
  const at = passagesAt(citation, passages)
  if (at.length === 0) return checked('passage_not_read')
  const quote = normalizeForMatch(citation.quote)
  if (quote.length < MIN_QUOTE_LENGTH) return checked('quote_too_short')
  const holding = at.find((passage) => normalizeForMatch(passage.text).includes(quote))
  if (!holding) return checked('quote_not_found')
  return {
    ...checked('verified'),
    ...(holding.origin ? { origin: holding.origin } : {}),
    ...(holding.path ? { file: holding.path } : {}),
  }
}

export function markersIn(text: string): number[] {
  const markers = new Set<number>()
  for (const match of text.matchAll(MARKER)) {
    markers.add(Number(match[1]))
  }
  return [...markers].sort((a, b) => a - b)
}

/**
 * The model proposes, the code checks: every citation is compared with the file it names.
 * Nothing is removed from the answer; what is not verified is marked as such.
 */
export function checkAnswer(
  draft: DraftAnswer,
  evidenceByPath: ReadonlyMap<string, Evidence>,
  /** The files the run wrote in its work folder, by name. */
  workFiles: readonly string[] = [],
  /** What the tools of the run gave back: the only thing a document citation is checked on. */
  passages: readonly ReadPassage[] = [],
): CheckedAnswer {
  const citations = draft.citations.map((citation) =>
    isDocumentCitation(citation)
      ? checkDocumentCitation(citation, passages)
      : checkCitation(citation, evidenceByPath.get(citation.path) ?? { kind: 'missing' }),
  )
  const cited = new Set(citations.map((citation) => citation.n))
  return {
    text: draft.text,
    citations,
    missing: draft.missing,
    markersWithoutCitation: markersIn(draft.text).filter((marker) => !cited.has(marker)),
    ...(draft.tables === undefined
      ? {}
      : {
          tables: draft.tables.map((table) => ({
            ...table,
            sources: table.sources.map((path) => ({
              path,
              found: evidenceByPath.get(path)?.kind === 'found',
            })),
            fileWritten: table.file === '' || workFiles.includes(table.file),
          })),
        }),
  }
}

/** A table whose figures cannot be traced: no source, a source that is not there, no file. */
export const tableUnverified = (table: CheckedTable): boolean =>
  table.sources.length === 0 || table.sources.some((source) => !source.found) || !table.fileWritten

export function unverifiedCount(answer: CheckedAnswer): number {
  const unverified = answer.citations.filter((citation) => citation.status !== 'verified')
  const tables = (answer.tables ?? []).filter(tableUnverified)
  return unverified.length + answer.markersWithoutCitation.length + tables.length
}
