// Minimal pass-through service worker for PWA installability.
// Intentionally does not cache authenticated financial responses or API payloads.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
