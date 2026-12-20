// Only the blank unlock screen is cached. Never serve a cached response on HTTP denial.
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const r=await fetch('/offline.html',{redirect:'error'});
 if(!r.ok)throw Error('Offline screen unavailable');
 await (await caches.open('formline-offline-v1')).put('/offline.html',r);
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 if(e.request.mode==='navigate'&&e.request.method==='GET'&&new URL(e.request.url).pathname==='/')
  e.respondWith(fetch(e.request).catch(()=>caches.match('/offline.html')));
});
