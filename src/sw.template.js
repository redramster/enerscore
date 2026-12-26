// The build fills in the cache name and the list of files (see vite.config.ts).
const CACHE = '__CACHE__';
const FILES = __FILES__;
/** The screen is blank until this worker answers a page load, so a silent network gets only this long. */
const PAGE_WAIT_MS = 3000;

/** The page from the network, or the offline copy when the network fails or does not answer in time. */
function page(url) {
  // 'no-cache' asks the server each time. A page from the browser's cache can name files that no longer exist.
  const network = fetch(url, { cache: 'no-cache' });
  const copy = () => caches.match('./', { cacheName: CACHE });
  const late = new Promise(resolve => setTimeout(resolve, PAGE_WAIT_MS)).then(copy).then(hit => hit ?? network);
  return Promise.race([network.catch(copy), late]);
}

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
    event.respondWith(page(request.url));
    return;
  }
  event.respondWith(caches.match(request, { ignoreSearch: true }).then(hit => hit ?? fetch(request)));
});
