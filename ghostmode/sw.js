const NAME='ghostmode-4761d7fe981d',FILES=["./","./demo.js","./icon-192.png","./icon-512.png","./icon-maskable.png","./icon.svg","./login.css","./login.js","./manifest.webmanifest","./settings.js","./site.css","./site.js"];
self.addEventListener('install',e=>e.waitUntil(caches.open(NAME).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(all=>Promise.all(all.filter(k=>k.startsWith('ghostmode-')&&k!==NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
  const name=e.request.mode==='navigate'?'./':'./'+url.href.slice(self.registration.scope.length).split(/[?#]/)[0];
  e.respondWith(caches.open(NAME).then(c=>c.match(name)).then(hit=>hit||fetch(e.request)));
});
