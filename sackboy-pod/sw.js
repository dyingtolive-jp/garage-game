const C='sackboy-pod-v11';const A=['.','index.html','assets/three.min.js','assets/meshopt_decoder.js','assets/sackboy.glb','manifest.webmanifest','icon.png',
'assets/tex/knit-normal.jpg','assets/tex/knit-rough.jpg','assets/tex/cardboard-color.jpg','assets/tex/cardboard-normal.jpg','assets/tex/sage-color.jpg','assets/tex/sage-normal.jpg','assets/tex/wood-color.jpg','assets/tex/plaid-color.jpg','assets/tex/corduroy-color.jpg','assets/tex/leather-color.jpg','assets/tex/paper-color.jpg','assets/tex/carpet-color.jpg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(A)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
