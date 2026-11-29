// Pinboard service worker: offline app shell + reminder notifications with Done / Snooze buttons.
const CACHE = 'pinboard-shell-v2';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/brand/pinboard-mark.svg'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Pages: network first so updates arrive; fall back to the cached shell offline.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { caches.open(CACHE).then((c) => c.put('/index.html', r.clone())); return r; }).catch(() => caches.match('/index.html')));
    return;
  }
  // Hashed build assets: cache first.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })));
  }
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Pinboard', body: e.data && e.data.text() }; }
  const actions = d.reminderId ? [{ action: 'complete', title: 'Done' }, { action: 'snooze', title: 'In 1 hour' }] : [];
  e.waitUntil(self.registration.showNotification(d.title || 'Pinboard', {
    body: d.body || '',
    tag: d.tag,
    renotify: true,
    icon: '/icons/app-icon-192.png',
    badge: '/icons/favicon-32.png',
    data: d,
    actions,
    requireInteraction: !!d.reminderId,
  }));
});

self.addEventListener('notificationclick', (e) => {
  const d = e.notification.data || {};
  e.notification.close();
  if ((e.action === 'complete' || e.action === 'snooze') && d.reminderId && d.sig) {
    e.waitUntil(fetch('/api/reminder-action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: d.reminderId, action: e.action, sig: d.sig[e.action], exp: d.exp }),
    }));
    return;
  }
  // Only ever open a page of this app, whatever the payload says.
  const target = typeof d.url === 'string' && d.url.startsWith('/') && !d.url.startsWith('//') ? d.url : '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) { c.navigate(target); return c.focus(); }
    return self.clients.openWindow(target);
  }));
});
