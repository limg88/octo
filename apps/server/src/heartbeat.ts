// The sign of life of the worker: nothing listens on it, so its container cannot be asked how
// it is. While what it depends on answers, it touches a file; the health check of the container
// (this file, run as a command) says whether the file is fresh.
import { stat, writeFile } from 'node:fs/promises'

export const HEARTBEAT_FILE = '/tmp/octo-worker.alive'
export const BEAT_EVERY_MS = 15_000
/** Older than this the worker is taken for stuck: a few beats missed. */
const STALE_AFTER_MS = 60_000

/** Touches the file at every beat whose check answers; a check that fails leaves it to age. */
export function beating(
  file: string,
  check: () => Promise<unknown>,
  everyMs: number = BEAT_EVERY_MS,
): { stop(): void } {
  const beat = (): void => {
    void check()
      .then(() => writeFile(file, new Date().toISOString()))
      .catch(() => undefined)
  }
  beat()
  const timer = setInterval(beat, everyMs)
  return { stop: () => clearInterval(timer) }
}

/** True when the file was touched within the time given. */
export async function isBeating(file: string, withinMs: number = STALE_AFTER_MS): Promise<boolean> {
  const touched = await stat(file).then(
    (found) => found.mtimeMs,
    () => null,
  )
  return touched !== null && Date.now() - touched <= withinMs
}

if (import.meta.main) {
  process.exit((await isBeating(process.env.OCTO_HEARTBEAT_FILE ?? HEARTBEAT_FILE)) ? 0 : 1)
}
