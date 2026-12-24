// Keeps the app working offline. It only touches its own caches, because other apps can share this address.
const CACHE = 'crossexam-3157e2cfe456', FILES = ["./","./assets/bitter-cyrillic-ext-wght-normal-sLcV1o1_.woff2","./assets/bitter-cyrillic-wght-normal-7PAZDwbd.woff2","./assets/bitter-latin-ext-wght-normal-BaDBgC7F.woff2","./assets/bitter-latin-wght-normal-C8X_T8j_.woff2","./assets/bitter-vietnamese-wght-normal-Bb7JIhFz.woff2","./assets/index-BEh5nFyl.js","./assets/index-Do57JBjs.css","./assets/pdf-De9nAmQ4.js","./assets/pdf.worker.min-B5Yc7dP4.js","./assets/public-sans-latin-ext-wght-normal-MQgHevqp.woff2","./assets/public-sans-latin-wght-normal-DdeTHZLK.woff2","./assets/public-sans-vietnamese-wght-normal-CtlIRbEm.woff2","./icon-180.png","./icon-192.png","./icon-512.png","./icon-maskable.png","./icon.svg","./licenses.txt","./manifest.webmanifest","./version.json"]
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('crossexam-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)))
})
