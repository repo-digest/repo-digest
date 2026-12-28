// Part of the service worker (vite.config.ts, workbox.importScripts). A tap on a notification (see
// src/data/notify.ts) brings the app's open page to the front, or opens the app.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data.url;
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (pages) => {
      const page = pages[0];
      if (!page) return self.clients.openWindow(url);
      await page.navigate(url);
      return page.focus();
    }),
  );
});
