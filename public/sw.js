// Offline cache. Bump VERSION on release; old caches are deleted on activate.
// Rule: anything whose name does not change between releases (pages, *.json lists and manifests, sw.js)
// is fetched from the network first and only falls back to the cache when offline. Only files with a
// content hash in their name (assets/*) and artwork/music are served cache-first.
const VERSION = 'bc-0.11.0';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(VERSION).then((c) => c.addAll(['./', './manifest.webmanifest']))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const cacheFirst = (url) => url.pathname.includes('/assets/') || /\.(webp|png|jpe?g|svg|m4a|mp3|ogg)$/i.test(url.pathname);
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/admin(\.html|-|\.webmanifest)/.test(url.pathname) || url.pathname.includes('/assets/admin')) return; // the admin console is never cached or served from cache
  if (cacheFirst(url)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok) { const c = r.clone(); caches.open(VERSION).then((x) => x.put(req, c)); }
      return r;
    })));
    return;
  }
  e.respondWith(fetch(req, { cache: 'no-store' }).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(VERSION).then((x) => x.put(req.mode === 'navigate' ? './' : req, c)); }
    return r;
  }).catch(() => caches.match(req.mode === 'navigate' ? './' : req)));
});
