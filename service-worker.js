// Englishspear service worker: lets the app install on phones and open quickly.
// Pages are fetched fresh when online (so updates show up straight away)
// and fall back to the saved copy when offline.
const CACHE = 'englishspear-v45';
const APP_SHELL = ['./', 'index.html', 'config.js', 'accent.js', 'rp-score.js', 'word-check.js', 'documents.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/logo-emblem.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'englishspear-own-scoring').map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  // Only handle our own files. Scoring requests always go straight to the network.
  // The speech model of our own scoring is large and kept separately (own-test.js).
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/own-model/')) return;
  event.respondWith(
    fetch(req, { cache: 'no-cache' }) // always check for a newer version first
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || caches.match('index.html')))
  );
});
