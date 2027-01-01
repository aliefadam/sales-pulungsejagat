const CACHE_NAME = 'pulung-sejagat-static-v4';
const APP_SHELL = ['/offline.html', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('pulung-sejagat-static-') && key !== CACHE_NAME).map((key) => caches.delete(key)))),
    self.clients.claim(),
  ]));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Keep authentication, API responses, and HTML out of persistent caches.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/offline.html')) || Response.error()));
    return;
  }

  if (!url.pathname.startsWith('/build/assets/') && !url.pathname.startsWith('/icons/') && !url.pathname.startsWith('/images/')) return;

  event.respondWith((async () => {
    const cached = await caches.match(request);
    const versionedAsset = url.pathname.startsWith('/build/assets/');
    if (versionedAsset && cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
          const keys = await cache.keys();
          const removable = keys.filter((key) => !APP_SHELL.includes(new URL(key.url).pathname));
          if (removable.length > 50) await cache.delete(removable[0]);
        } catch { /* A full cache must not break requests while online. */ }
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  })());
});
