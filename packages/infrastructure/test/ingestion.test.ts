import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createFsEvidenceContents, type IngestionClient, importProject } from '../src/index.ts'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const shaOf = (text: string): string => createHash('sha256').update(text).digest('hex')

describe('the contents of the evidence on disk', () => {
  let root: string
  const contents = () =>
    createFsEvidenceContents({
      projectFolder: (projectId) => join(root, 'projects', projectId),
      contentsFolder: (projectId) => join(root, 'contents', projectId),
    })

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'octo-contents-'))
  })
  afterAll(() => rm(root, { recursive: true, force: true }))

  it('keeps a content under what it is, once, and gives it back', async () => {
    const kept = await contents().keep('aurora', bytes('uno'))
    await contents().keep('aurora', bytes('uno'))

    expect(kept).toEqual({ sha256: shaOf('uno'), size: 3 })
    expect(Buffer.from((await contents().read('aurora', kept.sha256)) ?? []).toString()).toBe('uno')
    expect(await contents().read('aurora', shaOf('mai visto'))).toBeNull()
    expect(await contents().read('boreale', kept.sha256)).toBeNull()
  })

  it('places a content in the folder of the project, in place of what was there', async () => {
    const first = await contents().keep('aurora', bytes('uno'))
    const second = await contents().keep('aurora', bytes('due'))
    await contents().place('aurora', 'wiki/stato.md', first.sha256)
    await contents().place('aurora', 'wiki/stato.md', second.sha256)

    expect(await readFile(join(root, 'projects/aurora/wiki/stato.md'), 'utf8')).toBe('due')
    expect(Buffer.from((await contents().read('aurora', first.sha256)) ?? []).toString()).toBe(
      'uno',
    )
  })

  it('never follows a path out of the folder, or a name that is not a SHA-256', async () => {
    const kept = await contents().keep('aurora', bytes('uno'))

    await expect(contents().place('aurora', '../fuori.md', kept.sha256)).rejects.toThrow()
    await expect(contents().place('aurora', 'a.md', '../../etc/passwd')).rejects.toThrow()
    await expect(contents().read('aurora', '../aurora')).rejects.toThrow()
  })
})

const ON_WINDOWS = process.platform === 'win32'
const BACKSLASH_NAME = 'con\\barra.md'

describe('the import of a project', () => {
  let folder: string

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'octo-import-'))
    await mkdir(join(folder, 'wiki'))
    await writeFile(join(folder, 'wiki/stato.md'), 'piccolo')
    await writeFile(join(folder, 'grande.bin'), 'x'.repeat(100))
    // On Windows a backslash parts folders: no file can have such a name there.
    if (!ON_WINDOWS) await writeFile(join(folder, BACKSLASH_NAME), 'nome che il server non prende')
  })
  afterAll(() => rm(folder, { recursive: true, force: true }))

  it('leaves on the computer what is too large or has a name the server does not take, and says so', async () => {
    const sent: string[] = []
    const client: IngestionClient = {
      open: async () => undefined,
      upload: async (_id, part) => void sent.push(part.path),
      confirm: async () => ({ added: 1, changed: 0, unchanged: 0 }),
      // A server that lost the file: the report names it.
      register: async () => [],
    }

    const report = await importProject({ folder, client, maxBytes: 50 })

    expect(sent).toEqual(['wiki/stato.md'])
    expect(report.skipped).toEqual([
      ...(ON_WINDOWS ? [] : [{ path: BACKSLASH_NAME, why: 'name' }]),
      { path: 'grande.bin', why: 'too_large' },
    ])
    expect(report.mismatched).toEqual(['wiki/stato.md'])
    expect(report.acquisitionId).toMatch(/^import-[0-9a-f]{32}$/)
  })
})
