/**
 * Frens Service Worker — Offline Application Shell Only
 * SECURITY RULE (Section 36): NEVER cache /api/* responses, private messages,
 * signed media URLs, or authentication endpoints in persistent CacheStorage.
 */
const SHELL_CACHE = 'frens-shell-v1';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/styles/concept-c.css',
  '/app/client.js',
  '/icon.svg',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Strictly bypass cache for API, signed media, and WebSockets
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws') ||
    event.request.method !== 'GET'
  ) {
    return;
  }

  event.respondWith(
    fetch(event.request).catch(() =>
      caches.match(event.request).then((cached) => cached || caches.match('/index.html')),
    ),
  );
});
