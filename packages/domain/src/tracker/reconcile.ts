import { csvRows } from '../deliverables/alignment-tickets.ts'

/** Where what Octo knows of a ticket comes from. */
export const TICKET_ORIGINS = ['api', 'export', 'mail'] as const
export type TicketOrigin = (typeof TICKET_ORIGINS)[number]

/** What Octo follows of a ticket, whatever tracker it is in. */
export const TICKET_FIELDS = ['title', 'state', 'assignee', 'priority', 'due'] as const
export type TicketField = (typeof TICKET_FIELDS)[number]

/**
 * What an event says of a field: its value, or that it was emptied. A field the event does not
 * name is simply not there: an export of some columns, or a notification, says nothing of the rest.
 */
export type FieldSaid = { set: string } | { cleared: true }

/** One thing a source said of a ticket, at a moment of the tracker. */
export type TicketEvent = {
  /** What tells the event from any other of its origin: its id there, or a mark of its content. */
  id: string
  origin: TicketOrigin
  /** The ticket, as its tracker names it. */
  key: string
  /** When what it says was true in the tracker; null when the source does not tell. */
  at: string | null
  /** When Octo received it: never used to decide who is right. */
  acquiredAt: string
  fields: Partial<Record<TicketField, FieldSaid>>
}

/** For each field, the origins from the one believed most to the one believed least. */
export type FieldPrecedence = Record<TicketField, readonly TicketOrigin[]>

/** The API is the tracker itself; an export is a copy of a moment; a notification says little. */
export const DEFAULT_PRECEDENCE: FieldPrecedence = {
  title: TICKET_ORIGINS,
  state: TICKET_ORIGINS,
  assignee: TICKET_ORIGINS,
  priority: TICKET_ORIGINS,
  due: TICKET_ORIGINS,
}

/** Why a field has the value it has. */
export type FieldReason =
  /** Every source that names it says the same. */
  | 'agreed'
  /** The sources differ, and this is what the tracker said last. */
  | 'latest'
  /** The sources differ and the dates do not settle it: the origin believed most was taken. */
  | 'precedence'

export type ReconciledField = {
  /** Null: emptied. */
  value: string | null
  origin: TicketOrigin
  /** The event the value comes from. */
  eventId: string
  at: string | null
  reason: FieldReason
}

/** Something the sources say of a ticket that the dates cannot settle: shown to the PM. */
export type Discrepancy = {
  key: string
  field: TicketField
  /** `same_moment`: differing sayings of the same instant; `undated`: one has no date. */
  kind: 'same_moment' | 'undated'
  said: Array<{ origin: TicketOrigin; value: string | null; at: string | null }>
}

export type ReconciledTicket = {
  key: string
  fields: Partial<Record<TicketField, ReconciledField>>
  discrepancies: Discrepancy[]
}

const saidValue = (said: FieldSaid): string | null => ('set' in said ? said.set : null)
const instant = (at: string | null): number => (at === null ? Number.NaN : Date.parse(at))

/**
 * The events of a ticket as the tracker lived them: by the moment each was true, whatever the
 * order they arrived in. Those with no date come last, in the order they were received.
 */
export function historyOf(events: readonly TicketEvent[]): TicketEvent[] {
  const once = new Map(events.map((event) => [`${event.origin}/${event.id}`, event]))
  return [...once.values()].sort((one, other) => {
    const [a, b] = [instant(one.at), instant(other.at)]
    if (Number.isNaN(a) !== Number.isNaN(b)) return Number.isNaN(a) ? 1 : -1
    if (!Number.isNaN(a) && a !== b) return a - b
    return (
      one.acquiredAt.localeCompare(other.acquiredAt) ||
      one.origin.localeCompare(other.origin) ||
      one.id.localeCompare(other.id)
    )
  })
}

/**
 * What a ticket is, from everything its sources said. Field by field: what each origin said
 * last, by the date of the tracker; when they agree, that; when they differ, what was said last;
 * when the dates do not settle it (the same instant, or none), the origin the project believes
 * most for that field, and the PM is shown the difference. The order of arrival never counts,
 * and what an event does not name is never taken as removed.
 */
