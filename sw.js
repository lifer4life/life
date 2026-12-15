// Offline cache for the launcher, the shared script and the static modules (Goals, Memory, Sprachen, Mentalist, Tanz).
// Gym and Geschenke keep their app code in localStorage through their own loaders (health/sw.js, care/sw.js).
const VERSION = 'life-shell-11';
const FILES = ['./', './index.html', './life-nav.js', './practice.js', './manifest.webmanifest', './icon.svg', './icon-180.png', './goals/', './memory/', './lang/', './mentalist/', './dance/'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).catch(()=>{})); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('life-shell') && k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // no-cache: always ask the server (cheap ETag check), so a page and life-nav.js never mix versions from the 10-min HTTP cache
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
