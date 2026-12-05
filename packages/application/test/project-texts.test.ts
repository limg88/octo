import type { EvidenceClass } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  createFolderImport,
  createTextMirror,
  MAX_PROJECT_RULES_CHARS,
  type MemoryWriter,
  PROJECT_RULES_FILE,
} from '../src/index.ts'
import {
  createMemoryOriginals,
  createMemoryRules,
  createMemoryTexts,
} from './support/memory-texts.ts'

const MAIL = `---
tipo: "email"
oggetto: "Penali"
da: "marco@cliente.example"
a: "pm@example.test"
cc: ""
data: "2026-11-20T09:30:00.000Z"
cartella: "INBOX"
allegati: ""
id: "<m-1@cliente.example>"
---

# Penali

La penale è dello 0,5% per settimana.
`
const REPORT = '_octo/riunioni/2026-11-10_kickoff_1a2b/report.md'
const CONTRACT_TEXT = '_octo/testo/contratti/aurora.pdf.md'

const folderOf = (files: Record<string, string>) => ({
  under: async () => Object.keys(files).sort(),
  read: async (_folder: string, path: string) => new TextEncoder().encode(files[path] ?? ''),
  readText: async (_folder: string, path: string) => files[path] ?? null,
})

const classes =
  (entries: Array<[string, EvidenceClass]> = []) =>
  async () =>
    new Map(entries)

describe('the import of a project folder into the texts of the server', () => {
  const files = {
    [PROJECT_RULES_FILE]: 'Dai sempre del lei al cliente.',
    'posta/2026-11/penali.md': MAIL,
    [REPORT]: '# Kickoff\n\nIl collaudo parte il 12 gennaio.',
    [CONTRACT_TEXT]: '## Pagina 4\n\nArt. 9 — penale.',
    '_octo/riunioni/2026-11-10_kickoff_1a2b/_meta.md': 'id: "x"',
    '_octo/.riservato/costi.md': 'costi',
    '_octo/.riservato/tariffe.xlsx': 'tariffe',
    'contratti/aurora.pdf': '%PDF',
  }

  it('reads everything and writes nothing when dry', async () => {
    const texts = createMemoryTexts()
    const rules = createMemoryRules()
    const report = await createFolderImport({
      files: folderOf(files),
      texts,
      rules,
      classesOf: classes(),
    })('aurora', '/dati/aurora', { dryRun: true })
    expect(report).toMatchObject({
      dryRun: true,
      added: 0,
      byKind: { mail: 1, meeting: 1, document: 1 },
      rules: 'imported',
    })
    expect(report.skipped.map(({ path, reason }) => `${path}: ${reason}`).sort()).toEqual([
      '_octo/.riservato/costi.md: uncitable',
      '_octo/.riservato/tariffe.xlsx: uncitable',
      '_octo/riunioni/2026-11-10_kickoff_1a2b/_meta.md: meeting_meta',
      'contratti/aurora.pdf: not_text',
    ])
    expect(texts.all()).toEqual([])
    expect(await rules.load('aurora')).toBe('')
  })

  it('brings the texts with their class and the rules, once', async () => {
    const texts = createMemoryTexts()
    const rules = createMemoryRules()
    const run = createFolderImport({
      files: folderOf(files),
      texts,
      rules,
      classesOf: classes([[CONTRACT_TEXT, 'cliente']]),
    })
    expect(await run('aurora', '/dati/aurora', { dryRun: false })).toMatchObject({
      added: 3,
      changed: 0,
      unchanged: 0,
    })
    expect(await rules.load('aurora')).toBe('Dai sempre del lei al cliente.')
    const contract = await texts.read('aurora', 'document', 'contratti/aurora.pdf')
    expect(contract?.text).toMatchObject({ class: 'cliente', revision: 1, path: CONTRACT_TEXT })
    expect((await texts.read('aurora', 'mail', 'posta/2026-11/penali.md'))?.text.class).toBe(
      'interna',
    )
    // Again: nothing changed, nothing is a new revision.
    expect(await run('aurora', '/dati/aurora', { dryRun: false })).toMatchObject({
      added: 0,
      unchanged: 3,
    })
  })

  it('keeps the files that are not texts as originals, and never what is private', async () => {
    const originals = createMemoryOriginals()
    const run = createFolderImport({
      files: folderOf(files),
      texts: createMemoryTexts(),
      rules: createMemoryRules(),
      originals,
      classesOf: classes(),
    })
    expect(await run('aurora', '/dati/aurora', { dryRun: true })).toMatchObject({ originals: 1 })
    expect(originals.keys()).toEqual([])
    const done = await run('aurora', '/dati/aurora', { dryRun: false })
    expect(done.originals).toBe(1)
    expect(done.skipped.map(({ path }) => path)).not.toContain('contratti/aurora.pdf')
    expect(originals.keys()).toEqual(['aurora/contratti/aurora.pdf'])
    expect(
      new TextDecoder().decode(
        (await originals.get('aurora', 'contratti/aurora.pdf')) ?? new Uint8Array(),
      ),
    ).toBe('%PDF')
  })

  it('cuts rules too long for a prompt, and says when there are none', async () => {
    const rules = createMemoryRules()
    const long = { [PROJECT_RULES_FILE]: 'r'.repeat(MAX_PROJECT_RULES_CHARS + 5) }
    await createFolderImport({
      files: folderOf(long),
      texts: createMemoryTexts(),
      rules,
      classesOf: classes(),
    })('aurora', '/d', { dryRun: false })
    expect((await rules.load('aurora')).length).toBe(MAX_PROJECT_RULES_CHARS)
    const none = await createFolderImport({
      files: folderOf({}),
      texts: createMemoryTexts(),
      rules,
      classesOf: classes(),
    })('aurora', '/d', { dryRun: false })
    expect(none.rules).toBe('none')
  })
})

