// What the server and the worker write in their logs: enough for who runs the host to follow a
// request or a run, and never what a person asked, a credential or a code of a sign-in.
import type { Run } from '@octo/persistence'

const MS_PER_SECOND = 1000

type LoggedRequest = {
  method: string
  url: string
  host: string | undefined
  remoteAddress: string | undefined
}

/**
 * A request as the log keeps it: its address stops at the question mark, because a sign-in
 * (the organization's, Brainy's, Galley's) comes back with its code after it.
 */
export function loggedRequest(request: {
  method: string
  url: string
  host?: string
  ip?: string
}): LoggedRequest {
  return {
    method: request.method,
    url: request.url.split('?')[0] ?? '',
    host: request.host,
    remoteAddress: request.ip,
  }
}

/**
 * The handler of the runs, telling the log which run started, how it ended and how long it
 * took: its kind, its id and its project, never what was asked or answered.
 */
export function tellingRuns(
  handler: (run: Run) => Promise<void>,
  say: (line: string) => void = console.log,
  now: () => number = Date.now,
): (run: Run) => Promise<void> {
  return async (run) => {
    const which = `run ${run.kind ?? 'ask'} ${run.questionId} of ${run.projectId}`
    const started = now()
    const seconds = (): number => (now() - started) / MS_PER_SECOND
    say(`${which}: started`)
    try {
      await handler(run)
    } catch (error) {
      say(`${which}: failed in ${seconds()}s (${error instanceof Error ? error.name : 'error'})`)
      throw error
    }
    say(`${which}: ended in ${seconds()}s`)
  }
}
