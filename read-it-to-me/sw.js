const NAME='read-it-to-me-55681ec8b09d',FILES=["./","./app.css","./app.js","./engine/office.js","./engine/pdf-text.js","./engine/prepare.js","./engine/zip.js","./icon-192.png","./icon-512.png","./icon-maskable.png","./icon.svg","./licenses.txt","./literata.woff2","./manifest.webmanifest","./open.js","./pdf.min.mjs","./pdf.worker.min.mjs","./player.js","./sample.js","./settings.js","./store.js"];
self.addEventListener('install',e=>e.waitUntil(caches.open(NAME).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(all=>Promise.all(all.filter(k=>k.startsWith('read-it-to-me-')&&k!==NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
  const name=e.request.mode==='navigate'?'./':'./'+url.href.slice(self.registration.scope.length).split(/[?#]/)[0];
  e.respondWith(caches.open(NAME).then(c=>c.match(name)).then(hit=>hit||fetch(e.request)));
});
