import { createHash, randomUUID } from 'node:crypto'
import { type FakeMcp, FakeToolRefusal, startFakeMcp } from './fake-mcp.ts'

export type FakeDocument = {
  id?: string
  path: string
  kind?: string
  /** The text by page; one page with number null for a document with no pages (Word). */
  pages: Array<{ page: number | null; text: string }>
  status?: string
  warnings?: string[]
}

type Stored = Required<Omit<FakeDocument, 'id'>> & {
  id: string
  version: number
  contentAt: string
}
type Change = { cursor: string; documentId: string; path: string; change: string }

export type FakeGalley = FakeMcp & {
  collectionId: string
  /** Adds a document, or gives a new content to the one with that id. */
  put(document: FakeDocument): string
  move(id: string, path: string): void
  remove(id: string): void
  /** The changes kept are forgotten, as when the audit log no longer has them. */
  forgetChanges(): void
}

/** A Galley on this computer: one collection, documents with a text, a log of changes. */
export async function startFakeGalley(
  options: { collection?: string; now?: () => Date } = {},
): Promise<FakeGalley> {
  const now = options.now ?? (() => new Date())
  const collectionId = randomUUID()
  const documents = new Map<string, Stored>()
  let changes: Change[] = []
  let sequence = 0
  /** Cursors grow with every change, like the ids of Galley. */
  const cursor = (): string => {
    sequence += 1
    return `00000000-0000-7000-8000-${sequence.toString(16).padStart(12, '0')}`
  }
  let floor = cursor()
  const log = (document: Stored, change: string): void => {
    changes.push({ cursor: cursor(), documentId: document.id, path: document.path, change })
  }
  const textOf = (document: Stored): string =>
    document.pages
      .map(({ page, text }) => (page === null ? text : `<!-- page ${page} -->\n${text}`))
      .join('\n\n')

  const fake = await startFakeMcp({
    scopes: ['read'],
    tools: {
      list_collections: () => [
        {
          id: collectionId,
          name: options.collection ?? 'Aurora',
          documents: documents.size,
          role: 'reader',
        },
      ],
      list_documents: ({ collection_id, limit, after }) => {
        if (collection_id !== collectionId) throw new FakeToolRefusal('Collection not found')
        const all = [...documents.values()].sort((a, b) => (a.path < b.path ? -1 : 1))
        const from = typeof after === 'string' ? all.findIndex((doc) => doc.path > after) : 0
        const page = from < 0 ? [] : all.slice(from, from + Number(limit ?? 100))
        const last = page.at(-1)
        const more = last !== undefined && all.indexOf(last) < all.length - 1
        return {
          documents: page.map((document) => {
            const body = textOf(document)
            return {
              id: document.id,
              collectionId,
              path: document.path,
              filename: document.path.split('/').at(-1),
              title: 'TITOLO DEL MASTER',
              kind: document.kind,
              size: Buffer.byteLength(body),
              status: document.status,
              pageCount: document.pages.some(({ page }) => page !== null)
                ? document.pages.length
                : null,
              warnings: document.warnings,
              version: document.version,
              contentAt: document.contentAt,
              sha256: createHash('sha256').update(body).digest('hex'),
            }
          }),
          ...(more ? { next: last.path } : {}),
        }
      },
      list_changes: ({ collection_id, after, limit }) => {
        if (collection_id !== collectionId) throw new FakeToolRefusal('Collection not found')
        const latest = changes.at(-1)?.cursor ?? floor
        if (typeof after !== 'string' || after < floor) {
          return { changes: [], cursor: latest, more: false, reset: true }
        }
        const later = changes.filter((change) => change.cursor > after)
        const page = later.slice(0, Number(limit ?? 500))
        return {
          changes: page.map((change) => ({
            id: change.documentId,
            path: change.path,
            change: change.change,
            cursor: change.cursor,
          })),
          cursor: page.at(-1)?.cursor ?? after,
          more: page.length < later.length,
          reset: false,
        }
      },
      fetch_document: ({ document_id }) => {
        const document = documents.get(String(document_id))
        if (!document) throw new FakeToolRefusal('Document not found')
        return [
          '# TITOLO DEL MASTER',
          '',
          `- Document: ${document.id}`,
          `- Path: ${document.path}`,
          `- Status: ${document.status}`,
          '',
          textOf(document),
          '',
        ].join('\n')
      },
    },
  })

  return Object.assign(fake, {
    collectionId,
    put(document: FakeDocument): string {
      const before = document.id ? documents.get(document.id) : undefined
      const stored: Stored = {
        id: before?.id ?? document.id ?? randomUUID(),
        path: document.path,
        kind: document.kind ?? 'pdf',
        pages: document.pages,
        status: document.status ?? 'indexed',
        warnings: document.warnings ?? [],
        version: (before?.version ?? 0) + 1,
        contentAt: now().toISOString(),
      }
      documents.set(stored.id, stored)
      log(stored, before ? 'content' : 'added')
      return stored.id
    },
    move(id: string, path: string): void {
      const document = documents.get(id)
      if (!document) throw new Error(`no document ${id}`)
      document.path = path
      log(document, 'moved')
    },
    remove(id: string): void {
      const document = documents.get(id)
      if (!document) return
      documents.delete(id)
      log(document, 'deleted')
    },
    forgetChanges(): void {
      changes = []
      floor = cursor()
    },
  })
}
