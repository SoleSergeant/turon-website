// Media tasks (team.turon.one/tasks): shows notifications, nothing else.
// Keep it that way: no fetch handler and no caching. An earlier service worker that
// cached pages caused 503s on the subdomains (see sw.js and src/main.tsx).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { /* unreadable: show the general text */ }
  // Every push must show something, or the browser takes the permission away.
  event.waitUntil(self.registration.showNotification(d.title || 'Turon Tasks', {
    body: d.body || 'Something new is waiting.',
    tag: d.tag || 'turon-tasks',
    renotify: true,
    icon: '/icons/tasks/icon-192.png',
    badge: '/icons/admin/badge-96.png',
    data: { url: d.url || '/tasks' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only the task pages.
  let url = new URL('/tasks', self.location.origin);
  try {
    const wanted = new URL(event.notification.data?.url || '/tasks', self.location.origin);
    if (wanted.origin === self.location.origin && /^\/tasks(\/|$)/.test(wanted.pathname)) url = wanted;
  } catch { /* keep the task list */ }
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .find((c) => /^\/tasks(\/|$)/.test(new URL(c.url).pathname));
    if (!open) { await self.clients.openWindow(url.href); return; }
    await open.focus();
    // The page moves itself, so it can ask first while an upload is running.
    open.postMessage({ type: 'open', path: url.pathname });
  })());
});
