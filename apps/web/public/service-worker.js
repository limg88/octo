// The worker that makes Octo installable. It keeps nothing of a project: every page of data is
// asked of the server, and without the network the app says so instead of showing something old.
// Only the shell (the page, its script and its styles) is kept, to open at once.
const SHELL = 'octo-shell-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name !== SHELL).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const address = new URL(event.request.url)
  const ofTheShell =
    event.request.method === 'GET' &&
    address.origin === self.location.origin &&
    !address.pathname.startsWith('/api/') &&
    address.pathname !== '/web-config'
  if (!ofTheShell) return
  // The network first, so that a new version is seen at once; what was kept only without it.
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone()
        if (response.ok) void caches.open(SHELL).then((cache) => cache.put(event.request, copy))
        return response
      })
      // A place of the app is the page itself: without the network, the page that was kept.
      .catch(() =>
        caches
          .match(event.request)
          .then((kept) => kept ?? (event.request.mode === 'navigate' ? caches.match('/') : kept))
          .then((kept) => kept ?? Response.error()),
      ),
  )
})
