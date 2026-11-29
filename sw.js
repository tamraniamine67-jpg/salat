/* Salat offline: the app itself is cached; the weather and place search use the internet when there is one. */
const V = 'salat-20261129192238';
const CORE = ['./', 'index.html', 'pwa.js', 'i18n.js', 'i18n-dict.js', 'i18n-dict2.js', 'i18n-dict3.js', 'i18n-dict4.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png', 'adhan.mp3'];
// a new version: take the fresh files from the network (not an old HTTP cache), then replace the old version at once
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // live data: network first, cached copy when offline
  if (/open-meteo\.com|bigdatacloud\.net/.test(u.host)) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V + '-data').then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  // app + fonts: cache first, refresh in the background
  e.respondWith(caches.match(e.request, { ignoreSearch: u.origin === location.origin }).then(hit => {
    const net = fetch(e.request).then(r => { if (r && (r.ok || r.type === 'opaque')) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
// reminders sent by the server (Salat/push) while the app is closed
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.t || '🕌 Salat', { body: d.b || '', tag: d.g || 'salat', renotify: true, icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [200, 100, 200] }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) { if ('focus' in c) return c.focus(); } return self.clients.openWindow('./'); }));
});
