import { describe, expect, it } from 'vitest'
import {
  addOpenPoint,
  applyDecisions,
  applyMailClosing,
  type ClosingVerdict,
  type MailJudgement,
  type MailThreads,
  mailItems,
  mailOfTeam,
  mailThreads,
  NO_OPEN_POINTS,
  NO_TODAY_SETTINGS,
  type OpenPointRegister,
  openPointsMarkdown,
  personKey,
  type SentJudgement,
  type StoredMail,
  type TodayDecision,
  type TodayItem,
  teamReply,
  updateOpenPoint,
  WAITING_AFTER_WORKDAYS,
  WAITING_STOPS_AFTER_DAYS,
  type WaitingMail,
} from '../src/index.ts'

/** A Monday. */
const NOW = new Date('2026-11-16T09:00:00Z')
const TODAY = '2026-11-16'
const TOMORROW = '2026-11-17'
const OWN = ['pm@example.test']
const TEAM = new Set([personKey('Mario Rossi')])
const MANY = 'Paola Verdi <pm@example.test>, Mario Rossi <m.rossi@example.test>'

const stored = (overrides: Partial<StoredMail> & Pick<StoredMail, 'id'>): StoredMail => ({
  path: `Posta/2026-11/${overrides.id}.md`,
  subject: 'Aurora: ambiente di prova',
  from: 'Carla Bianchi <carla@cliente.example>',
  to: MANY,
  cc: '',
  date: '2026-11-13T09:00:00Z',
  inReplyTo: null,
  references: [],
  invite: null,
  meeting: null,
  asks: false,
  ...overrides,
})

const judged = (part: Partial<MailJudgement> = {}): MailJudgement => ({
  importance: 'media',
  reason: 'Chiede le credenziali.',
  quote: 'Paola, ci mandi le credenziali',
  quoteVerified: true,
  deadline: null,
  addressee: 'me',
  addresseeName: null,
  asksAction: true,
  resolution: null,
  seenUntil: '2026-11-13T09:00:00Z',
  judgedAt: '2026-11-14T08:00:00.000Z',
  ...part,
})

const request = stored({ id: 'richiesta' })
/** A colleague answers the client alone: the PM is not written to. */
const answer = stored({
  id: 'risposta',
  subject: 'R: Aurora: ambiente di prova',
  from: 'Mario Rossi <m.rossi@example.test>',
  to: 'Carla Bianchi <carla@cliente.example>',
  date: '2026-11-14T09:00:00Z',
})

const page = (items: TodayItem[], decisions: TodayDecision[] = [], today = TODAY) =>
  applyDecisions(items, { ...NO_TODAY_SETTINGS, decisions }, today)

describe('R1: a mail only followed is never on the page', () => {
  it('is set aside with why it is followed, whoever it asks', () => {
    const threads = mailThreads([request], OWN, NOW)
    const everyone = judged({ addressee: 'everyone' })
    const [item] = mailItems(threads, { richiesta: everyone }, NOW, TOMORROW)
    expect(item).toMatchObject({
      setAsideBy: 'follow',
      facts: { kind: 'mail_follow', why: 'everyone' },
    })
    const shown = page(item ? [item] : [])
    expect(shown.items).toEqual([])
    expect(shown.hiddenItems).toMatchObject([{ state: 'followed', at: '2026-11-14' }])
  })

  it('is set aside also when the PM said it is not theirs, and when nobody read it yet', () => {
    const threads = mailThreads([request], OWN, NOW)
    const unread = mailItems(threads, {}, NOW, TOMORROW)[0]
    expect(unread).toMatchObject({ setAsideBy: 'follow', facts: { why: 'unjudged' } })
    const chosen = mailItems(threads, { richiesta: judged() }, NOW, TOMORROW, {
      'aurora: ambiente di prova': 'not_mine',
    })[0]
    expect(chosen).toMatchObject({ setAsideBy: 'follow', facts: { why: 'chosen' } })
  })

  it('keeps the word the PM said of the row before, when there is one', () => {
    const [item] = mailItems(mailThreads([request], OWN, NOW), {}, NOW, TOMORROW) as [TodayItem]
    const muted: TodayDecision = {
      key: item.key,
      kind: 'mail_follow',
      state: 'muted',
      at: '2026-11-10',
      until: null,
      weight: 0,
    }
    expect(page([item], [muted]).hiddenItems).toMatchObject([{ state: 'muted', at: '2026-11-10' }])
  })
})

