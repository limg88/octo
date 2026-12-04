import { ConnectorError } from '../errors.ts'
import type { McpSession } from '../mcp/session.ts'

/** The only tools of Galley that Octo calls: all of them read. */
export const GALLEY_TOOLS = [
  'list_collections',
  'list_documents',
  'list_changes',
  'fetch_document',
  'search',
] as const

/** The scope Octo asks of Galley, the only one it offers. */
export const GALLEY_SCOPE = 'read'

export type GalleyCollection = { id: string; name: string; documents: number }
export type GalleyDocument = {
  id: string
  /** Where it is in the collection; what was uploaded from the web is under `.uploads/`. */
  path: string
  filename: string
  /** `pdf`, `docx`, `pptx`, `xlsx`, `text`… */
  kind: string
  size: number
  /** `queued`, `extracting`, `indexed` or `failed`: only an indexed one has a text. */
  status: string
  pageCount: number | null
  version: number
  /** When its content arrived: it does not change when Galley indexes it again. */
  contentAt: string | null
  sha256: string
  warnings: string[]
}
export type GalleyChange = { documentId: string; path: string; deleted: boolean }
export type GalleyChanges = {
  changes: GalleyChange[]
  /** Where the next reading starts from. */
  cursor: string | null
  /** The changes after the cursor given are no longer known: the documents are listed in full. */
  reset: boolean
}
/** A stretch of the text of a document, from where a page (or a slide) starts. */
export type GalleyPart = { page: number | null; text: string }

/** A passage Galley found for a question, with where it is and the address that opens it. */
export type GalleyPassage = {
  documentId: string
  collectionId: string
  title: string
  path: string
  pageFrom: number | null
  pageTo: number | null
  text: string
  url: string
}

export type Galley = {
  collections(signal?: AbortSignal): Promise<GalleyCollection[]>
  /** Every document of a collection, however many pages of answers it takes. */
  documents(collectionId: string, signal?: AbortSignal): Promise<GalleyDocument[]>
  /** Every change after a cursor; with no cursor, a reset and the cursor to go on from. */
  changes(collectionId: string, after: string | null, signal?: AbortSignal): Promise<GalleyChanges>
  /** The text of a document, divided where its pages start. */
  text(documentId: string, signal?: AbortSignal): Promise<GalleyPart[]>
  /** The passages of one collection that answer a question, the best first. */
  search(collectionId: string, question: string, signal?: AbortSignal): Promise<GalleyPassage[]>
}

const DOCUMENTS_PER_CALL = 500
/** Few and from different documents: they are read by a model that pays for every word. */
const PASSAGES_PER_SEARCH = 8
const PASSAGES_PER_DOCUMENT = 2
const CHANGES_PER_CALL = 1000
/** A guard against an answer that never ends, not a limit anybody meets. */
const MAX_CALLS = 200

type Fields = Record<string, unknown>

const bad = (reason: string): ConnectorError =>
  new ConnectorError('source_bad_response', { reason })
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const count = (value: unknown): number => (typeof value === 'number' ? value : 0)

function fieldsOf(answer: unknown, reason: string): Fields {
  if (!isFields(answer)) throw bad(reason)
  return answer
}

function listOf(answer: unknown, reason: string): Fields[] {
  if (!Array.isArray(answer) || !answer.every(isFields)) throw bad(reason)
  return answer
}

function documentOf(fields: Fields): GalleyDocument {
  const id = text(fields.id)
  const path = text(fields.path)
  if (id === '' || path === '') throw bad('document')
  return {
    id,
    path,
    filename: text(fields.filename) || (path.split('/').at(-1) ?? path),
    kind: text(fields.kind),
    size: count(fields.size),
    status: text(fields.status),
    pageCount: typeof fields.pageCount === 'number' ? fields.pageCount : null,
    version: count(fields.version),
    contentAt: text(fields.contentAt) || null,
    sha256: text(fields.sha256),
    warnings: Array.isArray(fields.warnings) ? fields.warnings.map(String) : [],
  }
}

function changeOf(fields: Fields): GalleyChange {
  const documentId = text(fields.documentId) || text(fields.id)
  if (documentId === '') throw bad('change')
  const kind = `${text(fields.change)} ${text(fields.type)} ${text(fields.action)}`
  return { documentId, path: text(fields.path), deleted: /delet/i.test(kind) }
}