export function reconcile(
  key: string,
  events: readonly TicketEvent[],
  precedence: FieldPrecedence = DEFAULT_PRECEDENCE,
): ReconciledTicket {
  const ordered = historyOf(events.filter((event) => event.key === key))
  const ticket: ReconciledTicket = { key, fields: {}, discrepancies: [] }
  for (const field of TICKET_FIELDS) {
    // The last thing each origin said of the field.
    const last = new Map<TicketOrigin, { event: TicketEvent; value: string | null }>()
    for (const event of ordered) {
      const said = event.fields[field]
      if (said === undefined) continue
      const before = last.get(event.origin)
      // An undated event never replaces what its own origin said at a known moment.
      if (before && event.at === null && before.event.at !== null) continue
      last.set(event.origin, { event, value: saidValue(said) })
    }
    const candidates = [...last.values()]
    if (candidates.length === 0) continue
    const believed = (origin: TicketOrigin): number => {
      const place = precedence[field].indexOf(origin)
      return place < 0 ? precedence[field].length : place
    }
    const byTrust = [...candidates].sort(
      (one, other) => believed(one.event.origin) - believed(other.event.origin),
    )
    const pick = (chosen: (typeof candidates)[number], reason: FieldReason): void => {
      ticket.fields[field] = {
        value: chosen.value,
        origin: chosen.event.origin,
        eventId: chosen.event.id,
        at: chosen.event.at,
        reason,
      }
    }
    const first = byTrust[0] as (typeof candidates)[number]
    if (candidates.every((candidate) => candidate.value === first.value)) {
      pick(first, 'agreed')
      continue
    }
    const said = byTrust.map((candidate) => ({
      origin: candidate.event.origin,
      value: candidate.value,
      at: candidate.event.at,
    }))
    if (candidates.some((candidate) => candidate.event.at === null)) {
      ticket.discrepancies.push({ key, field, kind: 'undated', said })
      pick(first, 'precedence')
      continue
    }
    const newest = Math.max(...candidates.map((candidate) => instant(candidate.event.at)))
    const latest = byTrust.filter((candidate) => instant(candidate.event.at) === newest)
    const top = latest[0] as (typeof candidates)[number]
    if (latest.every((candidate) => candidate.value === top.value)) pick(top, 'latest')
    else {
      ticket.discrepancies.push({ key, field, kind: 'same_moment', said })
      pick(top, 'precedence')
    }
  }
  return ticket
}

/** Which column of an export is what: the key and the date of the tracker, and the fields. */
export type ExportMapping = {
  key: string
  /** The column that says when the row was last changed in the tracker; null: the export has none. */
  at: string | null
  fields: Partial<Record<TicketField, string>>
}

/** A row of an export that could not become an event, with the reason. */
export type ExportReject = { row: number; reason: 'no_key' | 'bad_date' }

export type ExportPreview = {
  columns: string[]
  events: TicketEvent[]
  rejects: ExportReject[]
}

const SEPARATORS = [';', '\t', ','] as const
const HASH_OFFSET = 0x811c9dc5
const HASH_PRIME = 0x01000193

function mark(text: string): string {
  let hash = HASH_OFFSET
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, HASH_PRIME) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** The columns of an export, as its first line names them. */
export function exportColumns(text: string): { columns: string[]; rows: string[][] } {
  const [head = ''] = text.split('\n', 1)
  const separator =
    SEPARATORS.find((candidate) => head.includes(candidate)) ?? SEPARATORS[SEPARATORS.length - 1]
  const [columns = [], ...rows] = csvRows(text.replace(/^﻿/, ''), separator)
  return {
    columns: columns.map((column) => column.trim()),
    rows: rows.filter((row) => row.some((cell) => cell.trim() !== '')),
  }
}

/**
 * The events an export holds, one for each row, as the mapping reads it; null when the mapping
 * names a column the export does not have. A cell left empty says nothing of its field: an
 * export never empties a field by not filling it. A row with no key, or with a date that is not
 * one, is rejected and told, and the rest is read.
 */
