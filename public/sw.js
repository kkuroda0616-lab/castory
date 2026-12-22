const CACHE='castory-shell-15',core=['./','./index.html','./fishing-map.html','./spot-catches.js','./favorites.js','./hybrid-depth.js','./simple-map.js','./wind.js','./tide.js','./style.css','./app.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(core)));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('castory-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
function net(request){return fetch(request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(request,copy)).catch(()=>{})}return r})}
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
 const p=new URL(e.request.url).pathname;
 // Versioned data files are immutable within this shell version. Cache on use, never download all tables in advance.
 if(/\/hybrid-depth\/|\/tide-data\/|\/fishing-points-\d+\.json$|\/map-style\.json$|\/leaflet-maplibre-gl\.js$/.test(p)){
  e.respondWith(caches.match(e.request).then(r=>r||net(e.request)));return;
 }
 e.respondWith(net(e.request).catch(()=>caches.match(e.request).then(r=>r||(e.request.mode==='navigate'?caches.match('./'):Response.error()))))
});
