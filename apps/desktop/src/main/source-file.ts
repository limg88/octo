// The file a source of a project opens with the system: the original a text was extracted from,
// when the project still has it, so that a PDF opens as a PDF and not as the text read from it.
import { realpath } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { sourcePathOf } from '@octo/domain'

/** Where a path of the project really is; null when it is not there, or not inside the folder. */
async function inside(folder: string, path: string): Promise<string | null> {
  try {
    const root = await realpath(folder)
    const file = await realpath(resolve(folder, path))
    return file.startsWith(`${root}${sep}`) ? file : null
  } catch {
    return null
  }
}

/** The file to hand to the system for a source the reader already accepted as of the project. */
export async function fileToOpen(folder: string, path: string): Promise<string> {
  const original = sourcePathOf(path)
  const found = original === null ? null : await inside(folder, original)
  return found ?? (await realpath(resolve(folder, path)))
}
