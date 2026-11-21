import { copyFile, link, mkdir, readdir, realpath, rm } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import type { RunViews } from '@octo/application'

/**
 * The views of the runs under a folder of the server, one per run. A view holds the files of the
 * project as hard links, so that a large project costs a run nothing; a run never has a tool
 * that writes in its view. A link of the project is left out: it could lead anywhere.
 */
export function createFsRunViews(root: string): RunViews {
  return {
    async open(projectFolder, runId, excluded) {
      const folder = join(root, runId)
      await rm(folder, { recursive: true, force: true })
      await mkdir(folder, { recursive: true })
      // A project nothing was published in yet has no folder: its view is empty.
      const entries = await readdir(projectFolder, { withFileTypes: true, recursive: true }).catch(
        () => [],
      )
      for (const entry of entries) {
        if (!entry.isFile()) continue
        const file = join(entry.parentPath, entry.name)
        const path = relative(projectFolder, file).split(sep).join('/')
        if (excluded(path)) continue
        const seen = join(folder, path)
        await mkdir(dirname(seen), { recursive: true })
        // Another disk has no hard links to give: there the file is copied.
        await link(file, seen).catch(() => copyFile(file, seen))
      }
      return {
        folder: await realpath(folder),
        close: () => rm(folder, { recursive: true, force: true }),
      }
    },
  }
}
