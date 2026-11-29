// Phone push service worker (T-31). Registered only by the phone layout (src/app/push.ts);
// the board never loads it. No caching: Firestore's own offline cache does that job.
// FCM delivers the Notify function's message as JSON with `notification: {title, body}`.
/* global self */

self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data ? event.data.json() : null;
  } catch {
    return;
  }
  const n = payload && payload.notification;
  if (!n || typeof n.title !== 'string') return;
  event.waitUntil(
    self.registration.showNotification(n.title, {
      body: typeof n.body === 'string' ? n.body : '',
      icon: '/icon-192.png',
      tag: n.title, // a repeat of the same alert replaces the last one
    }),
  );
});

// A tap opens Daylight, reusing an open window if there is one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list[0];
      return open ? open.focus() : self.clients.openWindow('/');
    }),
  );
});
