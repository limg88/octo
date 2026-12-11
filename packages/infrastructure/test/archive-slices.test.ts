import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { unpackArchive } from '../src/index.ts'

/** What the archive is handed to the decompressor in: never all of it at once. */
const pushed: number[] = []
vi.mock('fflate', async (original) => {
  const real = await original<typeof import('fflate')>()
  class Recorded extends real.Unzip {
    override push(chunk: Uint8Array, final?: boolean) {
      pushed.push(chunk.length)
      return super.push(chunk, final)
    }
  }
  return { ...real, Unzip: Recorded }
})

const SLICE_BYTES = 64 * 1024
const folders: string[] = []
afterAll(async () => {
  for (const made of folders) await rm(made, { recursive: true, force: true })
})

describe('an archive unpacked a slice at a time', () => {
  it('hands the decompressor small slices, so what one slice unpacks is checked in time', async () => {
    const into = await mkdtemp(join(tmpdir(), 'octo-slices-'))
    folders.push(into)
    const noise = crypto.getRandomValues(new Uint8Array(60_000))
    const zip = zipSync({ 'a.bin': noise, 'b.bin': noise, 'c.bin': noise, 'd.bin': noise })
    expect(zip.length).toBeGreaterThan(3 * SLICE_BYTES)

    expect(await unpackArchive(zip, into)).toEqual({ files: 4 })
    expect(Math.max(...pushed)).toBeLessThanOrEqual(SLICE_BYTES)
  })
})
