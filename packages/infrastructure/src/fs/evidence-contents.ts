import { createHash, randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { EvidenceContents, ProjectProjection } from '@octo/application'
import { evidencePathOf, isSha256 } from '@octo/domain'

const NOT_THERE = 'ENOENT'
const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  )

/** Writes a file so that nobody ever reads half of it: beside its place first, then moved there. */
async function writeWhole(target: string, write: (temporary: string) => Promise<void>) {
  await mkdir(dirname(target), { recursive: true })
  const temporary = `${target}.${randomUUID()}.tmp`
  await write(temporary)
  await rename(temporary, target)
}

/**
 * The contents of the evidence on the disk of the server: each kept once under its SHA-256, in a
 * folder beside the folders of the projects that the agent never reads. Placing a content copies
 * it into the folder of the project; what it replaces is still here under its own name.
 */
export function createFsEvidenceContents(options: {
  /** The folder of a project, as the server keeps it. */
  projectFolder: (projectId: string) => string
  /** Where the contents of a project are kept by what they are. */
  contentsFolder: (projectId: string) => string
}): EvidenceContents {
  const kept = (projectId: string, sha256: string): string => {
    if (!isSha256(sha256)) throw new Error('not a SHA-256')
    return join(options.contentsFolder(projectId), sha256)
  }

  return {
    async keep(projectId, content) {
      const sha256 = createHash('sha256').update(content).digest('hex')
      const target = kept(projectId, sha256)
      if (!(await exists(target))) {
        await writeWhole(target, (temporary) => writeFile(temporary, content))
      }
      return { sha256, size: content.byteLength }
    },

    async place(projectId, path, sha256) {
      const safe = evidencePathOf(path)
      if (safe === null) throw new Error('not a path of the project')
      const source = kept(projectId, sha256)
      await writeWhole(join(options.projectFolder(projectId), safe), (temporary) =>
        copyFile(source, temporary),
      )
    },

    async read(projectId, sha256) {
      try {
        return await readFile(kept(projectId, sha256))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === NOT_THERE) return null
        throw error
      }
    },
  }
}

/**
 * The shared state written as texts in the folder of a project, one way: Postgres holds the
 * state, the folder shows it to the agent that reads and cites it.
 */
export function createFsProjectProjection(
  projectFolder: (projectId: string) => string,
): ProjectProjection {
  return {
    async write(projectId, path, text) {
      const safe = evidencePathOf(path)
      if (safe === null) throw new Error('not a path of the project')
      await writeWhole(join(projectFolder(projectId), safe), (temporary) =>
        writeFile(temporary, text),
      )
    },
  }
}
