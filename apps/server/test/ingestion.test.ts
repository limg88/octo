import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  type Company,
  createAccessPolicy,
  createIngestion,
  createSharedPoints,
  type SharedAsk,
  type SharedDeliverables,
  type TicketLedger,
  type TodayView,
} from '@octo/application'
import { IMPORT_SOURCE } from '@octo/domain'
import {
  createAccessTokenVerifier,
  createFsEvidenceContents,
  createFsProjectProjection,
  createHttpIngestionClient,
  importProject,
  linkedPaths,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAuditLog,
  createPgMemberships,
  createPgSharedProjects,
  createPgSharedRecords,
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
import { contentsFolderOf, projectFolderOf } from '../src/today.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const API = { audience: 'octo-api-test', scope: 'api://octo-api-test/octo.access' }
const PAOLA = { id: 'u-paola', name: 'Paola Verdi', email: 'pm@example.test' }
const MARCO = { id: 'u-marco', name: 'Marco Neri', email: 'marco@example.test' }
const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno', email: 'lucia@example.test' }

/** «Aurora» as a folder of a computer: sources, a link that holds, one that does not. */
const AURORA: Record<string, string> = {
  'wiki/stato.md':
    '# Stato\n\nVedi i [rischi](../_octo/rischi.md) e la [riunione](riunioni/kickoff.md).\n',
  'wiki/riunioni/kickoff.md':
    '# Kickoff\n\nTorna allo [stato](../stato.md#oggi) o al [sito](https://example.com).\n',
  '_octo/rischi.md': '# Rischi\n\nNessuno. Vedi [perduto](perduto.md).\n',
  'dati/ore.csv': 'persona,ore\nAnna,8\n',
}

describe('the ingestion over HTTP, on Postgres and on the disk of the server', () => {
  let entra: FakeEntra
  let database: TestDatabase
  let app: FastifyInstance
  let origin: string
  let dataFolder: string
  let local: string

  const clientOf = (email?: string) =>
    createHttpIngestionClient({
      origin,
      projectId: 'aurora',
      token: () => entra.accessTokenOf(email),
    })
  const onServer = (path: string) =>
    readFile(join(projectFolderOf(dataFolder, 'aurora'), path), 'utf8')

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-ingest-'))
    local = join(await mkdtemp(join(tmpdir(), 'octo-local-')), 'Aurora')
    for (const [path, text] of Object.entries(AURORA)) {
      await mkdir(dirname(join(local, path)), { recursive: true })
      await writeFile(join(local, path), text)
    }
    await writeFile(join(local, '.DS_Store'), 'del sistema')
    await symlink(tmpdir(), join(local, 'verso-fuori'))
    entra = await startFakeEntra({
      tenantId: TENANT,
      clientId: 'octo-test',
      person: PAOLA,
      others: [MARCO, LUCIA],
      api: API,
    })
    database = await createTestDatabase()
    await seedProject(database.db, {
      id: 'aurora',
      name: 'Aurora',
      codes: [],
      owners: [PAOLA.email, LUCIA.email],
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
      points: createSharedPoints({
        records: createPgSharedRecords(database.db),
        projection: createFsProjectProjection((projectId) =>
          projectFolderOf(dataFolder, projectId),
        ),
        clock: { now: () => new Date() },
      }),
      ingestion: createIngestion({
        acquisitions: createPgAcquisitions(database.db),
        contents: createFsEvidenceContents({
          projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
          contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
        }),
        ids: { next: () => randomUUID() },
        clock: { now: () => new Date() },
      }),
      ask: {} as SharedAsk,
      readings: null,
      tickets: null,
      company: {} as Company,
      ledger: {} as TicketLedger,
      deliverables: {} as SharedDeliverables,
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
    await rm(dirname(local), { recursive: true, force: true })
  })

  it('imports a project: the same files with the same contents, and says the link that leads nowhere', async () => {
    const report = await importProject({ folder: local, client: clientOf() })

    expect(report).toMatchObject({
      files: 4,
      outcome: { added: 4, changed: 0, unchanged: 0 },
      mismatched: [],
      brokenLinks: [{ from: '_octo/rischi.md', to: '_octo/perduto.md' }],
      skipped: [],
    })
    expect(await onServer('wiki/stato.md')).toBe(AURORA['wiki/stato.md'])
    expect(await onServer('dati/ore.csv')).toBe(AURORA['dati/ore.csv'])
    await expect(onServer('.DS_Store')).rejects.toThrow()
  })

  it('does not duplicate when the import is repeated: the same acquisition, the same register', async () => {
    const client = clientOf()
    const before = await client.register()
    // The register says which source brought each file: what may be done with it depends on it.
    expect(before.every((evidence) => evidence.source === IMPORT_SOURCE)).toBe(true)

    const again = await importProject({ folder: local, client })

    expect(again.outcome).toEqual({ added: 4, changed: 0, unchanged: 0 })
    expect(await client.register()).toEqual(before)
    const acquisitions = await database.db.selectFrom('acquisition').select('id').execute()
    expect(acquisitions).toHaveLength(1)
  })

  it('adds a revision only for what changed, and keeps what was there before', async () => {
    const client = clientOf()
    const before = new Map((await client.register()).map((evidence) => [evidence.path, evidence]))
    await writeFile(join(local, 'wiki/stato.md'), '# Stato\n\nCambiato.\n')
    await writeFile(join(local, 'nuovo.md'), '# Nuovo\n')

    const report = await importProject({ folder: local, client })

    expect(report.outcome).toEqual({ added: 1, changed: 1, unchanged: 3 })
    const after = new Map((await client.register()).map((evidence) => [evidence.path, evidence]))
    expect(after.get('wiki/stato.md')).toMatchObject({
      id: before.get('wiki/stato.md')?.id,
      revision: 2,
    })
    expect(after.get('dati/ore.csv')).toEqual(before.get('dati/ore.csv'))
    expect(await onServer('wiki/stato.md')).toBe('# Stato\n\nCambiato.\n')
    // The content replaced is still kept, under what it is, outside the folder of the project.
    const replaced = before.get('wiki/stato.md')?.sha256 ?? ''
    expect(await readFile(join(contentsFolderOf(dataFolder, 'aurora'), replaced), 'utf8')).toBe(
      AURORA['wiki/stato.md'],
    )
  })

  it('takes nothing from who has no role on the project', async () => {
    await expect(importProject({ folder: local, client: clientOf(MARCO.email) })).rejects.toThrow(
      'the server refused: access_denied',
    )
  })

  it('refuses what is not an acquisition, and says what it does not know', async () => {
    const token = entra.accessTokenOf()
    const call = (
      method: 'PUT' | 'POST',
      path: string,
      payload: unknown,
      type = 'application/json',
    ) =>
      app.inject({
        method,
        url: `/api/projects/aurora/acquisitions/${path}`,
        headers: { authorization: `Bearer ${token}`, 'content-type': type },
        payload: payload as string,
      })

    const badOpening = await call('PUT', 'x-1', { source: 'import' })
    const notBytes = await call('PUT', 'x-1/parts?path=a.md&sha256=abc', { a: 1 })
    const unknown = await call('POST', 'mai-aperta/confirm', { parts: [] })
    const noParts = await call('POST', 'x-1/confirm', { parti: [] })

    expect([badOpening.statusCode, badOpening.json()]).toEqual([
      400,
      { error: 'acquisition_invalid' },
    ])
    expect(notBytes.statusCode).toBe(400)
    expect([unknown.statusCode, unknown.json()]).toEqual([404, { error: 'acquisition_not_found' }])
    expect(noParts.statusCode).toBe(400)
  })

  it('keeps the acquisitions of a project apart from those of another with the same id', async () => {
    await seedProject(database.db, {
      id: 'boreale',
      name: 'Boreale',
      codes: [],
      owners: [PAOLA.email],
    })
    const boreale = createHttpIngestionClient({
      origin,
      projectId: 'boreale',
      token: () => entra.accessTokenOf(),
    })
    const content = new TextEncoder().encode('di Boreale')
    const part = { path: 'nota.md', sha256: createHash('sha256').update(content).digest('hex') }
    const aurora = clientOf()
    await aurora.open('stesso-id', { source: 'lettore', mode: 'partial' })

    await boreale.open('stesso-id', { source: 'lettore', mode: 'partial' })
    await boreale.upload('stesso-id', part, content)
    await boreale.confirm('stesso-id', [part])

    expect((await boreale.register()).map((evidence) => evidence.path)).toEqual(['nota.md'])
    expect((await aurora.register()).some((evidence) => evidence.path === 'nota.md')).toBe(false)
    await expect(aurora.confirm('stesso-id', [part])).rejects.toThrow('acquisition_incomplete')
  })

  it('does not let a source that is not an import write what Octo is configured with', async () => {
    const client = clientOf()
    const content = new TextEncoder().encode('{}')
    const sha256 = createHash('sha256').update(content).digest('hex')
    await client.open('x-3', { source: 'lettore', mode: 'partial' })

    await expect(
      client.upload('x-3', { path: '_octo/.impostazioni/sources.json', sha256 }, content),
    ).rejects.toThrow('acquisition_invalid')
    const direct = await app.inject({
      method: 'PUT',
      url: '/api/projects/aurora/acquisitions/x-4',
      headers: { authorization: `Bearer ${entra.accessTokenOf()}` },
      payload: { source: 'import', mode: 'full' },
    })
    expect([direct.statusCode, direct.json()]).toEqual([403, { error: 'access_denied' }])
  })

  it('answers 409 to a confirmation that names a part never sent', async () => {
    const client = clientOf()
    await client.open('x-2', { source: 'prova', mode: 'partial' })

    await expect(
      client.confirm('x-2', [{ path: 'manca.md', sha256: 'a'.repeat(64) }]),
    ).rejects.toThrow('acquisition_incomplete')
  })

  it('reads the links of a Markdown text from where its file is', () => {
    const text =
      '[a](b.md) [c](../c.md "titolo") [d](/radice.md) [e](<con spazio.md>) [f](#qui) [g](mailto:x@y.z) [h](%C3%A0.md) [i](%E0.md)'

    expect(linkedPaths(text, 'wiki/pagina.md')).toEqual([
      'wiki/b.md',
      'c.md',
      'radice.md',
      'wiki/con spazio.md',
      'wiki/à.md',
      'wiki/%E0.md',
    ])
  })

  describe('the open points two people of the project write', () => {
    type Page = { pointVersions: Record<string, number> }
    type Line = {
      version: number
      author: { name: string }
      how: string
      over: { name: string } | null
    }
    const as =
      (email: string | undefined) =>
      async (method: 'GET' | 'POST' | 'PATCH', path: string, payload?: object) => {
        const response = await app.inject({
          method,
          url: `/api/projects/aurora/open-points${path}`,
          headers: { authorization: `Bearer ${entra.accessTokenOf(email)}` },
          ...(payload ? { payload } : {}),
        })
        return { status: response.statusCode, body: response.json() as unknown }
      }
    const paola = as(undefined)
    const lucia = as(LUCIA.email)
    let id: string

    it('opens a point at version 1, written also as a text of the project', async () => {
      const opened = await paola('POST', '', { title: 'Chiedere le credenziali al cliente' })

      expect(opened.status).toBe(200)
      id = Object.keys((opened.body as Page).pointVersions)[0] ?? ''
      expect((opened.body as Page).pointVersions[id]).toBe(1)
      expect(await onServer('_octo/progetto/open-point.md')).toContain('Chiedere le credenziali')
    })

    it('shows the conflict to who writes on a version somebody else replaced, and writes nothing', async () => {
      await paola('PATCH', `/${id}`, { change: { owner: 'Rossi' }, expected: 1 })

      const refused = await lucia('PATCH', `/${id}`, { change: { state: 'resolved' }, expected: 1 })

      expect(refused.status).toBe(409)
      expect(refused.body).toMatchObject({
        error: 'conflict',
        conflict: {
          id,
          theirs: {
            version: 2,
            author: { name: 'Paola Verdi' },
            value: { owner: 'Rossi', state: 'open' },
          },
          mine: { owner: 'Rossi', state: 'resolved' },
        },
      })
    })

    it('keeps in the history who chose which version', async () => {
      const resolving = { change: { state: 'resolved' }, expected: 2, resolving: true }
      const mine = await lucia('PATCH', `/${id}`, resolving)
      const stale = await paola('PATCH', `/${id}`, { change: { owner: 'Bianchi' }, expected: 2 })
      const kept = await paola('POST', `/${id}/kept`, { version: 3 })

      expect([mine.status, stale.status, kept.status]).toEqual([200, 409, 200])
      const history = (await paola('GET', `/${id}/history`)).body as Line[]
      expect(
        history.map((line) => [line.version, line.author.name, line.how, line.over?.name ?? null]),
      ).toEqual([
        [1, 'Paola Verdi', 'written', null],
        [2, 'Paola Verdi', 'written', null],
        [3, 'Lucia Bruno', 'chose_mine', 'Paola Verdi'],
        [3, 'Paola Verdi', 'chose_theirs', 'Lucia Bruno'],
      ])
    })

    it('takes nothing from who has no role, and refuses what is not a change', async () => {
      const marco = as(MARCO.email)

      expect((await marco('PATCH', `/${id}`, { change: {}, expected: 3 })).status).toBe(403)
      expect((await marco('GET', `/${id}/history`)).status).toBe(403)
      const wrong = await paola('PATCH', `/${id}`, { change: { state: 'chiuso' }, expected: 3 })
      expect([wrong.status, wrong.body]).toEqual([400, { error: 'open_point_invalid' }])
      expect((await paola('POST', '', { titolo: 'x' })).status).toBe(400)
    })
  })
})
