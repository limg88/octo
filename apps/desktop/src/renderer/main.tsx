import {
  App,
  createBridgedFetch,
  createCombinedApi,
  createHttpApi,
  type OctoApi,
  type ServerBridge,
} from '@octo/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@octo/ui/styles.css'

declare global {
  interface Window {
    octo: OctoApi
    octoServer: ServerBridge
  }
}

/**
 * The api of the window: the one of this computer and, where the organization has a server, the
 * projects shared there beside the local ones. Who is signed in is the same for both, and the
 * token for the server stays in the main process.
 */
async function apiOfWindow(): Promise<OctoApi> {
  const origin = await window.octoServer.origin()
  if (!origin.ok || origin.value === null) return window.octo
  const server = createHttpApi({
    origin: '',
    fetch: createBridgedFetch(window.octoServer),
    open: (address) => window.open(address, '_blank', 'noopener'),
    // The main process signs the calls: here the token is only a mark that somebody is in.
    signIn: {
      token: () => 'held-by-the-main-process',
      start: async () => undefined,
      complete: async () => null,
      signOut: () => undefined,
      adopt: async () => true,
      onEnded: () => () => undefined,
      failure: () => null,
    },
  })
  return createCombinedApi(window.octo, server)
}

const root = document.getElementById('root')
if (root) {
  const view = createRoot(root)
  void apiOfWindow().then((api) =>
    view.render(
      <StrictMode>
        <App api={api} />
      </StrictMode>,
    ),
  )
}
