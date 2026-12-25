// Keeps this one page working offline. It is registered for index.html alone, so it never answers for an app.
const CACHE = 'home-7cc7b120513e', FILES = ["./index.html","./manifest.webmanifest","./home/early.js","./home/home.js","./home/icon-180.png","./home/icon-192.png","./home/icon-512.png","./home/icon-maskable.png","./home/icon.svg","./home/instrument-sans.woff2","./home/licenses.txt","./home/settings.js","./home/style.css","./home/work.js","./home/young-serif.woff2","./home/zip.js"], PAGE = new URL('./index.html', self.location).href
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('home-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return
  const url = e.request.url.split(/[?#]/)[0]
  if (e.request.mode === 'navigate' ? url !== PAGE : !FILES.some(f => new URL(f, self.location).href === url)) return
  e.respondWith(caches.open(CACHE).then(c => c.match(url)).then(r => r ?? fetch(e.request)))
})
