import type { StoredMail } from '../mail/document.ts'
import {
  conversationOfMail,
  type DayMeeting,
  type MailThreads,
  WAITING_AFTER_WORKDAYS,
  WAITING_STOPS_AFTER_DAYS,
  type WaitingMail,
} from '../mail/thread.ts'
import { romeDateString } from '../rome-time.ts'
import { workdaysBetween } from '../workdays.ts'
import {
  daysBetweenDays,
  type MailAside,
  type MailFollowWhy,
  type MailJudgement,
  type MailReplyWhy,
  type MailTurn,
  type SentJudgement,
  type TodayItem,
} from './model.ts'

const DAY_MS = 24 * 60 * 60 * 1000
/** A meeting has an hour: it comes before what is due at any time of the day. */
const MEETING_WEIGHT = 1_000_000
const wholeDays = (from: string, now: Date): number =>
  Math.max(0, Math.floor((now.getTime() - Date.parse(from)) / DAY_MS))

export const mailKey = (id: string): string => `mail:${id}`

/** The key of the signal of a conversation: a word of the PM on it holds for its next mail too. */
export const conversationKey = (conversation: string): string => `mail:c:${conversation}`

type Placing = { reply: MailReplyWhy } | { follow: MailFollowWhy; who: string | null }

/**
 * Whose turn a mail is. The PM's own word comes first; then what is certain from the headers;
 * then what Claude read in the mail. A mail written to many is asked an answer of only when
 * Claude read that it asks the PM: in doubt it is followed, and what is followed is off the page.
 */
function placingOf(
  waiting: WaitingMail,
  judgement: MailJudgement | null,
  turn: MailTurn | undefined,
): Placing {
  if (turn === 'mine') return { reply: 'chosen' }
  if (turn === 'not_mine') return { follow: 'chosen', who: null }
  if (waiting.addressing === 'only_me') return { reply: 'only_me' }
  const addressee = judgement?.addressee
  if (addressee === undefined) return { follow: 'unjudged', who: null }
  if (addressee === 'me') return { reply: 'judged' }
  return { follow: addressee, who: judgement?.addresseeName?.trim() || null }
}

/**
 * What keeps a mail off the page, when something does. The PM saying it is theirs comes before
 * anything. Then a colleague who answered with what was asked, and Claude reading that the mail
 * asks nothing: each only on words the code found, in the answer or in the mail. On words it did
 * not find nothing is taken off. A mail only followed is off the page whatever was read of it.
 */
function asideOf(
  placing: Placing,
  judgement: MailJudgement | null,
  turn: MailTurn | undefined,
): MailAside | null {
  if (turn === 'mine') return null
  if (judgement?.resolution?.verified) return 'colleague'
  if (judgement?.asksAction === false && judgement.quoteVerified) return 'claude'
  return 'follow' in placing ? 'follow' : null
}

/**
 * Whether a mail of the PM is said to wait today: from the day it asked an answer by, or after
 * a few working days when it names none, and for two weeks from then.
 */
function waitsOn(today: string, sentOn: string, replyBy: string | null): boolean {
  const started =
    replyBy === null ? workdaysBetween(sentOn, today) >= WAITING_AFTER_WORKDAYS : today >= replyBy
  return started && daysBetweenDays(replyBy ?? sentOn, today) <= WAITING_STOPS_AFTER_DAYS
}

/**
 * The mail that waits for the PM, the mail the PM is only written to with others, and the mail
 * the PM waits on. That a mail waits and whom its headers name is computed; how much it matters,
 * whom its words ask and whether a colleague answered it is the judgement given, when there is
 * one. A mail that is the PM's and whose judgement names a day near enough is due today.
 */
