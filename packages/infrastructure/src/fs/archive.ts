import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs'
import { dirname, join, posix, sep, win32 } from 'node:path'
import { DomainError } from '@octo/domain'
import { Unzip, type UnzipFile, UnzipInflate } from 'fflate'

/** More than a project folder needs; what is bigger is refused while it is written. */
const DEFAULT_MAX_BYTES = 2 * 1024 ** 3
/** More files than a project folder has. */
const DEFAULT_MAX_FILES = 100_000
/**
 * The archive is handed to the decompressor this much at a time: deflate grows a slice at most
 * about a thousand times, so what is unpacked before the bytes are counted stays small.
 */
const SLICE_BYTES = 16 * 1024

/** Reads every entry of a zip, in order; an archive it cannot read is `archive_invalid`. */
function eachEntry(archive: Uint8Array, onEntry: (file: UnzipFile) => void): void {
  const unzip = new Unzip(onEntry)
  unzip.register(UnzipInflate)
  try {
    for (let at = 0; at < archive.length; at += SLICE_BYTES) {
      const end = Math.min(at + SLICE_BYTES, archive.length)
      unzip.push(archive.subarray(at, end), end === archive.length)
    }
  } catch (error) {
    if (error instanceof DomainError) throw error
    throw new DomainError('archive_invalid')
  }
}

/**
 * A path inside the folder an archive is unpacked into, with `/` between its parts whatever the
 * system that unpacks it; null for one that leads out of the folder, on any system.
 */
function insideOf(entry: string): string | null {
  const path = posix.normalize(entry.replaceAll('\\', '/'))
  const leadsOut =
    posix.isAbsolute(path) || win32.isAbsolute(path) || path.split('/').includes('..')
  return path === '' || leadsOut ? null : path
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
 * `archive_too_large` for more files, or more bytes once unpacked, than it may hold. The bytes
 * are counted as they are written, one entry at a time: what the archive declares is not trusted.
 */
export async function unpackArchive(
  archive: Uint8Array,
  into: string,
  {
    maxBytes = DEFAULT_MAX_BYTES,
    maxFiles = DEFAULT_MAX_FILES,
  }: { maxBytes?: number; maxFiles?: number } = {},
): Promise<{ files: number }> {
  if (!isZip(archive)) throw new DomainError('archive_invalid')
  // First the names alone, to refuse a path out of the folder before anything is written.
  const names: string[] = []
  eachEntry(archive, (file) => {
    if (file.name.endsWith('/')) return
    names.push(file.name)
    if (names.length > maxFiles) throw new DomainError('archive_too_large')
  })
  const paths = names.map(insideOf)
  if (paths.some((path) => path === null)) throw new DomainError('archive_invalid')
  const top = commonTop(paths as string[])
  const targets = new Map(
    names.map((name, index) => {
      const path = paths[index] as string
      return [name, join(into, top === null ? path : path.slice(top.length + 1))]
    }),
  )
  let total = 0
  // What refused the archive while it was written, as fflate hands a thrown error back to it.
  let refusal: DomainError | null = null
  const refuse = (code: 'archive_invalid' | 'archive_too_large'): never => {
    refusal ??= new DomainError(code)
    throw refusal
  }
  const unpacking = (file: UnzipFile) => {
    const target = targets.get(file.name)
    if (target === undefined) return
    if (!target.startsWith(`${into}${sep}`)) refuse('archive_invalid')
    mkdirSync(dirname(target), { recursive: true })
    const written = openSync(target, 'w')
    file.ondata = (error, chunk, final) => {
      if (error) {
        closeSync(written)
        refuse('archive_invalid')
      }
      total += chunk.length
      if (total > maxBytes) {
        closeSync(written)
        refuse('archive_too_large')
      }
      writeSync(written, chunk)
      if (final) closeSync(written)
    }
    file.start()
  }
  try {
    eachEntry(archive, unpacking)
  } catch (error) {
    throw refusal ?? error
  }
  if (refusal) throw refusal
  return { files: names.length }
}

/** A zip starts with the header of an entry, or of an empty archive. */
function isZip(archive: Uint8Array): boolean {
  const ZIP_SIGNATURE = [0x50, 0x4b]
  return archive.length >= 4 && archive[0] === ZIP_SIGNATURE[0] && archive[1] === ZIP_SIGNATURE[1]
}
