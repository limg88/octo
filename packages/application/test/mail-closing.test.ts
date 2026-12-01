import {
  DomainError,
  NO_OPEN_POINTS,
  type OpenPointRegister,
  type Project,
  type StoredMail,
} from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  createMailClosing,
  createOpenPoints,
  MAX_MAILS_PER_MAIL_CLOSING,
  type ProposedVerdict,
  type TodayJudge,
} from '../src/index.ts'
import { evidenceFrom, memoryWriter } from './fakes.ts'

const project: Project = { id: 'p-1', name: 'Aurora', folder: '/progetti/Aurora', addedAt: '' }
const NOW = new Date('2026-11-16T09:00:00.000Z')
const ANSWER_PATH = 'Posta/2026-11/risposta.md'
const ANSWER_TEXT = 'Carla, le credenziali sono in allegato a questa mail.'

const mail = (overrides: Partial<StoredMail> & Pick<StoredMail, 'id'>): StoredMail => ({
  path: `Posta/2026-11/${overrides.id}.md`,
  subject: 'R: Aurora: ambiente di prova',
  from: 'Mario Rossi <m.rossi@fornitore.example>',
  to: 'Carla Bianchi <carla@cliente.example>',
  cc: '',
  date: '2026-11-14T09:00:00.000Z',
  inReplyTo: null,
  references: [],
  invite: null,
  meeting: null,
  asks: false,
  ...overrides,
})
const ANSWER = mail({ id: 'risposta' })

type Asked = Parameters<NonNullable<TodayJudge['pointsInMail']>>[0]

async function setup(verdicts: (asked: Asked) => ProposedVerdict[] | Promise<ProposedVerdict[]>) {
  let register: OpenPointRegister = NO_OPEN_POINTS
  const points = createOpenPoints({
    store: {
      load: async () => register,
      save: async (_folder, next) => {
        register = next
      },
    },
    writer: memoryWriter(),
    clock: { now: () => new Date('2026-11-10T09:00:00.000Z') },
  })
  await points.add(project, { title: 'Credenziali di prova' })
  await points.add(project, { title: 'Elenco dei casi di prova', owner: 'Anna Bianchi' })
  const [credentials, cases] = register.points.map((point) => point.id) as [string, string]
  const requests: Asked[] = []
  const closing = createMailClosing({
    points,
    judge: {
      pointsInMail: async (request) => {
        requests.push(request)
        request.onModel?.('claude-fake')
        return verdicts(request)
      },
    },
    evidence: evidenceFrom({
      [ANSWER_PATH]: { kind: 'found', text: ANSWER_TEXT, modifiedAt: '' },
    }),
    clock: { now: () => NOW },
    models: async () => ({ ask: 'opus' }) as never,
  })
  return { closing, points, requests, credentials, cases, register: () => register }
}

const resolved = (id: string, part: Partial<ProposedVerdict> = {}): ProposedVerdict => ({
  id,
  outcome: 'resolved',
  said: 'Mario ha mandato le credenziali.',
  path: ANSWER_PATH,
  quote: 'le credenziali sono in allegato',
  ...part,
})

describe('the open points a mail of a colleague closes', () => {
  it('closes a point on words found in the mail, and reads the mail once', async () => {
    const made = await setup(() => [resolved(made.credentials)])
    const register = await made.closing.close(project, { mails: [ANSWER] })
    expect(made.requests[0]).toMatchObject({
      projectFolder: project.folder,
      day: '2026-11-16',
      model: 'opus',
      points: [
        { id: made.credentials, title: 'Credenziali di prova', owner: '', due: null },
        { id: made.cases, title: 'Elenco dei casi di prova', owner: 'Anna Bianchi', due: null },
      ],
      mails: [
        {
          id: 'risposta',
          path: ANSWER_PATH,
          from: ANSWER.from,
          subject: ANSWER.subject,
          date: ANSWER.date,
        },
      ],
    })
    expect(register.points[0]).toMatchObject({
      state: 'resolved',
      closedBy: 'mail',
      closedOn: '2026-11-16',
      closing: { path: ANSWER_PATH, quote: 'le credenziali sono in allegato', verified: true },
    })
    expect(made.register().readMails).toEqual(['risposta'])
    await made.closing.close(project, { mails: [ANSWER] })
    expect(made.requests).toHaveLength(1)
  })

  it('leaves the point open with a question on words not found, or of a file it was not given', async () => {
    const made = await setup(() => [
      resolved(made.credentials, { quote: 'parole che nella mail non ci sono' }),
      resolved(made.cases, { path: 'wiki/stato.md' }),
    ])
    const register = await made.closing.close(project, { mails: [ANSWER] })
    expect(register.points.map((point) => [point.state, point.check?.why])).toEqual([
      ['open', 'unverified'],
      ['open', 'unverified'],
    ])
  })

  it('never touches a point the PM changed while Claude was reading', async () => {
    const made = await setup(async () => {
      await made.points.update(project, made.credentials, { title: 'Credenziali di collaudo' })
      return [resolved(made.credentials), resolved(made.cases)]
    })
    const register = await made.closing.close(project, { mails: [ANSWER] })
    expect(register.points.map((point) => [point.title, point.state])).toEqual([
      ['Credenziali di collaudo', 'open'],
      ['Elenco dei casi di prova', 'resolved'],
    ])
  })

  it('asks nothing without open points, without new mail of these days, or without who reads', async () => {
    const made = await setup(() => [])
    const old = mail({ id: 'vecchia', date: '2026-11-01T09:00:00.000Z' })
    await made.closing.close(project, { mails: [old] })
    expect(made.requests).toEqual([])
    // Only the latest mails are read in one run.
    const many = Array.from({ length: MAX_MAILS_PER_MAIL_CLOSING + 3 }, (_unused, at) =>
      mail({ id: `m-${at}`, date: `2026-11-15T09:${String(at).padStart(2, '0')}:00.000Z` }),
    )
    await made.closing.close(project, { mails: many })
    expect(made.requests[0]?.mails).toHaveLength(MAX_MAILS_PER_MAIL_CLOSING)
    expect(made.requests[0]?.mails.at(-1)?.id).toBe(`m-${MAX_MAILS_PER_MAIL_CLOSING + 2}`)
    for (const id of [made.credentials, made.cases]) {
      await made.points.update(project, id, { state: 'resolved' })
    }
    await made.closing.close(project, { mails: [ANSWER] })
    expect(made.requests).toHaveLength(1)

    const silent = createMailClosing({
      points: made.points,
      judge: {},
      evidence: evidenceFrom({}),
      clock: { now: () => NOW },
    })
    expect(await silent.close(project, { mails: [ANSWER] })).toEqual(made.register())
  })

  it('lets a failure of Claude through, with nothing changed', async () => {
    const made = await setup(() => {
      throw new DomainError('agent_failed')
    })
    await expect(made.closing.close(project, { mails: [ANSWER] })).rejects.toThrow('agent_failed')
    expect(made.register().readMails).toEqual([])
  })
})
