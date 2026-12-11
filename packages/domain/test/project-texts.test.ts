import { describe, expect, it } from 'vitest'
import {
  chunkText,
  documentIdOfPath,
  MAX_PASSAGE_CHARS,
  MEETINGS_FOLDER,
  pagedPassages,
  parseMailDocument,
  storedMailOf,
  textOfFile,
  UNCITABLE_FOLDERS,
} from '../src/index.ts'

const MAIL = `---
tipo: "email"
oggetto: "Penali del contratto"
da: "Marco Neri <marco@cliente.example>"
a: "Paola Verdi <pm@example.test>"
cc: ""
data: "2026-11-20T09:30:00.000Z"
cartella: "INBOX"
allegati: ""
id: "<m-1@cliente.example>"
---

# Penali del contratto

Confermiamo la penale dello 0,5% per settimana.
`

const TICKET = `---
octobrief: 1
system: "ado"
type: "record"
externalId: "45235"
version: "2"
title: "US 45102 | Curva di regressione"
originAt: "2026-11-23T14:32:20.913Z"
url: "https://tracker.example/45235"
people: [{"displayName":"Anna Bianchi","email":"anna@example.test"}]
---
# US 45102 | Curva di regressione

- state: Design
`

const INVITE = `---
tipo: "email"
oggetto: "SAL di dicembre?"
da: "Marco Neri <marco@cliente.example>"
a: "Paola Verdi <pm@example.test>"
cc: "Carla Bianchi <carla@cliente.example>"
data: "2026-12-03T11:05:00.000Z"
id: "<m-2@cliente.example>"
risponde-a: "<m-1@cliente.example>"
riferimenti: "<m-0@cliente.example> <m-1@cliente.example>"
invito: "REQUEST"
riunione: "SAL di dicembre"
riunione-id: "uid-7"
riunione-inizio: "2026-12-15T09:00:00.000Z"
riunione-fine: "2026-12-15T10:00:00.000Z"
riunione-luogo: "Bari"
riunione-ripete: "FREQ=MONTHLY"
riunione-partecipanti: "Paola Verdi <pm@example.test>; Marco Neri <marco@cliente.example>"
---

# SAL di dicembre?

Riesci a confermare la data?
`

describe('a mail kept as a text of the server', () => {
  it('is read back as the mail its file held: what the page of the day needs of it', () => {
    for (const [path, content] of [
      ['posta/2026-12/2026-12-03_1105_sal.md', INVITE],
      ['posta/2026-11/2026-11-20_0930_penali.md', MAIL],
    ] as const) {
      const found = textOfFile(path, content)
      if (found.kind !== 'text') throw new Error('not a text')
      expect(storedMailOf(found.text)).toEqual(parseMailDocument(path, content))
    }
  })

  it('is no mail when the text is of another kind, or was kept before these fields were', () => {
    const report = textOfFile(`${MEETINGS_FOLDER}/2026-12-02_avvio/report.md`, '# Avvio')
    if (report.kind !== 'text') throw new Error('not a text')
    expect(storedMailOf(report.text)).toBeNull()
    const old = textOfFile('posta/2026-11/2026-11-20_0930_penali.md', MAIL)
    if (old.kind !== 'text') throw new Error('not a text')
    const { asks: _asks, ...before } = old.text.meta
    expect(storedMailOf({ ...old.text, meta: before })).toBeNull()
  })
})

