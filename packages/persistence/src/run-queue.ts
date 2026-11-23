import type { RunQueue } from '@octo/application'
import { PgBoss } from 'pg-boss'

const QUEUE = 'octo-runs'
const READINGS = 'octo-readings'
/** A run is never tried again by itself: it would spend twice for one question. */
const NO_RETRY = { retryLimit: 0 }

export type Run = { projectId: string; questionId: string; kind?: 'ask' | 'deliverable' | 'advice' }

/**
 * The line of the runs of the model, on pg-boss in the database of the server. The server sends,
 * a worker takes few at a time; who opens it closes it with `stop()`.
 */
export type PgRunQueue = RunQueue & {
  /** Starts taking runs, at most `concurrency` at a time. */
  work(concurrency: number, handler: (run: Run) => Promise<void>): Promise<void>
  /** Reads the sources when the cron line says, one reading at a time. */
  readEvery(cron: string, read: () => Promise<void>): Promise<void>
  /** Asks for a reading of the sources now, without waiting for its hour. */
  readNow(): Promise<void>
  stop(): Promise<void>
}

export async function openRunQueue(connectionString: string): Promise<PgRunQueue> {
  const boss = new PgBoss(connectionString)
  // Without a listener an error of the line would stop the process that holds it.
  boss.on('error', (error) => console.error(error))
  await boss.start()
  await boss.createQueue(QUEUE, NO_RETRY)
  await boss.createQueue(READINGS, NO_RETRY)
  return {
    async send(run) {
      await boss.send(QUEUE, run, NO_RETRY)
    },
    async work(concurrency, handler) {
      await boss.work<Run>(QUEUE, { localConcurrency: concurrency }, async (jobs) => {
        for (const job of jobs) await handler(job.data)
      })
    },
    async readEvery(cron, read) {
      await boss.schedule(READINGS, cron)
      await boss.work(READINGS, { localConcurrency: 1 }, async () => read())
    },
    async readNow() {
      await boss.send(READINGS, null, NO_RETRY)
    },
    stop: () => boss.stop(),
  }
}
