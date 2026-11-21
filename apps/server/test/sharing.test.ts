import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  createAccessPolicy,
  createCompany,
  createIngestion,
  createSharing,
  type ServerReadings,
  type SharedDeliverables,
  type SharedPoints,
  type Sharing,
  type TicketChanges,
  type TicketLedger,
  type TodayView,
} from '@octo/application'
import { NO_SOURCES, type Project } from '@octo/domain'
import {
  createAccessTokenVerifier,
  createFsEvidenceContents,
  createFsProjectFiles,
  createFsSourceSettings,
  createHttpSharingServer,
  createJsonSharedLinks,
  sha256Of,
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
  type FakeEntra,
  startFakeEntra,
} from '../../../packages/infrastructure/test/support/fake-entra.ts'
import {
  createTestDatabase,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import { buildApp } from '../src/app.ts'
import { sharedAskOf } from '../src/asking.ts'
import { contentsFolderOf, projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }
const MAIL = '_octo/posta'
const MEETING = '_octo/riunioni/2026-11-19-avanzamento.md'
const FROM_CLIENT = `${MAIL}/2026-11/2026-11-18_0912_collaudo_aaaa1111.md`
const PERSONAL = `${MAIL}/2026-11/2026-11-18_2010_cena-aurora_bbbb2222.md`
const mail = (subject: string, from: string, text: string): string =>
  [
    '---',
    `oggetto: ${JSON.stringify(subject)}`,
    `da: ${JSON.stringify(from)}`,
    'a: "Paola Verdi <pm@example.test>"',
    'cc: ""',
    'data: "2026-11-18T09:12:00.000Z"',
    'cartella: "Posta in arrivo"',
    '---',
    '',
    text,
    '',
  ].join('\n')
/** «Aurora» as a folder of the PM's computer, after its readings. */
const AURORA: Record<string, string> = {
  'wiki/stato.md': '# Stato\n\nLa consegna è fissata al 12 dicembre 2026.\n',
  [MEETING]:
    '# Riunione di avanzamento del 19 novembre 2026\n\nDecisione: il collaudo resta al 14 dicembre.\n',
  [FROM_CLIENT]: mail(
    'Collaudo del modulo ordini',
    'Carla Bianchi <carla.bianchi@cliente.example>',
    'Vi chiedo di anticipare il collaudo al 9 dicembre.',
  ),
  [PERSONAL]: mail(
    'Cena sabato all’Aurora',
    'Marta <marta@personale.example>',
    'Sabato sera ci vediamo al ristorante Aurora?',
  ),
  '_octo/.cronologia/2026-11.jsonl': '{"question":"una domanda mia"}\n',
  '.DS_Store': 'del sistema',
}

describe('a project of a computer, shared on the server', () => {
  let entra: FakeEntra
  let database: TestDatabase
  let app: FastifyInstance
  let dataFolder: string
  let local: string
  let state: string
  let origin: string
  let project: Project
  let sharing: Sharing

  const sharingOf = (person: { email: string }, links = state): Sharing =>
    createSharing({
      links: createJsonSharedLinks(links),
      server: createHttpSharingServer({
        origin: async () => origin,
        token: async () => entra.accessTokenOf(person.email),
      }),
      settings: createFsSourceSettings(),
      files: createFsProjectFiles(),
      hash: sha256Of,
    })
  const onServer = async (sharedId: string): Promise<string[]> =>
    (await createPgAcquisitions(database.db).register(sharedId)).map((evidence) => evidence.path)
  const fromPhone = async (person: { email: string }, sharedId: string, path: string) => {
    const response = await fetch(
      `${origin}/api/projects/${sharedId}/sources?path=${encodeURIComponent(path)}`,
      { headers: { authorization: `Bearer ${entra.accessTokenOf(person.email)}` } },
    )
    return { status: response.status, body: (await response.json()) as { text?: string | null } }
  }

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-condiviso-'))
    state = await mkdtemp(join(tmpdir(), 'octo-stato-'))
    local = join(await mkdtemp(join(tmpdir(), 'octo-locale-')), 'Aurora')
    for (const [path, text] of Object.entries(AURORA)) {
      await mkdir(dirname(join(local, path)), { recursive: true })
      await writeFile(join(local, path), text)
    }
    // The mail of the project: the client's domain is its channel, «Aurora» is only a word.
    await createFsSourceSettings().save(local, {
      ...NO_SOURCES,
      mail: {
        keywords: ['Aurora', '@cliente.example'],
        folders: [],
        excludeSenders: [],
        since: '2026-01-01',
        keepQuoted: false,
        targetFolder: MAIL,
      },
    })
    project = { id: 'p-locale', name: 'Aurora', folder: local, addedAt: '2026-11-01T00:00:00Z' }
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [LUCIA],
      api: API,
    })
    database = await createTestDatabase()
    const contents = createFsEvidenceContents({
      projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
      contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
    })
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
      ingestion: createIngestion({
        acquisitions: createPgAcquisitions(database.db),
        contents,
        ids: { next: () => randomUUID() },
        clock: { now: () => new Date() },
      }),
      ask: sharedAskOf(
        database.db,
        dataFolder,
        { monthlyCapUsd: 1, reservationUsd: 0.1 },
        {
          send: async () => undefined,
        },
      ),
      readings: null as ServerReadings | null,
      tickets: null as TicketChanges | null,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
      company: createCompany({
        projects: createPgSharedProjects(database.db),
        records: createPgCompanyRecords(database.db),
        delegations: createPgDelegations(database.db),
        clock: { now: () => new Date() },
        suffix: () => randomUUID().slice(0, 8),
      }),
      audit: createPgAuditLog(database.db).record,
      publisher: null,
      web: null,
      webFolder: null,
    })
    await app.listen({ host: '127.0.0.1', port: 0 })
    origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
    sharing = sharingOf(PAOLA)
  })

  afterAll(async () => {
    await app.close()
    await database.drop()
    await entra.close()
    for (const folder of [dataFolder, state, dirname(local)]) {
      await rm(folder, { recursive: true, force: true })
    }
  })

  it('sends nothing for a project that is of this computer only', async () => {
    expect(await sharing.view(project)).toEqual({ sharedId: null, proposed: [] })
    expect(await sharing.publish(project)).toBeNull()
    await expect(sharing.shareMail(project, PERSONAL)).rejects.toMatchObject({
      code: 'project_not_shared',
    })
  })

  it('refuses to share without a name and a project code of the company system', async () => {
    await expect(sharing.share(project, [])).rejects.toMatchObject({
      code: 'shared_project_invalid',
    })
    await expect(sharing.share(project, ['AUR-1'])).rejects.toMatchObject({
      code: 'shared_project_invalid',
    })
    expect(await sharing.view(project)).toMatchObject({ sharedId: null })
  })

  it('shares the project: what is of the project goes, what is of the person stays', async () => {
    const shared = await sharing.share(project, ['prj000101'])

    const sharedId = shared.sharedId ?? ''
    expect(sharedId).toMatch(/^aurora-[0-9a-f]{8}$/)
    const there = await onServer(sharedId)
    expect(there).toEqual(
      expect.arrayContaining([
        'wiki/stato.md',
        MEETING,
        FROM_CLIENT,
        '_octo/.impostazioni/sources.json',
      ]),
    )
    // The mail a word alone found, the history of the person and what the system leaves: here.
    expect(there).not.toContain(PERSONAL)
    expect(there.some((path) => path.includes('.cronologia') || path.includes('.DS_Store'))).toBe(
      false,
    )
    expect(shared.published).toMatchObject({ added: there.length, files: there.length })
    expect(shared.proposed).toEqual([
      {
        path: PERSONAL,
        subject: 'Cena sabato all’Aurora',
        from: 'Marta <marta@personale.example>',
      },
    ])
  })

  it('lets a meeting exported by Verbale on the computer be read from a phone', async () => {
    const { sharedId } = await sharing.view(project)

    const read = await fromPhone(PAOLA, sharedId ?? '', MEETING)

    expect(read.status).toBe(200)
    expect(read.body.text).toContain('il collaudo resta al 14 dicembre')
    // The personal mail is not there to read, and who has no role reads nothing.
    expect((await fromPhone(PAOLA, sharedId ?? '', PERSONAL)).body.text).toBeNull()
    expect((await fromPhone(LUCIA, sharedId ?? '', MEETING)).status).toBe(403)
  })

  it('publishes after a reading only what the reading changed, and nothing twice', async () => {
    expect(await sharing.publish(project)).toMatchObject({ files: 0, added: 0, changed: 0 })

    const later = '_octo/riunioni/2026-11-21-collaudo.md'
    await writeFile(join(local, later), '# Riunione del 21 novembre\n\nIl collaudo è confermato.\n')
    await writeFile(join(local, 'wiki/stato.md'), '# Stato\n\nConsegna confermata.\n')

    expect(await sharing.publish(project)).toMatchObject({ files: 2, added: 1, changed: 1 })
    const { sharedId } = await sharing.view(project)
    expect((await fromPhone(PAOLA, sharedId ?? '', later)).body.text).toContain('confermato')
  })

  it('sends a mail the rules found by a word only when the PM says so', async () => {
    const view = await sharing.shareMail(project, PERSONAL)

    expect(view.proposed).toEqual([])
    expect(await onServer(view.sharedId ?? '')).toContain(PERSONAL)
  })

  it('knows a mail by what its file is: moved elsewhere, or with its settings gone, it still waits', async () => {
    const moved = 'archivio/vecchia-posta/cena.md'
    await mkdir(dirname(join(local, moved)), { recursive: true })
    await writeFile(join(local, moved), AURORA[PERSONAL] ?? '')

    expect((await sharing.view(project)).proposed.map((one) => one.path)).toEqual([moved])
    await sharing.publish(project)
    const { sharedId } = await sharing.view(project)
    expect(await onServer(sharedId ?? '')).not.toContain(moved)

    // The settings of the mail are taken away: no mail goes by itself, not even the client's.
    const settings = createFsSourceSettings()
    const before = await settings.load(local)
    await settings.save(local, { ...before, mail: null })
    const later = `${MAIL}/2026-11/2026-11-21_1000_dal-cliente_cccc3333.md`
    await writeFile(join(local, later), AURORA[FROM_CLIENT] ?? '')
    expect((await sharing.view(project)).proposed.map((one) => one.path).sort()).toEqual(
      [FROM_CLIENT, later, moved].sort(),
    )
    await settings.save(local, before)
    await rm(join(local, moved))
    await rm(join(local, later))
  })

  it('makes of who shares the first owner, and gives each code to one project only', async () => {
    const { sharedId } = await sharing.view(project)
    const owners = await database.db
      .selectFrom('project_owner')
      .select('email')
      .where('project_id', '=', sharedId ?? '')
      .execute()
    expect(owners).toEqual([{ email: PAOLA.email }])
    // Nobody is asked whether they may share: who did is written.
    const made = await database.db
      .selectFrom('audit_event')
      .select(['person_id', 'action'])
      .where('project_id', '=', sharedId ?? '')
      .where('action', '=', 'project.configure')
      .execute()
    expect(made[0]).toEqual({ person_id: PAOLA.id, action: 'project.configure' })

    // Another person, another computer: the same code is taken.
    const other = await mkdtemp(join(tmpdir(), 'octo-stato-altro-'))
    await expect(sharingOf(LUCIA, other).share(project, ['PRJ000101'])).rejects.toMatchObject({
      code: 'project_code_taken',
    })
    await rm(other, { recursive: true, force: true })
    expect(await readFile(join(state, 'condivisi.json'), 'utf8')).toContain(sharedId ?? '-')
  })
})
