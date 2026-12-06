/* 版本 1206-7：有網路一律抓最新版，沒網路才用快取 */
const CACHE = 'cinna-1206-7';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith('http')) return;
  const same = new URL(r.url).origin === self.location.origin;
  e.respondWith(
    fetch(r, same ? { cache: 'no-store' } : undefined)
      .then(res => { if (res.ok || res.type === 'opaque') { const c = res.clone(); caches.open(CACHE).then(x => x.put(r, c)); } return res; })
      .catch(() => caches.match(r, { ignoreSearch: r.mode === 'navigate' }))
  );
});
