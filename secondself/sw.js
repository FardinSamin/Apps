/* Keeps the app itself available offline. It never sees or stores journal content. */
const CACHE = 'secondself-d5eb8b19f25b'
const FILES = ["./","assets/atkinson-hyperlegible-next-latin-ext-wght-normal-C6vrW8VD.woff2","assets/atkinson-hyperlegible-next-latin-wght-normal-BcXVPD7q.woff2","assets/index-BKWOiYnZ.js","assets/index-PffdymPF.css","assets/sample-journal-DJrmBAbs.js","icon-192.png","icon-512.png","icon.svg","index.html","licenses.txt","manifest.webmanifest","version.json"]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('secondself-') && k !== CACHE).map((k) => caches.delete(k)))),
  )
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return
  event.respondWith(
    caches.open(CACHE).then(async (cache) => (await cache.match(event.request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(event.request)),
  )
})
