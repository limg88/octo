import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createAccessPolicy,
  createCompany,
  createIngestion,
  createServerAdmins,
  type ServerReadings,
  type SharedAsk,
  type SharedDeliverables,
  type SharedPoints,
  type TicketChanges,
  type TicketLedger,
  type TodayView,
  TRACKER_HOURS_FOLDER,
} from '@octo/application'
import { DEFAULT_HOURS_SETTINGS, NO_OPEN_POINTS, worklogCsv } from '@octo/domain'
import {
  type CompanyReader,
  createAccessTokenVerifier,
  createFsEvidenceContents,
  createFsHoursSettings,
  createFsMemoryWriter,
  createWarehouseCompanyReader,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAuditLog,
  createPgCompanyRecords,
  createPgDelegations,
  createPgMemberships,
  createPgSharedProjects,
} from '@octo/persistence'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type FakeDwsi,
  startFakeDwsi,
} from '../../../packages/connectors/test/support/fake-dwsi.ts'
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
import { remoteConfigOf } from '../src/config.ts'
import { createHttpPublishingServer, publishCompany } from '../src/remote-reading.ts'
import { contentsFolderOf, createSectionsOnServer, projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
const BRUNO = {
  id: 'u-bruno',
  name: 'Bruno Costa',
  email: 'bruno@example.test',
  roles: ['Octo.Bu.Delivery Nord'],
}
/** The administrator of the server: no role in any project. */
const ADA = { id: 'u-ada', name: 'Ada Admin', email: 'ada@example.test' }
const KEY = randomBytes(24).toString('hex')
const PERIOD = '2026-11'
const FOLDER = '_octo/fonti/NetSuite'
const CODE = 'PRJ000101'

describe('the company system on the server: owners, delegates, the unit and its figures', () => {
  let entra: FakeEntra
  let dwsi: FakeDwsi
  let database: TestDatabase
  let app: FastifyInstance
  let dataFolder: string
  let origin: string
  let warehouse: CompanyReader

  const call = async (person: { email: string }, method: string, path: string, body?: object) => {
    const response = await fetch(`${origin}/api/${path}`, {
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
  const visibleTo = async (person: { email: string }): Promise<string[]> =>
    (await call(person, 'GET', 'projects')).body.map((project: { id: string }) => project.id)
  const register = () => createPgAcquisitions(database.db).register('aurora')
  const filesOnServer = async (): Promise<string[]> =>
    readdir(join(projectFolderOf(dataFolder, 'aurora'), FOLDER), { recursive: true }).catch(
      () => [],
    )

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-azienda-'))
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [LUCIA, BRUNO, ADA],
      api: API,
    })
    dwsi = await startFakeDwsi()
    // «Aurora» is the code PRJ000101, managed by Paola; «Borea» stays of Luca Bassi.
    await dwsi.exec(`
      INSERT INTO dwsi.base_employee VALUES
        (90, '${PAOLA.name}', '${PAOLA.email}', NULL, '1980-01-01', '+39 009', 50.0000, 'PM');
      UPDATE dwsi.base_project SET projectmanager = '${PAOLA.name}' WHERE projectid = '${CODE}';
    `)
    database = await createTestDatabase()
    // Nobody owns anything yet: the remote reader says who does.
    await seedProject(database.db, { id: 'aurora', name: 'Aurora', codes: [CODE], owners: [] })
    await seedProject(database.db, { id: 'borea', name: 'Borea', codes: ['PRJ000202'], owners: [] })
    await seedProject(database.db, { id: 'vuoto', name: 'Vuoto', codes: [], owners: [] })
    const contents = createFsEvidenceContents({
      projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
      contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
    })
    const audit = createPgAuditLog(database.db)
    app = buildApp({
      admins: createServerAdmins([ADA.id]),
      audit: audit.record,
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
      today: async () => ({ day: '2026-11-21' }) as TodayView,
      points: {} as SharedPoints,
      ingestion: createIngestion({
        acquisitions: createPgAcquisitions(database.db),
        contents,
        ids: { next: () => randomUUID() },
        clock: { now: () => new Date() },
      }),
      ask: {} as SharedAsk,
      readings: null as ServerReadings | null,
      tickets: null as TicketChanges | null,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      sections: createSectionsOnServer(
        dataFolder,
        () => new Date('2026-11-21T09:00:00Z'),
        async () => NO_OPEN_POINTS,
        createPgCompanyRecords(database.db),
      ),
      company: createCompany({
        projects: createPgSharedProjects(database.db),
        records: createPgCompanyRecords(database.db),
        delegations: createPgDelegations(database.db),
        clock: { now: () => new Date() },
        suffix: () => randomUUID().slice(0, 8),
      }),
      publisher: { key: KEY, record: audit.record },
      web: null,
      webFolder: null,
    })
    await app.listen({ host: '127.0.0.1', port: 0 })
    origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
    const remote = remoteConfigOf({
      OCTO_SERVER_URL: `${origin}/`,
      OCTO_PUBLISHER_KEY: KEY,
      // The warehouse is named, never addressed: here the name leads to this computer.
      OCTO_DWSI_HOST: 'dwsi.example.test',
      OCTO_DWSI_PORT: String(dwsi.port),
      OCTO_DWSI_DATABASE: dwsi.database,
      OCTO_DWSI_USER: dwsi.reader.user,
      OCTO_DWSI_PASSWORD: dwsi.reader.password,
      OCTO_DWSI_TLS: 'plaintext',
      OCTO_DWSI_SINCE: '2026-01-01',
      OCTO_DWSI_ALLOW_LOOPBACK: 'true',
    })
    expect(remote.serverUrl).toBe(origin)
    warehouse = createWarehouseCompanyReader(remote.warehouse, {
      allowLoopback: true,
      resolveHost: async () => [{ address: '127.0.0.1', family: 4 }],
    })
  })

  afterAll(async () => {
    await app.close()
    await database.drop()
    await dwsi.drop()
    await entra.close()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('takes nothing from who does not have the key of the remote reader', async () => {
    const wrong = createHttpPublishingServer(origin, 'x'.repeat(48))
    await expect(wrong.projects()).rejects.toThrow('the server refused: access_denied')
    // A person signed in is not the remote reader either.
    const asPerson = createHttpPublishingServer(origin, entra.accessTokenOf(PAOLA.email))
    await expect(asPerson.owners('aurora', [LUCIA.email])).rejects.toThrow('access_denied')
    expect(await visibleTo(PAOLA)).toEqual([])
  })

  it('leaves what was published before when the connection breaks half way', async () => {
    const server = createHttpPublishingServer(origin, KEY)
    let sent = 0
    const breaking = {
      ...server,
      upload: async (...part: Parameters<typeof server.upload>) => {
        sent += 1
        if (sent > 1) throw new Error('the connection dropped')
        return server.upload(...part)
      },
    }

    const outcomes = await publishCompany(breaking, warehouse, PERIOD)

    expect(outcomes.find((one) => one.projectId === 'aurora')).toMatchObject({
      outcome: 'failed',
      error: 'the connection dropped',
    })
    // A part arrived, and nothing of the period is seen: no file, no evidence, no figure.
    expect(sent).toBeGreaterThan(1)
    expect(await filesOnServer()).toEqual([])
    expect(await register()).toEqual([])
    const indicators = await call(PAOLA, 'GET', 'projects/aurora/indicators')
    expect(indicators.body).toMatchObject({ period: null, codes: [] })
  })

  it('publishes the period whole at the next attempt, and doubles nothing when it is sent again', async () => {
    const server = createHttpPublishingServer(origin, KEY)

    const outcomes = await publishCompany(server, warehouse, PERIOD)

    expect(outcomes).toEqual([
      { projectId: 'aurora', outcome: 'published', files: expect.any(Number) },
      // The manager of «Borea» is known too: it is theirs, and read as them.
      { projectId: 'borea', outcome: 'published', files: expect.any(Number) },
    ])
    const first = await register()
    expect(first.length).toBeGreaterThan(0)
    expect(first.every((evidence) => evidence.revision === 1)).toBe(true)
    expect((await filesOnServer()).length).toBeGreaterThan(0)

    await publishCompany(server, warehouse, PERIOD)

    expect(await register()).toEqual(first)
    const acquisitions = await database.db
      .selectFrom('acquisition')
      .select(['id', 'period', 'published_at'])
      .where('project_id', '=', 'aurora')
      .execute()
    // The attempt that broke and the one that held are the same acquisition.
    expect(acquisitions).toHaveLength(1)
    expect(acquisitions[0]).toMatchObject({ period: PERIOD })
    expect(acquisitions[0]?.published_at).not.toBeNull()
  })

  it('makes an owner of who the company system says manages a code, and of nobody else', async () => {
    expect(await visibleTo(PAOLA)).toEqual(['aurora'])
    expect(await visibleTo(LUCIA)).toEqual([])
    const owners = await database.db.selectFrom('project_owner').selectAll().execute()
    expect(owners.map((owner) => `${owner.project_id} ${owner.email}`).sort()).toEqual([
      `aurora ${PAOLA.email}`,
      'borea luca.bassi@example.test',
    ])
  })

  it('computes the indicators of a project from the figures published, by code', async () => {
    const { body } = await call(PAOLA, 'GET', 'projects/aurora/indicators')

    expect(body.period).toBe(PERIOD)
    expect(body.codes).toHaveLength(1)
    const [code] = body.codes
    expect(code.code).toBe(CODE)
    expect(code.toInvoice).toBe(
      code.ordered === null || code.invoiced === null
        ? null
        : Math.round((code.ordered - code.invoiced) * 100) / 100,
    )
    expect(body.total.ordered).toBe(code.ordered)
  })

  it('computes «Commessa» from the timesheets and the orders the remote reader published, costs included', async () => {
    expect((await call(PAOLA, 'GET', 'projects/aurora/sheets')).body).toEqual({
      error: 'forecast_timesheet_not_set',
    })
    const server = createHttpPublishingServer(origin, KEY)

    await publishCompany(server, warehouse, PERIOD, ['2026-10', '2026-11'])

    const { status, body } = await call(PAOLA, 'GET', 'projects/aurora/sheets')
    expect(status).toBe(200)
    expect(body).toHaveLength(1)
    const [sheet] = body
    expect(sheet.code).toBe(CODE)
    // October is held whole; what it cost is in what the server computed.
    expect(JSON.stringify(sheet)).toContain('Anna Riva')
    expect(sheet.unreadMonths).not.toContain('2026-10')
    const months = await database.db
      .selectFrom('company_timesheet')
      .select(['month', 'whole'])
      .where('project_id', '=', 'aurora')
      .orderBy('month')
      .execute()
    expect(months).toEqual([
      { month: '2026-10', whole: true },
      { month: '2026-11', whole: false },
    ])
    // Sent again, a month takes the place of itself: nothing is doubled.
    await publishCompany(server, warehouse, PERIOD, ['2026-10'])
    expect((await call(PAOLA, 'GET', 'projects/aurora/sheets')).body).toEqual(body)
  })

  it('compares the timesheets published with the hours the server read from the tracker', async () => {
    const folder = projectFolderOf(dataFolder, 'aurora')
    const period = 'from=2026-10-01&to=2026-10-31'
    // Until the tracker was read there is nothing to compare with.
    expect((await call(PAOLA, 'GET', `projects/aurora/hours?${period}`)).body).toEqual({
      error: 'hours_sources_not_set',
    })
    // What a reading of Jira leaves in the project: the hours of the month, and where they are.
    await createFsMemoryWriter().write(
      folder,
      `${TRACKER_HOURS_FOLDER}/worklog_2026-10.csv`,
      worklogCsv([{ person: 'Anna Riva', day: '2026-10-05', hours: 6, issue: 'AUR-1' }]),
    )
    await createFsHoursSettings().save(folder, {
      ...DEFAULT_HOURS_SETTINGS,
      worklogPath: TRACKER_HOURS_FOLDER,
    })

    const { status, body } = await call(PAOLA, 'GET', `projects/aurora/hours?${period}`)

    expect(status).toBe(200)
    expect(body.sources).toMatchObject({ timesheetFiles: 1, worklogFiles: 1 })
    const anna = body.reconciliation.rows.find(
      (row: { person: string }) => row.person === 'Anna Riva',
    )
    expect(anna).toMatchObject({ timesheetHours: 7.5, worklogHours: 6 })
    // Nothing of what the people cost is in the comparison.
    expect(JSON.stringify(body)).not.toMatch(/laborcost|309/)
    // What a person sets is kept; where the hours are stays the server's to say.
    const saved = await call(PAOLA, 'PUT', 'projects/aurora/hours/settings', {
      ...DEFAULT_HOURS_SETTINGS,
      worklogPath: '../altrove',
      noWorklogExpected: ['Bruno Sala'],
    })
    expect(saved.body).toMatchObject({
      worklogPath: TRACKER_HOURS_FOLDER,
      noWorklogExpected: ['Bruno Sala'],
    })
    expect((await call(PAOLA, 'GET', 'projects/aurora/hours?from=ieri&to=oggi')).status).toBe(400)
    expect((await call(PAOLA, 'PUT', 'projects/aurora/hours/settings', {})).status).toBe(400)
    expect((await call(BRUNO, 'GET', `projects/aurora/hours?${period}`)).status).toBe(403)
  })

  it('computes the forecast of a month and keeps the budget, for who works on the project', async () => {
    const view = await call(PAOLA, 'GET', 'projects/aurora/forecast?month=2026-10')
    expect(view.status).toBe(200)
    expect(view.body.forecast.rows.map((row: { code: string }) => row.code)).toEqual([CODE])
    expect(view.body.modelPath).toBe('')

    // The orders are those published: reading them asks no warehouse and keeps what they say.
    const read = await call(PAOLA, 'POST', 'projects/aurora/forecast/orders')
    expect(read.body.codes).toEqual([CODE])
    const settings = (await call(PAOLA, 'GET', 'projects/aurora/forecast/settings')).body
    expect(settings.projects[CODE].ordered).toBe(98000)

    // The budget is kept with the month; no spreadsheet is ever pointed at from here.
    const saved = await call(PAOLA, 'PUT', 'projects/aurora/forecast/settings', {
      ...settings,
      modelPath: '../../altrove.xlsx',
      months: { '2026-10': { [CODE]: { budgetCosts: 60000 } } },
    })
    expect(saved.status).toBe(200)
    expect(saved.body.modelPath).toBe('')
    expect(saved.body.months['2026-10'][CODE].budgetCosts).toBe(60000)
    const [sheet] = (await call(PAOLA, 'GET', 'projects/aurora/sheets')).body
    expect(sheet.budgetCosts).toBe(60000)

    const invalid = await call(PAOLA, 'PUT', 'projects/aurora/forecast/settings', { rates: 'no' })
    expect(invalid).toEqual({ status: 400, body: { error: 'forecast_settings_invalid' } })
    expect((await call(PAOLA, 'GET', 'projects/aurora/forecast?month=ottobre')).status).toBe(400)
    expect((await call(BRUNO, 'GET', 'projects/aurora/forecast/settings')).status).toBe(403)
  })

  it('answers no sheet, and no failure, for a project the company system said nothing of', async () => {
    await seedProject(database.db, {
      id: 'nuovo',
      name: 'Nuovo',
      codes: ['PRJ000303'],
      owners: [PAOLA.email],
    })
    await mkdir(projectFolderOf(dataFolder, 'nuovo'), { recursive: true })

    expect(await call(PAOLA, 'GET', 'projects/nuovo/sheets')).toEqual({ status: 200, body: [] })
  })

  it('keeps what the people cost out of the folder the model reads, and from who only sees the unit', async () => {
    const folder = projectFolderOf(dataFolder, 'aurora')
    const files = await readdir(folder, { recursive: true, withFileTypes: true })
    for (const file of files.filter((entry) => entry.isFile())) {
      const text = await readFile(join(file.parentPath, file.name), 'utf8')
      expect(text, file.name).not.toMatch(/laborcost|costPerHour/i)
    }
    const invalid = { status: 400, body: { error: 'publication_invalid' } }
    const send = (path: string, body: object) =>
      fetch(`${origin}/publisher/projects/aurora/${path}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then(async (response) => ({ status: response.status, body: await response.json() }))
    expect(await send('timesheets/ottobre', { rows: [], whole: true })).toEqual(invalid)
    expect(await send('timesheets/2026-10', { rows: [{ non: 'una riga' }], whole: true })).toEqual(
      invalid,
    )
    expect(await send('orders', { orders: [{ senza: 'codice' }] })).toEqual(invalid)
  })

  it('lets a delegate work as the owner does, but not delegate, until the delegation is taken back', async () => {
    expect((await call(LUCIA, 'GET', 'projects/aurora/evidence')).status).toBe(403)

    const given = await call(PAOLA, 'POST', 'projects/aurora/delegations', {
      delegate: ' Lucia@Example.test ',
    })

    expect(given.body).toMatchObject([{ delegate: LUCIA.email, by: { name: PAOLA.name } }])
    expect((await call(LUCIA, 'GET', 'projects')).body).toMatchObject([
      { id: 'aurora', role: 'delegate' },
    ])
    expect((await call(LUCIA, 'GET', 'projects/aurora/evidence')).status).toBe(200)
    const further = await call(LUCIA, 'POST', 'projects/aurora/delegations', {
      delegate: BRUNO.email,
    })
    expect(further).toEqual({ status: 403, body: { error: 'access_denied' } })

    const taken = await call(PAOLA, 'DELETE', `projects/aurora/delegations/${LUCIA.email}`)
    expect(taken.body).toEqual([])
    expect(await visibleTo(LUCIA)).toEqual([])
  })

  it('refuses a delegation to oneself and to what is not an address', async () => {
    const invalid = { status: 400, body: { error: 'delegation_invalid' } }
    expect(
      await call(PAOLA, 'POST', 'projects/aurora/delegations', { delegate: PAOLA.email }),
    ).toEqual(invalid)
    expect(await call(PAOLA, 'POST', 'projects/aurora/delegations', { delegate: 'lucia' })).toEqual(
      invalid,
    )
    expect(await call(PAOLA, 'POST', 'projects/aurora/delegations', {})).toEqual(invalid)
  })

  it('shows who is responsible for a unit the figures of its projects, and none of their documents', async () => {
    expect(await visibleTo(BRUNO)).toEqual([])

    await call(ADA, 'PUT', 'projects/aurora/unit', { unit: 'Delivery Nord' })

    expect((await call(BRUNO, 'GET', 'projects')).body).toMatchObject([
      { id: 'aurora', role: 'bu_manager' },
    ])
    const figures = await call(BRUNO, 'GET', 'projects/aurora/indicators')
    expect(figures.status).toBe(200)
    expect(figures.body.codes).toHaveLength(1)
    for (const path of [
      'today',
      'evidence',
      'questions',
      'feeds',
      'delegations',
      'ticket-changes',
    ]) {
      expect((await call(BRUNO, 'GET', `projects/aurora/${path}`)).status, path).toBe(403)
    }
    expect((await call(BRUNO, 'GET', 'projects/aurora/sources?path=x')).status).toBe(403)
    expect((await call(BRUNO, 'PUT', 'projects/aurora/unit', { unit: 'Altra' })).status).toBe(403)
    // Of a unit that is not theirs, nothing.
    await call(ADA, 'PUT', 'projects/aurora/unit', { unit: 'Delivery Sud' })
    expect(await visibleTo(BRUNO)).toEqual([])
  })

  it('lets only the administrator of the server say and read the unit of a project', async () => {
    // Not the owner: the unit decides who else sees the figures, it is not hers to choose.
    expect((await call(PAOLA, 'PUT', 'projects/aurora/unit', { unit: 'Mia' })).status).toBe(403)
    expect((await call(PAOLA, 'GET', 'units')).status).toBe(403)

    const named = await call(ADA, 'PUT', 'projects/aurora/unit', { unit: '  Delivery Est ' })
    expect(named).toMatchObject({ status: 200, body: { unit: 'Delivery Est' } })
    // Every project of the server, also those the administrator has no role in.
    const units = (await call(ADA, 'GET', 'units')).body
    expect(units).toContainEqual({ id: 'aurora', name: 'Aurora', unit: 'Delivery Est' })
    expect(units.map((project: { id: string }) => project.id)).toContain('borea')
    expect((await call(ADA, 'PUT', 'projects/nessuno/unit', { unit: 'X' })).status).toBe(404)
    await call(ADA, 'PUT', 'projects/aurora/unit', { unit: '' })
    expect((await call(ADA, 'GET', 'units')).body).toContainEqual({
      id: 'aurora',
      name: 'Aurora',
      unit: '',
    })
    // Nobody passes the policy here: who said a unit, or was refused, is written all the same.
    const written = await database.db
      .selectFrom('audit_event')
      .select(['person_id', 'action', 'project_id', 'outcome'])
      .where('person_id', 'in', [ADA.id, PAOLA.id])
      .where('action', '=', 'project.configure')
      .where('project_id', '=', 'aurora')
      .execute()
    expect(written).toContainEqual({
      person_id: ADA.id,
      action: 'project.configure',
      project_id: 'aurora',
      outcome: 'allowed',
    })
    expect(written).toContainEqual({
      person_id: PAOLA.id,
      action: 'project.configure',
      project_id: 'aurora',
      outcome: 'denied',
    })
  })

  it('lets who configures a project change its codes, never to a code of another project', async () => {
    const made = await call(LUCIA, 'POST', 'projects', { name: 'Cumulo', codes: ['PRJ000404'] })
    const id: string = made.body.id
    expect((await call(LUCIA, 'GET', `projects/${id}/company`)).body).toEqual({
      codes: ['PRJ000404'],
      published: { timesheets: null, orders: null, economics: null },
    })

    const changed = await call(LUCIA, 'PUT', `projects/${id}/codes`, {
      codes: ['prj000404', ' PRJ000405 '],
    })
    expect(changed.status).toBe(200)
    expect(changed.body).toEqual({ codes: ['PRJ000404', 'PRJ000405'] })
    expect((await call(LUCIA, 'GET', `projects/${id}/company`)).body.codes).toEqual([
      'PRJ000404',
      'PRJ000405',
    ])
    // A code of another project would show its figures: it is refused, and nothing changes.
    const taken = await call(LUCIA, 'PUT', `projects/${id}/codes`, { codes: [CODE] })
    expect(taken.body).toEqual({ error: 'project_code_taken' })
    expect((await call(LUCIA, 'PUT', `projects/${id}/codes`, { codes: [] })).status).toBe(400)
    expect((await call(LUCIA, 'PUT', `projects/${id}/codes`, { codes: ['X1'] })).status).toBe(400)
    expect(
      (await call(PAOLA, 'PUT', `projects/${id}/codes`, { codes: ['PRJ000406'] })).status,
    ).toBe(403)
    expect((await call(LUCIA, 'GET', `projects/${id}/company`)).body.codes).toHaveLength(2)

    // A delegate reads the codes but does not change them: whose the project is follows them.
    await call(LUCIA, 'POST', `projects/${id}/delegations`, { delegate: PAOLA.email })
    expect((await call(PAOLA, 'GET', `projects/${id}/company`)).status).toBe(200)
    expect(
      (await call(PAOLA, 'PUT', `projects/${id}/codes`, { codes: ['PRJ000406'] })).status,
    ).toBe(403)
    expect((await call(LUCIA, 'GET', `projects/${id}/company`)).body.codes).toHaveLength(2)
  })

  it('says when the remote reader last published each thing of a project', async () => {
    await publishCompany(createHttpPublishingServer(origin, KEY), warehouse, PERIOD, ['2026-10'])
    const { published } = (await call(PAOLA, 'GET', 'projects/aurora/company')).body
    expect(Number.isNaN(Date.parse(published.timesheets))).toBe(false)
    expect(Number.isNaN(Date.parse(published.orders))).toBe(false)
    expect(Number.isNaN(Date.parse(published.economics))).toBe(false)
  })

  it('lets a delegation fall when who gave it no longer owns the project', async () => {
    await call(PAOLA, 'POST', 'projects/aurora/delegations', { delegate: LUCIA.email })
    expect(await visibleTo(LUCIA)).toEqual(['aurora'])
    // The company system now names another manager for the code.
    await dwsi.exec(
      `UPDATE dwsi.base_project SET projectmanager = 'Luca Bassi' WHERE projectid = '${CODE}'`,
    )

    await publishCompany(createHttpPublishingServer(origin, KEY), warehouse, PERIOD)

    expect(await visibleTo(PAOLA)).toEqual([])
    expect(await visibleTo(LUCIA)).toEqual([])
  })

  it('writes in the audit log what the remote reader was let do', async () => {
    const events = await database.db
      .selectFrom('audit_event')
      .select(['person_id', 'action', 'outcome'])
      .where('person_id', '=', 'remote-reader')
      .execute()
    expect(events.length).toBeGreaterThan(0)
    expect(events.every((event) => event.action === 'project.publish')).toBe(true)
  })

  it('refuses what a remote reader may not say', async () => {
    const send = (path: string, body: object) =>
      fetch(`${origin}/publisher/projects/aurora/${path}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then(async (response) => ({ status: response.status, body: await response.json() }))
    const invalid = { status: 400, body: { error: 'publication_invalid' } }

    expect(await send('owners', { owners: ['non-un-indirizzo'] })).toEqual(invalid)
    expect(await send('owners', {})).toEqual(invalid)
    expect(await send('economics/novembre', { codes: [] })).toEqual(invalid)
    expect(await send('economics/2026-11', { codes: [{ code: CODE }] })).toEqual(invalid)
    // Octo's own settings never come from a remote reader.
    expect(await send('acquisitions/a-1', { source: 'import', mode: 'full' })).toEqual({
      status: 403,
      body: { error: 'access_denied' },
    })
  })
})
