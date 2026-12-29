// Offline shell for Picka-Picka. Bump VERSION when you deploy changes.
const VERSION = 'picka-v10';
const SHELL = [
  './', 'index.html', 'css/app.css', 'js/app.js', 'js/engine.js', 'js/sync.js', 'js/sprites.js', 'js/config.js',
  'vendor/gun.js', 'vendor/sea.js', 'fonts/bricolage.woff2', 'fonts/figtree.woff2',
  'assets/mark.svg', 'favicon.svg', 'manifest.webmanifest', 'assets/icon-192.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first so updates show up right away; fall back to cache on bad court wifi.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
