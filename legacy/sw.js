// Keeps the app working offline. It only ever touches its own caches, because other apps share this address.
const CACHE = 'legacy-app-78e963accedf', FILES = ["./","./assets/index-CaypckQD.css","./assets/index-iJEm8_AR.js","./assets/onest-cyrillic-ext-wght-normal-DOFToQv1.woff2","./assets/onest-cyrillic-wght-normal-DayYxulF.woff2","./assets/onest-latin-ext-wght-normal-QAhDxQuo.woff2","./assets/onest-latin-wght-normal-Dun_Rd-l.woff2","./assets/onest-math-wght-normal-Bl4ZGkZl.woff2","./assets/onest-symbols-wght-normal-DxQzqQfC.woff2","./assets/onest-vietnamese-wght-normal-BBxOatbv.woff2","./icon-180.png","./icon-192.png","./icon-512.png","./icon-maskable.png","./icon.svg","./licenses.txt","./manifest.webmanifest","./version.json"]
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(all => Promise.all(all.filter(k => k.startsWith('legacy-app-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting() })
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)))
})
