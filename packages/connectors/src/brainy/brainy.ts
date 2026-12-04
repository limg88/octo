import { ConnectorError } from '../errors.ts'
import type { McpSession } from '../mcp/session.ts'

/**
 * The only tools of Brainy that Octo calls. It reads; what it writes is the space of a client,
 * the collection inside it and the move of a meeting into that collection. Nothing is ever
 * edited, trashed or deleted: those tools are not here, and a tool that is not here never leaves.
 */
export const BRAINY_TOOLS = [
  'list_workspaces',
  'list_spaces',
  'list_pages',
  'query_collection',
  'fetch_page',
  'search',
  'create_space',
  'create_collection',
  'move_page',
] as const

/** The scopes Octo asks of Brainy: reading, and writing for the three tools above. */
export const BRAINY_SCOPE = 'read write'

export type BrainyWorkspace = { id: string; name: string; role: string }
export type BrainySpace = { id: string; title: string; url: string }
/** `type` is `page`, `collection` or `inline_collection`: the last two are read as collections. */
export type BrainyPage = { id: string; title: string; type: string; space: boolean; url: string }
export type BrainyProperty = { name: string; type: string; options: string[] }
export type BrainyCollection = { id: string; name: string; properties: BrainyProperty[] }
export type BrainyRow = {
  id: string
  url: string
  /** When the row or the content of its page last changed. */
  editedAt: string | null
  /** The values by name of property, as text. */
  properties: Readonly<Record<string, string>>
}
export type BrainyFilter = { property: string; operator: string; value?: string }
export type BrainyRowsQuery = {
  filters?: readonly BrainyFilter[]
  /** Only the rows changed after this instant. */
  editedAfter?: string
}
export type BrainyPageText = {
  id: string
  url: string
  /** What the page is under, as its header says: `collection <id>`, `page <id>`. */
  parent: string
  revision: string | null
  lastEditedAt: string | null
  /** The page as Markdown, its header left out. */
  markdown: string
}

/** A page a search found: a row of a collection says which one it is of. */
export type BrainyFound = {
  pageId: string
  title: string
  /** The collection it is a row of; null for any other page (a sub-page, a space). */
  collectionId: string | null
  url: string
  snippet: string
}

export type Brainy = {
  workspaces(signal?: AbortSignal): Promise<BrainyWorkspace[]>
  spaces(workspaceId: string, signal?: AbortSignal): Promise<BrainySpace[]>
  /** The pages right under a page, or at the top of a workspace. */
  pages(
    where: { workspaceId: string } | { parentId: string },
    signal?: AbortSignal,
  ): Promise<BrainyPage[]>
  collection(collectionId: string, signal?: AbortSignal): Promise<BrainyCollection>
  /** Every row that answers the query, however many pages of answers it takes. */
  rows(collectionId: string, query?: BrainyRowsQuery, signal?: AbortSignal): Promise<BrainyRow[]>
  page(pageId: string, signal?: AbortSignal): Promise<BrainyPageText>
  /** The pages under a space that answer a question, the best first. */
  search(spaceId: string, question: string, signal?: AbortSignal): Promise<BrainyFound[]>
  createSpace(
    space: { workspaceId: string; title: string; group: string },
    signal?: AbortSignal,
  ): Promise<BrainySpace>
  /** A collection under a page, with the properties and the views of another one, and no rows. */
  createCollection(
    collection: { parentId: string; title: string; like: string },
    signal?: AbortSignal,
  ): Promise<{ id: string }>
  /** Moves a page into a collection: it becomes one of its rows. */
  moveToCollection(pageId: string, collectionId: string, signal?: AbortSignal): Promise<void>
}

/** How many rows are asked at a time: the most Brainy gives. */
const ROWS_PER_CALL = 500
/** More than is told to the model: some of what is found is not of the project. */
const PAGES_PER_SEARCH = 30
/** A collection is never read beyond this many calls: a guard, not a limit anybody meets. */
const MAX_ROW_CALLS = 200

type Fields = Record<string, unknown>

const bad = (reason: string): ConnectorError =>
  new ConnectorError('source_bad_response', { reason })
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

function listOf(answer: unknown, reason: string): Fields[] {
  if (!Array.isArray(answer) || !answer.every(isFields)) throw bad(reason)
  return answer
}

function fieldsOf(answer: unknown, reason: string): Fields {
  if (!isFields(answer)) throw bad(reason)
  return answer
}

function idOf(fields: Fields, names: readonly string[], reason: string): string {
  for (const name of names) {
    const value = fields[name]
    if (typeof value === 'string' && value !== '') return value
  }
  throw bad(reason)
}

const HEADER = /^(?:\s*<!--[\s\S]*?-->\s*)?---\n([\s\S]*?)\n---\n?/