describe('the texts the readings of the server write', () => {
  const inner = (): MemoryWriter & { written: string[] } => {
    const written: string[] = []
    return {
      written,
      write: async (_folder, path) => {
        written.push(path)
        return 'written' as const
      },
      writeBytes: async (_folder, path) => {
        written.push(path)
      },
      claim: async () => {},
    }
  }

  it('keeps in the texts what is written in the folder of a project, and forgets what is removed', async () => {
    const texts = createMemoryTexts()
    const reported: unknown[] = []
    const mirror = createTextMirror({
      texts,
      projectOf: (folder) => (folder === '/dati/projects/aurora' ? 'aurora' : null),
      classesOf: classes([[REPORT, 'cliente']]),
      report: (error) => reported.push(error),
    })
    const folder = inner()
    const writer = mirror.writer(folder)
    await writer.write('/dati/projects/aurora', REPORT, '# Kickoff\n\nCollaudo.')
    await writer.write('/dati/projects/aurora', '_octo/progetto/scheda.md', 'appunti')
    await writer.write('/altrove', REPORT, '# Altro')
    await writer.writeBytes('/dati/projects/aurora', 'out.docx', new Uint8Array())
    await writer.claim('/dati/projects/aurora')
    expect(folder.written).toEqual([REPORT, '_octo/progetto/scheda.md', REPORT, 'out.docx'])
    expect(texts.all().map(({ text }) => [text.kind, text.id, text.class])).toEqual([
      ['meeting', '2026-11-10_kickoff_1a2b', 'cliente'],
    ])

    const removed: string[] = []
    const files = mirror.files({
      remove: async (_f: string, path: string) => void removed.push(path),
    })
    await files.remove('/dati/projects/aurora', REPORT)
    await files.remove('/altrove', REPORT)
    expect(removed).toEqual([REPORT, REPORT])
    expect(texts.all()).toEqual([])
    expect(reported).toEqual([])
  })

  it('keeps the originals the readings write, for the projects only, never what is private', async () => {
    const originals = createMemoryOriginals()
    const writer = createTextMirror({
      texts: createMemoryTexts(),
      projectOf: (folder) => (folder === '/dati/projects/aurora' ? 'aurora' : null),
      classesOf: classes(),
      originals,
    }).writer(inner())
    const xlsx = new Uint8Array([1, 2, 3])
    await writer.writeBytes('/dati/projects/aurora', 'allegati/sal.xlsx', xlsx)
    await writer.writeBytes('/dati/projects/aurora', '_octo/.riservato/costi.xlsx', xlsx)
    await writer.writeBytes('/altrove', 'allegati/sal.xlsx', xlsx)
    expect(originals.keys()).toEqual(['aurora/allegati/sal.xlsx'])
    expect(await originals.list('aurora')).toEqual([
      { id: 'allegati/sal.xlsx', revision: 1, size: 3 },
    ])
  })

  it('stops no reading when a text cannot be kept', async () => {
    const reported: unknown[] = []
    const mirror = createTextMirror({
      texts: {
        put: async () => {
          throw new Error('database down')
        },
        removeByPath: async () => {
          throw new Error('database down')
        },
      },
      projectOf: () => 'aurora',
      classesOf: classes(),
      originals: {
        put: async () => {
          throw new Error('storage down')
        },
      },
      report: (error) => reported.push(error),
    })
    await mirror.writer(inner()).write('/d', REPORT, '# K')
    await mirror.writer(inner()).writeBytes('/d', 'sal.xlsx', new Uint8Array())
    await mirror.files({ remove: async (_f: string, _p: string) => {} }).remove('/d', REPORT)
    expect(reported).toHaveLength(3)
  })
})

describe('the texts in memory', () => {
  it('searches by words within the classes asked, and lists the most recent first', async () => {
    const texts = createMemoryTexts()
    const base = { title: 't', at: null, url: null, meta: {}, path: 'p' }
    await texts.put(
      'aurora',
      { ...base, kind: 'mail', id: 'a', class: 'interna', at: '2026-01-01' },
      [{ part: 0, pages: null, seconds: null, text: 'penale del contratto' }],
    )
    await texts.put(
      'aurora',
      { ...base, kind: 'mail', id: 'b', class: 'cliente', at: '2026-02-01' },
      [{ part: 0, pages: null, seconds: null, text: 'penale' }],
    )
    expect(
      (await texts.search('aurora', ['mail'], 'penale contratto')).map((hit) => hit.text.id),
    ).toEqual(['a', 'b'])
    expect(
      (await texts.search('aurora', ['mail'], 'penale', { classes: ['cliente'] })).map(
        (hit) => hit.text.id,
      ),
    ).toEqual(['b'])
    expect((await texts.list('aurora', 'mail')).map((text) => text.id)).toEqual(['b', 'a'])
    expect(await texts.read('aurora', 'mail', 'a', { classes: ['cliente'] })).toBeNull()
    expect(await texts.classify('aurora', 'p', 'cliente')).toBe(2)
  })
})
