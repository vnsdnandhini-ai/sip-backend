// Service Worker for Spectroscopic Intelligence Platform (Version 2)
const CACHE_NAME = 'sip-cache-v30';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Pass through all live telemetry and camera streams dynamically without caching
  if (event.request.url.includes('/api/') || event.request.url.includes(':81') || event.request.url.includes('/stream')) {
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
