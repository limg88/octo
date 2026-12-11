import { type EvidenceClass, isUncitablePath, type ProjectText, textOfFile } from '@octo/domain'
import type {
  MemoryWriter,
  OriginalStore,
  ProjectFiles,
  ProjectRules,
  ProjectTexts,
} from './ports.ts'

/** What the PM wrote for the project in its folder, read once by the import. */
export const PROJECT_RULES_FILE = 'CLAUDE.md'
/** The rules travel in the prompt of every run: longer ones are cut, as on the desktop. */
export const MAX_PROJECT_RULES_CHARS = 60_000
const DEFAULT_CLASS: EvidenceClass = 'interna'

/** Who each file of a project may be shown to, as its owner said; absent: internal. */
export type ClassesOf = (projectId: string) => Promise<ReadonlyMap<string, EvidenceClass>>

export type TextMirrorDeps = {
  texts: Pick<ProjectTexts, 'put' | 'removeByPath'>
  /** The project a folder of the server is of; null for any other folder. */
  projectOf: (folder: string) => string | null
  classesOf: ClassesOf
  /** Where the originals go (spreadsheets, attachments); absent: they stay in the folder only. */
  originals?: Pick<OriginalStore, 'put'>
  report?: (error: unknown) => void
}

/** An original worth keeping: what is never a source stays out, as for the texts. */
const isOriginal = (path: string): boolean => !isUncitablePath(path)

/**
 * What the readings of the server write, kept in Postgres too: each file that is a text of the
 * project (a mail, a meeting, the text of a document) is put in the texts as it is written, and
 * forgotten as it is removed. The readings do not change; the folder goes when nothing reads it.
 */
export function createTextMirror(deps: TextMirrorDeps) {
  async function keep(folder: string, path: string, content: string): Promise<void> {
    const projectId = deps.projectOf(folder)
    if (projectId === null) return
    const found = textOfFile(path, content)
    if (found.kind !== 'text') return
    const classes = await deps.classesOf(projectId)
    const text: ProjectText = {
      ...found.text,
      class: classes.get(path) ?? DEFAULT_CLASS,
      url: null,
    }
    await deps.texts.put(projectId, text, found.passages)
  }

  /** A failure to keep a text stops no reading: it is told, and the next reading tries again. */
  const safely = async (work: () => Promise<unknown>): Promise<void> => {
    try {
      await work()
    } catch (error) {
      deps.report?.(error)
    }
  }

  return {
    writer(inner: MemoryWriter): MemoryWriter {
      return {
        async write(folder, path, content) {
          const outcome = await inner.write(folder, path, content)
          await safely(() => keep(folder, path, content))
          return outcome
        },
        async writeBytes(folder, path, bytes) {
          await inner.writeBytes(folder, path, bytes)
          const projectId = deps.projectOf(folder)
          const originals = deps.originals
          if (projectId === null || originals === undefined || !isOriginal(path)) return
          await safely(() => originals.put(projectId, path, bytes))
        },
        claim: (folder) => inner.claim(folder),
      }
    },
    files<Files extends Pick<ProjectFiles, 'remove'>>(inner: Files): Files {
      return {
        ...inner,
        async remove(folder: string, path: string) {
          await inner.remove(folder, path)
          const projectId = deps.projectOf(folder)
          if (projectId !== null) await safely(() => deps.texts.removeByPath(projectId, path))
        },
      }
    },
  }
}

/** What an import brought, file by file, and what it left out with why. */
export type ImportReport = {
  dryRun: boolean
  added: number
  changed: number
  unchanged: number
  /** By kind of text: how many texts the folder held. */
  byKind: Record<string, number>
  /** Files kept as they are in the storage of the originals. */
  originals: number
  rules: 'imported' | 'none'
  skipped: Array<{ path: string; reason: string }>
}

export type FolderImportDeps = {
  files: Pick<ProjectFiles, 'under' | 'readText' | 'read'>
  texts: Pick<ProjectTexts, 'put'>
  /** Where the files that are not texts go; absent: they are left out, and said. */
  originals?: Pick<OriginalStore, 'put'>
  rules: Pick<ProjectRules, 'save'>
  classesOf: ClassesOf
}

/**
 * Brings the folder of a project into Postgres once: its texts with their class, and its rules.
 * Idempotent: a text already there with the same content stays at its revision. With `dryRun`
 * it reads everything and writes nothing.
 */
export function createFolderImport(deps: FolderImportDeps) {
  return async function importFolder(
    projectId: string,
    folder: string,
    options: { dryRun: boolean },
  ): Promise<ImportReport> {
    const report: ImportReport = {
      dryRun: options.dryRun,
      added: 0,
      changed: 0,
      unchanged: 0,
      byKind: {},
      originals: 0,
      rules: 'none',
      skipped: [],
    }
    const classes = await deps.classesOf(projectId)
    for (const path of await deps.files.under(folder, '')) {
      if (path === PROJECT_RULES_FILE) {
        const rules = (await deps.files.readText(folder, path)) ?? ''
        if (!options.dryRun)
          await deps.rules.save(projectId, rules.slice(0, MAX_PROJECT_RULES_CHARS))
        report.rules = 'imported'
        continue
      }
      const content = path.endsWith('.md') ? await deps.files.readText(folder, path) : null
      const found = content === null ? null : textOfFile(path, content)
      if (found === null && deps.originals !== undefined && isOriginal(path)) {
        report.originals += 1
        if (!options.dryRun)
          await deps.originals.put(projectId, path, await deps.files.read(folder, path))
        continue
      }
      if (found === null || found.kind !== 'text') {
        report.skipped.push({
          path,
          reason: found?.reason ?? (isOriginal(path) ? 'not_text' : 'uncitable'),
        })
        continue
      }
      report.byKind[found.text.kind] = (report.byKind[found.text.kind] ?? 0) + 1
      if (options.dryRun) continue
      const text: ProjectText = {
        ...found.text,
        class: classes.get(path) ?? DEFAULT_CLASS,
        url: null,
      }
      const { outcome } = await deps.texts.put(projectId, text, found.passages)
      report[outcome] += 1
    }
    return report
  }
}
