import { randomUUID } from 'node:crypto'
import { type FakeMcp, FakeToolRefusal, startFakeMcp } from './fake-mcp.ts'

export type FakeMeeting = {
  id?: string
  title: string
  day: string
  time?: string
  minutes?: number
  project?: string
  people?: string
  summary?: string
  /** The report, as Markdown. */
  body?: string
  /** The text of the sub-page «Transcript: …»; none when left out. */
  transcript?: string
}

type Row = {
  id: string
  collectionId: string
  properties: Record<string, string>
  body: string
  revision: number
  editedAt: string
  transcript: { id: string; text: string } | null
}
type Collection = { id: string; parentId: string; name: string; options: string[] }
type Space = { id: string; workspaceId: string; title: string; group: string }

/** Shorter words (articles, prepositions) match almost any text. */
const MIN_WORD_CHARS = 4
const SNIPPET_CHARS = 80

export type FakeBrainy = FakeMcp & {
  workspaceId: string
  /** A private page with the collection the recorder publishes to: its id. */
  archiveId: string
  /** The groups that exist, as Settings → Groups would list them. */
  groups: Set<string>
  /** The collections the person signed in cannot open. */
  hidden: Set<string>
  spaces: Space[]
  collections: Collection[]
  addMeeting(collectionId: string, meeting: FakeMeeting): string
  /** Writes the report of a meeting again: its revision and its edit time change. */
  rewrite(id: string, body: string): void
  trash(id: string): void
  /** Where a row is now. */
  collectionOf(id: string): string | null
  rowsOf(collectionId: string): string[]
}

const ORIGIN = 'https://brainy.example'
const uuid = (): string => randomUUID()
const PROPERTIES = (options: string[]) => [
  { name: 'Name', type: 'title' },
  { name: 'Date', type: 'date' },
  { name: 'Time', type: 'text' },
  { name: 'Duration (min)', type: 'number' },
  { name: 'Project', type: 'select', options },
  { name: 'People', type: 'text' },
  { name: 'Summary', type: 'text' },
]

/**
 * A Brainy on this computer, with what Octo uses of it: a workspace, an archive of meetings,
 * spaces by group, collections, rows with a report and a transcript. For tests and demos.
 */