describe('R3: a mail a colleague answered with what was asked', () => {
  const threads = mailThreads([request, answer], OWN, NOW, TEAM)
  const resolution = {
    by: 'Mario Rossi',
    path: answer.path,
    quote: 'le credenziali sono in allegato',
    verified: true,
  }

  it('tells the conversation of a mail that waits: who wrote after it, and when last', () => {
    expect(threads.awaitingMe.map((mail) => mail.id)).toEqual(['richiesta'])
    expect(threads.waiting.richiesta).toMatchObject({
      addressing: 'among_many',
      fromTeam: false,
      lastAt: '2026-11-14T09:00:00Z',
      thread: [{ id: 'risposta', path: answer.path, from: answer.from, team: true }],
    })
  })

  it('no longer takes a later mail of a colleague for an answer without reading it', () => {
    const [item] = mailItems(threads, { richiesta: judged() }, NOW, TOMORROW)
    expect(item).toMatchObject({ band: 'waiting', facts: { kind: 'mail_reply', why: 'judged' } })
    expect(item?.setAsideBy).toBeUndefined()
  })

  it('is taken off the page only on words the code found in the answer', () => {
    const solved = mailItems(threads, { richiesta: judged({ resolution }) }, NOW, TOMORROW)[0]
    expect(solved?.setAsideBy).toBe('colleague')
    expect(page(solved ? [solved] : []).hiddenItems).toMatchObject([
      { state: 'resolved', at: '2026-11-14' },
    ])
    const unfound = { ...resolution, verified: false }
    const kept = mailItems(threads, { richiesta: judged({ resolution: unfound }) }, NOW, TOMORROW)
    expect(kept[0]?.setAsideBy).toBeUndefined()
    expect(page(kept).items).toHaveLength(1)
  })

  it('stays when the PM says it is theirs', () => {
    const mine = mailItems(threads, { richiesta: judged({ resolution }) }, NOW, TOMORROW, {
      'aurora: ambiente di prova': 'mine',
    })[0]
    expect(mine?.setAsideBy).toBeUndefined()
    expect(mine?.facts).toMatchObject({ kind: 'mail_reply', why: 'chosen' })
  })

  it('counts as an answer only a mail of the team that comes after a mail of somebody else', () => {
    const waiting = threads.waiting.richiesta as WaitingMail
    expect(teamReply(request, waiting, 'risposta')).toMatchObject({ id: 'risposta', team: true })
    // The mail that asks is not its own answer, and a mail nobody was given is none.
    expect(teamReply(request, waiting, 'richiesta')).toBeNull()
    expect(teamReply(request, waiting, 'inventata')).toBeNull()
    // A colleague answers everybody: the answer is the mail that waits, after the client's.
    const toAll = { ...answer, to: MANY }
    const all = mailThreads([request, toAll], OWN, NOW, TEAM)
    expect(all.awaitingMe.map((mail) => mail.id)).toEqual(['risposta'])
    const last = all.waiting.risposta as WaitingMail
    expect(last.fromTeam).toBe(true)
    expect(teamReply(toAll, last, 'risposta')).toMatchObject({ id: 'risposta' })
    // A colleague who opens a conversation answers nobody.
    const alone = mailThreads([toAll], OWN, NOW, TEAM)
    expect(teamReply(toAll, alone.waiting.risposta as WaitingMail, 'risposta')).toBeNull()
    // Somebody who is not of the team does not answer for it.
    const client = { ...answer, from: 'Luca Neri <luca@cliente.example>' }
    const other = mailThreads([request, client], OWN, NOW, TEAM)
    expect(teamReply(request, other.waiting.richiesta as WaitingMail, 'risposta')).toBeNull()
  })
})

describe('who counts as a colleague in the mail', () => {
  const impostor = {
    ...answer,
    id: 'falsa',
    from: 'Mario Rossi <mario.rossi@altrove.example>',
  }

  it('is one of the team who writes from a domain of the PM, not whoever bears the name', () => {
    const threads = mailThreads([request, impostor], OWN, NOW, TEAM)
    const waiting = threads.waiting.richiesta as WaitingMail
    expect(waiting.thread).toMatchObject([{ id: 'falsa', team: false }])
    expect(teamReply(request, waiting, 'falsa')).toBeNull()
    expect(mailOfTeam([request, answer, impostor], OWN, TEAM).map((mail) => mail.id)).toEqual([
      'risposta',
    ])
    // The domain is told whatever its case, and any address of the PM gives one.
    const shouting = { ...answer, from: 'Mario Rossi <M.ROSSI@EXAMPLE.TEST>' }
    expect(mailOfTeam([shouting], OWN, TEAM)).toHaveLength(1)
    expect(mailOfTeam([impostor], [...OWN, 'paola@altrove.example'], TEAM)).toHaveLength(1)
    // An invitation is not a mail a colleague wrote to say something.
    expect(mailOfTeam([{ ...answer, invite: 'REQUEST' }], OWN, TEAM)).toEqual([])
  })
})

