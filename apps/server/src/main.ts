// The composition root of the server: reads the configuration, opens the database, brings its
// tables up to date and serves the API. Nothing else decides which adapter stands behind a port.
import { createAccessPolicy } from '@octo/application'
import { createAccessTokenVerifier } from '@octo/infrastructure'
import {
  createPgAuditLog,
  createPgMemberships,
  createPgSharedProjects,
  migrate,
  openDatabase,
} from '@octo/persistence'
import { buildApp } from './app.ts'
import { serverConfigOf } from './config.ts'
import { createTodayOnServer } from './today.ts'

const config = serverConfigOf(process.env)
const db = openDatabase(config.databaseUrl)
await migrate(db)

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
  today: createTodayOnServer(config.dataFolder, () => new Date()),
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
