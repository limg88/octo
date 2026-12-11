import {
  DEFAULT_PRECEDENCE,
  DomainError,
  documentHeader,
  type ExportMapping,
  type ExportReject,
  eventOfNotification,
  eventOfRecord,
  eventsOfExport,
  exportColumns,
  type FieldPrecedence,
  fromNotifier,
  historyOf,
  isUncitablePath,
  type ReconciledTicket,
  reconcile,
  shortHash,
  TICKET_FIELDS,
  TICKET_ORIGINS,
  type TicketEvent,
} from '@octo/domain'
import type { Clock, ProjectFiles, TicketEvents } from './ports.ts'

export type TicketLedgerDeps = {
  events: TicketEvents
  files: Pick<ProjectFiles, 'under' | 'readText'>
  /** Where the folder of a shared project is on the server. */
  projectFolder: (projectId: string) => string
  clock: Clock
}

/** What an export would bring, shown before anything is kept. */
export type ExportPreviewView = {
  columns: string[]
  /** How many rows read as events; null until the mapping says which column is what. */
  events: number | null
  tickets: string[]
  rejects: ExportReject[]
}

/**
 * The tickets of a shared project, from everything its sources say of them: what the tracker
 * itself says (the files the server reads), the exports a person uploads, the notification mails
 * of the tracker. Each is kept as an event; a ticket is what its events reconcile to, with the
 * reason of every field and what the dates could not settle.
 */
export type TicketLedger = {
  /** Reads an export without keeping anything; with no mapping, only its columns. */
  previewExport(text: string, mapping: ExportMapping | null): ExportPreviewView
  /** Keeps the events of an export; `ticket_export_invalid` for a mapping it does not fit. */
  takeExport(
    projectId: string,
    text: string,
    mapping: ExportMapping,
  ): Promise<{ added: number; rejects: ExportReject[] }>
  /** Keeps what a mail of the project says of a ticket; false when it names none. */
  takeNotification(
    projectId: string,
    path: string,
  ): Promise<{ added: number; ticket: string | null }>
  /** Keeps what the tracker says in the files of the project the feeds wrote. */
  takeRecords(projectId: string): Promise<{ added: number }>
  tickets(projectId: string): Promise<ReconciledTicket[]>
  /** One ticket with its events as the tracker lived them. `feed_not_found` for none. */
  history(
    projectId: string,
    key: string,
  ): Promise<{ ticket: ReconciledTicket; events: TicketEvent[] }>
  precedence(projectId: string): Promise<FieldPrecedence>
  notifiers(projectId: string): Promise<string[]>
  /** The addresses, or `@domain`s, the project takes notifications from. */
  setNotifiers(projectId: string, notifiers: readonly string[]): Promise<string[]>
  /** `ticket_export_invalid` for an order that does not name every origin once. */
  setPrecedence(projectId: string, precedence: FieldPrecedence): Promise<FieldPrecedence>
}

const ROOT = ''
/** An address, or a whole domain written `@domain`. */
const NOTIFIER = /^[^\s@]*@[^\s@]+\.[^\s@]+$/
const RECORD_FILE = /\.md$/i
const RECORD_LINE = /^record: (\{.*\})$/m
const TRACKER_FILE = /^system: "(jira|ado)"$/m
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null

/** The record of a file a tracker feed wrote, as the reconciliation reads it; null for any other file. */
function recordOf(content: string) {
  if (!TRACKER_FILE.test(content)) return null
  const header = documentHeader(content)
  let record: Record<string, unknown>
  try {
    record = JSON.parse(RECORD_LINE.exec(content)?.[1] ?? 'null')
  } catch {
    return null
  }
  const key = text(record?.key) ?? text(header?.fields.get('externalId'))
  if (record === null || key === null) return null
  return {
    key,
    title: header?.fields.get('title') ?? '',
    status: text(record.status) ?? text(record.state),
    assignee: text(record.assignee),
    priority: text(record.priority),
    dueDate: text(record.dueDate),
    updatedAt: text(record.updatedAt) ?? text(header?.fields.get('originAt')),
  }
}

