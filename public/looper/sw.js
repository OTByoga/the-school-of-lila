const CACHE_NAME = 'fullvinyasa-pwa-v4-5-7-lila-10';
const APP_SHELL = [
  './',
  './index.html',
  './looper.4.5.7.js',
  './notifications.js',
  './js/NoSleep.min.js',
  './manifest.json',
  '../images/the_looper.png',
  '../images/favicon.png',
  '../images/apple-touch-icon.png',
  '../images/pwa-192x192.png',
  '../images/pwa-512x512.png',
  '../images/pwa-maskable-512x512.png',
  '../images/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => { })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return null;
        })
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (url.hostname.includes('firebasestorage.googleapis.com')) {
    // ONLY cache-first actual audio media downloads (?alt=media).
    // Folder listings (listAll() without alt=media) MUST bypass cache so newly uploaded samples appear immediately!
    const isMediaDownload = url.searchParams.get('alt') === 'media';
    if (isMediaDownload) {
      event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
          const cached = await cache.match(req);
          if (cached) return cached;
          try {
            const networkResp = await fetch(req);
            if (networkResp && networkResp.status === 200) {
              cache.put(req, networkResp.clone());
            }
            return networkResp;
          } catch (err) {
            return cached || Response.error();
          }
        })
      );
    } else {
      event.respondWith(
        fetch(req, { cache: 'no-store' })
          .then((networkResp) => {
            if (networkResp && networkResp.status === 200) {
              const clone = networkResp.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => { });
            }
            return networkResp;
          })
          .catch(() => caches.match(req))
      );
    }
    return;
  }

  // Network-first with offline cache fallback for HTML/JS/CSS app shell
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((networkResp) => {
          if (networkResp && networkResp.status === 200) {
            const clone = networkResp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => { });
          }
          return networkResp;
        })
        .catch(() => caches.match(req))
    );
  }
});
