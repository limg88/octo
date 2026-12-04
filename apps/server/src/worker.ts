// The composition root of the worker: the only process that runs the model. It takes the runs
// the server put in line, few at a time, and answers each on a view of its project.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { createTicketLedger } from '@octo/application'
import {
  createClaudeCliRunner,
  createClaudeDeliverableWriter,
  createClaudeMeetingReader,
  createClaudeTodayJudge,
  createClaudeTrackerAdvisor,
  createEnvelopeCipher,
  createFsProjectFiles,
  createFsRunViews,
  createFsWorkFolders,
  createRunscCalculator,
  createS3OriginalStore,
  locateClaude,
  startDeskServer,
} from '@octo/infrastructure'
import {
  createPgSharedProjects,
  createPgTicketEvents,
  openDatabase,
  openRunQueue,
} from '@octo/persistence'
import {
  sectionsOf,
  sharedAdviceOf,
  sharedAskOf,
  sharedDeliverablesOf,
  viewsFolderOf,
} from './asking.ts'
import { runEnvironmentOf, workerConfigOf } from './config.ts'
import { openAiEngineOf, openAiPortsOf } from './openai-engine.ts'
import { serverReadingsOf } from './readings.ts'
import { projectFolderOf } from './today.ts'

const config = workerConfigOf(process.env)
const db = openDatabase(config.databaseUrl)
const queue = await openRunQueue(config.databaseUrl)
const ask = sharedAskOf(db, config.dataFolder, config.budget, queue)

// «Con calcoli» runs in gVisor (A14.8), on the engine of the server alone and only where the
// sandbox is set (OCTO_RUNSC, OCTO_RUNSC_ROOTFS). The CLI keeps no sandbox here: without a work
// folder a question with calculations is refused, as on a computer with no sandbox.
/** Claude Code as the worker starts it: paid by use, with the paths of the system and nothing else. */
const claude = {
  command: locateClaude({
    platform: process.platform,
    env: process.env,
    home: homedir(),
    exists: existsSync,
  }),
  env: runEnvironmentOf(process.env),
  provider: config.provider,
}
// OCTO_ENGINE=openai: the model reads the projects through the tools of the desk, on Postgres.
const engine =
  config.engine === 'openai'
    ? openAiPortsOf(
        openAiEngineOf(db, config.provider),
        config.sandbox === null ? undefined : createRunscCalculator(config.sandbox),
      )
    : {
        agent: createClaudeCliRunner(claude),
        judge: createClaudeTodayJudge(claude),
        reader: createClaudeMeetingReader(claude),
        advisor: createClaudeTrackerAdvisor(claude),
        writer: createClaudeDeliverableWriter(claude),
      }
const run = {
  agent: engine.agent,
  views: createFsRunViews(viewsFolderOf(config.dataFolder)),
}

const projects = createPgSharedProjects(db)
const ledger = createTicketLedger({
  events: createPgTicketEvents(db),
  files: createFsProjectFiles(),
  projectFolder: (projectId) => projectFolderOf(config.dataFolder, projectId),
  clock: { now: () => new Date() },
})

// One worker in the pilot: what was being answered when it last stopped has no one answering it.
const left = await ask.recover()
if (left > 0) console.log(`closed ${left} question(s) a worker left without an outcome`)

const deliverables = sharedDeliverablesOf(db, config.dataFolder, config.budget, queue)
const shown = sectionsOf(db, config.dataFolder)
const advice = sharedAdviceOf(
  db,
  config.dataFolder,
  config.budget,
  queue,
  shown.sections,
  shown.sectionsWith,
)
const advising = {
  advisor: engine.advisor,
  judge: engine.judge,
  reader: engine.reader,
  views: run.views,
}
const unadvised = await advice.recover()
if (unadvised > 0) console.log(`closed ${unadvised} request(s) a worker left without an outcome`)

const sources =
  config.sources.mainKey === null
    ? null
    : serverReadingsOf(
        db,
        config.dataFolder,
        createEnvelopeCipher(config.sources.mainKey),
        config.sources.devEndpoints,
        config.sources.linked,
        config.originals === null ? null : createS3OriginalStore(config.originals),
      )
// The desk a question asks Brainy and Galley through: on this computer alone, opened to each
// question with the tools of who asked and closed with it.
const desk = sources === null ? null : await startDeskServer({ report: console.error })
const consulting =
  sources === null || desk === null ? {} : { desk, tools: sources.questionTools.for }
// The files a calculation leaves wait beside the calculations, never inside a project.
const computing =
  config.engine === 'openai' && config.sandbox !== null
    ? { work: createFsWorkFolders(config.sandbox.workRoot) }
    : {}
const asking = { ...run, ...consulting, ...computing }
const writing = { writer: engine.writer, views: run.views, ...consulting }
await queue.work(config.concurrency, (job) => {
  if (job.kind === 'deliverable') return deliverables.run(job, writing)
  return job.kind === 'advice' ? advice.run(job, advising) : ask.run(job, asking)
})

// The sources are read here too, at their hours, with nobody's computer on.
if (sources === null) console.log('no main key: the sources are not read')
else {
  const { readings, linked } = sources
  await queue.readEvery(config.readingsCron, async () => {
    for (const read of [await readings.readAll(), await linked.readAll()].flat()) {
      console.log(`read ${read.feed}: ${read.outcome} as ${read.by.name}`)
    }
    // What the trackers now say of each ticket enters its history, beside exports and mails.
    for (const project of await projects.all()) {
      await ledger
        .takeRecords(project.id)
        .catch((error: unknown) => console.error('the tickets could not be read', error))
    }
  })
}
console.log(`worker ready, ${config.concurrency} run(s) at a time`)

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void queue
      .stop()
      .then(() => desk?.close())
      .then(() => db.destroy())
      .then(() => process.exit(0))
  })
}