describe('R5: a mail to answer marked done', () => {
  const done = (part: Partial<TodayDecision> = {}): TodayDecision => ({
    key: 'mail:c:aurora: ambiente di prova',
    kind: 'mail_reply',
    state: 'done',
    at: '2026-11-05',
    until: null,
    weight: 0,
    seen: '2026-11-13T09:00:00Z',
    ...part,
  })
  const row = (mails: StoredMail[]): TodayItem[] =>
    mailItems(mailThreads(mails, OWN, NOW, TEAM), { richiesta: judged() }, NOW, TOMORROW)

  it('does not come back when the days of grace are over', () => {
    const shown = page(row([request]), [done()])
    expect(shown.items).toEqual([])
    expect(shown.hiddenItems).toMatchObject([{ state: 'done', at: '2026-11-05' }])
  })

  it('comes back when a new mail arrives in the conversation', () => {
    const shown = page(row([request, answer]), [done()])
    expect(shown.items).toMatchObject([{ returned: { why: 'new_mail' } }])
  })

  it('is told by the day when the decision does not say what it had seen', () => {
    const before = done({ seen: undefined, at: '2026-11-14' })
    // The last mail is of the day of the decision: nothing new.
    expect(page(row([request, answer]), [before]).items).toEqual([])
    const earlier = done({ seen: undefined, at: '2026-11-13' })
    expect(page(row([request, answer]), [earlier]).items).toHaveLength(1)
  })

  it('is no longer done when the new mail is one nobody read yet: it waits to be read', () => {
    // The client writes again to everybody: the new mail stands for the conversation, unjudged.
    const again = stored({ id: 'sollecito', date: '2026-11-15T09:00:00Z' })
    // Marked done today: the days of grace have nothing to do with it.
    const shown = page(row([request, again]), [done({ at: TODAY })])
    expect(shown.items).toEqual([])
    expect(shown.hiddenItems).toMatchObject([
      { state: 'followed', item: { facts: { id: 'sollecito', why: 'unjudged' } } },
    ])
  })

  it('leaves the other signals to the days of grace', () => {
    const waiting: TodayItem = {
      key: 'waiting:x',
      band: 'watch',
      facts: { kind: 'mail_waiting', id: 'x', path: 'p', to: 't', subject: 's', days: 9 },
      weight: 9,
      target: 'mail',
      asOf: null,
    }
    const decision = done({ key: 'waiting:x', kind: 'mail_waiting' })
    expect(page([waiting], [decision]).items).toMatchObject([{ returned: { why: 'still' } }])
  })
})

describe('R6: a mail of the PM that waits for an answer', () => {
  const sent = (date: string): StoredMail =>
    stored({ id: 'mia', from: 'pm@example.test', to: 'carla@cliente.example', date, asks: true })
  const threadsOf = (mail: StoredMail): MailThreads => mailThreads([mail], OWN, NOW)
  const shownOn = (
    mail: StoredMail,
    day: string,
    replies: Record<string, SentJudgement> = {},
  ): TodayItem[] => mailItems(threadsOf(mail), {}, new Date(`${day}T09:00:00Z`), day, {}, replies)
  const asksBy = (replyBy: string | null, quoteVerified = true): Record<string, SentJudgement> => ({
    mia: { replyBy, quote: 'entro venerdì', quoteVerified, judgedAt: '2026-11-12T10:00:00.000Z' },
  })

  it('is one the code knows of from the day it is written', () => {
    expect(threadsOf(sent('2026-11-16T08:00:00Z')).awaitingThem.map((mail) => mail.id)).toEqual([
      'mia',
    ])
  })

  it('shows after three working days when it names no day', () => {
    expect(WAITING_AFTER_WORKDAYS).toBe(3)
    // Written on a Thursday: Friday, Monday, Tuesday.
    const thursday = sent('2026-11-12T09:00:00Z')
    expect(shownOn(thursday, '2026-11-16')).toEqual([])
    expect(shownOn(thursday, '2026-11-17')).toMatchObject([
      {
        key: 'waiting:mia',
        band: 'watch',
        facts: { kind: 'mail_waiting', days: 5, replyBy: null },
      },
    ])
  })

  it('shows from the day it asks an answer by, when Claude read one in words found', () => {
    const thursday = sent('2026-11-12T09:00:00Z')
    expect(shownOn(thursday, '2026-11-12', asksBy('2026-11-13'))).toEqual([])
    expect(shownOn(thursday, '2026-11-13', asksBy('2026-11-13'))).toMatchObject([
      { facts: { kind: 'mail_waiting', replyBy: '2026-11-13' } },
    ])
    // A day further than three working days: not before it.
    expect(shownOn(thursday, '2026-11-17', asksBy('2026-11-20'))).toEqual([])
    // Words the code did not find, or no day: the rule of the three working days.
    expect(shownOn(thursday, '2026-11-13', asksBy('2026-11-13', false))).toEqual([])
    expect(shownOn(thursday, '2026-11-17', asksBy('2026-11-20', false))).toHaveLength(1)
    expect(shownOn(thursday, '2026-11-17', asksBy(null))).toHaveLength(1)
  })

  it('stops after fourteen days', () => {
    expect(WAITING_STOPS_AFTER_DAYS).toBe(14)
    const old = sent('2026-11-02T09:00:00Z')
    expect(shownOn(old, '2026-11-16')).toHaveLength(1)
    expect(shownOn(old, '2026-11-17')).toEqual([])
    // With a day asked, fourteen days from that day.
    expect(shownOn(old, '2026-11-24', asksBy('2026-11-10'))).toHaveLength(1)
    expect(shownOn(old, '2026-11-25', asksBy('2026-11-10'))).toEqual([])
  })
})

