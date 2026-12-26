const C='sackboy-pod-v10';const A=['.','index.html','assets/three.min.js','assets/meshopt_decoder.js','assets/sackboy.glb','manifest.webmanifest','icon.png',
'assets/tex/knit-normal.jpg','assets/tex/knit-rough.jpg','assets/tex/cardboard-color.jpg','assets/tex/cardboard-normal.jpg','assets/tex/sage-color.jpg','assets/tex/sage-normal.jpg','assets/tex/wood-color.jpg','assets/tex/plaid-color.jpg','assets/tex/corduroy-color.jpg','assets/tex/leather-color.jpg','assets/tex/paper-color.jpg','assets/tex/carpet-color.jpg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(A)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&k.startsWith('sackboy-pod-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// page: network first so updates show up; everything else: cache first
self.addEventListener('fetch',e=>{const q=e.request;if(q.method!=='GET')return;
if(q.mode==='navigate'){e.respondWith(fetch(q).then(r=>{if(r.ok){const k=r.clone();caches.open(C).then(c=>c.put('index.html',k));}return r;}).catch(()=>caches.open(C).then(c=>c.match('index.html'))));return;}
e.respondWith(caches.open(C).then(c=>c.match(q)).then(r=>r||fetch(q)));});
