import { personKey } from '../hours/model.ts'
import { romeDateString } from '../rome-time.ts'
import type { StoredMail } from './document.ts'
import { type MeetingTime, occurrenceOn } from './recurrence.ts'

const DAY_MS = 24 * 60 * 60 * 1000

/** A mail older than this no longer waits for an answer: it was answered some other way. */
export const REPLY_WINDOW_DAYS = 14
/** Working days after which a mail of the PM that names no day is said to wait for an answer. */
export const WAITING_AFTER_WORKDAYS = 3
/** Days after which a mail of the PM is no longer said to wait: it was answered some other way. */
export const WAITING_STOPS_AFTER_DAYS = 14
/** The other mails of a conversation told with the one that waits, the latest ones. */
export const MAX_THREAD_MAILS = 12

/** Senders nobody answers: alerts, mailing systems, addresses that say so themselves. */
const NOT_A_PERSON =
  /(^|[<\s"])(no-?reply|do-?not-?reply|noreply|mailer-daemon|postmaster|avvisi|alerts?|notifications?|notifiche)@/i

/** Systems that write under their own name from an address that does not say so. */
/** Also when it signs with the person who caused the notice: `Mario Rossi (Jira)`. */
const NOTIFIER_NAME =
  /^\s*"?(azure devops|jira|confluence|sharepoint|microsoft teams)\b|\((jira|azure devops|confluence)\)\s*"?\s*(<|$)/i

const ADDRESSES = /[^\s<>,;"']+@[^\s<>,;"']+/g
const REPLY_PREFIX = /^\s*((re|r|rif|fw|fwd|i|inoltro)\s*:\s*)+/i

/** The addresses a header line names, in lower case. */
export const addressesIn = (line: string): string[] =>
  (line.match(ADDRESSES) ?? []).map((address) => address.toLowerCase())

/** A subject without the marks of an answer or of a forward: what a conversation is about. */
export const threadSubject = (subject: string): string =>
  subject.replace(REPLY_PREFIX, '').trim().toLowerCase().replace(/\s+/g, ' ')

const isFrom = (mail: StoredMail, addresses: ReadonlySet<string>): boolean =>
  addressesIn(mail.from).some((address) => addresses.has(address))

/** Whether a later mail answers an earlier one: it cites it, or goes on with the same subject. */
function answers(later: StoredMail, earlier: StoredMail): boolean {
  if (Date.parse(later.date) <= Date.parse(earlier.date)) return false
  if (later.inReplyTo === earlier.id || later.references.includes(earlier.id)) return true
  // A mail program that drops the reference still keeps the subject.
  return (
    later.inReplyTo === null &&
    later.references.length === 0 &&
    threadSubject(later.subject) !== '' &&
    threadSubject(later.subject) === threadSubject(earlier.subject)
  )
}

/**
 * Whom a mail that waits is for, as far as its headers say: the PM alone, or many people of whom
 * the PM is one.
 */
export type MailAddressing = 'only_me' | 'among_many'

/** Another mail of the conversation of a mail that waits. */
export type ThreadMail = {
  id: string
  path: string
  from: string
  date: string
  /** Whether one of the supplier's own people wrote it, from a domain of the PM, the PM aside. */
  team: boolean
}

/** What the code knows of a mail that waits, beside the mail itself. */
export type WaitingMail = {
  addressing: MailAddressing
  /** What the conversation is about: the same for every mail of the same exchange. */
  conversation: string
  /** How many mails of the conversation wait: only the last is shown. */
  mails: number
  /** How many people the mail is written to. */
  recipients: number
  /** Whether one of the supplier's own people wrote it. */
  fromTeam: boolean
  /** When the latest mail of the conversation was written, whoever wrote it. */
  lastAt: string
  /** The other mails of the conversation, the oldest first: read, never judged here. */
  thread: ThreadMail[]
}

const domainOf = (address: string): string => address.slice(address.lastIndexOf('@') + 1)

/**
 * Whether one of the supplier's own people wrote a mail, the PM aside. The name alone is not
 * enough, since anybody can write under a name: the mail has to come from a domain of the PM's
 * own addresses.
 */
function writtenByTeam(
  mail: StoredMail,
  own: ReadonlySet<string>,
  ownPeople: ReadonlySet<string>,
): boolean {
  if (isFrom(mail, own) || !ownPeople.has(personKey(senderName(mail.from)))) return false
  const domains = new Set([...own].map(domainOf))
  return addressesIn(mail.from).some((address) => domains.has(domainOf(address)))
}

/** The mail the supplier's own people wrote, the PM's aside: what a colleague said, to anybody. */
export function mailOfTeam(
  mails: readonly StoredMail[],
  ownAddresses: readonly string[],
  ownPeople: ReadonlySet<string>,
): StoredMail[] {
  const own = new Set(ownAddresses.map((address) => address.toLowerCase()))
  return mails.filter((mail) => mail.invite === null && writtenByTeam(mail, own, ownPeople))
}

const firstAddress = (from: string): string => addressesIn(from)[0] ?? from.trim().toLowerCase()

/**
 * The mail of a colleague that Claude says gave what a conversation asked, when it can be one:
 * a mail of the conversation, written by one of the supplier's own people, after a mail of
 * somebody else. Whether it does answer is read in its words, not here.
 */
export function teamReply(
  mail: StoredMail,
  waiting: WaitingMail,
  replyId: string,
): ThreadMail | null {
  const self: ThreadMail = {
    id: mail.id,
    path: mail.path,
    from: mail.from,
    date: mail.date,
    team: waiting.fromTeam,
  }
  const conversation = [...waiting.thread, self]
  const reply = conversation.find((candidate) => candidate.id === replyId)
  if (!reply?.team) return null
  const answersSomebody = conversation.some(
    (earlier) =>
      Date.parse(earlier.date) < Date.parse(reply.date) &&
      firstAddress(earlier.from) !== firstAddress(reply.from),
  )
  return answersSomebody ? reply : null
}

/** The name a header line gives before the address: `Rossi Mario <m.rossi@…>` is `Rossi Mario`. */
export const senderName = (from: string): string =>
  from
    .replace(/<[^>]*>/g, '')
    .replace(/"/g, '')
    .trim()

/** What a conversation is told by: its subject, or the mail itself when it has none. */
export const conversationOfMail = (mail: StoredMail): string =>
  threadSubject(mail.subject) || mail.id

export type MailThreads = {
  /**
   * Mail written to the PM by a person, that the PM has not answered: the last of each
   * conversation, newest first.
   */
  awaitingMe: StoredMail[]
  /** What the code knows of each mail of `awaitingMe`, by the id of the mail. */
  waiting: Record<string, WaitingMail>
  /** Mail of the PM that asks something and that nobody has answered, however old. */
  awaitingThem: StoredMail[]
}

/**
 * Who waits for whom, from the mail of the project: every answer is found by what the mail
 * itself says it answers. Nothing is judged here: only dates, addresses and references.
 */
export function mailThreads(
  mails: readonly StoredMail[],
  ownAddresses: readonly string[],
  now: Date,
  /** The supplier's own people, each as `personKey` gives it: who answers in the PM's place. */
  ownPeople: ReadonlySet<string> = new Set(),
): MailThreads {
  const own = new Set(ownAddresses.map((address) => address.toLowerCase()))
  if (own.size === 0) return { awaitingMe: [], waiting: {}, awaitingThem: [] }
  const age = (mail: StoredMail): number => (now.getTime() - Date.parse(mail.date)) / DAY_MS
  const mine = mails.filter((mail) => isFrom(mail, own))
  const others = mails.filter((mail) => !isFrom(mail, own))
  const after = (later: StoredMail, earlier: StoredMail): boolean =>
    Date.parse(later.date) > Date.parse(earlier.date) &&
    conversationOfMail(later) === conversationOfMail(earlier)
  const unanswered = others.filter(
    (mail) =>
      mail.invite === null &&
      age(mail) <= REPLY_WINDOW_DAYS &&
      !NOT_A_PERSON.test(mail.from) &&
      !NOTIFIER_NAME.test(mail.from) &&
      addressesIn(mail.to).some((address) => own.has(address)) &&
      !mine.some((reply) => answers(reply, mail)) &&
      // The PM wrote later in the same conversation: it was taken up there.
      !mine.some((reply) => after(reply, mail)),
  )
  // A conversation is one thing to answer: its last mail stands for the ones before it.
  const lastOf = new Map<string, StoredMail>()
  const mailsOf = new Map<string, number>()
  for (const mail of unanswered) {
    const conversation = conversationOfMail(mail)
    const known = lastOf.get(conversation)
    if (!known || Date.parse(mail.date) > Date.parse(known.date)) lastOf.set(conversation, mail)
    mailsOf.set(conversation, (mailsOf.get(conversation) ?? 0) + 1)
  }
  const awaitingMe = [...lastOf.values()]
  const waiting: Record<string, WaitingMail> = {}
  const ofTeam = (mail: StoredMail): boolean => writtenByTeam(mail, own, ownPeople)
  const oldestFirst = (a: StoredMail, b: StoredMail) => Date.parse(a.date) - Date.parse(b.date)
  for (const mail of awaitingMe) {
    const recipients = addressesIn(mail.to)
    const conversation = conversationOfMail(mail)
    const thread = mails
      .filter(
        (other) =>
          other.id !== mail.id &&
          other.invite === null &&
          conversationOfMail(other) === conversation,
      )
      .sort(oldestFirst)
      .slice(-MAX_THREAD_MAILS)
    const last = [mail, ...thread].sort(oldestFirst).at(-1) ?? mail
    waiting[mail.id] = {
      addressing: recipients.every((address) => own.has(address)) ? 'only_me' : 'among_many',
      conversation,
      mails: mailsOf.get(conversation) ?? 1,
      recipients: recipients.length,
      fromTeam: ofTeam(mail),
      lastAt: last.date,
      thread: thread.map((other) => ({
        id: other.id,
        path: other.path,
        from: other.from,
        date: other.date,
        team: ofTeam(other),
      })),
    }
  }
  // When each of them is told is a matter of days and of what it asks: not decided here.
  const awaitingThem = mine.filter(
    (mail) =>
      mail.invite === null &&
      mail.asks &&
      addressesIn(mail.to).length > 0 &&
      !others.some((reply) => answers(reply, mail)) &&
      // A later mail of the PM in the same conversation: the question was taken up again there.
      !mine.some((again) => answers(again, mail)),
  )
  const newestFirst = (a: StoredMail, b: StoredMail) => Date.parse(b.date) - Date.parse(a.date)
  return {
    awaitingMe: awaitingMe.sort(newestFirst),
    waiting,
    awaitingThem: awaitingThem.sort(newestFirst),
  }
}

/** A meeting held on a day, as the invitations of the project tell it. */
export type DayMeeting = {
  uid: string
  subject: string
  start: string
  end: string | null
  location: string
  attendees: string[]
  /** Whether it is one time of a series. */
  repeats: boolean
  /** The file of the invitation that tells it. */
  path: string
  /** When that invitation was sent. */
  sentAt: string
}

const dayMeeting = (mail: StoredMail, time: MeetingTime, repeats: boolean): DayMeeting => ({
  uid: mail.meeting?.uid ?? '',
  subject: mail.meeting?.summary || mail.subject,
  start: time.start,
  end: time.end,
  location: mail.meeting?.location ?? '',
  attendees: mail.meeting?.attendees ?? [],
  repeats,
  path: mail.path,
  sentAt: mail.date,
})

/**
 * The meetings the invitations of the project call on a day of Italy, each once, the earliest
 * first. A later invitation with the same id replaces the one before; a series is held on every
 * day its rule falls on; an invitation for one time of a series moves or calls off that time
 * only.
 */
export function meetingsOn(mails: readonly StoredMail[], day: string): DayMeeting[] {
  const series = new Map<string, StoredMail>()
  /** By the id of the series and the day of the time changed. */
  const changed = new Map<string, StoredMail>()
  const oldestFirst = [...mails].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  for (const mail of oldestFirst) {
    if (!mail.meeting || mail.invite === 'REPLY') continue
    const { uid, occurrence } = mail.meeting
    if (occurrence) changed.set(`${uid}\n${romeDateString(new Date(occurrence))}`, mail)
    else series.set(uid, mail)
  }
  const held: DayMeeting[] = []
  for (const mail of series.values()) {
    if (mail.invite === 'CANCEL' || !mail.meeting) continue
    if (changed.has(`${mail.meeting.uid}\n${day}`)) continue
    const time = occurrenceOn(mail.meeting, day)
    if (time) held.push(dayMeeting(mail, time, Boolean(mail.meeting.recurrence)))
  }
  for (const mail of changed.values()) {
    if (mail.invite === 'CANCEL' || !mail.meeting) continue
    if (romeDateString(new Date(mail.meeting.start)) !== day) continue
    held.push(dayMeeting(mail, { start: mail.meeting.start, end: mail.meeting.end }, true))
  }
  return held.sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
}
