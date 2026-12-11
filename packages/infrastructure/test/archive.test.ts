import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DomainError } from '@octo/domain'
import { strToU8, zipSync } from 'fflate'
import { afterEach, describe, expect, it } from 'vitest'
import { unpackArchive } from '../src/index.ts'

const folders: string[] = []
const folder = async () => {
  const made = await mkdtemp(join(tmpdir(), 'octo-archive-'))
  folders.push(made)
  return made
}
afterEach(async () => {
  for (const made of folders.splice(0)) await rm(made, { recursive: true, force: true })
})

describe('an archive of a project folder sent from a page', () => {
  it('is unpacked under one folder, the single top folder of the archive taken away', async () => {
    const into = await folder()
    const zip = zipSync({
      'Aurora/posta/1.eml': strToU8('From: a@example.test\n\nCiao'),
      'Aurora/CLAUDE.md': strToU8('Con il cliente si dà del lei.'),
      'Aurora/vuota/': new Uint8Array(),
    })

    expect(await unpackArchive(zip, into)).toEqual({ files: 2 })
    expect(await readFile(join(into, 'posta', '1.eml'), 'utf8')).toContain('Ciao')
    expect(await readFile(join(into, 'CLAUDE.md'), 'utf8')).toContain('lei')
  })

  it('takes the top folder away also from an archive made on Windows, with its own separator', async () => {
    const into = await folder()
    const zip = zipSync({
      'Aurora\\posta\\1.eml': strToU8('Ciao'),
      'Aurora\\CLAUDE.md': strToU8('lei'),
    })
    expect(await unpackArchive(zip, into)).toEqual({ files: 2 })
    expect(await readFile(join(into, 'posta', '1.eml'), 'utf8')).toBe('Ciao')
    expect(await readFile(join(into, 'CLAUDE.md'), 'utf8')).toBe('lei')
  })

  it('refuses what is not an archive, a path out of the folder, and too much', async () => {
    const into = await folder()
    const refused = (sent: Promise<unknown>) =>
      expect(sent).rejects.toEqual(new DomainError('archive_invalid'))
    await refused(unpackArchive(strToU8('non è uno zip'), into))
    await refused(unpackArchive(zipSync({ '../fuori.txt': strToU8('x') }), into))
    await refused(unpackArchive(zipSync({ '/etc/fuori.txt': strToU8('x') }), into))
    // A path with a drive leads out of the folder on Windows: refused on any system.
    await refused(unpackArchive(zipSync({ 'C:/fuori.txt': strToU8('x') }), into))
    await expect(
      unpackArchive(zipSync({ 'grande.txt': new Uint8Array(64) }), into, { maxBytes: 32 }),
    ).rejects.toEqual(new DomainError('archive_too_large'))
  })

  it('counts what it writes, not the size the archive declares', async () => {
    const into = await folder()
    const zip = zipSync({ 'bomba.txt': new Uint8Array(4096) }, { level: 9 })
    // The size each header declares, once unpacked, made to say one byte.
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
    const LOCAL = 0x04034b50
    const CENTRAL = 0x02014b50
    for (let at = 0; at + 4 <= zip.length; at += 1) {
      const signature = view.getUint32(at, true)
      if (signature === LOCAL) view.setUint32(at + 22, 1, true)
      if (signature === CENTRAL) view.setUint32(at + 24, 1, true)
    }

    await expect(unpackArchive(zip, into, { maxBytes: 1024 })).rejects.toEqual(
      new DomainError('archive_too_large'),
    )
    const written = await readFile(join(into, 'bomba.txt')).catch(() => new Uint8Array())
    expect(written.length).toBeLessThanOrEqual(1024)
  })

  it('refuses more files than a project folder has', async () => {
    const into = await folder()
    const zip = zipSync({ 'a.md': strToU8('a'), 'b.md': strToU8('b'), 'c.md': strToU8('c') })

    await expect(unpackArchive(zip, into, { maxFiles: 2 })).rejects.toEqual(
      new DomainError('archive_too_large'),
    )
  })
})
