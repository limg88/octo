// The composition root of the worker: the only process that runs the model. It takes the runs
// the server put in line, few at a time, and answers each on a view of its project.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import {
  createClaudeCliRunner,
  createEnvelopeCipher,
  createFsRunViews,
  locateClaude,
} from '@octo/infrastructure'
import { openDatabase, openRunQueue } from '@octo/persistence'
import { sharedAskOf, viewsFolderOf } from './asking.ts'
import { runEnvironmentOf, workerConfigOf } from './config.ts'
import { serverReadingsOf } from './readings.ts'

const config = workerConfigOf(process.env)
const db = openDatabase(config.databaseUrl)
const queue = await openRunQueue(config.databaseUrl)
const ask = sharedAskOf(db, config.dataFolder, config.budget, queue)

// «Con calcoli» is not offered here: the sandbox keeps a run from writing outside its work folder,
// not from reading the folders of the other projects (docs/prove-arresto.md, S2). Without a work
// folder a question with calculations is refused, as on a computer with no sandbox.
const run = {
  agent: createClaudeCliRunner({
    command: locateClaude({
      platform: process.platform,
      env: process.env,
      home: homedir(),
      exists: existsSync,
    }),
    env: runEnvironmentOf(process.env),
    provider: config.provider,
  }),
  views: createFsRunViews(viewsFolderOf(config.dataFolder)),
}

// One worker in the pilot: what was being answered when it last stopped has no one answering it.
const left = await ask.recover()
if (left > 0) console.log(`closed ${left} question(s) a worker left without an outcome`)

await queue.work(config.concurrency, (job) => ask.run(job, run))

// The sources are read here too, at their hours, with nobody's computer on.
if (config.sources.mainKey === null) console.log('no main key: the sources are not read')
else {
  const { readings } = serverReadingsOf(
    db,
    config.dataFolder,
    createEnvelopeCipher(config.sources.mainKey),
    config.sources.devEndpoints,
  )
  await queue.readEvery(config.readingsCron, async () => {
    for (const { feed, outcome, by } of await readings.readAll()) {
      console.log(`read ${feed}: ${outcome} as ${by.name}`)
    }
  })
}
console.log(`worker ready, ${config.concurrency} run(s) at a time`)

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void queue
      .stop()
      .then(() => db.destroy())
      .then(() => process.exit(0))
  })
}