export function eventsOfExport(
  text: string,
  mapping: ExportMapping,
  acquiredAt: string,
): ExportPreview | null {
  const { columns, rows } = exportColumns(text)
  const at = (name: string): number => columns.indexOf(name)
  const named = [mapping.key, ...(mapping.at === null ? [] : [mapping.at])]
  const fields = TICKET_FIELDS.flatMap((field) => {
    const column = mapping.fields[field]
    return column === undefined ? [] : [{ field, column }]
  })
  if ([...named, ...fields.map((one) => one.column)].some((name) => at(name) < 0)) return null
  const events: TicketEvent[] = []
  const rejects: ExportReject[] = []
  for (const [index, row] of rows.entries()) {
    const cell = (name: string): string => (row[at(name)] ?? '').trim()
    const key = cell(mapping.key)
    const when = mapping.at === null ? '' : cell(mapping.at)
    // The first row of data is the second line of the file.
    const line = index + 2
    if (key === '') {
      rejects.push({ row: line, reason: 'no_key' })
      continue
    }
    if (when !== '' && Number.isNaN(Date.parse(when))) {
      rejects.push({ row: line, reason: 'bad_date' })
      continue
    }
    const said: TicketEvent['fields'] = {}
    for (const { field, column } of fields) {
      if (cell(column) !== '') said[field] = { set: cell(column) }
    }
    const moment = when === '' ? null : new Date(when).toISOString()
    events.push({
      id: mark(JSON.stringify([key, moment, said])),
      origin: 'export',
      key,
      at: moment,
      acquiredAt,
      fields: said,
    })
  }
  return { columns, events, rejects }
}

/** A ticket named in the subject of a notification: `[#INC-123]`, `#SR-45`, `AUR-12`. */
const NOTIFIED_KEY = /(?:\[#?|#)([A-Za-z]{1,10}-\d{1,10})\]?|\b([A-Z][A-Z0-9]{1,9}-\d{1,10})\b/
/** The lines of a notification that say a field, by the words trackers use, in Italian and English. */
const NOTIFIED_FIELDS: Record<TicketField, RegExp> = {
  title: /^(?:oggetto|subject|titolo|title)\s*:\s*(.+)$/im,
  state: /^(?:stato|status|state)\s*:\s*(.+)$/im,
  assignee: /^(?:assegnato a|assegnatario|assigned to|agent|agente)\s*:\s*(.+)$/im,
  priority: /^(?:priorità|priority)\s*:\s*(.+)$/im,
  due: /^(?:scadenza|due by|due date)\s*:\s*(.+)$/im,
}

/**
 * What a notification mail of a tracker says of a ticket: a partial event, only the fields its
 * text names. Null when the subject names no ticket: then the mail is of no ticket Octo knows,
 * and nothing is guessed.
 */
export function eventOfNotification(
  mail: { id: string; subject: string; text: string; date: string | null },
  acquiredAt: string,
): TicketEvent | null {
  // A mail says its own date: one that claims a moment still to come is taken as of now, so
  // that it cannot outlast what the tracker says next.
  const claimed = mail.date !== null && !Number.isNaN(Date.parse(mail.date)) ? mail.date : null
  const at = claimed !== null && Date.parse(claimed) > Date.parse(acquiredAt) ? acquiredAt : claimed
  const found = NOTIFIED_KEY.exec(mail.subject)
  const key = (found?.[1] ?? found?.[2] ?? '').toUpperCase()
  if (key === '') return null
  const fields: TicketEvent['fields'] = {}
  for (const field of TICKET_FIELDS) {
    const said = NOTIFIED_FIELDS[field].exec(mail.text)?.[1]?.trim()
    if (said) fields[field] = { set: said }
  }
  return { id: mail.id, origin: 'mail', key, at, acquiredAt, fields }
}

/**
 * True when a mail comes from one of the addresses a project takes notifications from: an
 * address, or a whole `@domain`. With none named, no mail is a notification: anybody can write
 * a mail that looks like one.
 */
export function fromNotifier(sender: string, notifiers: readonly string[]): boolean {
  const address = (/[^\s<>,;"]+@[^\s<>,;"]+/.exec(sender)?.[0] ?? '').toLowerCase()
  if (address === '') return false
  return notifiers
    .map((notifier) => notifier.trim().toLowerCase())
    .some((notifier) =>
      notifier.startsWith('@') ? address.endsWith(notifier) : address === notifier,
    )
}

/** What the tracker itself says of a ticket, as the feed wrote it: every field, set or emptied. */
export function eventOfRecord(
  record: {
    key: string
    title: string
    status: string | null
    assignee: string | null
    priority: string | null
    dueDate: string | null
    updatedAt: string | null
  },
  acquiredAt: string,
): TicketEvent {
  const said = (value: string | null): FieldSaid =>
    value === null || value === '' ? { cleared: true } : { set: value }
  return {
    id: `${record.key}@${record.updatedAt ?? ''}`,
    origin: 'api',
    key: record.key,
    at: record.updatedAt,
    acquiredAt,
    fields: {
      title: said(record.title),
      state: said(record.status),
      assignee: said(record.assignee),
      priority: said(record.priority),
      due: said(record.dueDate),
    },
  }
}
