// Several apps can share this address, and caches are shared between them.
// Read, write and delete only names that begin with our own prefix.
const prefix = 'parallel-bellwater-'
const cacheName = prefix + 'df069eee54ff'
const files = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(file => new Request(file, { cache: 'reload' })))))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(
    names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name))
  )).then(() => self.clients.claim()))
})
self.addEventListener('message', event => { if (event.data === 'update') self.skipWaiting() })
self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const home = new URL('./', self.location.href).pathname
  const page = request.mode === 'navigate' && (url.pathname === home || url.pathname === home + 'index.html')
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(page ? './' : request, { ignoreSearch: page }) ?? fetch(request)))
})
