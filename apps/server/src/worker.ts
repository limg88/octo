// The composition root of the worker: the only process that runs the model. It takes the runs
// the server put in line, few at a time, and answers each on a view of its project.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import {
  createClaudeCliRunner,
  createFsRunViews,
  createFsWorkFolders,
  locateClaude,
} from '@octo/infrastructure'
import { openDatabase, openRunQueue } from '@octo/persistence'
import { sharedAskOf, viewsFolderOf, workFolderOf } from './asking.ts'
import { workerConfigOf } from './config.ts'

const config = workerConfigOf(process.env)
const db = openDatabase(config.databaseUrl)
const queue = await openRunQueue(config.databaseUrl)
const ask = sharedAskOf(db, config.dataFolder, config.budget, queue)

const agent = createClaudeCliRunner({
  command: locateClaude({
    platform: process.platform,
    env: process.env,
    home: homedir(),
    exists: existsSync,
  }),
  env: process.env,
  provider: config.provider,
  interpreter: config.interpreter,
})
const run = {
  agent,
  views: createFsRunViews(viewsFolderOf(config.dataFolder)),
  // Calculations need the interpreter and the sandbox: without the first none is offered, and
  // without the second the run itself refuses.
  ...(config.interpreter === null
    ? {}
    : { work: createFsWorkFolders(workFolderOf(config.dataFolder)) }),
}

// One worker in the pilot: what was being answered when it last stopped has no one answering it.
const left = await ask.recover()
if (left > 0) console.log(`closed ${left} question(s) a worker left without an outcome`)

await queue.work(config.concurrency, (job) => ask.run(job, run))
console.log(`worker ready, ${config.concurrency} run(s) at a time`)

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void queue
      .stop()
      .then(() => db.destroy())
      .then(() => process.exit(0))
  })
}
