import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRECEDENCE,
  eventOfNotification,
  eventOfRecord,
  eventsOfExport,
  exportColumns,
  fromNotifier,
  historyOf,
  reconcile,
  type TicketEvent,
} from '../src/index.ts'

const NOW = '2026-11-21T12:00:00.000Z'
const event = (
  origin: TicketEvent['origin'],
  id: string,
  at: string | null,
  fields: TicketEvent['fields'],
  acquiredAt = NOW,
): TicketEvent => ({ id, origin, key: 'INC-7', at, acquiredAt, fields })
const api = event('api', 'a-1', '2026-11-18T09:00:00.000Z', {
  title: { set: 'Stampante del magazzino ferma' },
  state: { set: 'Open' },
  assignee: { cleared: true },
})
const exported = event('export', 'e-1', '2026-11-19T08:00:00.000Z', {
  state: { set: 'In Progress' },
  assignee: { set: 'Luca Neri' },
})
const mailed = event('mail', 'm-1', '2026-11-20T16:30:00.000Z', { state: { set: 'Resolved' } })

describe('a ticket from what the API, an export and a notification say of it', () => {
  it('is one ticket, each field with what the tracker said last and where it comes from', () => {
    const ticket = reconcile('INC-7', [api, exported, mailed])

    expect(ticket.fields.state).toEqual({
      value: 'Resolved',
      origin: 'mail',
      eventId: 'm-1',
      at: '2026-11-20T16:30:00.000Z',
      reason: 'latest',
    })
    expect(ticket.fields.assignee).toMatchObject({
      value: 'Luca Neri',
      origin: 'export',
      reason: 'latest',
    })
    // Only the API named the title: nothing to settle.
    expect(ticket.fields.title).toMatchObject({ origin: 'api', reason: 'agreed' })
    expect(ticket.fields.priority).toBeUndefined()
    expect(ticket.discrepancies).toEqual([])
  })

  it('is the same whatever order its events arrived in', () => {
    const late = (one: TicketEvent, acquiredAt: string) => ({ ...one, acquiredAt })
    const inOrder = reconcile('INC-7', [api, exported, mailed])
    const backwards = reconcile('INC-7', [
      late(mailed, '2026-11-21T08:00:00.000Z'),
      late(exported, '2026-11-21T09:00:00.000Z'),
      late(api, '2026-11-21T10:00:00.000Z'),
    ])

    expect(backwards).toEqual(inOrder)
    expect(historyOf([mailed, api, exported, api]).map((one) => one.id)).toEqual([
      'a-1',
      'e-1',
      'm-1',
    ])
  })

  it('never takes as removed what an event does not name', () => {
    // The notification names the state only: the assignee the export gave stays.
    const ticket = reconcile('INC-7', [exported, mailed])
    expect(ticket.fields.assignee?.value).toBe('Luca Neri')
    // An emptied field is said, and is not the same as one not named.
    const emptied = event('api', 'a-2', '2026-11-21T09:00:00.000Z', { assignee: { cleared: true } })
    expect(reconcile('INC-7', [exported, emptied]).fields.assignee).toMatchObject({
      value: null,
      origin: 'api',
      reason: 'latest',
    })
  })

  it('believes the origin the project believes most when the dates do not settle it, and says so', () => {
    const same = '2026-11-20T10:00:00.000Z'
    const fromApi = event('api', 'a-3', same, { state: { set: 'Open' } })
    const fromExport = event('export', 'e-3', same, { state: { set: 'Closed' } })

    const ticket = reconcile('INC-7', [fromExport, fromApi])

    expect(ticket.fields.state).toMatchObject({
      value: 'Open',
      origin: 'api',
      reason: 'precedence',
    })
    expect(ticket.discrepancies).toEqual([
      {
        key: 'INC-7',
        field: 'state',
        kind: 'same_moment',
        said: [
          { origin: 'api', value: 'Open', at: same },
          { origin: 'export', value: 'Closed', at: same },
        ],
      },
    ])
    // A project that believes its exports more for the state gets the other answer.
    const forExports = { ...DEFAULT_PRECEDENCE, state: ['export', 'api', 'mail'] as const }
    expect(reconcile('INC-7', [fromExport, fromApi], forExports).fields.state?.value).toBe('Closed')
  })

  it('shows the PM a saying with no date beside one that has it, never picking by arrival', () => {
    const undated = event(
      'export',
      'e-4',
      null,
      { state: { set: 'Closed' } },
      '2026-11-25T00:00:00.000Z',
    )

    const ticket = reconcile('INC-7', [api, undated])

    expect(ticket.fields.state).toMatchObject({
      value: 'Open',
      origin: 'api',
      reason: 'precedence',
    })
    expect(ticket.discrepancies[0]).toMatchObject({ field: 'state', kind: 'undated' })
    // Sources that agree are no discrepancy, dated or not.
    const agreeing = event('export', 'e-5', null, { state: { set: 'Open' } })
    expect(reconcile('INC-7', [api, agreeing]).discrepancies).toEqual([])
  })

  it('keeps what an origin said at a known moment over what it says with no date', () => {
    const dated = event('export', 'e-6', '2026-11-19T08:00:00.000Z', {
      state: { set: 'In Progress' },
    })
    const undated = event('export', 'e-7', null, { state: { set: 'Closed' } })

    expect(reconcile('INC-7', [dated, undated]).fields.state).toMatchObject({
      value: 'In Progress',
      eventId: 'e-6',
    })
    expect(reconcile('ALTRO-1', [dated, undated]).fields).toEqual({})
  })
})

