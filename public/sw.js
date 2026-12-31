// Pinboard service worker: the app opens offline, and reminders arrive with Done and Snooze.
const CACHE = 'pinboard-v3';
const SHELL = ['/app/', '/manifest.webmanifest', '/theme.js', '/icons/tab-ink.svg', '/icons/app-icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL);
    // The page names its scripts and styles; keep those too, so the very first offline start works.
    const html = await (await c.match('/app/')).text();
    await c.addAll([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]));
    // The version before 3.0 cannot show an "update" button, so it is replaced straight away.
    if ((await caches.keys()).some((k) => k.startsWith('pinboard-shell-'))) await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'pinboard-shared').map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Shared from another app: kept here until the app opens and asks for it. It never goes to the server.
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname === '/app/share') {
    e.respondWith((async () => {
      const c = await caches.open('pinboard-shared');
      await c.put('/shared', new Response(await e.request.formData()));
      return Response.redirect('/app/#/shared', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/cal/')) return;
  const keep = (key, r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); } return r; };
  if (e.request.mode === 'navigate') {
    // Only the app works offline. The website always comes from the network.
    if (!url.pathname.startsWith('/app')) return;
    e.respondWith(fetch(e.request).then((r) => keep('/app/', r)).catch(() => caches.match('/app/')));
  } else if (/^\/(assets|icons)\//.test(url.pathname)) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => keep(e.request, r))));
  } else if (SHELL.includes(url.pathname)) {
    e.respondWith(fetch(e.request).then((r) => keep(e.request, r)).catch(() => caches.match(e.request)));
  }
});

const span = (m) => (m >= 60 && m % 60 === 0 ? (m === 60 ? '1 hour' : `${m / 60} hours`) : `${m} min`);
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Pinboard', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Pinboard', {
    body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: '/icons/app-icon-192.png', badge: '/icons/badge.png', data: d,
    actions: d.reminderId ? [{ action: 'complete', title: 'Done' }, { action: 'snooze', title: `Snooze ${span(d.snooze || 60)}` }] : [],
    requireInteraction: !!d.reminderId,
  }));
});

self.addEventListener('notificationclick', (e) => {
  const d = e.notification.data || {};
  e.notification.close();
  const act = e.action === 'complete' || e.action === 'snooze';
  // Only ever open a page of this app, whatever the payload says.
  const target = typeof d.url === 'string' && d.url.startsWith('/app/') ? d.url : '/app/';
  e.waitUntil((async () => {
    const pages = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => new URL(c.url).pathname.startsWith('/app'));
    if (act && d.reminderId && d.sig) {
      const r = await fetch('/api/reminder-action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: d.user, id: d.reminderId, action: e.action, sig: d.sig[e.action], exp: d.exp }) }).catch(() => null);
      if (r && r.ok) { pages.forEach((p) => p.postMessage({ type: 'synced' })); return; }
    } else if (act && d.local && pages[0]) { pages[0].postMessage({ type: 'action', action: e.action, reminderId: d.reminderId, url: target }); return; }
    if (pages[0]) { pages[0].postMessage({ type: 'action', action: 'open', reminderId: d.reminderId, url: target }); await pages[0].focus(); return; }
    await self.clients.openWindow(target);
  })());
});
