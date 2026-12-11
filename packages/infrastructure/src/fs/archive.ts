import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, normalize, sep } from 'node:path'
import { DomainError } from '@octo/domain'
import { unzipSync } from 'fflate'

/** More than a project folder needs; what is bigger is refused before it is written. */
const DEFAULT_MAX_BYTES = 2 * 1024 ** 3

/** A path inside the folder an archive is unpacked into; null for one that leads out of it. */
function insideOf(entry: string): string | null {
  const path = normalize(entry.replaceAll('\\', '/'))
  if (path === '' || isAbsolute(path) || path.split(/[\\/]/).includes('..')) return null
  return path
}

/** The one folder every entry is under, as a zip of a folder has; null when there is none. */
function commonTop(paths: readonly string[]): string | null {
  const tops = new Set(paths.map((path) => path.split('/')[0]))
  const [top] = [...tops]
  return tops.size === 1 && top !== undefined && paths.every((path) => path.includes('/'))
    ? top
    : null
}

/**
 * Unpacks a zip of a project folder under a folder: its single top folder, if it has one, is
 * taken away. `archive_invalid` for what is no zip or has a path out of the folder,
 * `archive_too_large` for more than it may hold once unpacked.
 */
export async function unpackArchive(
  archive: Uint8Array,
  into: string,
  { maxBytes = DEFAULT_MAX_BYTES }: { maxBytes?: number } = {},
): Promise<{ files: number }> {
  let total = 0
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(archive, {
      filter: (file) => {
        total += file.originalSize
        if (total > maxBytes) throw new DomainError('archive_too_large')
        return true
      },
    })
  } catch (error) {
    if (error instanceof DomainError) throw error
    throw new DomainError('archive_invalid')
  }
  const files = Object.entries(entries).filter(([name]) => !name.endsWith('/'))
  const paths = files.map(([name]) => insideOf(name))
  if (paths.some((path) => path === null)) throw new DomainError('archive_invalid')
  const top = commonTop(paths as string[])
  for (const [index, [, content]] of files.entries()) {
    const path = paths[index] as string
    const target = join(into, top === null ? path : path.slice(top.length + 1))
    if (!target.startsWith(`${into}${sep}`)) throw new DomainError('archive_invalid')
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content)
  }
  return { files: files.length }
}
