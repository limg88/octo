import { describe, expect, it } from 'vitest'
import {
  candidateId,
  checkAnswer,
  checkDocumentCitation,
  citedPath,
  citedSource,
  type DocumentCitation,
  documentSource,
  openablePath,
  type ReadPassage,
  secondsOf,
  unverifiedCount,
} from '../src/index.ts'

const CONTRACT: ReadPassage = {
  document: 'doc-42',
  name: 'Contratto Aurora',
  pages: { from: 4, to: 5 },
  seconds: null,
  text: 'La penale è dello 0,5%\nper ogni settimana di ritardo.',
  origin: { name: 'Galley', url: 'https://galley.example/d/doc-42?p=4' },
}
const KICKOFF: ReadPassage = {
  document: 'rec-7',
  name: 'Kickoff',
  pages: null,
  seconds: { from: 60, to: 180 },
  text: 'Il collaudo parte il 12 gennaio, lo conferma il cliente.',
  origin: null,
}

const cite = (more: Partial<DocumentCitation> = {}): DocumentCitation => ({
  kind: 'document',
  n: 1,
  document: 'DOC-42',
  page: 4,
  quote: 'penale è dello 0,5% per ogni settimana',
  ...more,
})

describe('a citation of a document read through a tool', () => {
  it('holds on what the tools gave back, at its page, and says where it opens', () => {
    expect(checkDocumentCitation(cite(), [CONTRACT, KICKOFF])).toEqual({
      ...cite(),
      status: 'verified',
      modifiedAt: null,
      name: 'Contratto Aurora',
      origin: CONTRACT.origin,
    })
  })

  it('says the file of the project its passage was read from, when it holds: that is what opens', () => {
    const report: ReadPassage = { ...KICKOFF, path: '_octo/riunioni/2026-12-02_kickoff/report.md' }
    const held = checkDocumentCitation(
      cite({ document: 'rec-7', page: undefined, quote: 'Il collaudo parte il 12 gennaio' }),
      [report],
    )
    expect(held).toMatchObject({ status: 'verified', file: report.path })
    expect(openablePath(held)).toBe(report.path)
    // One that does not hold opens nothing: its file may be one the run was kept from.
    const not = checkDocumentCitation(
      cite({ document: 'rec-7', page: undefined, quote: 'Il collaudo parte il 30 febbraio' }),
      [report],
    )
    expect(not.status).toBe('quote_not_found')
    expect(openablePath(not)).toBeNull()
    // A file citation opens its file; a document read outside the project, nothing here.
    expect(
      openablePath({
        n: 1,
        path: 'wiki/stato.md',
        quote: '',
        status: 'verified',
        modifiedAt: null,
      }),
    ).toBe('wiki/stato.md')
    expect(openablePath(checkDocumentCitation(cite(), [CONTRACT]))).toBeNull()
  })

  it('carries the title and the date of the text it was checked on', () => {
    const mail: ReadPassage = {
      ...KICKOFF,
      document: 'mail:m-1',
      name: 'Penali',
      seconds: null,
      at: '2026-12-03T09:00:00.000Z',
    }
    const checked = checkDocumentCitation(
      cite({ document: 'mail:m-1', page: undefined, quote: 'Il collaudo parte il 12 gennaio' }),
      [mail],
    )
    expect(checked).toMatchObject({ name: 'Penali', modifiedAt: '2026-12-03T09:00:00.000Z' })
    // A page that was not read is still of a document the run knows by name and date.
    expect(checkDocumentCitation(cite({ document: 'mail:m-1', page: 9 }), [mail])).toMatchObject({
      status: 'passage_not_read',
      name: 'Penali',
      modifiedAt: '2026-12-03T09:00:00.000Z',
    })
  })

  it('holds anywhere in the document when it names no place', () => {
    expect(checkDocumentCitation(cite({ page: undefined }), [CONTRACT]).status).toBe('verified')
  })

  it('holds at a minute of a recording, with no origin to open', () => {
    const checked = checkDocumentCitation(
      cite({
        document: 'rec-7',
        page: undefined,
        minute: '2:05',
        quote: 'Il collaudo parte il 12 gennaio',
      }),
      [KICKOFF],
    )
    expect(checked.status).toBe('verified')
    expect(checked.origin).toBeUndefined()
  })

  it.each([
    ['a document no tool gave back', cite({ document: 'doc-99' }), 'document_not_read'],
    ['a page the tools did not give back', cite({ page: 9 }), 'passage_not_read'],
    [
      'a minute outside what was read',
      cite({ document: 'rec-7', page: undefined, minute: '9:00' }),
      'passage_not_read',
    ],
    [
      'a minute that is not one',
      cite({ document: 'rec-7', page: undefined, minute: 'dopo' }),
      'passage_not_read',
    ],
    [
      'a quote that is not there',
      cite({ quote: 'la penale è del 10% al giorno' }),
      'quote_not_found',
    ],
    ['a quote too short', cite({ quote: 'penale' }), 'quote_too_short'],
  ])('does not hold for %s', (_what, citation, status) => {
    expect(checkDocumentCitation(citation, [CONTRACT, KICKOFF]).status).toBe(status)
  })

  it('cannot be checked on a file: an answer with no register leaves it unread', () => {
    const answer = checkAnswer(
      {
        text: 'Penale [1], stato [2].',
        citations: [cite(), { n: 2, path: 'wiki/stato.md', quote: 'tutto in ordine qui' }],
        missing: [],
      },
      new Map([['wiki/stato.md', { kind: 'found', text: 'tutto in ordine qui', modifiedAt: 'x' }]]),
    )
    expect(answer.citations.map((citation) => citation.status)).toEqual([
      'document_not_read',
      'verified',
    ])
    expect(unverifiedCount(answer)).toBe(1)
    const read = checkAnswer(
      { text: '[1]', citations: [cite()], missing: [] },
      new Map(),
      [],
      [CONTRACT],
    )
    expect(read.citations[0]?.status).toBe('verified')
  })

  it('names its source in words, and has no file', () => {
    expect(citedPath(cite())).toBeNull()
    expect(citedSource(cite())).toBe('DOC-42, p. 4')
    expect(citedSource(cite({ page: undefined, minute: '1:30' }))).toBe('DOC-42, 1:30')
    expect(citedSource(cite({ page: undefined }))).toBe('DOC-42')
    expect(citedPath({ n: 1, path: 'a.md', quote: 'q' })).toBe('a.md')
  })

  it('reads a minute as m:ss', () => {
    expect(secondsOf('2:05')).toBe(125)
    expect(secondsOf(' 61:00 ')).toBe(3660)
    expect(secondsOf('2:75')).toBeNull()
    expect(secondsOf('125')).toBeNull()
  })

  it('gives a risk a source of a document, told apart as a file would be', () => {
    const source = documentSource({ document: 'doc-42', page: 4 }, 'la penale', true)
    expect(source).toEqual({
      path: 'doc-42, p. 4',
      quote: 'la penale',
      verified: true,
      document: { document: 'doc-42', page: 4 },
    })
    expect(candidateId(source)).not.toBe(
      candidateId(documentSource({ document: 'doc-42', page: 5 }, 'la penale', true)),
    )
  })
})
