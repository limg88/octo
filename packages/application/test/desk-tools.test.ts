import {
  checkDocumentCitation,
  MAX_CONSULTATIONS_PER_QUESTION,
  type ProjectText,
  type ReadPassage,
  type RunReach,
  type TextPassage,
} from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  createDeskTools,
  type DeskRun,
  type DeskTool,
  type DeskToolsDeps,
  ECONOMICS_TOOL,
  HOURS_TOOL,
  LIST_DELIVERABLES_TOOL,
  LIST_RECENT_TOOL,
  READ_DELIVERABLE_TOOL,
  READ_DOCUMENT_TOOL,
  READ_MAIL_TOOL,
  SEARCH_MAIL_TOOL,
  SEARCH_RECORDS_TOOL,
  SEARCH_TEXTS_TOOL,
  TICKET_HISTORY_TOOL,
} from '../src/index.ts'
import { createMemoryTexts } from './support/memory-texts.ts'

const passage = (text: string, page: number | null = null): TextPassage => ({
  part: 0,
  pages: page === null ? null : { from: page, to: page },
  seconds: null,
  text,
})

const base = { at: '2026-11-20T09:30:00.000Z', url: null }
const INTERNAL_MAIL: ProjectText = {
  ...base,
  kind: 'mail',
  id: 'posta/2026-11/penali.md',
  title: 'Penali',
  class: 'interna',
  path: 'posta/2026-11/penali.md',
  meta: { from: 'marco@cliente.example' },
}
const CLIENT_MAIL: ProjectText = {
  ...INTERNAL_MAIL,
  id: 'posta/2026-11/verbale.md',
  title: 'Verbale per il cliente',
  class: 'cliente',
  path: 'posta/2026-11/verbale.md',
}
const CONTRACT: ProjectText = {
  ...base,
  kind: 'document',
  id: 'contratti/aurora.pdf',
  title: 'Contratto Aurora',
  class: 'cliente',
  path: '_octo/testo/contratti/aurora.pdf.md',
  meta: {},
}

async function deps(): Promise<DeskToolsDeps> {
  const texts = createMemoryTexts()
  await texts.put('aurora', INTERNAL_MAIL, [passage('La penale interna è dello 0,5%.')])
  await texts.put('aurora', CLIENT_MAIL, [passage('Al cliente: la penale resta.')])
  await texts.put('aurora', CONTRACT, [
    passage('Oggetto della fornitura.', 3),
    { ...passage('Art. 9 — Penale per ritardata consegna.', 4), part: 1 },
  ])
  const by = { id: 'paola', name: 'Paola Verdi' }
  return {
    texts,
    company: {
      economics: async () => ({
        codes: [
          { code: 'AUR01', name: 'Aurora', ordered: 90000, invoiced: 30000, recognized: null },
        ],
        published: { period: '2026-11', at: '2026-12-01T00:00:00.000Z' },
      }),
      orders: async () => [
        {
          code: 'AUR01',
          description: 'Fornitura',
          ordered: 90000,
          kind: null,
          startMonth: '2026-09',
          invoiced: null,
          recognized: null,
        },
      ],
      timesheets: async () => ({
        rows: [
          { person: 'Luca', day: '2026-11-03', hours: 8, approved: true, cost: 400 },
          { person: 'Luca', day: '2026-11-04', hours: 4, approved: true, cost: 200 },
          { person: 'Anna', day: '2026-12-01', hours: 6, approved: false, cost: 300 },
          { person: 'Anna', day: '2026-12-02', hours: 'molte', approved: true },
        ],
        wholeMonths: ['2026-11'],
      }),
    },
    tickets: {
      of: async () => [
        {
          key: 'AUR-1',
          from: 'To Do',
          to: 'Done',
          outcome: 'done',
          now: 'Done',
          by,
          at: '2026-11-02T10:00:00Z',
        },
        {
          key: 'AUR-2',
          from: 'To Do',
          to: 'Doing',
          outcome: 'not_done',
          now: 'To Do',
          by,
          at: '2026-11-05T10:00:00Z',
        },
      ],
    },
    records: {
      list: async () =>
        [
          { id: 'd1', title: 'SAL interno', destination: 'interna', text: 'Margine in calo.' },
          { id: 'd2', title: 'Verbale', destination: 'cliente', text: 'Collaudo a gennaio.' },
          { id: 'd3', title: 'Bozza', destination: 'cliente', text: null },
        ].map(({ id, title, destination, text }) => ({
          id,
          version: 1,
          value: {
            deliverable: { id, title, status: 'draft', draft: text === null ? null : { text } },
            destination,
          },
        })),
    },
  } as unknown as DeskToolsDeps
}

