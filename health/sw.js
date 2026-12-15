// Offline cache for the loader shell (index.html, manifest, icons).
// The app code itself (app.js / app.css) is stored by the loader in localStorage, so it works offline too.
// Requests to GitHub (version check, code download) are not touched here.
const VERSION = 'gym-shell-5';
// ../life-nav.js: the Life home button, backup and journal, loaded by this page; cached here so it works offline
const FILES = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-180.png', './icon-512.png', '../life-nav.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('gym-shell') && k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Same-origin only: network first (to get loader updates), cache as fallback when offline.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// Rest notifications from your own Cloudflare server (see widget/worker.js). Tapping one opens the app.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Life \u2013 Gym', { body: d.body || '', tag: d.tag || 'gym-rest', renotify: true, icon: 'icon-180.png', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
