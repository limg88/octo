import type { DeskPlace, DeskTool } from '@octo/application'
import {
  type DeliverableKind,
  MEETINGS_FOLDER,
  type ReadPassage,
  UNCITABLE_FOLDERS,
} from '@octo/domain'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createOpenAiGlossaryAdvisor,
  createOpenAiMeetingReader,
  createOpenAiTodayJudge,
  createOpenAiTrackerAdvisor,
  withDocumentIds,
} from '../../src/openai/advisors.ts'
import { createChatClient } from '../../src/openai/chat-client.ts'
import { createOpenAiDeliverableWriter } from '../../src/openai/deliverable-writer.ts'
import type { OpenAiEngineDeps } from '../../src/openai/desk-run.ts'
import * as prompts from '../../src/openai/prompts/desk.ts'
import { FINAL_ANSWER_TOOL } from '../../src/openai/tool-loop.ts'
import { callsTool, type ScriptedReply, startFakeOpenAi } from './fake-openai.ts'

const MAIL: ReadPassage = {
  document: 'mail:posta/2026-12-01-rossi.md',
  name: 'Consegna SAL',
  pages: null,
  seconds: null,
  text: 'Ci serve il SAL firmato entro venerdì 5 dicembre, altrimenti slitta il pagamento.',
  origin: null,
  path: 'posta/2026-12-01-rossi.md',
}
const REPORT: ReadPassage = {
  document: 'meeting:2026-12-03-sal',
  name: 'SAL di dicembre',
  pages: null,
  seconds: null,
  text: 'Bianchi si impegna a mandare il piano dei test entro il 10 dicembre.',
  origin: null,
  path: `${MEETINGS_FOLDER}/2026-12-03-sal/report.md`,
}
const PLACE: DeskPlace = { projectId: 'p1', reach: { role: 'owner', destination: 'interna' } }
const BASE = { projectFolder: '', place: PLACE }

type Sent = { messages?: Array<{ role: string; content?: string }>; tools?: unknown[] }

