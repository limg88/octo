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

  it('refuses what is not an archive, a path out of the folder, and too much', async () => {
    const into = await folder()
    const refused = (sent: Promise<unknown>) =>
      expect(sent).rejects.toEqual(new DomainError('archive_invalid'))
    await refused(unpackArchive(strToU8('non è uno zip'), into))
    await refused(unpackArchive(zipSync({ '../fuori.txt': strToU8('x') }), into))
    await refused(unpackArchive(zipSync({ '/etc/fuori.txt': strToU8('x') }), into))
    await expect(
      unpackArchive(zipSync({ 'grande.txt': new Uint8Array(64) }), into, { maxBytes: 32 }),
    ).rejects.toEqual(new DomainError('archive_too_large'))
  })
})