const runOf = (reach: Partial<RunReach> = {}): DeskRun => ({
  projectId: 'aurora',
  reach: { role: 'owner', destination: 'interna', ...reach },
  register: [],
  trace: [],
})

const toolNamed = (tools: DeskTool[], name: string): DeskTool => {
  const found = tools.find((tool) => tool.name === name)
  if (!found) throw new Error(`no tool ${name}`)
  return found
}

describe('the tools of the desk of the server', () => {
  it('gives who may only see the project no tool at all', async () => {
    expect(createDeskTools(await deps()).for(runOf({ role: 'bu_manager' }))).toEqual([])
  })

  it('gives who works on the project every source, for an internal result', async () => {
    const tools = createDeskTools(await deps()).for(runOf())
    expect(tools.map((tool) => tool.name)).toEqual([
      SEARCH_MAIL_TOOL,
      READ_MAIL_TOOL,
      SEARCH_TEXTS_TOOL,
      SEARCH_RECORDS_TOOL,
      LIST_RECENT_TOOL,
      READ_DOCUMENT_TOOL,
      TICKET_HISTORY_TOOL,
      ECONOMICS_TOOL,
      HOURS_TOOL,
      LIST_DELIVERABLES_TOOL,
      READ_DELIVERABLE_TOOL,
    ])
  })

  it('for the client offers no internal source, and gives only what is for the client', async () => {
    const run = runOf({ destination: 'cliente' })
    const tools = createDeskTools(await deps()).for(run)
    expect(tools.map((tool) => tool.name)).not.toContain(ECONOMICS_TOOL)
    expect(tools.map((tool) => tool.name)).not.toContain(TICKET_HISTORY_TOOL)
    const found = await toolNamed(tools, SEARCH_MAIL_TOOL).call({ question: 'penale' })
    expect(found).toContain('mail:posta/2026-11/verbale.md')
    expect(found).not.toContain('interna')
    expect(
      await toolNamed(tools, READ_MAIL_TOOL).call({ document: 'mail:posta/2026-11/penali.md' }),
    ).toBe('No mail of this project has that id.')
    expect(await toolNamed(tools, LIST_DELIVERABLES_TOOL).call({})).not.toContain('SAL interno')
    expect(await toolNamed(tools, READ_DELIVERABLE_TOOL).call({ document: 'd1' })).toMatch(
      /^No deliverable/,
    )
  })

  it('keeps from the provider what its owner keeps from it, a folder or a source', async () => {
    const tools = createDeskTools(await deps()).for(
      runOf({ unsendable: ['posta', 'economici', 'deliverable'] }),
    )
    const names = tools.map((tool) => tool.name)
    expect(names).not.toContain(ECONOMICS_TOOL)
    expect(names).not.toContain(HOURS_TOOL)
    expect(names).not.toContain(LIST_DELIVERABLES_TOOL)
    expect(names).toContain(TICKET_HISTORY_TOOL)
    expect(await toolNamed(tools, SEARCH_MAIL_TOOL).call({ question: 'penale' })).toBe(
      'No mail of this project answers this.',
    )
  })

  it('lets a run cite only what its tools gave it', async () => {
    const run = runOf({ destination: 'cliente' })
    const tools = createDeskTools(await deps()).for(run)
    await toolNamed(tools, SEARCH_MAIL_TOOL).call({ question: 'penale' })
    const cite = (document: string, quote: string) =>
      checkDocumentCitation({ kind: 'document', n: 1, document, quote }, run.register).status
    expect(cite('mail:posta/2026-11/verbale.md', 'la penale resta')).toBe('verified')
    // What is cited is shown with the date of its text, not as undated.
    expect(run.register.every(({ at }) => at === base.at)).toBe(true)
    // The internal mail was kept out of the run: it cannot be cited, even word for word.
    expect(cite('mail:posta/2026-11/penali.md', 'La penale interna è dello 0,5%')).toBe(
      'document_not_read',
    )
  })

  it('reads a document a few pages at a time, and puts each page in the register', async () => {
    const run = runOf()
    const read = toolNamed(createDeskTools(await deps()).for(run), READ_DOCUMENT_TOOL)
    const page4 = await read.call({ document: 'document:contratti/aurora.pdf', from: 4, to: 4 })
    expect(page4).toContain('Art. 9')
    expect(page4).not.toContain('Oggetto')
    expect(run.register.map(({ pages }) => pages)).toEqual([{ from: 4, to: 4 }])
    expect(await read.call({ document: 'document:contratti/aurora.pdf', from: 9 })).toMatch(
      /no text on pages 9-18/,
    )
    expect(await read.call({ document: 'document:contratti/aurora.pdf' })).toContain('p. 3')
    expect(await read.call({ document: 'contratti/aurora.pdf' })).toMatch(/^No document/)
    expect(await read.call({ document: 'mail:posta/2026-11/penali.md' })).toMatch(/^No document/)
    const found = await toolNamed(createDeskTools(await deps()).for(run), SEARCH_TEXTS_TOOL).call({
      question: 'penale consegna',
    })
    expect(found).toContain('Contratto Aurora, p. 4')
  })

  it('lists the latest meetings or mails by their date, the newest first, each with its id', async () => {
    const texts = createMemoryTexts()
    const meeting = (id: string, title: string, at: string | null): ProjectText => ({
      ...base,
      kind: 'meeting',
      id,
      title,
      at,
      class: 'interna',
      path: `_octo/riunioni/${id}/report.md`,
      meta: {},
    })
    await texts.put(
      'aurora',
      meeting('2026-11-25_daily', 'Daily del 25', '2026-11-25T00:00:00.000Z'),
      [passage('Blocco: client secret.')],
    )
    await texts.put(
      'aurora',
      meeting('2026-12-01_daily', 'Daily del primo', '2026-12-01T00:00:00.000Z'),
      [passage('Blocco: certificati.')],
    )
    await texts.put('aurora', meeting('sal', 'SAL senza data', null), [passage('Avanzamento.')])
    const run = runOf()
    const list = toolNamed(createDeskTools({ ...(await deps()), texts }).for(run), LIST_RECENT_TOOL)

    expect(await list.call({ kind: 'meeting' })).toBe(
      [
        '2026-12-01 meeting:2026-12-01_daily — Daily del primo',
        '2026-11-25 meeting:2026-11-25_daily — Daily del 25',
        'undated meeting:sal — SAL senza data',
      ].join('\n'),
    )
    expect(await list.call({ kind: 'meeting', limit: 1 })).toBe(
      '2026-12-01 meeting:2026-12-01_daily — Daily del primo',
    )
    // A list is not a reading: nothing of it can be cited until the text is read.
    expect(run.register).toEqual([])
    expect(await list.call({ kind: 'mail' })).toBe('This project has no mail.')
    expect(await list.call({ kind: 'contract' })).toMatch(/^Ask for one of/)

    const forClient = toolNamed(
      createDeskTools({ ...(await deps()), texts }).for(runOf({ destination: 'cliente' })),
      LIST_RECENT_TOOL,
    )
    expect(await forClient.call({ kind: 'meeting' })).toBe('This project has no meeting.')
  })

  it('reads a text without pages a few parts at a time, to its end', async () => {
    const texts = createMemoryTexts()
    const transcript: ProjectText = {
      ...base,
      kind: 'transcript',
      id: 'riunioni/sal/trascrizione.md',
      title: 'SAL di novembre',
      class: 'interna',
      path: 'riunioni/sal/trascrizione.md',
      meta: {},
    }
    await texts.put(
      'aurora',
      transcript,
      Array.from({ length: 25 }, (_, part) => ({
        ...passage(`Battuta numero ${part + 1}.`),
        part,
      })),
    )
    const run = runOf()
    const read = toolNamed(
      createDeskTools({ ...(await deps()), texts }).for(run),
      READ_DOCUMENT_TOOL,
    )
    const document = 'transcript:riunioni/sal/trascrizione.md'
    const start = await read.call({ document })
    expect(start).toContain('Battuta numero 10.')
    expect(start).not.toContain('Battuta numero 11.')
    expect(start).toContain('parts 1-10 of 25')
    const later = await read.call({ document, from: 21 })
    expect(later).toContain('Battuta numero 25.')
    expect(later).not.toContain('Battuta numero 20.')
    expect(later).toContain('parts 21-25 of 25')
    expect(run.register).toHaveLength(15)
    expect(await read.call({ document, from: 26 })).toMatch(/no text on parts 26-35: it has 25/)
  })

  it('finds the tickets and the wiki pages the sources delivered, apart from the documents', async () => {
    const texts = createMemoryTexts()
    const ticket: ProjectText = {
      ...base,
      kind: 'record',
      id: '_octo/fonti/ADO/45235.md',
      title: 'US 45102 | Curva di regressione',
      class: 'interna',
      path: '_octo/fonti/ADO/45235.md',
      meta: { system: 'ado', externalId: '45235', url: 'https://tracker.example/45235' },
    }
    await texts.put('aurora', ticket, [passage('# US 45102\n\n- state: Design')])
    const run = runOf()
    const tools = createDeskTools({ ...(await deps()), texts }).for(run)
    const found = await toolNamed(tools, SEARCH_RECORDS_TOOL).call({ question: 'US 45102 state' })
    expect(found).toContain('## record:_octo/fonti/ADO/45235.md')
    expect(found).toContain('state: Design')
    expect(await toolNamed(tools, SEARCH_TEXTS_TOOL).call({ question: 'US 45102 state' })).toMatch(
      /^No document/,
    )
    const read = await toolNamed(tools, READ_DOCUMENT_TOOL).call({
      document: 'record:_octo/fonti/ADO/45235.md',
    })
    expect(read).toContain('state: Design')
    expect(
      run.register.every(({ document }) => document === 'record:_octo/fonti/ADO/45235.md'),
    ).toBe(true)
    const kept = runOf({ unsendable: ['_octo/fonti/ADO'] })
    const outside = createDeskTools({ ...(await deps()), texts }).for(kept)
    expect(await toolNamed(outside, SEARCH_RECORDS_TOOL).call({ question: 'US 45102' })).toMatch(
      /^No ticket/,
    )
  })

  it('reads a mail whole, with what is said of it', async () => {
    const run = runOf()
    const read = toolNamed(createDeskTools(await deps()).for(run), READ_MAIL_TOOL)
    const mail = await read.call({ document: 'mail:posta/2026-11/penali.md' })
    expect(mail).toContain('from: marco@cliente.example')
    expect(mail).toContain('0,5%')
    expect(run.register).toHaveLength(1)
  })

  it('tells the tracker, the economics and the hours, never what an hour costs', async () => {
    const run = runOf()
    const tools = createDeskTools(await deps()).for(run)
    const history = await toolNamed(tools, TICKET_HISTORY_TOOL).call({ ticket: 'aur-1' })
    expect(history).toContain('AUR-1: To Do → Done')
    expect(history).not.toContain('AUR-2')
    expect(await toolNamed(tools, TICKET_HISTORY_TOOL).call({ ticket: 'AUR-9' })).toMatch(
      /^No change/,
    )
    const money = await toolNamed(tools, ECONOMICS_TOOL).call({})
    expect(money).toContain('AUR01 Aurora: ordinato 90000, fatturato 30000, riconosciuto —')
    expect(money).toContain('Pubblicato: 2026-11')
    const worked = await toolNamed(tools, HOURS_TOOL).call({})
    expect(worked).toContain('2026-11: Luca 12')
    expect(worked).not.toMatch(/400|cost/)
    expect(worked).not.toContain('Anna')
    expect(run.register.map(({ document }) => document)).toEqual([
      'tracker:storia',
      'economici:commessa',
      'economici:ore',
    ])
    expect(await toolNamed(tools, READ_DELIVERABLE_TOOL).call({ document: 'd1' })).toContain(
      'Margine in calo.',
    )
  })

  it('says when there is nothing, and refuses past what one run may ask', async () => {
    const empty = {
      ...(await deps()),
      company: {
        economics: async () => ({ codes: [], published: null }),
        orders: async () => null,
        timesheets: async () => null,
      },
      records: { list: async () => [] },
    } as unknown as DeskToolsDeps
    const run = runOf()
    const tools = createDeskTools(empty).for(run)
    expect(await toolNamed(tools, ECONOMICS_TOOL).call({})).toMatch(/published nothing/)
    expect(await toolNamed(tools, HOURS_TOOL).call({})).toMatch(/^No timesheet/)
    expect(await toolNamed(tools, LIST_DELIVERABLES_TOOL).call({})).toMatch(/no deliverable/)
    expect(await toolNamed(tools, SEARCH_TEXTS_TOOL).call({ question: ' ' })).toMatch(
      /^No document/,
    )
    for (let asked = 0; asked < MAX_CONSULTATIONS_PER_QUESTION; asked += 1) {
      await toolNamed(tools, SEARCH_MAIL_TOOL).call({ question: 'nulla' })
    }
    expect(await toolNamed(tools, SEARCH_MAIL_TOOL).call({ question: 'penale' })).toMatch(
      /already asked/,
    )
    expect(run.trace.at(-1)).toMatchObject({ tool: SEARCH_MAIL_TOOL, outcome: 'refused' })
    const register: ReadPassage[] = run.register
    expect(register).toEqual([])
  })
})
