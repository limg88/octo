// The composition root of the server: reads the configuration, opens the database, brings its
// tables up to date and serves the API. Nothing else decides which adapter stands behind a port.
import { randomUUID } from 'node:crypto'
import { createAccessPolicy, createIngestion, createSharedPoints } from '@octo/application'
import {
  createAccessTokenVerifier,
  createFsEvidenceContents,
  createFsProjectProjection,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAuditLog,
  createPgMemberships,
  createPgSharedProjects,
  createPgSharedRecords,
  migrate,
  openDatabase,
} from '@octo/persistence'
import { buildApp } from './app.ts'
import { serverConfigOf } from './config.ts'
import { contentsFolderOf, createTodayOnServer, projectFolderOf } from './today.ts'

const config = serverConfigOf(process.env)
const db = openDatabase(config.databaseUrl)
await migrate(db)

const clock = { now: () => new Date() }
const points = createSharedPoints({
  records: createPgSharedRecords(db),
  projection: createFsProjectProjection((projectId) =>
    projectFolderOf(config.dataFolder, projectId),
  ),
  clock,
})

const app = buildApp({
  verify: createAccessTokenVerifier({
    config: config.access,
    allowLoopbackAuthority: config.allowLoopbackAuthority,
  }),
  policy: createAccessPolicy({
    memberships: createPgMemberships(db),
    audit: createPgAuditLog(db),
    now: () => new Date(),
  }),
  projects: createPgSharedProjects(db),
  today: createTodayOnServer(
    config.dataFolder,
    clock.now,
    async (projectId) => (await points.view(projectId)).register,
  ),
  points,
  ingestion: createIngestion({
    acquisitions: createPgAcquisitions(db),
    contents: createFsEvidenceContents({
      projectFolder: (projectId) => projectFolderOf(config.dataFolder, projectId),
      contentsFolder: (projectId) => contentsFolderOf(config.dataFolder, projectId),
    }),
    ids: { next: () => randomUUID() },
    clock: { now: () => new Date() },
  }),
  web: config.web,
  webFolder: config.webFolder,
  logger: true,
})

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void app
      .close()
      .then(() => db.destroy())
      .then(() => process.exit(0))
  })
}

await app.listen({ host: config.host, port: config.port })