describe('R7: an open point a mail of a colleague closes', () => {
  const opened = addOpenPoint(
    addOpenPoint(NO_OPEN_POINTS, { title: 'Credenziali di prova', origin: 'pm' }, '2026-11-10'),
    { title: 'Elenco dei casi di prova', origin: 'pm' },
    '2026-11-10',
  )
  const [credentials, cases] = opened.points.map((point) => point.id) as [string, string]
  const verdict = (id: string, part: Partial<ClosingVerdict> = {}): ClosingVerdict => ({
    id,
    outcome: 'resolved',
    said: 'Mario ha mandato le credenziali.',
    source: { path: answer.path, quote: 'le credenziali sono in allegato', verified: true },
    meeting: null,
    ...part,
  })
  const close = (
    register: OpenPointRegister,
    verdicts: ClosingVerdict[],
    asked = opened.points,
  ): OpenPointRegister =>
    applyMailClosing(register, asked, { day: TODAY, read: ['risposta'], verdicts })

  it('is closed on words the code found in the mail, and the mail is not read again', () => {
    const closed = close(opened, [verdict(credentials)])
    expect(closed.points[0]).toMatchObject({
      state: 'resolved',
      closedOn: TODAY,
      closedBy: 'mail',
      closing: { path: answer.path, verified: true },
    })
    expect(closed.points[1]?.state).toBe('open')
    expect(closed.readMails).toEqual(['risposta'])
    expect(openPointsMarkdown(closed)).toContain('da una mail di un collega')
    // The closing of the day on the meetings is of the meetings: a mail does not say it was done.
    expect(closed.closedAt).toBeNull()
  })

  it('stays open with a question for the PM on words the code did not find', () => {
    const source = { path: answer.path, quote: 'parole che non ci sono', verified: false }
    const asked = close(opened, [verdict(credentials, { source })])
    expect(asked.points[0]).toMatchObject({
      state: 'open',
      check: { day: TODAY, why: 'unverified', text: 'Mario ha mandato le credenziali.' },
    })
  })

  it('keeps what a mail says of a point it does not close', () => {
    const partial = close(opened, [
      verdict(cases, { outcome: 'open', said: 'Mario: i casi arrivano lunedì.' }),
    ])
    expect(partial.points[1]).toMatchObject({
      state: 'open',
      history: [{ day: TODAY, text: 'Mario: i casi arrivano lunedì.' }],
    })
  })

  it('never touches a point the PM changed in the meantime', () => {
    const edited = updateOpenPoint(opened, credentials, { due: '2026-11-20' }, TODAY)
    const after = close(edited, [verdict(credentials), verdict(cases)])
    expect(after.points[0]).toMatchObject({ state: 'open', due: '2026-11-20', check: null })
    // The point nobody touched is closed all the same.
    expect(after.points[1]?.state).toBe('resolved')
    // One the PM closed stays as they closed it; one opened since was not asked about.
    const byPm = updateOpenPoint(opened, credentials, { state: 'dropped' }, TODAY)
    expect(close(byPm, [verdict(credentials)]).points[0]?.state).toBe('dropped')
    const later = addOpenPoint(opened, { title: 'Nuovo', origin: 'pm' }, TODAY)
    const newId = later.points[2]?.id ?? ''
    expect(close(later, [verdict(newId)]).points[2]?.state).toBe('open')
  })
})
