import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { keptMails } from '@octo/application'
import type { ProjectText } from '@octo/domain'
import { createS3OriginalStore } from '@octo/infrastructure'
import { createPgAcquisitions, createPgProjectRules, createPgProjectTexts } from '@octo/persistence'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { importArgumentsOf, importFolderInto, reportLines } from '../src/import-folder.ts'

const text = (more: Partial<ProjectText> = {}): ProjectText => ({
  kind: 'document',
  id: 'contratti/aurora.pdf',
  title: 'Contratto Aurora',
  class: 'interna',
  at: '2026-11-01T00:00:00.000Z',
  url: null,
  path: '_octo/testo/contratti/aurora.pdf.md',
  meta: { source: 'contratti/aurora.pdf' },
  ...more,
})
const PAGE_4 = {
  part: 0,
  pages: { from: 4, to: 4 },
  seconds: null,
  text: 'Le penali per i ritardi di consegna sono dello 0,5% per settimana.',
}

describe('the texts of the projects in Postgres', () => {
  let database: TestDatabase
  let folder: string

  beforeAll(async () => {
    database = await createTestDatabase()
    await seedProject(database.db, { id: 'aurora', name: 'Aurora', codes: [], owners: [] })
    await seedProject(database.db, { id: 'borea', name: 'Borea', codes: [], owners: [] })
    folder = await mkdtemp(join(tmpdir(), 'octo-import-'))
  })

  afterAll(async () => {
    await database.drop()
    await rm(folder, { recursive: true, force: true })
  })

  it('keeps a revision per content and finds a passage by any of its words, in Italian', async () => {
    const texts = createPgProjectTexts(database.db)
    expect(await texts.put('aurora', text(), [PAGE_4])).toEqual({ revision: 1, outcome: 'added' })
    expect(await texts.put('aurora', text(), [PAGE_4])).toEqual({
      revision: 1,
      outcome: 'unchanged',
    })
    // «penale» finds «penali», «ritardo» finds «ritardi»: the words are stemmed.
    const [hit] = await texts.search('aurora', ['document'], 'Quale penale per un ritardo?')
    expect(hit?.text).toMatchObject({ id: 'contratti/aurora.pdf', revision: 1, class: 'interna' })
    expect(hit?.passage).toEqual(PAGE_4)
    expect(await texts.search('borea', ['document'], 'penale')).toEqual([])
    expect(await texts.search('aurora', ['mail'], 'penale')).toEqual([])
    expect(await texts.search('aurora', ['document'], '   ')).toEqual([])
    expect(await texts.search('aurora', ['document'], 'e il di')).toEqual([])
    expect(await texts.search('aurora', [], 'penale')).toEqual([])

    const changed = { ...PAGE_4, text: 'La penale è stata tolta.' }
    expect(await texts.put('aurora', text(), [changed])).toEqual({
      revision: 2,
      outcome: 'changed',
    })
    expect((await texts.read('aurora', 'document', 'contratti/aurora.pdf'))?.passages).toEqual([
      changed,
    ])
  })

  it('gives «Oggi» every mail of the months it asks, however many the project keeps', async () => {
    await seedProject(database.db, { id: 'cirro', name: 'Cirro', codes: [], owners: [] })
    const texts = createPgProjectTexts(database.db)
    const mail = (id: string, at: string): ProjectText =>
      text({
        kind: 'mail',
        id,
        title: `Mail ${id}`,
        at,
        path: `posta/${id}.eml`,
        meta: { messageId: `<${id}@example.test>`, from: 'a@example.test', asks: 'no' },
      })
    const day = (month: string, index: number) =>
      `2026-${month}-${String(1 + (index % 28)).padStart(2, '0')}T09:00:00.000Z`
    const RECENT = 300
    for (let index = 0; index < RECENT; index += 1) {
      await texts.put('cirro', mail(`dic-${index}`, day('12', index)), [])
    }
    await texts.put('cirro', mail('nov-old', '2026-11-02T09:00:00.000Z'), [])
    await texts.put('cirro', mail('ott', '2026-10-30T09:00:00.000Z'), [])

    const kept = await keptMails(texts, 'cirro', ['2026-11', '2026-12'])

    expect(kept).toHaveLength(RECENT + 1)
    expect(kept.map((found) => found.id)).toContain('<nov-old@example.test>')
  })

  it('gives the texts read from a file whole, in their order, to be read by a person', async () => {
    const texts = createPgProjectTexts(database.db)
    const report = {
      ...text(),
      kind: 'meeting' as const,
      id: 'm-1',
      title: 'Avvio',
      path: 'r/report.md',
    }
    const second = { ...PAGE_4, part: 1, text: 'Seconda parte.' }
    await texts.put('aurora', report, [second, { ...PAGE_4, text: 'Prima parte.' }])

    const [read] = await texts.ofFile('aurora', 'r/report.md')
    expect(read?.text.title).toBe('Avvio')
    expect(read?.passages.map((passage) => passage.text)).toEqual([
      'Prima parte.',
      'Seconda parte.',
    ])
    expect(await texts.ofFile('borea', 'r/report.md')).toEqual([])
    expect(await texts.ofFile('aurora', 'r/altro.md')).toEqual([])
    await texts.removeByPath('aurora', 'r/report.md')
  })

  it('gives a reading for the client only what is marked for the client', async () => {
    const texts = createPgProjectTexts(database.db)
    const client = { classes: ['cliente'] as const }
    expect(await texts.search('aurora', ['document'], 'penale', client)).toEqual([])
    expect(await texts.read('aurora', 'document', 'contratti/aurora.pdf', client)).toBeNull()
    expect(await texts.list('aurora', 'document', client)).toEqual([])
    expect(await texts.search('aurora', ['document'], 'penale', { classes: [] })).toEqual([])
    expect(
      await texts.read('aurora', 'document', 'contratti/aurora.pdf', { classes: [] }),
    ).toBeNull()
    expect(await texts.list('aurora', 'document', { classes: [] })).toEqual([])

    // A class given to the evidence is given to the text read from the same file.
    // A text brought from a folder has no evidence beside it: it is classified all the same.
    expect(
      await createPgAcquisitions(database.db).classify(
        'aurora',
        '_octo/testo/contratti/aurora.pdf.md',
        'cliente',
      ),
    ).toBe(true)
    expect(
      await createPgAcquisitions(database.db).classify('aurora', 'non/esiste.md', 'cliente'),
    ).toBe(false)
    expect(await texts.files('aurora')).toEqual([
      { path: '_octo/testo/contratti/aurora.pdf.md', class: 'cliente', title: 'Contratto Aurora' },
    ])
    expect(await texts.files('borea')).toEqual([])
    expect((await texts.read('aurora', 'document', 'contratti/aurora.pdf'))?.text.class).toBe(
      'cliente',
    )
    expect(await texts.classify('aurora', '_octo/testo/contratti/aurora.pdf.md', 'cliente')).toBe(1)
    expect(await texts.search('aurora', ['document'], 'penale', client)).toHaveLength(1)
    // The same content put again with another class keeps its revision and takes the class.
    expect(
      await texts.put('aurora', text({ class: 'interna' }), [
        { ...PAGE_4, text: 'La penale è stata tolta.' },
      ]),
    ).toMatchObject({ outcome: 'unchanged', revision: 2 })
    expect((await texts.read('aurora', 'document', 'contratti/aurora.pdf'))?.text.class).toBe(
      'interna',
    )
  })

  it('lists the most recent first, keeps minutes, and forgets by file', async () => {
    const texts = createPgProjectTexts(database.db)
    const meeting = {
      kind: 'transcript' as const,
      id: 'kickoff',
      title: 'Kickoff',
      path: '_octo/riunioni/kickoff/transcript.md',
      meta: {},
    }
    await texts.put('aurora', text({ ...meeting, at: '2026-11-10T09:00:00.000Z' }), [
      {
        part: 0,
        pages: null,
        seconds: { from: 60, to: 120 },
        text: 'Il collaudo parte a gennaio.',
      },
    ])
    await texts.put('aurora', text({ ...meeting, id: 'sal', at: null, path: 'x' }), [])
    await texts.put(
      'aurora',
      text({ ...meeting, id: 'allineamento', at: '2026-11-20T09:00:00.000Z', path: 'y' }),
      [],
    )
    expect((await texts.list('aurora', 'transcript')).map((found) => found.id)).toEqual([
      'allineamento',
      'kickoff',
      'sal',
    ])
    expect(
      (await texts.list('aurora', 'transcript', { limit: 1 })).map((found) => found.id),
    ).toEqual(['allineamento'])
    const [hit] = await texts.search('aurora', ['transcript'], 'collaudo')
    expect(hit?.passage.seconds).toEqual({ from: 60, to: 120 })
    expect(await texts.removeByPath('aurora', '_octo/riunioni/kickoff/transcript.md')).toBe(1)
    expect(await texts.read('aurora', 'transcript', 'kickoff')).toBeNull()
  })

  it('keeps the rules of a project in its row', async () => {
    const rules = createPgProjectRules(database.db)
    expect(await rules.load('aurora')).toBe('')
    await rules.save('aurora', 'Dai del lei.')
    expect(await rules.load('aurora')).toBe('Dai del lei.')
    expect(await rules.load('nessuno')).toBe('')
  })

  it('imports a folder once, and says what it left out', async () => {
    const write = async (path: string, content: string) => {
      await mkdir(dirname(join(folder, path)), { recursive: true })
      await writeFile(join(folder, path), content)
    }
    await write('CLAUDE.md', 'Scrivi al cliente dando del lei.')
    await write('_octo/riunioni/sal/report.md', '# SAL di novembre\n\nIl rilascio slitta.')
    await write('_octo/testo/offerta.docx.md', '## Pagina 2\n\nBudget di 90.000 euro.')
    await write('_octo/.riservato/costi.md', 'tariffe')
    const args = importArgumentsOf(['--project', 'borea', '--folder', folder, '--dry-run'])
    const dry = await importFolderInto(database.db, args)
    expect(dry).toMatchObject({ dryRun: true, byKind: { meeting: 1, document: 1 } })
    expect(await createPgProjectRules(database.db).load('borea')).toBe('')

    const done = await importFolderInto(database.db, { ...args, dryRun: false })
    expect(done).toMatchObject({ added: 2, rules: 'imported' })
    expect(reportLines(done)).toContain('Nuovi 2, cambiati 0, invariati 0.')
    expect(reportLines(dry)[0]).toMatch(/a secco/)
    expect(reportLines(done)).toContain('  _octo/.riservato/costi.md (uncitable)')
    const [budget] = await createPgProjectTexts(database.db).search('borea', ['document'], 'budget')
    expect(budget?.passage.pages).toEqual({ from: 2, to: 2 })
    expect(await createPgProjectRules(database.db).load('borea')).toMatch(/del lei/)
    expect((await importFolderInto(database.db, { ...args, dryRun: false })).unchanged).toBe(2)

    await expect(importFolderInto(database.db, { ...args, project: 'nessuno' })).rejects.toThrow(
      /no shared project/,
    )
    expect(() => importArgumentsOf(['--project', 'borea'])).toThrow(/usage/)
  })

  it('keeps the files that are not texts in the storage of the originals', async () => {
    const env = fileURLToPath(new URL('../../../.env.local', import.meta.url))
    if (existsSync(env)) process.loadEnvFile(env)
    const endpoint = process.env.OCTO_TEST_S3_URL
    if (!endpoint) throw new Error('This test needs OCTO_TEST_S3_URL: run `pnpm db:setup`')
    const originals = createS3OriginalStore({
      endpoint,
      region: 'us-east-1',
      bucket: 'octo-test',
      accessKey: 'octo-test',
      secretKey: 'octo-test-only',
    })
    await mkdir(join(folder, 'allegati'), { recursive: true })
    await writeFile(join(folder, 'allegati/sal.xlsx'), new Uint8Array([80, 75, 3, 4]))
    const args = importArgumentsOf(['--project', 'borea', '--folder', folder])
    const done = await importFolderInto(database.db, args, originals)
    expect(done.originals).toBe(1)
    expect(reportLines(done)).toContain("Originali nell'archivio: 1.")
    expect(await originals.list('borea')).toEqual([
      { id: 'allegati/sal.xlsx', revision: 1, size: 4 },
    ])
    expect([...((await originals.get('borea', 'allegati/sal.xlsx')) ?? [])]).toEqual([80, 75, 3, 4])
  })
})
