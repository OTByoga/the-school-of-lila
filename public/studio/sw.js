// Fullvinyasa Studio (FV Studio) — Lightweight Scoped Service Worker
// Scoped to ./ (e.g. /studio/ on Firebase Hosting), independent from /looper/sw.js.
// Network-first for app shell & poses.json; never intercepts Firebase Storage video/audio streaming.

const STUDIO_CACHE = 'fv-studio-shell-v16';
const STATIC_ICON_PATTERN = /(studio-icon-\d+|studio-icon-maskable-\d+|apple-touch-icon|favicon)\.png$/i;

const PRECACHE_URLS = [
    './',
    './index.html',
    './manifest.json',
    './images/studio-icon-192.png',
    './images/studio-icon-512.png',
    './images/studio-icon-maskable-512.png',
    './images/apple-touch-icon.png',
    './images/favicon.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(STUDIO_CACHE)
            .then((cache) => Promise.allSettled(PRECACHE_URLS.map((u) => cache.add(u))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((k) => k.startsWith('fv-studio-shell-') && k !== STUDIO_CACHE)
                    .map((k) => caches.delete(k))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    // Never intercept cross-origin requests (Firebase Storage, Firestore, Auth, CDNs)
    if (url.origin !== self.location.origin) return;
    // Never intercept auth redirects, shared core modules, Firebase reserved paths, or backend API routes
    if (/^\/(api|profile|core|__)\//.test(url.pathname)) return;
    // Never intercept large media/video/audio Range requests
    if (req.headers.has('range') || /\.(mp4|webm|mp3|wav|m4a|ogg)$/i.test(url.pathname)) return;

    // Cache-first for tiny static app icons
    if (STATIC_ICON_PATTERN.test(url.pathname)) {
        event.respondWith(
            caches.match(req).then((cached) => {
                if (cached) return cached;
                return fetch(req).then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(STUDIO_CACHE).then((c) => c.put(req, copy)).catch(() => { });
                    }
                    return res;
                });
            })
        );
        return;
    }

    // Network-first for HTML, JS, CSS, poses.json, and manifest.json so live updates appear immediately
    event.respondWith(
        fetch(req)
            .then((res) => {
                if (res && res.ok) {
                    const copy = res.clone();
                    caches.open(STUDIO_CACHE).then((c) => c.put(req, copy)).catch(() => { });
                }
                return res;
            })
            .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
});
