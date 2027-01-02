/* Keeps the pod working offline. Every version has its own full set of files, so old and new never mix.
   Change V whenever any file in the list changes. */
const V='sackboy-pod-v15',MINE='sackboy-pod-';
const A=['.','index.html','assets/three.min.js','assets/meshopt_decoder.js','assets/sackboy.glb','manifest.webmanifest','icon.png',
'assets/play/kit.js','assets/play/sound.js','assets/play/stickers.js','assets/play/things.js','assets/play/body.js','assets/play/play.js','assets/play/menu.js','assets/play/play.css','assets/play/glow.js','assets/play/light/light.bin','assets/play/light/a.webp','assets/play/light/b.webp',
'assets/play/cloth.js','assets/play/form.js','assets/play/wear.js','assets/play/extra.js','assets/play/outfit.js','assets/play/skins.js','assets/play/face.js','assets/play/decal.js','assets/play/looks.js','assets/play/pics.js','assets/play/wardrobe.js','assets/play/items.webp',
'assets/tex/knit-normal.jpg','assets/tex/knit-rough.jpg','assets/tex/cardboard-color.jpg','assets/tex/cardboard-normal.jpg','assets/tex/sage-color.jpg','assets/tex/sage-normal.jpg','assets/tex/wood-color.jpg','assets/tex/plaid-color.jpg','assets/tex/corduroy-color.jpg','assets/tex/leather-color.jpg','assets/tex/paper-color.jpg','assets/tex/carpet-color.jpg'];
/* 'reload' skips the browser's own short-term copy, which could still be the version before */
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(A.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
/* throw away older pod versions only (the garage game keeps its files here too), then show the new one in any pod still open on an older version */
const says=w=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=e=>r(e.data);setTimeout(r,900);w.postMessage('which version?',[c.port2])});
self.addEventListener('activate',e=>e.waitUntil((async()=>{const old=(await caches.keys()).filter(k=>k.startsWith(MINE)&&k!==V);await Promise.all(old.map(k=>caches.delete(k)));await self.clients.claim();if(old.length)await Promise.all((await self.clients.matchAll({type:'window'})).map(async w=>{if(await says(w)!==V)w.navigate(w.url).catch(()=>{})}))})()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.open(V).then(c=>c.match(e.request,{ignoreSearch:e.request.mode==='navigate'})).then(r=>r||fetch(e.request)))});