/** A page as `fetch_page` gives it, told apart: what its header says and its text. */
export function parseBrainyPage(answer: unknown): BrainyPageText {
  const whole = typeof answer === 'string' ? answer : ''
  const header = HEADER.exec(whole)
  if (!header) throw bad('page_header')
  const fields = new Map<string, string>()
  for (const line of (header[1] ?? '').split('\n')) {
    const colon = line.indexOf(':')
    if (colon > 0) fields.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim())
  }
  const id = fields.get('page_id')
  if (!id) throw bad('page_id')
  return {
    id,
    url: fields.get('url') ?? '',
    parent: fields.get('parent') ?? '',
    revision: fields.get('revision') || null,
    lastEditedAt: fields.get('last_edited_at') || null,
    markdown: whole.slice(header[0].length).replace(/^\n+/, ''),
  }
}

function rowOf(fields: Fields): BrainyRow {
  const properties = isFields(fields.properties) ? fields.properties : {}
  return {
    id: idOf(fields, ['page_id'], 'row_id'),
    url: text(fields.url),
    editedAt: text(fields.edited_at) || null,
    properties: Object.fromEntries(
      Object.entries(properties).map(([name, value]) => [name, value == null ? '' : String(value)]),
    ),
  }
}

/** Brainy as Octo uses it, over a session of one person. */
export function createBrainy(session: McpSession): Brainy {
  const query = (collectionId: string, more: Fields, signal?: AbortSignal): Promise<Fields> =>
    session
      .call('query_collection', { collection_id: collectionId, ...more }, signal)
      .then((answer) => fieldsOf(answer, 'collection'))

  return {
    async workspaces(signal) {
      const answer = await session.call('list_workspaces', {}, signal)
      return listOf(answer, 'workspaces').map((workspace) => ({
        id: idOf(workspace, ['id'], 'workspace_id'),
        name: text(workspace.name),
        role: text(workspace.role),
      }))
    },

    async spaces(workspaceId, signal) {
      const answer = await session.call('list_spaces', { workspace_id: workspaceId }, signal)
      return listOf(answer, 'spaces')
        .filter((space) => space.archived !== true)
        .map((space) => ({
          id: idOf(space, ['page_id'], 'space_id'),
          title: text(space.title),
          url: text(space.url),
        }))
    },

    async pages(where, signal) {
      const args =
        'parentId' in where ? { parent_id: where.parentId } : { workspace_id: where.workspaceId }
      const answer = await session.call('list_pages', args, signal)
      return listOf(answer, 'pages').map((page) => ({
        id: idOf(page, ['page_id'], 'page_id'),
        title: text(page.title),
        type: text(page.type),
        space: page.space === true,
        url: text(page.url),
      }))
    },

    async collection(collectionId, signal) {
      const answer = await query(collectionId, { limit: 1 }, signal)
      const properties = Array.isArray(answer.properties) ? answer.properties.filter(isFields) : []
      return {
        id: collectionId,
        name: text(answer.name),
        properties: properties.map((property) => ({
          name: text(property.name),
          type: text(property.type),
          options: Array.isArray(property.options) ? property.options.map(String) : [],
        })),
      }
    },

    async rows(collectionId, asked = {}, signal) {
      const rows: BrainyRow[] = []
      for (let call = 0; call < MAX_ROW_CALLS; call += 1) {
        const answer = await query(
          collectionId,
          {
            limit: ROWS_PER_CALL,
            offset: rows.length,
            ...(asked.filters?.length ? { filters: asked.filters } : {}),
            ...(asked.editedAfter ? { edited_after: asked.editedAfter } : {}),
          },
          signal,
        )
        const page = listOf(answer.rows, 'rows').map(rowOf)
        rows.push(...page)
        const total = typeof answer.total_rows === 'number' ? answer.total_rows : rows.length
        if (page.length === 0 || rows.length >= total) return rows
      }
      throw new ConnectorError('response_too_large')
    },

    async page(pageId, signal) {
      return parseBrainyPage(await session.call('fetch_page', { page_id: pageId }, signal))
    },

    async search(spaceId, question, signal) {
      const answer = fieldsOf(
        await session.call(
          'search',
          { query: question, space_id: spaceId, limit: PAGES_PER_SEARCH },
          signal,
        ),
        'search',
      )
      return listOf(answer.results ?? [], 'search').map((found) => ({
        pageId: idOf(found, ['page_id', 'id'], 'search'),
        title: text(found.title),
        collectionId: isFields(found.row_of) ? text(found.row_of.collection_id) || null : null,
        url: text(found.url),
        snippet: text(found.snippet),
      }))
    },

    async createSpace({ workspaceId, title, group }, signal) {
      const answer = await session.call(
        'create_space',
        { workspace_id: workspaceId, title, group, listing: 'private', role: 'read' },
        signal,
      )
      const space = fieldsOf(answer, 'space')
      return { id: idOf(space, ['page_id', 'id'], 'space_id'), title, url: text(space.url) }
    },

    async createCollection({ parentId, title, like }, signal) {
      const answer = await session.call(
        'create_collection',
        { parent_id: parentId, title, like },
        signal,
      )
      const made = fieldsOf(answer, 'collection')
      return { id: idOf(made, ['collection_id', 'page_id', 'id'], 'collection_id') }
    },

    async moveToCollection(pageId, collectionId, signal) {
      await session.call('move_page', { page_id: pageId, parent_id: collectionId }, signal)
    },
  }
}
