// Keeps the app itself available without a connection. Map tiles and routing still need the network.
const CACHE = 'motomaps-v10';
const SHELL = ['./', 'style.css', 'app.js', 'check-ui.js', 'motocheck.js', 'i18n.js', 'places.js', 'share.js', 'search.js', 'nav.js', 'energy.js', 'routing.js', 'valhalla.js', 'route.js', 'profile.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet-src.js',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
// Network first, so an update is never hidden behind an old copy. The cache only answers when offline.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // 'no-cache' asks the server every time whether a file changed, so a new version shows up on the next start.
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || Response.error())));
});
