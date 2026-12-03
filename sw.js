// Incrementare CACHE_VERSION a ogni pubblicazione che modifica file o dati.
const CACHE_VERSION = 'travelguide-v1';
const APP_CACHE = `app-${CACHE_VERSION}`;
const FONT_FILES = Array.from({length:256}, (_, index) => `/assets/map/fonts/Noto Sans Regular/${index * 256}-${index * 256 + 255}.pbf`);
const OFFLINE_FILES = [
  '/', '/index.html', '/styles.css', '/app.js', '/manifest.webmanifest',
  '/assets/amsterdam-evening.jpg', '/assets/amsterdam-day.jpg',
  '/assets/icon-180.png', '/assets/icon-192.png', '/assets/icon-512.png',
  '/data/amsterdam-trip-2026.json', '/map.js',
  '/maps/areas.json', '/maps/manifest.json', '/maps/pois.geojson', '/maps/routes.geojson', '/maps/unlocated.json',
  '/assets/map/vendor/maplibre-gl.mjs', '/assets/map/vendor/maplibre-gl-worker.mjs',
  '/assets/map/vendor/maplibre-gl.css', '/assets/map/vendor/pmtiles.js',
  '/assets/map/style-light.json', '/assets/map/style-dark.json',
  ...['light','dark'].flatMap(name => [`/assets/map/sprites/${name}.json`,`/assets/map/sprites/${name}.png`,`/assets/map/sprites/${name}@2x.json`,`/assets/map/sprites/${name}@2x.png`]),
  ...FONT_FILES
];

async function tellClients(message) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  clients.forEach(client => client.postMessage(message));
}

async function fillCache() {
  const cache = await caches.open(APP_CACHE);
  let completed = 0;
  for (const file of OFFLINE_FILES) if (await cache.match(file)) completed++;
  await tellClients({ type: 'CACHE_PROGRESS', completed, total: OFFLINE_FILES.length, version: CACHE_VERSION });
  try {
    for (let index = 0; index < OFFLINE_FILES.length; index += 12) {
      const batch = OFFLINE_FILES.slice(index, index + 12);
      await Promise.all(batch.map(async file => {
        if (await cache.match(file)) return;
        const response = await fetch(file, { cache: 'reload' });
        if (!response.ok) throw new Error(`Risorsa non disponibile: ${file}`);
        await cache.put(file, response);
        completed++;
      }));
      await tellClients({ type: 'CACHE_PROGRESS', completed, total: OFFLINE_FILES.length, version: CACHE_VERSION });
    }
    await tellClients({ type: 'CACHE_READY', completed, total: OFFLINE_FILES.length, version: CACHE_VERSION });
  } catch (error) {
    await tellClients({ type: 'CACHE_ERROR', completed, total: OFFLINE_FILES.length, version: CACHE_VERSION });
    throw error;
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await fillCache();
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('app-') && name !== APP_CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
    await tellClients({ type: 'CACHE_READY', completed: OFFLINE_FILES.length, total: OFFLINE_FILES.length, version: CACHE_VERSION });
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'RETRY_CACHE') event.waitUntil(fillCache());
  if (event.data?.type === 'GET_CACHE_STATUS') {
    event.waitUntil((async () => {
      const cache = await caches.open(APP_CACHE);
      const checks = await Promise.all(OFFLINE_FILES.map(file => cache.match(file)));
      const completed = checks.filter(Boolean).length;
      event.source?.postMessage({ type: completed === OFFLINE_FILES.length ? 'CACHE_READY' : 'CACHE_PROGRESS', completed, total: OFFLINE_FILES.length, version: CACHE_VERSION });
    })());
  }
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  const url = new URL(event.request.url);
  if (!OFFLINE_FILES.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(APP_CACHE);
    if (event.request.mode === 'navigate') {
      try {
        const fresh = await fetch(event.request);
        if (fresh.ok) return fresh;
      } catch (_) { /* La copia locale è disponibile dopo l'installazione. */ }
      return (await cache.match('/index.html')) || Response.error();
    }
    return (await cache.match(url.pathname)) || fetch(event.request);
  })());
});
