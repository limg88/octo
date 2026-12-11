import type { DocumentSource, MeetingSource, MeetingWorkspace } from '@octo/application'
import { type Brainy, type BrainyRow, type Galley, McpToolError } from '@octo/connectors'
import { DomainError, type MeetingRow } from '@octo/domain'
import { feedFailure } from './connector-feed-reader.ts'

/** The properties of a meeting in Brainy, as the recorder names them. */
const PROPERTY = {
  title: 'Name',
  day: 'Date',
  time: 'Time',
  minutes: 'Duration (min)',
  project: 'Project',
  people: 'People',
  summary: 'Summary',
} as const
/** How the recorder titles the sub-page that holds the transcript of a meeting. */
const TRANSCRIPT_TITLE = /^Transcript:/i
const TITLE_LINE = /^# [^\n]*\n+/

const rowOf = (row: BrainyRow): MeetingRow => {
  const value = (name: keyof typeof PROPERTY): string => row.properties[PROPERTY[name]] ?? ''
  return {
    id: row.id,
    url: row.url,
    title: value('title'),
    // A date with a time is an instant: the day is its first ten characters.
    day: value('day').slice(0, 'YYYY-MM-DD'.length),
    time: value('time'),
    minutes: value('minutes'),
    project: value('project'),
    people: value('people'),
    summary: value('summary'),
    editedAt: row.editedAt,
  }
}

/** A failure of Brainy as a code the interface explains. */
async function told<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work()
  } catch (error) {
    throw feedFailure(error)
  }
}

/** The meetings of a project read from its collection in Brainy, as one person. */
export function createBrainyMeetingSource(brainy: Brainy): MeetingSource {
  return {
    list: (config, editedAfter) =>
      told(async () => {
        const { name } = await brainy.collection(config.collectionId)
        const rows = await brainy.rows(
          config.collectionId,
          editedAfter === null ? {} : { editedAfter },
        )
        return { collection: name, rows: rows.map(rowOf) }
      }),

    report: (meetingId) =>
      told(async () => {
        const page = await brainy.page(meetingId)
        const under = await brainy.pages({ parentId: meetingId })
        const transcript = under.find((child) => TRANSCRIPT_TITLE.test(child.title))
        return {
          text: page.markdown,
          revision: page.revision,
          transcriptId: transcript?.id ?? null,
        }
      }),

    search: (config, question) =>
      told(async () =>
        (await brainy.search(config.spaceId, question))
          .filter((found) => found.collectionId?.toLowerCase() === config.collectionId)
          .map(({ pageId, title, snippet }) => ({ meetingId: pageId, title, snippet })),
      ),

    transcript: (transcriptId) =>
      told(async () => {
        try {
          const page = await brainy.page(transcriptId)
          return { text: page.markdown.replace(TITLE_LINE, ''), url: page.url }
        } catch (error) {
          // The page is gone, or no longer open to this person: the meeting has no transcript.
          if (error instanceof McpToolError) return null
          throw error
        }
      }),
  }
}

/** The types of page of Brainy that are a collection. */
const COLLECTION_TYPES: readonly string[] = ['collection', 'inline_collection']

/** Brainy as who sets a project up uses it, as one person. */
export function createBrainyWorkspace(brainy: Brainy): MeetingWorkspace {
  const collectionsUnder = async (parentId: string) =>
    (await brainy.pages({ parentId }))
      .filter((page) => COLLECTION_TYPES.includes(page.type))
      .map((page) => ({ id: page.id, name: page.title }))

  return {
    workspaces: () =>
      told(async () => (await brainy.workspaces()).map(({ id, name }) => ({ id, name }))),

    spaces: (workspaceId) =>
      told(async () =>
        (await brainy.spaces(workspaceId)).map(({ id, title }) => ({ id, name: title })),
      ),

    collections: (parentId) => told(() => collectionsUnder(parentId)),

    archives: (workspaceId) =>
      told(async () => {
        const found = []
        for (const page of await brainy.pages({ workspaceId })) {
          if (page.space) continue
          if (COLLECTION_TYPES.includes(page.type)) found.push({ id: page.id, name: page.title })
          else found.push(...(await collectionsUnder(page.id)))
        }
        return found
      }),

    projects: (collectionId) =>
      told(async () => {
        const { properties } = await brainy.collection(collectionId)
        return properties.find(({ name }) => name === PROPERTY.project)?.options ?? []
      }),

    createSpace: (space) =>
      told(async () => {
        try {
          const made = await brainy.createSpace(space)
          return { id: made.id, name: made.title }
        } catch (error) {
          // Brainy answered and made nothing: most often a group it does not know.
          if (error instanceof McpToolError) throw new DomainError('space_refused', error.text)
          throw error
        }
      }),

    createCollection: (made) =>
      told(async () => ({ id: (await brainy.createCollection(made)).id, name: made.title })),

    move: (meetingId, collectionId) => told(() => brainy.moveToCollection(meetingId, collectionId)),
  }
}

/** The documents of a project read from a collection of Galley, as one person. */
export function createGalleyDocumentSource(galley: Galley): DocumentSource {
  return {
    collections: () =>
      told(async () => (await galley.collections()).map(({ id, name }) => ({ id, name }))),

    documents: (collectionId) =>
      told(async () =>
        (await galley.documents(collectionId)).map((document) => ({
          id: document.id,
          path: document.path,
          kind: document.kind,
          size: document.size,
          status: document.status,
          contentAt: document.contentAt,
          sha256: document.sha256,
          version: document.version,
          warnings: document.warnings,
        })),
      ),

    changes: (collectionId, after) =>
      told(async () => {
        const { changes, cursor, reset } = await galley.changes(collectionId, after)
        return { changed: changes.length, cursor, reset }
      }),

    parts: (documentId) => told(() => galley.text(documentId)),

    search: (collectionId, question) => told(() => galley.search(collectionId, question)),
  }
}
