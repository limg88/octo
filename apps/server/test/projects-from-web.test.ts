import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type Company,
  createAccessPolicy,
  createCompany,
  type Ingestion,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type TicketLedger,
} from '@octo/application'
import {
  createAccessTokenVerifier,
  createWorkerTextExtractor,
  EXTRACT_WORKER_URL,
} from '@octo/infrastructure'
import {
  createPgAuditLog,
  createPgCompanyRecords,
  createPgDelegations,
  createPgKeptDocuments,
  createPgMemberships,
  createPgProjectTexts,
  createPgSharedProjects,
} from '@octo/persistence'
import type { FastifyInstance } from 'fastify'
import { strToU8, zipSync } from 'fflate'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type FakeEntra,
  startFakeEntra,
} from '../../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import type { SharedAdvice } from '../src/advice.ts'
import { buildApp } from '../src/app.ts'
import { archiveImporter, uploadKeeper } from '../src/import-folder.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
/** A mail as Octo keeps it in the folder of a project: a Markdown document with its header. */
const MAIL = [
  '---',
  'tipo: "email"',
  'oggetto: "Margine della fase due"',
  'da: "Marco Neri <marco@cliente.example>"',
  'a: "Paola Verdi <pm@example.test>"',
  'cc: ""',
  'data: "2026-12-03T11:05:00.000Z"',
  'cartella: "INBOX"',
  'allegati: ""',
  'id: "<m-1@cliente.example>"',
  '---',
  '',
  '# Margine della fase due',
  '',
  'Ci mandi il margine della fase due?',
  '',
].join('\n')