const page = (value: unknown): number | null => (typeof value === 'number' ? value : null)

function passageOf(fields: Fields): GalleyPassage {
  const documentId = text(fields.documentId)
  if (documentId === '') throw bad('passage')
  return {
    documentId,
    collectionId: text(fields.collectionId),
    title: text(fields.title),
    path: text(fields.path),
    pageFrom: page(fields.pageFrom),
    pageTo: page(fields.pageTo),
    text: text(fields.text),
    url: text(fields.url),
  }
}

const PAGE_MARK = /^<!-- page (\d+) -->[ \t]*$/gm
/** The header `fetch_document` puts before the text: a title and a list of what the document is. */
const TEXT_HEADER = /^# [^\n]*\n+(?:- [^\n]*\n)+\n*/

/**
 * The text of a document as `fetch_document` gives it, without its header and divided at the
 * marks `<!-- page N -->`. A mark is where a passage starts, not every page: what follows it may
 * run over more pages. A document with no marks (Word) is one part with no page.
 */
export function parseGalleyText(answer: unknown): GalleyPart[] {
  if (typeof answer !== 'string') throw bad('document_text')
  const body = answer.replace(TEXT_HEADER, '')
  const marks = [...body.matchAll(PAGE_MARK)]
  const parts: GalleyPart[] = []
  const before = body.slice(0, marks[0]?.index ?? body.length).trim()
  if (before !== '') parts.push({ page: null, text: before })
  marks.forEach((mark, index) => {
    const from = mark.index + mark[0].length
    const part = body.slice(from, marks[index + 1]?.index ?? body.length).trim()
    if (part !== '') parts.push({ page: Number(mark[1]), text: part })
  })
  return parts
}

/** Galley as Octo uses it, over a session of one person. */
export function createGalley(session: McpSession): Galley {
  return {
    async collections(signal) {
      const answer = await session.call('list_collections', {}, signal)
      return listOf(answer, 'collections').map((collection) => ({
        id: text(collection.id),
        name: text(collection.name),
        documents: count(collection.documents),
      }))
    },

    async documents(collectionId, signal) {
      const documents: GalleyDocument[] = []
      let after: string | undefined
      for (let call = 0; call < MAX_CALLS; call += 1) {
        const answer = fieldsOf(
          await session.call(
            'list_documents',
            {
              collection_id: collectionId,
              limit: DOCUMENTS_PER_CALL,
              awaiting: false,
              ...(after ? { after } : {}),
            },
            signal,
          ),
          'documents',
        )
        documents.push(...listOf(answer.documents, 'documents').map(documentOf))
        after = text(answer.next) || undefined
        if (after === undefined) return documents
      }
      throw new ConnectorError('response_too_large')
    },

    async changes(collectionId, after, signal) {
      const changes: GalleyChange[] = []
      let cursor = after
      for (let call = 0; call < MAX_CALLS; call += 1) {
        const answer = fieldsOf(
          await session.call(
            'list_changes',
            {
              collection_id: collectionId,
              limit: CHANGES_PER_CALL,
              ...(cursor ? { after: cursor } : {}),
            },
            signal,
          ),
          'changes',
        )
        cursor = text(answer.cursor) || cursor
        if (answer.reset === true) return { changes: [], cursor, reset: true }
        changes.push(...listOf(answer.changes ?? [], 'changes').map(changeOf))
        if (answer.more !== true) return { changes, cursor, reset: false }
      }
      throw new ConnectorError('response_too_large')
    },

    async text(documentId, signal) {
      return parseGalleyText(
        await session.call('fetch_document', { document_id: documentId }, signal),
      )
    },

    async search(collectionId, question, signal) {
      const answer = fieldsOf(
        await session.call(
          'search',
          {
            query: question,
            collection_id: collectionId,
            limit: PASSAGES_PER_SEARCH,
            per_document: PASSAGES_PER_DOCUMENT,
          },
          signal,
        ),
        'search',
      )
      return listOf(answer.results ?? [], 'search').map(passageOf)
    },
  }
}
