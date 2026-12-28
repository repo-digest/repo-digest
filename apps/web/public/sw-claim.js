// Part of the service worker (vite.config.ts, workbox.importScripts). After a hard refresh (Ctrl+Shift+R)
// the browser leaves the page without a service worker, so the page asks to be taken over again.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'CLAIM') event.waitUntil(self.clients.claim());
});
