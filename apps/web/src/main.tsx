// The web app: the interface of Octo in a browser, served by the server it talks to.
import {
  App,
  browserAddresses,
  createHttpApi,
  createWebSignIn,
  SERVED_BY_SERVER,
  sayServerWords,
  type WebSignInConfig,
} from '@octo/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@octo/ui/styles.css'

const HERE = window.location.origin

async function start(): Promise<void> {
  const config = (await fetch('/web-config').then((response) => response.json())) as WebSignInConfig
  const signIn = createWebSignIn({
    config,
    redirectUri: `${HERE}/`,
    storage: window.sessionStorage,
    fetch: (input, init) => window.fetch(input, init),
    leave: (address) => window.location.assign(address),
    here: () => window.location.pathname,
  })
  // Back from the sign-in: the code leaves the address bar as soon as it is used, or refused.
  const shown = await signIn.complete(window.location.href).catch(() => `${HERE}/`)
  if (shown !== null) window.history.replaceState(null, '', shown)

  const api = createHttpApi({
    origin: '',
    signIn,
    fetch: (input, init) => window.fetch(input, init),
    open: (address) => window.open(address, '_blank', 'noopener'),
    kept: window.localStorage,
  })
  // Here every project is of the server: who evaluates is its model, and the texts say so.
  sayServerWords()
  const root = document.getElementById('root')
  if (root) {
    createRoot(root).render(
      <StrictMode>
        <App api={api} served={SERVED_BY_SERVER} addresses={browserAddresses(window)} />
      </StrictMode>,
    )
  }
}

void start()
// Installable: the browser asks for a worker that answers when the network does not.
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/service-worker.js')
