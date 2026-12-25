const NAME='scheduler-a690f312cf75',FILES=["./","./app.css","./app.mjs","./calendar-file.mjs","./calendar.mjs","./capture.mjs","./common.mjs","./domain.mjs","./editors.mjs","./fullcalendar.js","./host.mjs","./ical.js","./icon-192.png","./icon-512.png","./icon-maskable.png","./icon.svg","./licenses.txt","./lucide.js","./luxon.js","./luxon3.js","./manifest.webmanifest","./planner.mjs","./preferences.mjs","./sample.mjs","./seal.mjs","./settings.mjs","./web.css","./web.mjs","./work.mjs"];
self.addEventListener('install',e=>e.waitUntil(caches.open(NAME).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(all=>Promise.all(all.filter(k=>k.startsWith('scheduler-')&&k!==NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
  const name=e.request.mode==='navigate'?'./':'./'+url.href.slice(self.registration.scope.length).split(/[?#]/)[0];
  e.respondWith(caches.open(NAME).then(c=>c.match(name)).then(hit=>hit||fetch(e.request)));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window'}).then(all=>all[0]?all[0].focus():self.clients.openWindow('./')));
});
