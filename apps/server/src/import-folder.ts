// Brings the folder of a shared project into Postgres, once: its mails, meetings and texts of
// documents with their class, and its rules. Idempotent; `--dry-run` writes nothing.
// Usage: node apps/server/src/import-folder.ts --project <id> --folder <path> [--dry-run]
// The database is OCTO_DATABASE_URL, as for the server; the originals go to the storage of
// OCTO_S3_URL when it is set, and are left out otherwise.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import {
  type ClassesOf,
  createFolderImport,
  type ImportReport,
  type OriginalStore,
  type UploadKeeper,
} from '@octo/application'
import { DomainError, EVIDENCE_CLASSES, type EvidenceClass } from '@octo/domain'
import { createFsProjectFiles, createS3OriginalStore, unpackArchive } from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgProjectRules,
  createPgProjectTexts,
  type OctoDatabase,
  openDatabase,
} from '@octo/persistence'
import { originalsConfigOf } from './config.ts'

export type ImportArguments = { project: string; folder: string; dryRun: boolean }

/** The arguments of the command, or an error that says how to call it. */
export function importArgumentsOf(args: readonly string[]): ImportArguments {
  const { values } = parseArgs({
    args: [...args],
    options: {
      project: { type: 'string' },
      folder: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
    strict: true,
  })
  if (!values.project || !values.folder) {
    throw new Error('usage: import-folder.ts --project <id> --folder <path> [--dry-run]')
  }
  return { project: values.project, folder: values.folder, dryRun: values['dry-run'] }
}

const isClass = (value: string | undefined): value is EvidenceClass =>
  EVIDENCE_CLASSES.includes(value as EvidenceClass)

/** Who each file may be shown to, as the register of the project says. */
export const classesFromRegister =
  (db: OctoDatabase): ClassesOf =>
  async (projectId) =>
    new Map(
      (await createPgAcquisitions(db).register(projectId)).flatMap((evidence) =>
        isClass(evidence.class) ? [[evidence.path, evidence.class] as const] : [],
      ),
    )

export async function importFolderInto(
  db: OctoDatabase,
  args: ImportArguments,
  originals: OriginalStore | null = null,
): Promise<ImportReport> {
  const known = await db
    .selectFrom('shared_project')
    .select('id')
    .where('id', '=', args.project)
    .executeTakeFirst()
  if (!known) throw new Error(`no shared project ${args.project}: create it first`)
  return createFolderImport({
    files: createFsProjectFiles(),
    texts: createPgProjectTexts(db),
    rules: createPgProjectRules(db),
    classesOf: classesFromRegister(db),
    ...(originals === null ? {} : { originals }),
  })(args.project, args.folder, { dryRun: args.dryRun })
}

/** Where an archive sent from a page is unpacked, for the time of its import. */
const UNPACKED_FOLDER = 'archivi'

/**
 * Brings into a shared project the zip of a folder sent from a page: unpacked under the data
 * folder of the server, imported as the command does, then taken away whatever happened.
 */
export function archiveImporter(
  db: OctoDatabase,
  dataFolder: string,
  originals: OriginalStore | null,
): (projectId: string, archive: Uint8Array) => Promise<ImportReport> {
  return async (projectId, archive) => {
    const parent = join(dataFolder, UNPACKED_FOLDER)
    await mkdir(parent, { recursive: true })
    const folder = await mkdtemp(join(parent, 'import-'))
    try {
      await unpackArchive(archive, folder)
      return await importFolderInto(db, { project: projectId, folder, dryRun: false }, originals)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }
}

/**
 * Keeps files sent from a page with the texts of a project: placed in a folder of their own where
 * the desktop app writes them, then brought in as the import of a folder does.
 */
const MARKDOWN = '.md'

export function uploadKeeper(
  db: OctoDatabase,
  dataFolder: string,
  originals: OriginalStore | null,
): UploadKeeper {
  return async (projectId, files) => {
    // A page only adds: a text the project has is never replaced from a page, whoever sends it.
    const texts = files.map((file) => file.path).filter((path) => path.endsWith(MARKDOWN))
    if (texts.length > 0) {
      const there = await db
        .selectFrom('project_text')
        .select('path')
        .where('project_id', '=', projectId)
        .where('path', 'in', texts)
        .executeTakeFirst()
      if (there) throw new DomainError('upload_exists')
    }
    const parent = join(dataFolder, UNPACKED_FOLDER)
    await mkdir(parent, { recursive: true })
    const folder = await mkdtemp(join(parent, 'upload-'))
    try {
      for (const file of files) {
        const path = join(folder, file.path)
        // Paths are made by the server, never sent: nothing lands outside the folder.
        if (!path.startsWith(`${folder}/`))
          throw new Error(`a path outside the folder: ${file.path}`)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, file.content)
      }
      return await importFolderInto(db, { project: projectId, folder, dryRun: false }, originals)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }
}

/** The report as a person reads it, in Italian. */
export function reportLines(report: ImportReport): string[] {
  const kinds = Object.entries(report.byKind)
    .map(([kind, count]) => `${kind} ${count}`)
    .join(', ')
  return [
    report.dryRun ? 'Prova a secco: nulla è stato scritto.' : 'Import eseguito.',
    `Testi trovati: ${kinds || 'nessuno'}.`,
    ...(report.dryRun
      ? []
      : [`Nuovi ${report.added}, cambiati ${report.changed}, invariati ${report.unchanged}.`]),
    `Originali nell'archivio: ${report.originals}.`,
    `Regole del progetto: ${report.rules === 'imported' ? 'importate' : 'nessuna'}.`,
    report.skipped.length === 0 ? 'Scartati: nessuno.' : `Scartati ${report.skipped.length}:`,
    ...report.skipped.map(({ path, reason }) => `  ${path} (${reason})`),
  ]
}

const DATABASE_VARIABLE = 'OCTO_DATABASE_URL'

if (import.meta.main) {
  const args = importArgumentsOf(process.argv.slice(2))
  const url = process.env[DATABASE_VARIABLE]
  if (!url) throw new Error(`${DATABASE_VARIABLE} is not set`)
  const storage = originalsConfigOf(process.env)
  const db = openDatabase(url)
  try {
    const originals = storage === null ? null : createS3OriginalStore(storage)
    for (const line of reportLines(await importFolderInto(db, args, originals))) console.log(line)
  } finally {
    await db.destroy()
  }
}