describe('the texts of a project, from the files of its folder', () => {
  it('reads a mail with its sender and its day', () => {
    const found = textOfFile('posta/2026-11/2026-11-20_0930_penali.md', MAIL)
    expect(found).toMatchObject({
      kind: 'text',
      text: {
        kind: 'mail',
        // The file, not the Message-ID: the sender chooses that one, and could take another's.
        id: 'posta/2026-11/2026-11-20_0930_penali.md',
        title: 'Penali del contratto',
        at: '2026-11-20T09:30:00.000Z',
        meta: {
          from: 'Marco Neri <marco@cliente.example>',
          to: 'Paola Verdi <pm@example.test>',
          messageId: '<m-1@cliente.example>',
        },
      },
    })
    // Its header is said in the text's fields, not searched as words.
    const passages = found.kind === 'text' ? found.passages : []
    expect(passages.map((passage) => passage.text).join('')).not.toMatch(/tipo:|oggetto:/)
  })

  it('dates a meeting by the day its folder starts with, and leaves one without a day undated', () => {
    const dated = textOfFile('_octo/riunioni/2026-11-10_kickoff_1a2b3c4d/report.md', '# Kickoff')
    expect(dated).toMatchObject({ text: { kind: 'meeting', at: '2026-11-10T00:00:00.000Z' } })
    const transcript = textOfFile('_octo/riunioni/2026-11-10_kickoff_1a2b3c4d/transcript.md', 'x')
    expect(transcript).toMatchObject({ text: { at: '2026-11-10T00:00:00.000Z' } })
    expect(textOfFile('_octo/riunioni/sal/report.md', '# SAL')).toMatchObject({
      text: { at: null },
    })
    expect(textOfFile('_octo/riunioni/2026-13-45_sal/report.md', '# SAL')).toMatchObject({
      text: { at: null },
    })
  })

  it('reads the report and the transcript of a meeting, and leaves its card out', () => {
    const folder = '_octo/riunioni/2026-11-10_kickoff_1a2b3c4d'
    expect(textOfFile(`${folder}/report.md`, '# Kickoff Aurora\n\nDecisioni.')).toMatchObject({
      text: { kind: 'meeting', id: '2026-11-10_kickoff_1a2b3c4d', title: 'Kickoff Aurora' },
    })
    expect(textOfFile(`${folder}/transcript.md`, 'Marco: buongiorno')).toMatchObject({
      text: {
        kind: 'transcript',
        id: '2026-11-10_kickoff_1a2b3c4d',
        title: '2026-11-10_kickoff_1a2b3c4d',
      },
    })
    expect(textOfFile(`${folder}/_meta.md`, 'id: "x"')).toEqual({
      kind: 'skipped',
      reason: 'meeting_meta',
    })
    expect(textOfFile('_octo/riunioni/report.md', 'x')).toMatchObject({ reason: 'meeting_meta' })
  })

  it('reads the text of a document by page', () => {
    const found = textOfFile(
      '_octo/testo/contratti/aurora.pdf.md',
      '# Contratto Aurora\n\n## Pagina 1\n\nPremesse.\n\n## Pagina 4\n\nArt. 9 — penale.\n',
    )
    if (found.kind !== 'text') throw new Error('not a text')
    expect(found.text).toMatchObject({
      kind: 'document',
      id: 'contratti/aurora.pdf',
      title: 'Contratto Aurora',
      meta: { source: 'contratti/aurora.pdf' },
    })
    // What comes before the first page has none.
    expect(found.passages.map((passage) => [passage.pages, passage.text])).toEqual([
      [null, '# Contratto Aurora'],
      [{ from: 1, to: 1 }, 'Premesse.'],
      [{ from: 4, to: 4 }, 'Art. 9 — penale.'],
    ])
  })

  it('leaves out what is never a source, what is not text and what it does not know', () => {
    expect(textOfFile('_octo/.riservato/costi.md', 'x')).toEqual({
      kind: 'skipped',
      reason: 'uncitable',
    })
    expect(textOfFile('contratti/aurora.pdf', 'x')).toEqual({ kind: 'skipped', reason: 'not_text' })
    expect(textOfFile('_octo/progetto/scheda.md', 'appunti')).toEqual({
      kind: 'skipped',
      reason: 'not_known',
    })
  })

  it('reads a ticket of a tracker and a page of a wiki as records, with where they open', () => {
    const found = textOfFile('_octo/fonti/ADO/45235-dce98b24.md', TICKET)
    expect(found).toMatchObject({
      kind: 'text',
      text: {
        kind: 'record',
        id: '_octo/fonti/ADO/45235-dce98b24.md',
        title: 'US 45102 | Curva di regressione',
        at: '2026-11-23T14:32:20.913Z',
        meta: { system: 'ado', externalId: '45235', url: 'https://tracker.example/45235' },
      },
    })
    if (found.kind !== 'text') throw new Error('not a text')
    // A ticket is found by its number: it leads its text, with the system it is of.
    expect(found.passages[0]?.text).toMatch(
      /^ado 45235\n\n# US 45102 \| Curva di regressione\n\n- state: Design/,
    )
    expect(
      textOfFile('_octo/fonti/Wiki/pfx.md', TICKET.replace('"ado"', '"confluence"')),
    ).toMatchObject({ kind: 'text', text: { kind: 'record', meta: { system: 'confluence' } } })
  })

  it('leaves out the exports of a tracker: every ticket in them is a record of its own', () => {
    const exported = TICKET.replace('type: "record"', 'type: "document"')
    expect(textOfFile('_octo/fonti/ADO/export.md', exported)).toEqual({
      kind: 'skipped',
      reason: 'tracker_export',
    })
  })

  it('leaves out what the company system published: its figures are never a text', () => {
    expect(textOfFile('_octo/fonti/NetSuite/ore.md', TICKET.replace('"ado"', '"dwsi"'))).toEqual({
      kind: 'skipped',
      reason: 'company_data',
    })
  })

  it('reads a note the PM keeps in the folder as a document named by its file', () => {
    const found = textOfFile(
      'Meetings/2026-10-26 - Sprint Planning/note.md',
      '# Sprint 28\n\nSi parte lunedì.',
    )
    expect(found).toMatchObject({
      kind: 'text',
      text: {
        kind: 'document',
        id: 'Meetings/2026-10-26 - Sprint Planning/note.md',
        title: 'Sprint 28',
        at: null,
      },
    })
  })
})

