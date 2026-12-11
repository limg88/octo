/** What a person reads in the browser when a sign-in to a service comes back. */
const LINK_DONE_WEB = 'Collegamento riuscito.'
const LINK_DONE_APP = 'Collegamento riuscito. Puoi chiudere questa scheda e tornare a Octo.'
const LINK_FAILED =
  'Il collegamento non è riuscito. Torna a Octo e riprova da «Impostazioni» del progetto.'
/** An id that can be written in an address as it is. */
const PLAIN_ID = /^[\w-]{1,80}$/

export type Return = {
  done: boolean
  /** True when this server serves the web app: the sign-in left from it, in the same tab. */
  web: boolean
  /** The project the sign-in started from, as the browser that started it says. */
  projectId: string | null
}

/** Where the web app shows the settings of a project: where a service is linked from. */
const settingsOf = (projectId: string | null): string =>
  projectId !== null && PLAIN_ID.test(projectId) ? `/progetti/${projectId}/impostazioni` : '/'

/** The page a service leads back to; with the way back to where one was, on the web. */
export function returnPage({ done, web, projectId }: Return): string {
  const words = done ? (web ? LINK_DONE_WEB : LINK_DONE_APP) : LINK_FAILED
  const back = web ? `<p><a href="${settingsOf(projectId)}">Torna a Octo</a></p>` : ''
  return `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Octo</title><body style="font-family:system-ui;margin:3rem"><p>${words}</p>${back}</body></html>`
}
