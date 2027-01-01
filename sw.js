// Offline cache for the launcher, the shared script and the static modules (Goals, Memory, Sprachen, Mentalist, Tanz).
// Gym and Geschenke keep their app code in localStorage through their own loaders (health/sw.js, care/sw.js).
const VERSION = 'life-shell-41';
const FILES = ['./', './index.html', './life-nav.js', './practice.js', './manifest.webmanifest', './icon.svg', './icon-180.png', './goals/', './memory/', './memory/picfiles.js', './lang/', './mentalist/', './mentalist/behaviors.js', './mentalist/draw.js', './mentalist/library.js', './dance/'];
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

// All Life notifications (your Life worker, set up in the launcher → 🔔). Tapping one opens its page:
// d.url relative to Life's root; workout notifications ("Life – Gym") without url open Health.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  const title = d.title || 'Life';
  const url = new URL(d.url || (/Gym/.test(title) ? 'health/' : './'), self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(title, { body: d.body || '', tag: d.tag || (/Gym/.test(title) ? 'gym-rest' : 'life'), renotify: true, icon: 'icon-180.png', data: { url } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('navigate' in c && 'focus' in c) return c.focus().then(w => (w || c).navigate(url)).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
