// The composition root of the worker: the only process that runs the model. It takes the runs
// the server put in line, few at a time, and answers each on a view of its project.
import { createTicketLedger } from '@octo/application'
import {
  createEnvelopeCipher,
  createFsProjectFiles,
  createFsRunViews,
  createFsWorkFolders,
  createLocalDesk,
  createRunscCalculator,
  createS3OriginalStore,
} from '@octo/infrastructure'
import {
  createPgSharedProjects,
  createPgTicketEvents,
  databaseAnswers,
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
import { workerConfigOf } from './config.ts'
import { beating, HEARTBEAT_FILE } from './heartbeat.ts'
import { tellingRuns } from './logging.ts'
import { openAiEngineOf, openAiPortsOf } from './openai-engine.ts'
import { serverReadingsOf } from './readings.ts'
import { readingsReader, requestedReadingsOf } from './requested.ts'
import { projectFolderOf } from './today.ts'

const config = workerConfigOf(process.env)
const db = openDatabase(config.databaseUrl)
const queue = await openRunQueue(config.databaseUrl)
const ask = sharedAskOf(db, config.dataFolder, config.budget, queue)

// The model runs behind an OpenAI-compatible API and reads the projects through the tools of the
// desk, on Postgres; Brainy and Galley are tools of the same loop, in this process (A14.9).
// «Con calcoli» runs in gVisor (A14.8), only where the sandbox is set (OCTO_RUNSC,
// OCTO_RUNSC_ROOTFS): without it a question with calculations is refused.
const localDesk = createLocalDesk({ report: console.error })
const engine = openAiPortsOf(
  openAiEngineOf(db, config.provider, localDesk),
  config.sandbox === null ? undefined : createRunscCalculator(config.sandbox),
)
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
const shared = await projects.all()
const unwritten = await deliverables.recover(shared.map((project) => project.id))
if (unwritten > 0) console.log(`closed ${unwritten} writing(s) a worker left without an outcome`)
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
  glossary: engine.glossary,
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
// The desk a run asks Brainy and Galley through: in this process, opened to each run with the
// tools of who asked and closed with it.
const consulting = sources === null ? {} : { desk: localDesk, tools: sources.questionTools.for }
// The files a calculation leaves wait beside the calculations, never inside a project.
const computing =
  config.sandbox === null ? {} : { work: createFsWorkFolders(config.sandbox.workRoot) }
const asking = { ...run, ...consulting, ...computing }
// The readings the pages ask for are made here, as who asked; one a worker left half way is closed.
const requested = requestedReadingsOf(db, queue)
const reading = readingsReader(sources, projects)
const unread = await requested.recover()
if (unread > 0) console.log(`closed ${unread} reading(s) a worker left without an outcome`)
const writing = { writer: engine.writer, views: run.views, ...consulting }
await queue.work(
  config.concurrency,
  tellingRuns((job) => {
    if (job.kind === 'reading') return requested.run(job, reading)
    if (job.kind === 'deliverable') return deliverables.run(job, writing)
    return job.kind === 'advice' ? advice.run(job, advising) : ask.run(job, asking)
  }),
)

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
// Alive while the database answers: the health check of the container reads this.
const heart = beating(process.env.OCTO_HEARTBEAT_FILE ?? HEARTBEAT_FILE, () => databaseAnswers(db))
console.log(`worker ready, ${config.concurrency} run(s) at a time`)

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    heart.stop()
    void queue
      .stop()
      .then(() => db.destroy())
      .then(() => process.exit(0))
  })
}
