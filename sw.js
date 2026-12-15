// Offline-first service worker: precache the whole app on install,
// serve from cache, update the cache in the background when online.
// Bump VERSION whenever any file changes so phones pick up the update.
const VERSION = 'les-v5';
const CACHE = `geogame-${VERSION}`;
const FILES = [
  './', 'index.html', 'app.js', 'manifest.webmanifest',
  'core/geo.js', 'core/geofence.js', 'core/game.js', 'core/state.js', 'core/rules.js', 'core/lab.js', 'core/labconfig.js',
  'core/mech/index.js', 'core/mech/pick.js', 'core/mech/outage.js', 'core/mech/contamination.js', 'core/mech/journal.js', 'core/mech/places.js', 'core/mech/paint.js', 'core/mech/inventory.js', 'core/mech/boundary.js', 'core/mech/events.js', 'core/mech/quests.js', 'core/mech/zonetypes.js', 'core/mech/forest.js', 'core/mech/blob.js',
  'location/provider.js', 'location/gps.js', 'location/simulated.js', 'location/shifted.js',
  'transport/transport.js', 'transport/local.js',
  'ui/canvas.js', 'ui/panel.js', 'ui/lab.js', 'ui/labsettings.js', 'ui/style.css', 'ui/mech.js', 'ui/mech.css', 'ui/mechsettings.js',
  'ui/icons/icon-192.png', 'ui/icons/icon-512.png',
  'data/game.json', 'data/basemap.json', 'data/lab.json', 'data/img/ukazka.svg', 'data/img/sexymartin.jpg',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache, so a new version never
  // precaches stale copies (GitHub Pages lets browsers cache files 10 min).
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'version') e.source?.postMessage({ version: VERSION });
});