describe('a project made and brought in from a page', () => {
  let entra: FakeEntra
  let database: TestDatabase
  let app: FastifyInstance
  let origin: string
  let dataFolder: string

  const call = async (
    person: { email: string },
    method: string,
    path: string,
    body?: object | Uint8Array,
  ) => {
    const archive = body instanceof Uint8Array
    const response = await fetch(`${origin}/api/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${entra.accessTokenOf(person.email)}`,
        ...(body ? { 'content-type': archive ? 'application/zip' : 'application/json' } : {}),
      },
      ...(body ? { body: archive ? body : JSON.stringify(body) } : {}),
    })
    // biome-ignore lint/suspicious/noExplicitAny: what the server answers is read as the test expects it.
    return { status: response.status, body: (await response.json()) as any }
  }

  beforeAll(async () => {
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [LUCIA],
      api: API,
    })
    database = await createTestDatabase()
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-web-import-'))
    const audit = createPgAuditLog(database.db)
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
        audit,
        now: () => new Date(),
      }),
      projects: createPgSharedProjects(database.db),
      today: async () => {
        throw new Error('not asked here')
      },
      points: {} as SharedPoints,
      ingestion: {} as Ingestion,
      ask: {} as SharedAsk,
      company: createCompany({
        projects: createPgSharedProjects(database.db),
        records: createPgCompanyRecords(database.db),
        delegations: createPgDelegations(database.db),
        clock: { now: () => new Date() },
        suffix: () => randomUUID().slice(0, 8),
      }) as Company,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      advice: {} as SharedAdvice,
      publisher: null,
      web: null,
      webFolder: null,
      readings: null,
      tickets: null,
      audit: audit.record,
      importArchive: archiveImporter(database.db, dataFolder, null),
      serverKept: createPgKeptDocuments(database.db, ''),
      uploads: uploadKeeper(database.db, dataFolder, null),
      extractor: createWorkerTextExtractor(EXTRACT_WORKER_URL),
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

  it('is made by whoever is signed in, who owns it, and takes the texts of an archive', async () => {
    const made = await call(PAOLA, 'POST', 'projects', { name: 'Cirro', codes: ['PRJ000909'] })
    expect(made.status).toBe(201)
    const id: string = made.body.id

    const archive = zipSync({
      'Cirro/_octo/posta/2026-12/2026-12-03_1105_margine-della-fase-due_ab12cd.md': strToU8(MAIL),
      'Cirro/CLAUDE.md': strToU8('Con il cliente si dà del lei.'),
    })
    const imported = await call(PAOLA, 'POST', `projects/${id}/import`, archive)

    expect(imported.status).toBe(200)
    expect(imported.body).toMatchObject({ dryRun: false, rules: 'imported' })
    expect(imported.body.added).toBeGreaterThanOrEqual(1)
    const mails = await createPgProjectTexts(database.db).list(id, 'mail')
    expect(mails.map((mail) => mail.title)).toContain('Margine della fase due')
  })

  it('takes a mail sent from a page as the rules of the project say, and keeps it with its texts', async () => {
    const made = await call(PAOLA, 'POST', 'projects', { name: 'Strato', codes: ['PRJ000915'] })
    const id: string = made.body.id
    const eml = (subject: string, from: string) =>
      new TextEncoder().encode(
        [
          `Message-ID: <${subject}@cliente.example>`,
          `From: ${from}`,
          'To: pm@example.test',
          `Subject: ${subject}`,
          'Date: Wed, 11 Nov 2026 09:00:00 +0000',
          '',
          'Il testo della mail.',
        ].join('\r\n'),
      )
    const send = (person: { email: string }, bytes: Uint8Array) =>
      fetch(`${origin}/api/projects/${id}/mail`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${entra.accessTokenOf(person.email)}`,
          'content-type': 'message/rfc822',
        },
        body: bytes,
      }).then(async (response) => ({ status: response.status, body: await response.json() }))

    expect((await call(PAOLA, 'GET', `projects/${id}/mail/rules`)).body).toEqual({
      keywords: [],
      excludeSenders: [],
      keepQuoted: false,
    })
    const ruled = await call(PAOLA, 'PUT', `projects/${id}/mail/rules`, {
      keywords: ['Strato', ' '],
      excludeSenders: ['spam@example.test'],
      keepQuoted: true,
    })
    expect(ruled.body).toEqual({
      keywords: ['Strato'],
      excludeSenders: ['spam@example.test'],
      keepQuoted: true,
    })

    const taken = await send(PAOLA, eml('Avanzamento Strato', 'Carla <carla@cliente.example>'))
    expect(taken).toEqual({
      status: 200,
      body: { taken: true, subject: 'Avanzamento Strato', reason: null },
    })
    // The same mail again, or one made to fall on its file, replaces nothing.
    const twice = await send(PAOLA, eml('Avanzamento Strato', 'Carla <carla@cliente.example>'))
    expect(twice).toEqual({ status: 409, body: { error: 'upload_exists' } })
    const left = await send(PAOLA, eml('Offerta Strato', 'spam@example.test'))
    expect(left.body).toMatchObject({ taken: false, reason: 'not_wanted' })
    expect((await send(PAOLA, new TextEncoder().encode('non una mail'))).body).toEqual({
      error: 'mail_invalid',
    })
    const mails = await createPgProjectTexts(database.db).list(id, 'mail')
    expect(mails.map((mail) => mail.title)).toEqual(['Avanzamento Strato'])
    // Who is not on the project sends nothing to it.
    expect((await send(LUCIA, eml('Strato', 'carla@cliente.example'))).status).toBe(403)
  })

  it('takes documents and meetings sent from a page, and keeps them with its texts', async () => {
    const made = await call(PAOLA, 'POST', 'projects', { name: 'Brina', codes: ['PRJ000916'] })
    const id: string = made.body.id
    const docx = zipSync({
      'word/document.xml': strToU8(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Il collaudo è a gennaio.</w:t></w:r></w:p></w:body></w:document>',
      ),
    })
    const sendDocument = (name: string, bytes: Uint8Array) =>
      fetch(`${origin}/api/projects/${id}/documents?name=${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}`,
          'content-type': 'application/octet-stream',
        },
        body: bytes,
      }).then(async (response) => ({ status: response.status, body: await response.json() }))

    expect(await sendDocument('Verbale di collaudo.docx', docx)).toEqual({
      status: 200,
      body: { name: 'Verbale di collaudo.docx', warnings: [] },
    })
    expect((await sendDocument('foto.png', strToU8('png'))).body).toEqual({
      error: 'document_invalid',
    })
    const documents = await createPgProjectTexts(database.db).list(id, 'document')
    expect(documents.map((document) => document.path)).toEqual([
      '_octo/testo/documenti/Verbale di collaudo.docx.md',
    ])

    // What is sent from a page only adds: a text already there is never replaced from a page.
    expect(await sendDocument('Verbale di collaudo.docx', docx)).toEqual({
      status: 409,
      body: { error: 'upload_exists' },
    })
    const sentMeeting = {
      title: 'Avanzamento',
      day: '2026-12-10',
      kind: 'transcript',
      text: 'Carla: confermato.',
    }
    const meeting = await call(PAOLA, 'POST', `projects/${id}/meetings`, sentMeeting)
    expect(meeting.body).toEqual({ folder: '2026-12-10_avanzamento' })
    const again = await call(PAOLA, 'POST', `projects/${id}/meetings`, {
      ...sentMeeting,
      text: 'Altro',
    })
    expect(again.body).toEqual({ error: 'upload_exists' })
    expect((await call(PAOLA, 'POST', `projects/${id}/meetings`, { title: 'x' })).status).toBe(400)
    const transcripts = await createPgProjectTexts(database.db).list(id, 'transcript')
    expect(transcripts.map((text) => text.title)).toEqual(['Avanzamento'])
  })

  it('is archived and brought back by its owner alone, and stays listed as archived', async () => {
    const made = await call(PAOLA, 'POST', 'projects', { name: 'Nembo', codes: ['PRJ000911'] })
    const id: string = made.body.id
    await call(PAOLA, 'POST', `projects/${id}/delegations`, { delegate: LUCIA.email })

    expect((await call(LUCIA, 'POST', `projects/${id}/archive`)).status).toBe(403)
    const archived = await call(PAOLA, 'POST', `projects/${id}/archive`)
    expect(archived.status).toBe(200)
    expect(archived.body).toMatchObject({ id, name: 'Nembo', role: 'owner', archived: true })
    const listed = await call(LUCIA, 'GET', 'projects')
    expect(listed.body.find((project: { id: string }) => project.id === id)).toMatchObject({
      archived: true,
    })

    const restored = await call(PAOLA, 'POST', `projects/${id}/restore`)
    expect(restored.status).toBe(200)
    expect(restored.body.archived).toBeUndefined()
  })

  it('asks who is calling before it reads what is sent, and takes a big zip only to import', async () => {
    const made = await call(PAOLA, 'POST', 'projects', { name: 'Brina', codes: ['PRJ000912'] })
    const id: string = made.body.id
    const anonymous = await fetch(`${origin}/api/projects/${id}/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{ non è json',
    })
    expect(anonymous.status).toBe(401)

    const big = zipSync({ 'grande.bin': crypto.getRandomValues(new Uint8Array(60_000)) })
    const padded = new Uint8Array(2 * 1024 * 1024)
    padded.set(big)
    // Through the app itself: on a socket the server answers and closes before the body is sent.
    const elsewhere = await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: {
        authorization: `Bearer ${entra.accessTokenOf(PAOLA.email)}`,
        'content-type': 'application/zip',
      },
      payload: Buffer.from(padded),
    })
    expect(elsewhere.statusCode).toBe(413)
  })

  it('runs the tasks of the model on the tiers its owner chose, and says them to who works on it', async () => {
    const made = await call(PAOLA, 'POST', 'projects', { name: 'Cumulo', codes: ['PRJ000913'] })
    const id: string = made.body.id

    expect(await call(PAOLA, 'GET', `projects/${id}/model`)).toEqual({
      status: 200,
      body: { ask: null, write: null, review: null },
    })
    const saved = await call(PAOLA, 'PUT', `projects/${id}/model`, {
      ask: 'strong',
      write: 'enorme',
      review: null,
    })
    expect(saved).toEqual({ status: 200, body: { ask: 'strong', write: null, review: null } })
    expect((await call(PAOLA, 'GET', `projects/${id}/model`)).body.ask).toBe('strong')
    expect((await call(LUCIA, 'PUT', `projects/${id}/model`, { ask: null })).status).toBe(403)
  })

  it('is brought in only by who configures it, and only from an archive it can read', async () => {
    const made = await call(PAOLA, 'POST', 'projects', { name: 'Strato', codes: ['PRJ000910'] })
    const id: string = made.body.id
    const archive = zipSync({ 'nota.md': strToU8('# Nota') })

    expect((await call(LUCIA, 'POST', `projects/${id}/import`, archive)).status).toBe(403)
    const broken = await call(PAOLA, 'POST', `projects/${id}/import`, strToU8('non è uno zip'))
    expect(broken).toMatchObject({ status: 400, body: { error: 'archive_invalid' } })
  })
})