describe('«Oggi», meetings, tracker and glossary on the server engine', () => {
  let close: () => Promise<void> = async () => {}
  afterEach(() => close())

  async function engineWith(script: ScriptedReply[], rules = '') {
    const fake = await startFakeOpenAi({ script, models: ['m'] })
    close = fake.close
    const asked: string[] = []
    const deps: OpenAiEngineDeps = {
      engine: async (task) => {
        asked.push(task)
        return {
          config: {
            client: createChatClient({ baseUrl: fake.url, apiKey: 'k' }),
            tiers: { standard: { model: 'm', effort: null }, strong: null },
            contextWindow: 64_000,
            prices: {},
          },
          tier: 'standard',
        }
      },
      desk: () => {
        const register: ReadPassage[] = []
        const read: DeskTool = {
          name: 'read_document',
          description: 'Legge.',
          input: { type: 'object', properties: {} },
          call: async () => {
            register.push(MAIL, REPORT)
            return `${MAIL.text}\n${REPORT.text}`
          },
        }
        return { tools: [read], register }
      },
      rules: async () => rules,
    }
    const sent = () =>
      fake.requests
        .filter((request) => request.method === 'POST')
        .map((request) => (request.body ?? {}) as Sent)
    return { deps, asked, sent }
  }
  const reading = callsTool('read_document', {})

  it('speaks of texts and tools, never of a folder or a file', () => {
    for (const [name, value] of Object.entries(prompts)) {
      if (typeof value !== 'string') continue
      expect(value, name).not.toMatch(/folder|_octo|(?<!["A-Za-z])files?(?!")/)
    }
  })

  it('names each file it tells the run by the id of its text', () => {
    expect(
      withDocumentIds({
        mails: [{ id: 'm1', path: 'posta/a.md' }],
        meetings: [
          {
            files: [
              `${MEETINGS_FOLDER}/x/report.md`,
              `${MEETINGS_FOLDER}/x/note.md`,
              `${UNCITABLE_FOLDERS[0]}/a.md`,
            ],
          },
        ],
        lastFiles: ['_octo/testo/offerta.pdf.md'],
        path: 'contratti/aurora.pdf',
        other: 'posta/a.md',
      }),
    ).toEqual({
      mails: [{ id: 'm1', path: 'mail:posta/a.md' }],
      meetings: [{ files: ['meeting:x'] }],
      lastFiles: ['document:offerta.pdf'],
      path: 'document:contratti/aurora.pdf',
      other: 'posta/a.md',
    })
  })

  it('judges the mails, keeping only what the run read and quoted', async () => {
    const judged = (id: string, quote: string) => ({
      id,
      importance: 'alta',
      reason: 'Blocca il pagamento.',
      quote,
      deadline: '2026-12-05',
      addressee: 'me',
      addresseeName: null,
      asksAction: true,
      resolvedBy: null,
    })
    const { deps, sent } = await engineWith(
      [
        reading,
        callsTool(FINAL_ANSWER_TOOL, {
          mails: [
            judged('m1', 'il SAL firmato entro venerdì 5 dicembre'),
            judged('m2', 'una frase che nessuno ha scritto'),
          ],
        }),
      ],
      'Mai stime.',
    )
    const mails = [
      {
        id: 'm1',
        path: 'posta/2026-12-01-rossi.md',
        subject: 'SAL',
        to: 'pm',
        mails: 1,
        thread: [],
      },
      { id: 'm2', path: 'posta/altro.md', subject: 'Altro', to: 'pm', mails: 1, thread: [] },
    ]
    const result = await createOpenAiTodayJudge(deps).mails({ ...BASE, mails })
    expect(result.map((mail) => mail.id)).toEqual(['m1'])
    const [first] = sent()
    expect(first?.messages?.[0]?.content).toContain('read_mail')
    expect(first?.messages?.[0]?.content).toContain('Mai stime.')
    expect(first?.messages?.[1]?.content).toContain('mail:posta/2026-12-01-rossi.md')
  })

  it('reads the day a mail of the PM asks an answer by, only in words the run read', async () => {
    const { deps, sent } = await engineWith([
      reading,
      callsTool(FINAL_ANSWER_TOOL, {
        mails: [
          { id: 'm1', replyBy: '2026-12-05', quote: 'entro venerdì 5 dicembre' },
          { id: 'm2', replyBy: '2026-12-05', quote: 'una frase che nessuno ha scritto' },
          { id: 'm3', replyBy: null, quote: '' },
          { id: 'mai-chiesta', replyBy: '2026-12-05', quote: 'entro venerdì 5 dicembre' },
        ],
      }),
    ])
    const mail = (id: string, path: string) => ({
      id,
      path,
      subject: 'SAL',
      to: 'carla@cliente.example',
      date: '2026-12-01T09:00:00.000Z',
    })
    const judge = createOpenAiTodayJudge(deps)
    expect(
      await judge.replyBy?.({
        ...BASE,
        mails: [
          mail('m1', 'posta/2026-12-01-rossi.md'),
          mail('m2', 'posta/2026-12-01-rossi.md'),
          mail('m3', 'posta/2026-12-01-rossi.md'),
        ],
      }),
    ).toEqual([
      { id: 'm1', replyBy: '2026-12-05', quote: 'entro venerdì 5 dicembre' },
      // Words no tool gave: the mail names no day, and is not asked about again.
      { id: 'm2', replyBy: null, quote: '' },
      { id: 'm3', replyBy: null, quote: '' },
    ])
    expect(sent()[0]?.messages?.[1]?.content).toContain('mail:posta/2026-12-01-rossi.md')
    expect(await judge.replyBy?.({ ...BASE, mails: [] })).toEqual([])
  })

  it('reads in the mail of colleagues what closes an open point, with the file it was read from', async () => {
    const verdict = (id: string, path: string, quote: string, outcome = 'resolved') => ({
      id,
      outcome,
      said: 'Rossi ha mandato il SAL.',
      path,
      quote,
    })
    const { deps, sent } = await engineWith([
      reading,
      callsTool(FINAL_ANSWER_TOOL, {
        verdicts: [
          verdict('p1', MAIL.document, 'il SAL firmato entro venerdì'),
          verdict('p2', MAIL.document, 'parole che non ci sono'),
          verdict('p3', MAIL.document, 'parole che non ci sono', 'open'),
        ],
      }),
    ])
    const judge = createOpenAiTodayJudge(deps)
    const asked = {
      ...BASE,
      day: '2026-12-04',
      points: [{ id: 'p1', title: 'SAL firmato', owner: '', due: null }],
      mails: [
        {
          id: 'm1',
          path: 'posta/2026-12-01-rossi.md',
          from: 'Rossi <rossi@example.test>',
          subject: 'SAL',
          date: '2026-12-01T09:00:00.000Z',
        },
      ],
    }
    expect(await judge.pointsInMail?.(asked)).toEqual([
      verdict('p1', 'posta/2026-12-01-rossi.md', 'il SAL firmato entro venerdì'),
      // Read closed on words no tool gave: kept without a file, so the point waits for the PM.
      verdict('p2', MAIL.document, 'parole che non ci sono'),
    ])
    expect(sent()[0]?.messages?.[1]?.content).toContain('mail:posta/2026-12-01-rossi.md')
    expect(await judge.pointsInMail?.({ ...asked, points: [] })).toEqual([])
    expect(await judge.pointsInMail?.({ ...asked, mails: [] })).toEqual([])
  })

  it('gives risks and sentences with the file they were read from, and drops the others', async () => {
    const risk = (path: string, quote: string) => ({
      title: 'Pagamento',
      why: 'Slitta.',
      path,
      quote,
    })
    const { deps } = await engineWith([
      reading,
      callsTool(FINAL_ANSWER_TOOL, {
        risks: [
          risk(MAIL.document, 'altrimenti slitta il pagamento'),
          risk('mail:posta/inventata.md', 'altrimenti slitta il pagamento'),
          risk(MAIL.document, 'parole che non ci sono'),
        ],
      }),
      reading,
      callsTool(FINAL_ANSWER_TOOL, {
        sentences: [
          {
            key: 'k1',
            text: 'Il SAL sblocca il pagamento.',
            path: MAIL.document,
            quote: 'il SAL firmato entro venerdì',
          },
        ],
      }),
    ])
    const judge = createOpenAiTodayJudge(deps)
    expect(await judge.risks({ ...BASE, known: [] })).toEqual([
      risk('posta/2026-12-01-rossi.md', 'altrimenti slitta il pagamento'),
    ])
    const sentences = await judge.summary({
      ...BASE,
      day: '2026-12-04',
      items: [{ key: 'k1', rule: 'due', facts: { kind: 'tracker_old', days: 3 } }],
    })
    expect(sentences.map((sentence) => sentence.path)).toEqual(['posta/2026-12-01-rossi.md'])
  })

  it('places meetings on what it is told alone, and asks nothing for empty lists', async () => {
    const { deps, sent } = await engineWith([
      callsTool(FINAL_ANSWER_TOOL, {
        meetings: [{ id: 'e1', place: 'project', reason: 'Il titolo nomina Aurora.' }],
      }),
    ])
    const judge = createOpenAiTodayJudge(deps)
    const project = { name: 'Aurora', people: [], keywords: [] }
    expect(
      await judge.meetings?.({
        ...BASE,
        project,
        meetings: [{ id: 'e1', title: 'Aurora SAL', start: '2026-12-04T09:00', participants: [] }],
      }),
    ).toHaveLength(1)
    const tools = (sent()[0]?.tools ?? []) as Array<{ function: { name: string } }>
    expect(tools.map((tool) => tool.function.name)).toEqual([FINAL_ANSWER_TOOL])
    expect(await judge.mails({ ...BASE, mails: [] })).toEqual([])
    expect(await judge.summary({ ...BASE, day: 'd', items: [] })).toEqual([])
    expect(await judge.meetings?.({ ...BASE, project, meetings: [] })).toEqual([])
  })

  it('closes the day and prepares the meetings on the texts of the meetings', async () => {
    const { deps } = await engineWith([
      reading,
      callsTool(FINAL_ANSWER_TOOL, {
        verdicts: [
          {
            id: 'p1',
            outcome: 'open',
            said: 'Bianchi manda il piano.',
            path: REPORT.document,
            quote: 'mandare il piano dei test entro il 10 dicembre',
          },
        ],
        points: [
          {
            title: 'Piano dei test',
            owner: 'Bianchi',
            due: '2026-12-10',
            path: REPORT.document,
            quote: 'Bianchi si impegna a mandare',
          },
        ],
      }),
      reading,
      callsTool(FINAL_ANSWER_TOOL, {
        notes: [
          {
            key: 'r1',
            text: 'Chiedi il piano.',
            path: REPORT.document,
            quote: 'il piano dei test entro',
          },
        ],
      }),
    ])
    const reader = createOpenAiMeetingReader(deps)
    const closing = await reader.closing({
      ...BASE,
      day: '2026-12-04',
      points: [{ id: 'p1', title: 'Piano test', owner: 'Bianchi', due: null }],
      meetings: [{ title: 'SAL', started: '2026-12-03', files: [REPORT.path ?? ''] }],
    })
    expect(closing.verdicts[0]?.path).toBe(REPORT.path)
    expect(closing.points).toHaveLength(1)
    const prep = await reader.prep({
      ...BASE,
      day: '2026-12-04',
      meetings: [
        {
          key: 'r1',
          subject: 'SAL',
          start: '09:00',
          attendees: [],
          points: [],
          lastFiles: [],
          mails: [],
        },
      ],
    })
    expect(prep).toHaveLength(1)
    expect(await reader.closing({ ...BASE, day: 'd', points: [], meetings: [] })).toEqual({
      verdicts: [],
      points: [],
    })
    expect(await reader.prep({ ...BASE, day: 'd', meetings: [] })).toEqual([])
  })

  it('comments the tracker, writes a reminder and proposes the glossary', async () => {
    const { deps } = await engineWith([
      callsTool(FINAL_ANSWER_TOOL, { sentences: [{ text: 'Bug aperti: 4.', ids: [] }] }),
      callsTool(FINAL_ANSWER_TOOL, { to: 'Bianchi', text: 'Ciao, '.repeat(400) }),
      callsTool(FINAL_ANSWER_TOOL, { pairs: [{ heard: 'sap', right: 'SAP' }] }),
    ])
    const advisor = createOpenAiTrackerAdvisor(deps)
    expect(await advisor.comment({ ...BASE, figures: { open: 4 } })).toHaveLength(1)
    const item = {
      id: 'AUR-1',
      type: 'bug' as const,
      title: 'Login',
      state: 'aperto',
      assignee: null,
      askedBy: 'pm',
      askedAt: '2026-12-01',
      waitingDays: 3,
      question: 'Quando?',
    }
    const reminder = await advisor.reminder({ ...BASE, item, from: 'PM' } as never)
    expect(reminder.text.length).toBeLessThanOrEqual(1200)
    expect(await createOpenAiGlossaryAdvisor(deps).propose({ ...BASE, known: [] })).toEqual([
      { heard: 'sap', right: 'SAP' },
    ])
  })

  it('reads nothing without a place, and asks nothing without an engine', async () => {
    const { deps } = await engineWith([])
    await expect(
      createOpenAiTodayJudge(deps).risks({ projectFolder: '/d', known: [] }),
    ).rejects.toMatchObject({ code: 'not_served' })
    const unset = createOpenAiTodayJudge({ ...deps, engine: async () => null })
    await expect(unset.risks({ ...BASE, known: [] })).rejects.toMatchObject({
      code: 'engine_not_configured',
    })
  })
})

describe('the writer of deliverables on the server engine', () => {
  let close: () => Promise<void> = async () => {}
  afterEach(() => close())

  const KIND: DeliverableKind = {
    id: 'sal',
    title: 'Stato avanzamento',
    summary: 'Il SAL del mese.',
    audience: 'client',
    fields: [{ key: 'mese', label: 'Mese', required: true }],
    instructions: 'Scrivi il SAL.',
    calculation: null,
  } as unknown as DeliverableKind
  const cited = {
    kind: 'document',
    n: 1,
    document: MAIL.document,
    quote: 'il SAL firmato entro venerdì',
  }

  async function writerWith(script: ScriptedReply[]) {
    const fake = await startFakeOpenAi({ script, models: ['m'] })
    close = fake.close
    const tasks: string[] = []
    const register: ReadPassage[] = [MAIL]
    const writer = createOpenAiDeliverableWriter({
      engine: async (task) => {
        tasks.push(task)
        return {
          config: {
            client: createChatClient({ baseUrl: fake.url, apiKey: 'k' }),
            tiers: { standard: { model: 'm', effort: null }, strong: null },
            contextWindow: 64_000,
            prices: {},
          },
          tier: 'standard',
        }
      },
      desk: () => ({ tools: [], register }),
      rules: async () => '',
    })
    return { writer, tasks, fake }
  }

  it('writes a draft citing documents, with the register of the run', async () => {
    const { writer, tasks, fake } = await writerWith([
      callsTool(FINAL_ANSWER_TOOL, {
        text: 'Il SAL va firmato [1].',
        citations: [cited],
        missing: [],
      }),
      callsTool(FINAL_ANSWER_TOOL, {
        text: 'Stima [1].',
        citations: [cited],
        missing: [],
        wbs: [
          {
            id: '1',
            fase: 'Analisi',
            attivita: 'Requisiti',
            driver: 'n',
            ruolo: 'PM',
            ott: 1,
            prob: 2,
            pess: 3,
            stato: 'completo',
          },
        ],
      }),
      callsTool(FINAL_ANSWER_TOOL, {
        deck: {
          slides: [{ slide: 1, skip: false, texts: [{ id: 't', text: 'SAL [1]' }], tables: [] }],
        },
        citations: [cited],
        missing: [],
      }),
    ])
    const request = {
      ...BASE,
      kind: KIND,
      projectInstructions: null,
      inputs: { mese: 'dicembre' },
      revision: null,
    }
    const draft = await writer.draft(request)
    expect(draft.citations[0]).toMatchObject({ kind: 'document', document: MAIL.document })
    expect(draft.read).toEqual([MAIL])
    const estimate = await writer.draft({
      ...request,
      kind: { ...KIND, calculation: 'pert' } as DeliverableKind,
    })
    expect(estimate.wbs).toHaveLength(1)
    const deck = await writer.draft({ ...request, deckOutline: { slides: [] } as never })
    expect(deck.text).toBe('')
    expect(deck.deck?.slides).toHaveLength(1)
    expect(tasks).toEqual(['write', 'write', 'write'])
    const system = ((fake.requests.find((r) => r.method === 'POST')?.body ?? {}) as Sent)
      .messages?.[0]?.content
    expect(system).not.toMatch(/current folder|_octo\/testo/)
  })

  it('reads a draft as its reader, the worst first, and corrects a kind without reading', async () => {
    const finding = (severity: string) => ({ severity, finding: 'x', where: 'y', why: '' })
    const { writer, tasks } = await writerWith([
      callsTool(FINAL_ANSWER_TOOL, {
        verdict: 'fix_first',
        findings: [finding('lieve'), finding('grave'), ...Array(5).fill(finding('media'))],
        holds: 'Il resto regge.',
      }),
      callsTool(FINAL_ANSWER_TOOL, {
        instructions: 'Scrivi il SAL, breve.',
        summary: 'Più breve.',
      }),
    ])
    const report = await writer.redTeam({ ...BASE, kind: KIND, text: 'Il SAL.' })
    expect(report.findings.map((one) => one.severity)).toEqual([
      'grave',
      'media',
      'media',
      'media',
      'media',
    ])
    expect(await writer.correctKind({ projectFolder: '', kind: KIND, words: 'Più breve' })).toEqual(
      {
        instructions: 'Scrivi il SAL, breve.',
        summary: 'Più breve.',
      },
    )
    expect(tasks).toEqual(['review', 'write'])
  })
})