export async function startFakeBrainy(
  options: { projects?: string[]; workspace?: string; now?: () => Date } = {},
): Promise<FakeBrainy> {
  const now = options.now ?? (() => new Date())
  const workspaceId = uuid()
  const archivePage = uuid()
  const archiveId = uuid()
  const projects = options.projects ?? ['Aurora', 'Borea', 'Colloqui']
  const spaces: Space[] = []
  const collections: Collection[] = [
    { id: archiveId, parentId: archivePage, name: 'Logbook 2026', options: projects },
  ]
  const groups = new Set<string>()
  const hidden = new Set<string>()
  let rows: Row[] = []
  let clock = 0
  /** Edit times never repeat, whatever the clock of the test says. */
  const stamp = (): string => {
    clock += 1
    return new Date(now().getTime() + clock).toISOString()
  }
  const urlOf = (id: string): string => `${ORIGIN}/w/${workspaceId}/${id}`
  const text = (value: unknown): string => (typeof value === 'string' ? value : '')

  function collection(id: unknown): Collection {
    const found = collections.find((candidate) => candidate.id === id)
    if (!found || hidden.has(found.id)) throw new FakeToolRefusal('Collection not found')
    return found
  }

  const header = (id: string, parent: string, revision: number, editedAt: string): string =>
    [
      '---',
      `page_id: ${id}`,
      `url: ${urlOf(id)}`,
      `workspace_id: ${workspaceId}`,
      `parent: ${parent}`,
      'role: full_access',
      `last_edited_at: ${editedAt}`,
      `revision: ${revision.toString(16).padStart(16, '0')}`,
      '---',
      '',
    ].join('\n')

  const fake = await startFakeMcp({
    scopes: ['read', 'write'],
    tools: {
      list_workspaces: () => [
        { id: workspaceId, name: options.workspace ?? 'Octo', role: 'owner', default: true },
      ],
      list_spaces: () =>
        spaces.map((space) => ({ page_id: space.id, title: space.title, url: urlOf(space.id) })),
      list_pages: ({ parent_id }) => {
        if (parent_id === undefined) {
          return [
            ...spaces.map((space) => ({
              page_id: space.id,
              title: space.title,
              type: 'page',
              space: true,
              url: urlOf(space.id),
            })),
            { page_id: archivePage, title: 'Meetings', type: 'page', space: false, url: '' },
          ]
        }
        const row = rows.find((candidate) => candidate.id === parent_id)
        if (row) {
          return row.transcript === null
            ? []
            : [
                {
                  page_id: row.transcript.id,
                  title: `Transcript: ${row.properties.Name}`,
                  type: 'page',
                  url: urlOf(row.transcript.id),
                },
              ]
        }
        return collections
          .filter((candidate) => candidate.parentId === parent_id && !hidden.has(candidate.id))
          .map((candidate) => ({
            page_id: candidate.id,
            title: candidate.name,
            type: candidate.parentId === archivePage ? 'inline_collection' : 'collection',
            url: urlOf(candidate.id),
          }))
      },
      query_collection: (args) => {
        const asked = collection(args.collection_id)
        const filters = (args.filters ?? []) as Array<{
          property: string
          operator: string
          value?: string
        }>
        const after = text(args.edited_after)
        const matching = rows
          .filter((row) => row.collectionId === asked.id)
          .filter((row) => after === '' || Date.parse(row.editedAt) > Date.parse(after))
          .filter((row) =>
            filters.every((filter) => {
              if (filter.operator !== 'is') throw new FakeToolRefusal('Unsupported operator')
              return (row.properties[filter.property] ?? '') === filter.value
            }),
          )
        const offset = Number(args.offset ?? 0)
        const limit = Number(args.limit ?? 100)
        return {
          collection_id: asked.id,
          name: asked.name,
          properties: PROPERTIES(asked.options),
          total_rows: matching.length,
          offset,
          rows: matching.slice(offset, offset + limit).map((row) => ({
            page_id: row.id,
            url: urlOf(row.id),
            edited_at: row.editedAt,
            properties: row.properties,
          })),
        }
      },
      fetch_page: ({ page_id }) => {
        const row = rows.find((candidate) => candidate.id === page_id)
        if (row && !hidden.has(row.collectionId)) {
          const head = header(row.id, `collection ${row.collectionId}`, row.revision, row.editedAt)
          return `${head}\n# ${row.properties.Name}\n\n${row.body}\n`
        }
        const parent = rows.find((candidate) => candidate.transcript?.id === page_id)
        if (parent?.transcript && !hidden.has(parent.collectionId)) {
          const head = header(parent.transcript.id, `page ${parent.id}`, 1, parent.editedAt)
          return `${head}\n# Transcript: ${parent.properties.Name}\n\n${parent.transcript.text}\n`
        }
        throw new FakeToolRefusal('Page not found')
      },
      // By words alone, under a space: rows of every collection there, and the transcripts as
      // pages of their own, which are rows of nothing.
      search: ({ query, space_id }) => {
        const words = String(query)
          .toLowerCase()
          .split(/\W+/)
          .filter((word) => word.length >= MIN_WORD_CHARS)
        const holds = (value: string): boolean =>
          words.some((word) => value.toLowerCase().includes(word))
        const under = collections.filter(
          (candidate) => candidate.parentId === space_id && !hidden.has(candidate.id),
        )
        const results = rows.flatMap((row) => {
          const of = under.find((candidate) => candidate.id === row.collectionId)
          if (!of) return []
          const title = row.properties.Name ?? ''
          const found = []
          if (holds(`${title} ${row.body}`)) {
            found.push({
              page_id: row.id,
              title,
              row_of: { collection_id: of.id, name: of.name },
              url: urlOf(row.id),
              snippet: row.body.slice(0, SNIPPET_CHARS),
            })
          }
          if (row.transcript && holds(row.transcript.text)) {
            found.push({
              page_id: row.transcript.id,
              title: `Transcript: ${title}`,
              url: urlOf(row.transcript.id),
              snippet: row.transcript.text.slice(0, SNIPPET_CHARS),
            })
          }
          return found
        })
        return { search: 'words', results }
      },
      create_space: ({ title, group }) => {
        if (!groups.has(text(group))) throw new FakeToolRefusal(`Unknown group "${text(group)}"`)
        const space = { id: uuid(), workspaceId, title: text(title), group: text(group) }
        spaces.push(space)
        return { page_id: space.id, url: urlOf(space.id) }
      },
      create_collection: ({ parent_id, title, like }) => {
        const model = collection(like)
        const made = {
          id: uuid(),
          parentId: text(parent_id),
          name: text(title),
          options: [...model.options],
        }
        collections.push(made)
        return { collection_id: made.id, url: urlOf(made.id) }
      },
      move_page: ({ page_id, parent_id }) => {
        const row = rows.find((candidate) => candidate.id === page_id)
        if (!row || hidden.has(row.collectionId)) throw new FakeToolRefusal('Page not found')
        row.collectionId = collection(parent_id).id
        row.editedAt = stamp()
        return { page_id: row.id }
      },
    },
  })

  return Object.assign(fake, {
    workspaceId,
    archiveId,
    groups,
    hidden,
    spaces,
    collections,
    addMeeting(collectionId: string, meeting: FakeMeeting): string {
      const id = meeting.id ?? uuid()
      rows.push({
        id,
        collectionId,
        properties: {
          Name: meeting.title,
          Date: meeting.day,
          Time: meeting.time ?? '10:00',
          'Duration (min)': String(meeting.minutes ?? 30),
          Project: meeting.project ?? '',
          People: meeting.people ?? '',
          Summary: meeting.summary ?? '',
        },
        body: meeting.body ?? '## Riepilogo\n\nNiente da dire.',
        revision: 1,
        editedAt: stamp(),
        transcript: meeting.transcript ? { id: uuid(), text: meeting.transcript } : null,
      })
      return id
    },
    rewrite(id: string, body: string): void {
      const row = rows.find((candidate) => candidate.id === id)
      if (!row) throw new Error(`no meeting ${id}`)
      row.body = body
      row.revision += 1
      row.editedAt = stamp()
    },
    trash(id: string): void {
      rows = rows.filter((row) => row.id !== id)
    },
    collectionOf: (id: string) => rows.find((row) => row.id === id)?.collectionId ?? null,
    rowsOf: (collectionId: string) =>
      rows.filter((row) => row.collectionId === collectionId).map((row) => row.id),
  })
}
