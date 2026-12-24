// Keeps the app working offline. It only ever touches its own caches, because other apps share this address.
const CACHE = 'proof-app-cdb4446f20dc', FILES = ["./","./assets/index-B3w5dsMR.css","./assets/index-DAWlKJFF.js","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/newsreader-latin-ext-wght-normal-C-3rgBeH.woff2","./assets/newsreader-latin-wght-normal-CCVVNp6i.woff2","./assets/newsreader-vietnamese-wght-normal-Czsa-EzN.woff2","./icon-180.png","./icon-192.png","./icon-512.png","./icon-maskable.png","./icon.svg","./licenses.txt","./manifest.webmanifest","./version.json"]
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(all => Promise.all(all.filter(k => k.startsWith('proof-app-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting() })
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)))
})
