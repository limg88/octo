import {
  DomainError,
  GALLEY_READY,
  GALLEY_TEXT_FOLDER,
  type GalleySourceConfig,
  galleyDocumentText,
  galleyTextPath,
  isSafeGalleyPath,
  movedGalleyText,
  type Project,
  type SourceRun,
} from '@octo/domain'
import type {
  DocumentSource,
  MemoryWriter,
  ProjectFiles,
  SourceDocument,
  SourceSettings,
} from './ports.ts'
import type { ReadingKind, ReadingOptions, ReadingResult, Readings } from './readings.ts'

const GALLEY: ReadingKind = { source: 'galley' }
const SOURCE = 'galley'

export type GalleyDocumentsDeps = {
  settings: Pick<SourceSettings, 'load'>
  readings: Readings
  /** Galley, as the person the documents are read as. */
  source: DocumentSource
  files: Pick<ProjectFiles, 'under' | 'readText' | 'remove'>
  writer: Pick<MemoryWriter, 'write'>
}

export type GalleyDocuments = {
  configured(project: Project): Promise<boolean>
  /**
   * Brings in the text of the documents of the collection of the project that changed, renames
   * those that were moved and takes away those that are gone. One reading per project at a time.
   */
  sync(project: Project, options?: ReadingOptions): Promise<SourceRun>
}

/** A document as the project holds it: where its text is and which content it is of. */
type Held = { path: string; content: string }
/**
 * Where the next reading starts: the cursor of the changes of Galley, and the documents held by
 * their id. A document is told by its id, never by its path: a move is not a new document.
 */
type Cursor = { collectionId: string; cursor: string | null; held: Record<string, Held> }

function cursorOf(text: string | null, collectionId: string): Cursor | null {
  if (text === null) return null
  try {
    const parsed = JSON.parse(text) as Partial<Cursor>
    const whole = typeof parsed.held === 'object' && parsed.held !== null
    // Another collection: nothing of what is held is of this one.
    return whole && parsed.collectionId === collectionId ? (parsed as Cursor) : null
  } catch {
    return null
  }
}

/** What tells a content from the next: its hash, or its version where Galley gives no hash. */
const contentOf = (document: SourceDocument): string =>
  document.sha256 || `version ${document.version}`

export function createGalleyDocuments(deps: GalleyDocumentsDeps): GalleyDocuments {
  const configOf = async (project: Project): Promise<GalleySourceConfig | null> =>
    (await deps.settings.load(project.folder)).galley

  async function read(
    project: Project,
    config: GalleySourceConfig,
    before: Cursor | null,
  ): Promise<ReadingResult> {
    const { folder } = project
    const { changed, cursor, reset } = await deps.source.changes(
      config.collectionId,
      before?.cursor ?? null,
    )
    const held = new Map(Object.entries(before?.held ?? {}))
    const kept = (next: Record<string, Held>): string =>
      JSON.stringify({
        collectionId: config.collectionId,
        cursor: cursor ?? before?.cursor ?? null,
        held: next,
      } satisfies Cursor)
    if (before !== null && !reset && changed === 0) {
      return { written: 0, unchanged: held.size, cursor: kept(before.held) }
    }

    const listed = await deps.source.documents(config.collectionId)
    // A path that would leave the folder of the texts is of no document Octo writes.
    const documents = listed.filter(
      (document) => document.status === GALLEY_READY && isSafeGalleyPath(document.path),
    )
    const same = (document: SourceDocument): Held | null => {
      const was = held.get(document.id)
      return was && was.content === contentOf(document) ? was : null
    }
    // What was moved is read before anything is written: a new document may take its old place.
    const moved = new Map<string, string>()
    for (const document of documents) {
      const was = same(document)
      if (!was || was.path === document.path || !isSafeGalleyPath(was.path)) continue
      const text = await deps.files.readText(folder, galleyTextPath(was.path))
      const renamed = text === null ? null : movedGalleyText(text, document)
      if (renamed !== null) moved.set(document.id, renamed)
    }

    const counts = { written: 0, unchanged: 0 }
    const next: Record<string, Held> = {}
    for (const document of documents) {
      next[document.id] = { path: document.path, content: contentOf(document) }
      if (same(document)?.path === document.path) {
        counts.unchanged += 1
        continue
      }
      const text =
        moved.get(document.id) ?? galleyDocumentText(document, await deps.source.parts(document.id))
      counts[await deps.writer.write(folder, galleyTextPath(document.path), text)] += 1
    }
    // Deleted in Galley, moved, or no longer indexed: its text leaves the project.
    const current = new Set(Object.values(next).map(({ path }) => galleyTextPath(path)))
    for (const path of await deps.files.under(folder, GALLEY_TEXT_FOLDER)) {
      if (!current.has(path)) await deps.files.remove(folder, path)
    }
    return { ...counts, cursor: kept(next) }
  }

  return {
    configured: async (project) => (await configOf(project)) !== null,

    async sync(project, options = {}) {
      const config = await configOf(project)
      if (!config) throw new DomainError('source_not_configured', SOURCE)
      return deps.readings.run(project, GALLEY, options, ({ cursor }) =>
        read(project, config, cursorOf(cursor, config.collectionId)),
      )
    },
  }
}