describe('an export of a tracker, read by the columns the PM names', () => {
  const EXPORT = [
    '﻿Ticket;Aggiornato il;Stato;Assegnato a;Note',
    'INC-7;2026-11-19 08:00;In Progress;Luca Neri;x',
    'INC-8;2026-11-19 09:00;;;"una nota; con il separatore"',
    ';2026-11-19 10:00;Open;;',
    'INC-9;ieri;Open;;',
    ';;;;',
  ].join('\n')
  const mapping = {
    key: 'Ticket',
    at: 'Aggiornato il',
    fields: { state: 'Stato', assignee: 'Assegnato a' },
  }

  it('names its columns, whatever separates them', () => {
    expect(exportColumns(EXPORT).columns).toEqual([
      'Ticket',
      'Aggiornato il',
      'Stato',
      'Assegnato a',
      'Note',
    ])
    expect(exportColumns('Key,Status\nA-1,Open\n').columns).toEqual(['Key', 'Status'])
    expect(exportColumns('Key\tStatus\nA-1\tOpen\n').rows).toEqual([['A-1', 'Open']])
  })

  it('gives an event for each row it can read, and says which rows it cannot and why', () => {
    const preview = eventsOfExport(EXPORT, mapping, NOW)

    expect(preview?.events).toHaveLength(2)
    expect(preview?.events[0]).toMatchObject({
      origin: 'export',
      key: 'INC-7',
      at: new Date('2026-11-19 08:00').toISOString(),
      fields: { state: { set: 'In Progress' }, assignee: { set: 'Luca Neri' } },
    })
    // An empty cell says nothing: the field is not emptied.
    expect(preview?.events[1]?.fields).toEqual({})
    expect(preview?.rejects).toEqual([
      { row: 4, reason: 'no_key' },
      { row: 5, reason: 'bad_date' },
    ])
  })

  it('reads the same row twice as the same event, and a row with no date column as undated', () => {
    const [first] = eventsOfExport(EXPORT, mapping, NOW)?.events ?? []
    const [again] = eventsOfExport(EXPORT, mapping, '2026-12-01T00:00:00.000Z')?.events ?? []
    expect(again?.id).toBe(first?.id)

    const undated = eventsOfExport(EXPORT, { ...mapping, at: null }, NOW)
    expect(undated?.events[0]?.at).toBeNull()
    expect(undated?.rejects).toEqual([{ row: 4, reason: 'no_key' }])
  })

  it('reads nothing with a mapping that names a column the export does not have', () => {
    expect(eventsOfExport(EXPORT, { ...mapping, key: 'Chiave' }, NOW)).toBeNull()
    expect(eventsOfExport(EXPORT, { ...mapping, fields: { state: 'State' } }, NOW)).toBeNull()
  })
})

describe('a notification mail of a tracker', () => {
  const mail = {
    id: '<m-1@freshservice.example>',
    subject: 'Aggiornamento ticket [#INC-7] Stampante del magazzino ferma',
    text: 'Il ticket è stato aggiornato.\n\nStato: Resolved\nAgente: Luca Neri\n\nGrazie.',
    date: '2026-11-20T16:30:00.000Z',
  }

  it('is a partial event of the ticket its subject names: only what its text says', () => {
    expect(eventOfNotification(mail, NOW)).toEqual({
      id: '<m-1@freshservice.example>',
      origin: 'mail',
      key: 'INC-7',
      at: '2026-11-20T16:30:00.000Z',
      acquiredAt: NOW,
      fields: { state: { set: 'Resolved' }, assignee: { set: 'Luca Neri' } },
    })
    expect(
      eventOfNotification({ ...mail, subject: 'Re: AUR-12 collaudo', date: 'ieri' }, NOW),
    ).toMatchObject({
      key: 'AUR-12',
      at: null,
    })
  })

  it('is never of a moment still to come: a date it claims ahead of now is taken as now', () => {
    const ahead = eventOfNotification({ ...mail, date: '2031-01-01T00:00:00.000Z' }, NOW)
    expect(ahead?.at).toBe(NOW)
  })

  it('is believed only from the senders the project named', () => {
    const service = 'Service Desk <noreply@freshservice.example>'
    expect(fromNotifier(service, ['noreply@freshservice.example'])).toBe(true)
    expect(fromNotifier(service, [' @Freshservice.example '])).toBe(true)
    expect(fromNotifier(service, ['@service.example'])).toBe(false)
    expect(
      fromNotifier('Truffa <noreply@freshservice.example.evil.test>', ['@freshservice.example']),
    ).toBe(false)
    expect(fromNotifier(service, [])).toBe(false)
    expect(fromNotifier('senza indirizzo', ['@freshservice.example'])).toBe(false)
  })

  it('is of no ticket when its subject names none: nothing is guessed', () => {
    expect(eventOfNotification({ ...mail, subject: 'Cena sabato' }, NOW)).toBeNull()
  })
})

describe('what the tracker itself says of a ticket', () => {
  it('names every field, set or emptied, at the moment the tracker changed it', () => {
    const said = eventOfRecord(
      {
        key: 'AUR-1',
        title: 'Integrazione',
        status: 'In Progress',
        assignee: null,
        priority: 'Medium',
        dueDate: '',
        updatedAt: '2026-11-20T12:00:00.000Z',
      },
      NOW,
    )
    expect(said).toMatchObject({
      id: 'AUR-1@2026-11-20T12:00:00.000Z',
      origin: 'api',
      at: '2026-11-20T12:00:00.000Z',
      fields: {
        state: { set: 'In Progress' },
        assignee: { cleared: true },
        due: { cleared: true },
      },
    })
  })
})