export function mailItems(
  threads: MailThreads,
  judgements: Readonly<Record<string, MailJudgement>>,
  now: Date,
  /** The day after today, `YYYY-MM-DD`: an answer asked by then is due today. */
  tomorrow: string,
  /** The PM's word on whose turn a conversation is. */
  turns: Readonly<Record<string, MailTurn>> = {},
  /** What Claude read in the mail of the PM that waits for an answer, by the id of the mail. */
  sent: Readonly<Record<string, SentJudgement>> = {},
): TodayItem[] {
  const reply = threads.awaitingMe.map((mail): TodayItem => {
    const judgement = judgements[mail.id] ?? null
    const waiting = threads.waiting[mail.id] ?? {
      addressing: 'among_many' as const,
      conversation: conversationOfMail(mail),
      mails: 1,
      recipients: 1,
      fromTeam: false,
      lastAt: mail.date,
      thread: [],
    }
    const turn = turns[waiting.conversation]
    const placing = placingOf(waiting, judgement, turn)
    const by = asideOf(placing, judgement, turn)
    const aside = by === null ? {} : { setAsideBy: by }
    const days = wholeDays(mail.date, now)
    const shared = {
      id: mail.id,
      path: mail.path,
      from: mail.from,
      subject: mail.subject,
      days,
      judgement,
      conversation: waiting.conversation,
      mails: waiting.mails,
      lastAt: waiting.lastAt,
    }
    // A mail to the PM alone is its own signal: what was said of the conversation before it
    // came does not put it away.
    const direct = waiting.addressing === 'only_me'
    const keys = direct
      ? { key: mailKey(mail.id) }
      : { key: conversationKey(waiting.conversation), formerKeys: [mailKey(mail.id)] }
    if ('follow' in placing) {
      return {
        ...keys,
        band: 'watch',
        facts: {
          kind: 'mail_follow',
          ...shared,
          why: placing.follow,
          who: placing.who,
          recipients: waiting.recipients,
        },
        weight: days,
        target: 'mail',
        asOf: mail.date,
        ...aside,
      }
    }
    const due = judgement?.deadline != null && judgement.deadline <= tomorrow
    return {
      ...keys,
      band: due ? 'due' : 'waiting',
      facts: { kind: 'mail_reply', ...shared, why: placing.reply },
      weight: days,
      target: 'mail',
      asOf: mail.date,
      ...(due ? { dueBecause: 'deadline' as const } : {}),
      ...aside,
    }
  })
  const today = romeDateString(now)
  const waiting = threads.awaitingThem.flatMap((mail): TodayItem[] => {
    const judged = sent[mail.id]
    // A day counts only when the code found in the mail the words that name it.
    const replyBy = judged?.quoteVerified ? judged.replyBy : null
    if (!waitsOn(today, romeDateString(new Date(mail.date)), replyBy)) return []
    const days = wholeDays(mail.date, now)
    return [
      {
        key: `waiting:${mail.id}`,
        band: 'watch',
        facts: {
          kind: 'mail_waiting',
          id: mail.id,
          path: mail.path,
          to: mail.to,
          subject: mail.subject,
          days,
          replyBy,
        },
        weight: days,
        target: 'mail',
        asOf: mail.date,
      },
    ]
  })
  return [...reply, ...waiting]
}

export const meetingKey = (meeting: Pick<DayMeeting, 'uid' | 'start'>): string =>
  `meeting:${meeting.uid}:${meeting.start}`

/** The meetings of the day, from the invitations in the mail. */
export function meetingItems(meetings: readonly DayMeeting[]): TodayItem[] {
  return meetings.map(
    (meeting): TodayItem => ({
      key: meetingKey(meeting),
      band: 'due',
      facts: {
        kind: 'meeting',
        subject: meeting.subject,
        start: meeting.start,
        location: meeting.location,
        path: meeting.path,
      },
      // Above whatever else is due, the earlier in the day the higher.
      weight: MEETING_WEIGHT - (Date.parse(meeting.start) % DAY_MS) / DAY_MS,
      target: 'mail',
      asOf: meeting.sentAt,
    }),
  )
}
