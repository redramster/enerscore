// The build fills in the cache name and the list of files (see vite.config.ts).
const CACHE = '__CACHE__';
const FILES = __FILES__;

self.addEventListener('install', event => {
  // 'reload' skips the browser's own cache, which can hold the page of the version before.
  const fresh = FILES.map(file => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('enerscore-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // The page comes from the network when there is one, so a new version shows at once.
    // 'no-cache' asks the server each time. A page from the browser's cache can name files that no longer exist.
    event.respondWith(fetch(request.url, { cache: 'no-cache' }).catch(() => caches.match('./', { cacheName: CACHE })));
    return;
  }
  event.respondWith(caches.match(request, { ignoreSearch: true }).then(hit => hit ?? fetch(request)));
});
