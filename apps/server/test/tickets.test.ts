import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  type Company,
  createAccessPolicy,
  createTicketLedger,
  type Ingestion,
  type ServerReadings,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type TicketChanges,
  type TodayView,
} from '@octo/application'
import { createAccessTokenVerifier, createFsProjectFiles } from '@octo/infrastructure'
import {
  createPgAuditLog,
  createPgMemberships,
  createPgSharedProjects,
  createPgTicketEvents,
} from '@octo/persistence'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type FakeEntra,
  startFakeEntra,
} from '../../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { buildApp } from '../src/app.ts'
import { projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
const MARCO = { id: 'u-marco', name: 'Marco Neri', email: 'marco@example.test' }
const NOTIFICATION = '_octo/posta/2026-11/2026-11-20_1800_aggiornamento_aaaa1111.md'
const NO_TICKET = '_octo/posta/2026-11/2026-11-20_1900_saluti_bbbb2222.md'
/** What the feed of the tracker writes for a ticket, as the server read it. */
const RECORD = `---
octobrief: 1
system: "jira"
type: "record"
externalId: "1"
version: "2026-11-20T12:00:00.000Z"
title: "Integrazione con il magazzino"
originAt: "2026-11-20T12:00:00.000Z"
record: {"key":"AUR-1","type":"Story","status":"In Progress","assignee":null,"priority":"Medium","dueDate":null,"updatedAt":"2026-11-20T12:00:00.000Z"}
---
# AUR-1 — Integrazione con il magazzino
`
const mail = (subject: string, text: string): string =>
  `---\noggetto: ${JSON.stringify(subject)}\nda: "Service Desk <noreply@freshservice.example>"\na: "pm@example.test"\ncc: ""\ndata: "2026-11-20T18:00:00.000Z"\ncartella: "Posta in arrivo/Ticket"\nid: "<m-1@freshservice.example>"\n---\n\n${text}\n`
const EXPORT = [
  'Chiave;Modificato;Stato;Assegnatario',
  'AUR-1;2026-11-21T08:00:00Z;Done;Luca Neri',
  'AUR-2;2026-11-21T08:05:00Z;Open;',
  ';2026-11-21T08:10:00Z;Open;',
].join('\n')
const MAPPING = {
  key: 'Chiave',
  at: 'Modificato',
  fields: { state: 'Stato', assignee: 'Assegnatario' },
}

describe('the tickets of a shared project, from the API, an export and a mail', () => {
  let entra: FakeEntra
  let database: TestDatabase
  let app: FastifyInstance
  let dataFolder: string
  let origin: string

  const call = async (person: { email: string }, method: string, path: string, body?: object) => {
    const response = await fetch(`${origin}/api/projects/aurora/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${entra.accessTokenOf(person.email)}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the test expects it.
    return { status: response.status, body: (await response.json()) as any }
  }

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-ticket-'))
    const folder = projectFolderOf(dataFolder, 'aurora')
    const files: Record<string, string> = {
      '_octo/fonti/Jira/aur-1-340ca71c.md': RECORD,
      '_octo/fonti/Jira/_lettura.md': '# Lettura\n',
      [NOTIFICATION]: mail(
        'Ticket aggiornato [#AUR-1] Integrazione con il magazzino',
        'Il ticket è stato aggiornato.\n\nStato: In Review\nAgente: Marta Riva',
      ),
      [NO_TICKET]: mail('Saluti', 'A presto.'),
    }
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(folder, path)), { recursive: true })
      await writeFile(join(folder, path), text)
    }
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [LUCIA, MARCO],
      api: API,
    })
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'aurora',
      name: 'Aurora',
      codes: [],
      owners: [PAOLA.email],
    })
    await database.db
      .insertInto('delegation')
      .values({
        project_id: 'aurora',
        delegate: LUCIA.email,
        by_id: PAOLA.id,
        by_name: PAOLA.name,
        by_address: PAOLA.email,
        at: new Date(),
      })
      .execute()
    app = buildApp({
      verify: createAccessTokenVerifier({
        config: {
          authority: entra.authority,
          tenantId: TENANT,
          audience: API.audience,
          scope: 'octo.access',
        },
        allowLoopbackAuthority: true,
      }),
      policy: createAccessPolicy({
        memberships: createPgMemberships(database.db),
        audit: createPgAuditLog(database.db),
        now: () => new Date(),
      }),
      projects: createPgSharedProjects(database.db),
      today: async () => ({ day: '2026-11-21' }) as TodayView,
      points: {} as SharedPoints,
      ingestion: {} as Ingestion,
      ask: {} as SharedAsk,
      readings: null as ServerReadings | null,
      tickets: null as TicketChanges | null,
      company: {} as Company,
      deliverables: {} as SharedDeliverables,
      ledger: createTicketLedger({
        events: createPgTicketEvents(database.db),
        files: createFsProjectFiles(),
        projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
        clock: { now: () => new Date() },
      }),
      publisher: null,
      web: null,
      webFolder: null,
    })
    await app.listen({ host: '127.0.0.1', port: 0 })
    origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await app.close()
    await database.drop()
    await entra.close()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('shows an export before keeping it: its columns, then what the mapping reads and rejects', async () => {
    const columns = await call(PAOLA, 'POST', 'ticket-exports/preview', { text: EXPORT })
    expect(columns.body).toEqual({
      columns: ['Chiave', 'Modificato', 'Stato', 'Assegnatario'],
      events: null,
      tickets: [],
      rejects: [],
    })

    const preview = await call(PAOLA, 'POST', 'ticket-exports/preview', {
      text: EXPORT,
      mapping: MAPPING,
    })

    expect(preview.body).toMatchObject({
      events: 2,
      tickets: ['AUR-1', 'AUR-2'],
      rejects: [{ row: 4, reason: 'no_key' }],
    })
    expect((await call(PAOLA, 'GET', 'tickets')).body).toEqual([])
  })

  it('keeps the export, the mail and what the tracker says, in that order of arrival', async () => {
    const exported = await call(PAOLA, 'POST', 'ticket-exports', { text: EXPORT, mapping: MAPPING })
    expect(exported.body).toMatchObject({ added: 2, rejects: [{ row: 4 }] })

    // A mail is a notification only from a sender the project named: until then, from nobody.
    expect(await call(PAOLA, 'POST', 'ticket-notifications', { path: NOTIFICATION })).toEqual({
      status: 403,
      body: { error: 'notification_sender_unknown' },
    })
    expect(
      (await call(LUCIA, 'PUT', 'ticket-notifiers', { notifiers: ['@freshservice.example'] })).body,
    ).toEqual(['@freshservice.example'])
    const mailed = await call(PAOLA, 'POST', 'ticket-notifications', { path: NOTIFICATION })
    expect(mailed.body).toEqual({ added: 1, ticket: 'AUR-1' })

    const read = await call(PAOLA, 'POST', 'ticket-records')
    expect(read.body).toEqual({ added: 1 })
  })

  it('makes one ticket of the three, each field with what the tracker said last and why', async () => {
    const tickets = (await call(PAOLA, 'GET', 'tickets')).body
    expect(tickets.map((ticket: { key: string }) => ticket.key)).toEqual(['AUR-1', 'AUR-2'])
    const [one] = tickets

    // The export is the last thing the tracker said, though it arrived first.
    expect(one.fields.state).toMatchObject({ value: 'Done', origin: 'export', reason: 'latest' })
    expect(one.fields.assignee).toMatchObject({ value: 'Luca Neri', origin: 'export' })
    // Only the tracker itself named these.
    expect(one.fields.title).toMatchObject({
      value: 'Integrazione con il magazzino',
      origin: 'api',
    })
    expect(one.fields.priority).toMatchObject({ value: 'Medium', reason: 'agreed' })
    expect(one.discrepancies).toEqual([])
  })

  it('tells the history of a ticket as the tracker lived it, not as it arrived', async () => {
    const { body } = await call(PAOLA, 'GET', 'tickets/AUR-1/history')

    expect(body.events.map((event: { origin: string }) => event.origin)).toEqual([
      'api',
      'mail',
      'export',
    ])
    expect(body.events[1]).toMatchObject({
      key: 'AUR-1',
      at: '2026-11-20T18:00:00.000Z',
      fields: { state: { set: 'In Review' }, assignee: { set: 'Marta Riva' } },
    })
    expect(body.ticket.fields.state.value).toBe('Done')
    expect((await call(PAOLA, 'GET', 'tickets/AUR-99/history')).body).toEqual({
      error: 'feed_not_found',
    })
  })

  it('keeps nothing twice, and takes no ticket from a mail that names none', async () => {
    expect(
      (await call(PAOLA, 'POST', 'ticket-exports', { text: EXPORT, mapping: MAPPING })).body,
    ).toMatchObject({ added: 0 })
    expect(
      (await call(PAOLA, 'POST', 'ticket-notifications', { path: NOTIFICATION })).body.added,
    ).toBe(0)
    expect((await call(PAOLA, 'POST', 'ticket-records')).body).toEqual({ added: 0 })
    expect((await call(PAOLA, 'POST', 'ticket-notifications', { path: NO_TICKET })).body).toEqual({
      added: 0,
      ticket: null,
    })
    const events = await database.db.selectFrom('ticket_event').select('id').execute()
    expect(events).toHaveLength(4)
  })

  it('shows what the dates do not settle, and follows the precedence the project chose', async () => {
    // The API now says, at the same instant as the export, another state.
    const folder = projectFolderOf(dataFolder, 'aurora')
    await writeFile(
      join(folder, '_octo/fonti/Jira/aur-1-340ca71c.md'),
      RECORD.replaceAll('2026-11-20T12:00:00.000Z', '2026-11-21T08:00:00.000Z').replace(
        '"status":"In Progress"',
        '"status":"Closed"',
      ),
    )
    await call(PAOLA, 'POST', 'ticket-records')

    const [one] = (await call(PAOLA, 'GET', 'tickets')).body
    expect(one.fields.state).toMatchObject({ value: 'Closed', origin: 'api', reason: 'precedence' })
    // The tracker and the export say two things of the same instant: both are shown.
    expect(one.discrepancies).toMatchObject([
      { field: 'state', kind: 'same_moment' },
      { field: 'assignee', kind: 'same_moment' },
    ])

    const forExports = {
      title: ['api', 'export', 'mail'],
      state: ['export', 'api', 'mail'],
      assignee: ['api', 'export', 'mail'],
      priority: ['api', 'export', 'mail'],
      due: ['api', 'export', 'mail'],
    }
    // Only who may configure the project says which source it believes.
    expect((await call(LUCIA, 'GET', 'ticket-precedence')).status).toBe(200)
    expect((await call(PAOLA, 'PUT', 'ticket-precedence', forExports)).body).toEqual(forExports)
    const [after] = (await call(PAOLA, 'GET', 'tickets')).body
    expect(after.fields.state).toMatchObject({
      value: 'Done',
      origin: 'export',
      reason: 'precedence',
    })
    expect(
      (await call(PAOLA, 'PUT', 'ticket-precedence', { ...forExports, state: ['api'] })).body,
    ).toEqual({ error: 'ticket_export_invalid' })
  })

  it('refuses a mapping the export does not fit, a path out of the project, and who has no role', async () => {
    const wrong = { ...MAPPING, key: 'Ticket' }
    const invalid = { status: 400, body: { error: 'ticket_export_invalid' } }
    expect(await call(PAOLA, 'POST', 'ticket-exports', { text: EXPORT, mapping: wrong })).toEqual(
      invalid,
    )
    expect(
      await call(PAOLA, 'POST', 'ticket-exports/preview', { text: EXPORT, mapping: wrong }),
    ).toEqual(invalid)
    expect(await call(PAOLA, 'POST', 'ticket-exports', { text: '' })).toEqual(invalid)
    expect(
      (await call(PAOLA, 'POST', 'ticket-notifications', { path: '../../etc/passwd' })).status,
    ).toBe(400)
    // What is never a source is not read as a notification, and names no ticket.
    const hidden = { path: '_octo/.cronologia/2026-11.jsonl' }
    expect((await call(PAOLA, 'POST', 'ticket-notifications', hidden)).body).toEqual({
      error: 'feed_not_found',
    })
    const noAddress = { notifiers: ['non un indirizzo'] }
    expect((await call(PAOLA, 'PUT', 'ticket-notifiers', noAddress)).body).toEqual({
      error: 'ticket_export_invalid',
    })
    expect((await call(MARCO, 'PUT', 'ticket-notifiers', { notifiers: [] })).status).toBe(403)
    expect((await call(MARCO, 'GET', 'tickets')).status).toBe(403)
    expect(
      (await call(MARCO, 'POST', 'ticket-exports', { text: EXPORT, mapping: MAPPING })).status,
    ).toBe(403)
  })
})
