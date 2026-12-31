const CACHE_VERSION = 'nano-metal-viewer-v6';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './nano-metal-logo.png',
  './nano-metal-logo.ico',
  './wasm/occt-worker.js',
  './wasm/occt-import-js.js',
  './wasm/occt-import-js.wasm',
  './wasm/web-ifc.wasm',
  './samples/ornek-bina.ifc',
  './samples/ornek-parca.step',
  './samples/ornek-yuzey.iges',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Yerel masaüstü sunucu API uç noktalarını asla önbelleğe alma
  if (url.pathname.includes('/api/')) return;

  // WASM ve hash'li Vite asset dosyaları: Cache-First (hızlı & çevrimdışı)
  if (
    url.pathname.includes('/wasm/') ||
    url.pathname.includes('/assets/') ||
    url.pathname.includes('/samples/')
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // HTML navigasyonları ve diğer statik dosyalar: Network-First, çevrimdışıyken Cache
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Çevrimdışı', { status: 503 });
        })
      )
  );
});