export function createTicketLedger(deps: TicketLedgerDeps): TicketLedger {
  const now = (): string => deps.clock.now().toISOString()
  const precedenceOf = async (projectId: string): Promise<FieldPrecedence> =>
    (await deps.events.precedence(projectId)) ?? DEFAULT_PRECEDENCE

  async function reconciled(projectId: string): Promise<Map<string, ReconciledTicket>> {
    const events = await deps.events.of(projectId)
    const precedence = await precedenceOf(projectId)
    const keys = [...new Set(events.map((event) => event.key))].sort()
    return new Map(keys.map((key) => [key, reconcile(key, events, precedence)]))
  }

  return {
    previewExport(content, mapping) {
      const { columns } = exportColumns(content)
      if (mapping === null) return { columns, events: null, tickets: [], rejects: [] }
      const read = eventsOfExport(content, mapping, now())
      if (read === null) throw new DomainError('ticket_export_invalid')
      return {
        columns,
        events: read.events.length,
        tickets: [...new Set(read.events.map((event) => event.key))].sort(),
        rejects: read.rejects,
      }
    },

    async takeExport(projectId, content, mapping) {
      const read = eventsOfExport(content, mapping, now())
      if (read === null) throw new DomainError('ticket_export_invalid')
      return { added: await deps.events.add(projectId, read.events), rejects: read.rejects }
    },

    async takeNotification(projectId, path) {
      // What is never a source of the project is not read here either.
      if (isUncitablePath(path)) throw new DomainError('feed_not_found')
      const content = await deps.files.readText(deps.projectFolder(projectId), path)
      const header = content === null ? null : documentHeader(content)
      if (content === null || header === null) throw new DomainError('feed_not_found')
      // Anybody can write a mail that looks like a notification: only the senders the project
      // named are believed.
      const notifiers = await deps.events.notifiers(projectId)
      if (!fromNotifier(header.fields.get('da') ?? '', notifiers)) {
        throw new DomainError('notification_sender_unknown')
      }
      const event = eventOfNotification(
        {
          // Named by what the server holds, not by what the mail says of itself.
          id: `${path}#${shortHash(content)}`,
          subject: header.fields.get('oggetto') ?? '',
          text: header.lines.slice(header.end + 1).join('\n'),
          date: header.fields.get('data') ?? null,
        },
        now(),
      )
      if (event === null) return { added: 0, ticket: null }
      return { added: await deps.events.add(projectId, [event]), ticket: event.key }
    },

    async takeRecords(projectId) {
      const folder = deps.projectFolder(projectId)
      const events: TicketEvent[] = []
      for (const path of await deps.files.under(folder, ROOT)) {
        if (!RECORD_FILE.test(path) || isUncitablePath(path)) continue
        const record = recordOf((await deps.files.readText(folder, path)) ?? '')
        if (record !== null) events.push(eventOfRecord(record, now()))
      }
      return { added: await deps.events.add(projectId, events) }
    },

    async tickets(projectId) {
      return [...(await reconciled(projectId)).values()]
    },

    async history(projectId, key) {
      const events = (await deps.events.of(projectId)).filter((event) => event.key === key)
      if (events.length === 0) throw new DomainError('feed_not_found')
      return {
        ticket: reconcile(key, events, await precedenceOf(projectId)),
        events: historyOf(events),
      }
    },

    precedence: precedenceOf,

    notifiers: (projectId) => deps.events.notifiers(projectId),

    async setNotifiers(projectId, notifiers) {
      const named = [...new Set(notifiers.map((notifier) => notifier.trim().toLowerCase()))]
      if (!named.every((notifier) => NOTIFIER.test(notifier))) {
        throw new DomainError('ticket_export_invalid')
      }
      await deps.events.setNotifiers(projectId, named)
      return named
    },

    async setPrecedence(projectId, precedence) {
      const whole = TICKET_FIELDS.every((field) => {
        const order = precedence[field] ?? []
        return (
          order.length === TICKET_ORIGINS.length &&
          TICKET_ORIGINS.every((origin) => order.includes(origin))
        )
      })
      if (!whole) throw new DomainError('ticket_export_invalid')
      await deps.events.setPrecedence(projectId, precedence)
      return precedence
    },
  }
}
