const CACHE_NAME = 'podacie-v10';

const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/style.css?v=10',
  '/js/app.js?v=10',
  '/js/ai-client.js',
  '/js/normalizer.js',
  '/js/parser.js',
  '/js/products-db.js',
  '/js/storage.js',
  '/js/ics.js',
  '/js/share.js',
  '/js/export-png.js',
  '/assets/logo.svg',
  '/assets/icon-180.png',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

/**
 * Pobiera z sieci z limitem czasu (plan awaryjny na słaby zasięg / lie-fi / 5xx),
 * a w razie błędu zwraca kopię z cache lub kontrolowaną odpowiedź 503.
 */
async function networkFirstWithTimeout(request, timeoutMs = 2500) {
  const cache = await caches.open(CACHE_NAME);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (response && response.ok) {
      if (response.type === 'basic') {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    }
    const cachedOnErr = await cache.match(request, { ignoreSearch: true });
    if (cachedOnErr) return cachedOnErr;
    return response;
  } catch {
    clearTimeout(timer);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const shell = await cache.match('/index.html');
      if (shell) return shell;
    }
    return new Response('Tryb offline — zasób niedostępny w pamięci podręcznej.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/cdn-cgi/') || url.pathname.startsWith('/api/')) return;

  event.respondWith(networkFirstWithTimeout(request));
});
