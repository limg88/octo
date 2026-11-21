import type { RunQueue } from '@octo/application'
import { PgBoss } from 'pg-boss'

const QUEUE = 'octo-runs'
/** A run is never tried again by itself: it would spend twice for one question. */
const NO_RETRY = { retryLimit: 0 }

export type Run = { projectId: string; questionId: string }

/**
 * The line of the runs of the model, on pg-boss in the database of the server. The server sends,
 * a worker takes few at a time; who opens it closes it with `stop()`.
 */
export type PgRunQueue = RunQueue & {
  /** Starts taking runs, at most `concurrency` at a time. */
  work(concurrency: number, handler: (run: Run) => Promise<void>): Promise<void>
  stop(): Promise<void>
}

export async function openRunQueue(connectionString: string): Promise<PgRunQueue> {
  const boss = new PgBoss(connectionString)
  // Without a listener an error of the line would stop the process that holds it.
  boss.on('error', (error) => console.error(error))
  await boss.start()
  await boss.createQueue(QUEUE, NO_RETRY)
  return {
    async send(run) {
      await boss.send(QUEUE, run, NO_RETRY)
    },
    async work(concurrency, handler) {
      await boss.work<Run>(QUEUE, { localConcurrency: concurrency }, async (jobs) => {
        for (const job of jobs) await handler(job.data)
      })
    },
    stop: () => boss.stop(),
  }
}
