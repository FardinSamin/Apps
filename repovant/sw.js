const NAME = 'repovant-5a67dda613bf', FILES = ["./","./demo-data.js","./demo.js","./dom.js","./familjen.woff2","./icon-180.png","./icon-192.png","./icon-512.png","./icon-maskable.png","./icon.svg","./licenses.txt","./list.js","./login.css","./login.js","./manifest.webmanifest","./mine.js","./projects.png","./settings.js","./site.css","./site.js"]
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('message', e => { if (e.data === 'now') self.skipWaiting() })
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('repovant-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return
  const file = './' + url.href.slice(self.registration.scope.length).split(/[?#]/)[0]
  if (file === './version.json') return                              // always the published one
  const name = e.request.mode === 'navigate' && (file === './' || file === './index.html') ? './' : file
  e.respondWith(caches.open(NAME).then(c => c.match(name)).then(hit => hit || fetch(e.request)))
})
