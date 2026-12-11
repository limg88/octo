// The web app: the interface of Octo in a browser, served by the server it talks to.
import {
  App,
  browserAddresses,
  createHttpApi,
  createWebSignIn,
  SERVED_BY_SERVER,
  saveFile,
  sayServerWords,
  type TabChannel,
  type WebSignInConfig,
} from '@octo/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@octo/ui/styles.css'

const HERE = window.location.origin
const TABS_CHANNEL = 'octo.session'

/** The tabs of this site in this browser, where the browser lets them talk to each other. */
function tabsOfSite(): TabChannel | null {
  if (typeof BroadcastChannel !== 'function') return null
  const channel = new BroadcastChannel(TABS_CHANNEL)
  return {
    post: (message) => channel.postMessage(message),
    listen: (handler) => channel.addEventListener('message', (event) => handler(event.data)),
  }
}

async function start(): Promise<void> {
  const tabs = tabsOfSite()
  const config = (await fetch('/web-config').then((response) => response.json())) as WebSignInConfig
  const signIn = createWebSignIn({
    config,
    redirectUri: `${HERE}/`,
    storage: window.sessionStorage,
    fetch: (input, init) => window.fetch(input, init),
    leave: (address) => window.location.assign(address),
    here: () => window.location.pathname,
    ...(tabs ? { tabs } : {}),
  })
  // Back from the sign-in: the code leaves the address bar as soon as it is used, or refused.
  const shown = await signIn.complete(window.location.href).catch(() => `${HERE}/`)
  if (shown !== null) window.history.replaceState(null, '', shown)
  // A tab opened beside one that is signed in asks it for the token: nobody signs in twice.
  await signIn.adopt()

  const api = createHttpApi({
    origin: '',
    signIn,
    fetch: (input, init) => window.fetch(input, init),
    open: (address) => window.open(address, '_blank', 'noopener'),
    kept: window.localStorage,
    save: saveFile,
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
