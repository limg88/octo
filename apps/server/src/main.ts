// The composition root of the server: reads the configuration, opens the database, brings its
// tables up to date and serves the API. Nothing else decides which adapter stands behind a port.

import { randomUUID } from 'node:crypto'
import {
  createAccessPolicy,
  createCompany,
  createEngineSettings,
  createIngestion,
  createServerAdmins,
  createTicketLedger,
} from '@octo/application'
import { nextCronTime } from '@octo/domain'
import {
  createAccessTokenVerifier,
  createChatClient,
  createEnvelopeCipher,
  createFsEvidenceContents,
  createFsProjectFiles,
  createS3OriginalStore,
  createWorkerTextExtractor,
  EXTRACT_WORKER_URL,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAuditLog,
  createPgCompanyRecords,
  createPgDelegations,
  createPgEngineSettings,
  createPgKeptDocuments,
  createPgMemberships,
  createPgPersonPreferences,
  createPgProjectRules,
  createPgSharedProjects,
  createPgTicketEvents,
  migrate,
  openDatabase,
  openRunQueue,
} from '@octo/persistence'
import { agentStatusOf } from './agent-status.ts'
import { buildApp } from './app.ts'
import { sectionsOf, sharedAdviceOf, sharedAskOf, sharedDeliverablesOf } from './asking.ts'
import { serverConfigOf } from './config.ts'
import { archiveImporter, uploadKeeper } from './import-folder.ts'
import { serverReadingsOf } from './readings.ts'
import { requestedReadingsOf } from './requested.ts'
import { SERVER_OWNER } from './server-kept.ts'
import { contentsFolderOf, projectFolderOf } from './today.ts'

const ID_SUFFIX_CHARS = 8
const config = serverConfigOf(process.env)
const db = openDatabase(config.databaseUrl)
await migrate(db)
const queue = await openRunQueue(config.databaseUrl)

const clock = { now: () => new Date() }
const { points, sections, sectionsWith } = sectionsOf(db, config.dataFolder)

const originals = config.originals === null ? null : createS3OriginalStore(config.originals)
const sources =
  config.sources.mainKey === null
    ? null
    : serverReadingsOf(
        db,
        config.dataFolder,
        createEnvelopeCipher(config.sources.mainKey),
        config.sources.devEndpoints,
        config.sources.linked,
        originals,
      )

const audit = createPgAuditLog(db)
const company = createCompany({
  projects: createPgSharedProjects(db),
  records: createPgCompanyRecords(db),
  delegations: createPgDelegations(db),
  clock,
  suffix: () => randomUUID().slice(0, ID_SUFFIX_CHARS),
})

const app = buildApp({
  verify: createAccessTokenVerifier({
    config: config.access,
    allowLoopbackAuthority: config.allowLoopbackAuthority,
  }),
  policy: createAccessPolicy({
    memberships: createPgMemberships(db),
    audit,
    now: () => new Date(),
  }),
  projects: createPgSharedProjects(db),
  today: (person, shared) => sections(person, shared).today(),
  sections,
  points,
  ask: sharedAskOf(db, config.dataFolder, config.budget, queue, originals),
  deliverables: sharedDeliverablesOf(db, config.dataFolder, config.budget, queue),
  advice: sharedAdviceOf(db, config.dataFolder, config.budget, queue, sections, sectionsWith),
  rules: createPgProjectRules(db),
  admins: createServerAdmins(config.engine.admins),
  preferences: createPgPersonPreferences(db),
  serverKept: createPgKeptDocuments(db, SERVER_OWNER),
  agentStatus: () =>
    agentStatusOf({
      load: () => createPgEngineSettings(db).load(),
      provider: config.engine.provider !== null,
    })(config.engine.computes),
  importArchive: archiveImporter(db, config.dataFolder, originals),
  uploads: uploadKeeper(db, config.dataFolder, originals),
  extractor: createWorkerTextExtractor(EXTRACT_WORKER_URL),
  engine: createEngineSettings({
    store: createPgEngineSettings(db),
    catalog: config.engine.provider === null ? null : createChatClient(config.engine.provider),
    admins: config.engine.admins,
    report: (error) => console.error(error),
  }),
  readings: sources?.readings ?? null,
  nextReading: () => (sources ? nextCronTime(config.readingsCron, new Date()) : null),
  tickets: sources?.tickets ?? null,
  linked: sources?.linked ?? null,
  people: sources?.people ?? null,
  trackerNow: sources?.trackerNow ?? null,
  requested: requestedReadingsOf(db, queue),
  company,
  ledger: createTicketLedger({
    events: createPgTicketEvents(db),
    files: createFsProjectFiles(),
    projectFolder: (projectId) => projectFolderOf(config.dataFolder, projectId),
    clock,
  }),
  audit: audit.record,
  publisher:
    config.publisherKey === null ? null : { key: config.publisherKey, record: audit.record },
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
      .then(() => queue.stop())
      .then(() => db.destroy())
      .then(() => process.exit(0))
  })
}

await app.listen({ host: config.host, port: config.port })