describe('passages', () => {
  it('cuts a long text at a paragraph, none longer than the most', () => {
    const paragraph = 'parola '.repeat(300).trim()
    const passages = chunkText(Array.from({ length: 5 }, () => paragraph).join('\n\n'))
    expect(passages.length).toBeGreaterThan(1)
    expect(passages.every((passage) => passage.text.length <= MAX_PASSAGE_CHARS)).toBe(true)
    expect(passages.map((passage) => passage.part)).toEqual(passages.map((_, index) => index))
  })

  it('cuts a text with no paragraph where it must', () => {
    const passages = chunkText('x'.repeat(MAX_PASSAGE_CHARS + 10))
    expect(passages.map((passage) => passage.text.length)).toEqual([MAX_PASSAGE_CHARS, 10])
    expect(chunkText('   ')).toEqual([])
  })

  it('keeps the number of a long page on each of its pieces, and skips empty pages', () => {
    const long = `## Pagina 3\n\n${'a'.repeat(MAX_PASSAGE_CHARS)}\n\n${'b'.repeat(10)}\n\n## Pagina 4\n\n`
    const passages = pagedPassages(long)
    expect(passages.map((passage) => passage.pages?.from)).toEqual([3, 3])
    expect(pagedPassages('senza pagine')).toEqual([
      { part: 0, pages: null, seconds: null, text: 'senza pagine' },
    ])
  })
})

describe('the id a run names the text of a file by', () => {
  it('is the one the tools of the desk give, or none for what is never a text', () => {
    expect(documentIdOfPath(`${MEETINGS_FOLDER}/sal/report.md`)).toBe('meeting:sal')
    expect(documentIdOfPath(`${MEETINGS_FOLDER}/sal/transcript.md`)).toBe('transcript:sal')
    expect(documentIdOfPath(`${MEETINGS_FOLDER}/sal/_meta.md`)).toBeNull()
    expect(documentIdOfPath(`${MEETINGS_FOLDER}/`)).toBeNull()
    expect(documentIdOfPath(`${UNCITABLE_FOLDERS[0]}/a.md`)).toBeNull()
    expect(documentIdOfPath('posta/a.md')).toBe('mail:posta/a.md')
    expect(documentIdOfPath('contratti/aurora.pdf')).toBe('document:contratti/aurora.pdf')
  })
})
