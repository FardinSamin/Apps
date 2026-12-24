// Keeps the page usable offline. Touches only this app's own caches.
const CACHE = 'afterimage-8ecc7fc295e3', FILES = ["./","./demo.js","./icon-180.png","./icon-192.png","./icon-512.png","./icon-maskable.png","./icon.svg","./manifest.webmanifest","./rewind.js","./rules.js","./schibsted-ext.woff2","./schibsted.woff2","./site.css","./site.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('afterimage-') && k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const page = e.request.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname);
  e.respondWith(caches.open(CACHE).then(c => c.match(page ? './' : e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
