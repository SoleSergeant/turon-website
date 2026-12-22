// Turon Admin (admin.turon.one): shows notifications, nothing else.
// Keep it that way: no fetch handler and no caching. An earlier service worker that
// cached pages caused 503s on the subdomains (see sw.js and src/main.tsx).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { /* unreadable: show the general text */ }
  // Every push must show something, or the browser takes the permission away.
  event.waitUntil(self.registration.showNotification(d.title || 'Turon Admin', {
    body: d.body || 'Something new is waiting.',
    tag: d.tag || 'turon-admin',
    renotify: true,
    icon: '/icons/admin/icon-192.png',
    badge: '/icons/admin/badge-96.png',
    data: { url: d.url || '/today' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only this app's pages and the team site's admin.
  let url = new URL('/today', self.location.origin);
  try {
    const wanted = new URL(event.notification.data?.url || '/today', self.location.origin);
    if (wanted.origin === self.location.origin || wanted.origin === 'https://team.turon.one') url = wanted;
  } catch { /* keep Today */ }
  event.waitUntil((async () => {
    if (url.origin === self.location.origin) {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open) {
        await open.focus();
        // The app moves itself, so it can ask about unsaved changes first.
        open.postMessage({ type: 'open', path: url.pathname + url.search });
        return;
      }
    }
    await self.clients.openWindow(url.href);
  })());
});
