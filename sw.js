/* Auto Dream service worker — cache so reopening is fast and
   the game works offline after the first load.
   Update safety: the page itself is network-first (a new deploy
   always wins when online; cache is only the offline fallback),
   assets are cache-first with background revalidation, and this
   file changing at all triggers a fresh worker that purges old
   caches. Bump CACHE when assets change in a way revalidation
   can't catch - and give a changed script or picture a new file
   name too: on the first open after an update the previous worker
   is still in charge, and it hands out the bytes it has by name. */
var CACHE = 'auto-dream-cache-8';
var CORE = [
  /* shell only — precaching every model would double-download on
     first load; the fetch handler runtime-caches each asset as
     the game itself loads it, so the cache fills for free */
  './', './index.html',
  'assets/three.min.js', 'assets/postprocessing.min.js',
  'assets/aero-kit-8.js', 'assets/remaster-kit-8.js', 'assets/remaster-props-8.js',
  'assets/aero/title-tall.webp', 'assets/aero/title-wide.webp', 'assets/aero/sky-clouds.webp',
  'assets/fonts/noto-sans-latin-var.woff2', 'assets/fonts/noto-sans-condensed-latin-var.woff2',
  'assets/meshopt_decoder.js', 'assets/vehicle-generator-2.js',
  'assets/manifest.webmanifest', 'assets/icon-192.png',
  'assets/apple-touch-icon.png'
];
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* addAll is atomic — one 404 kills the lot, so add singly */
      return Promise.all(CORE.map(function (u) {
        return c.add(u).catch(function () { /* optional asset */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        /* only our own older files: the Sackboy Pod keeps its offline
           copy on the same site */
        return k === CACHE || k.indexOf('auto-dream-cache-') !== 0 ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var isPage = req.mode === 'navigate' ||
    url.pathname.endsWith('/') || url.pathname.endsWith('index.html');
  if (isPage) {
    /* network-first: new deploys land immediately; cache = offline */
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html', { ignoreSearch: true });
      })
    );
    return;
  }
  /* assets: cache-first, NO background revalidation. The old
     stale-while-revalidate fired a network request for every
     cached asset on every reopen (~90 requests competing with
     spawn on the phone). Asset filenames are stable; when an
     asset's bytes change, bump CACHE above and the activate
     handler purges the old cache. Range requests (audio) pass
     through untouched - caching 206s corrupts playback. */
  if (req.headers.get('range')) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
