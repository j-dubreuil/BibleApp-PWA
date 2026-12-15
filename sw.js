// Service worker : garde l'app et la base en cache pour un usage hors ligne.
// __BUILD__ et __DBHASH__ sont remplacés au déploiement (voir tools/assemble.mjs) :
// une nouvelle version de l'app ou de la base remplace l'ancien cache.
const SHELL_CACHE = 'shell-__BUILD__';
const DATA_CACHE = 'data-__DBHASH__';

const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/db.js',
  'js/store.js',
  'js/text-tools.js',
  'worker.js',
  'vendor/sqlite3.mjs',
  'vendor/sqlite3.wasm',
  'traditions.json',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'fonts/eb-garamond-latin-400-normal.woff2',
  'fonts/eb-garamond-latin-400-italic.woff2',
  'fonts/eb-garamond-latin-600-normal.woff2',
  'fonts/amiri-arabic-400-normal.woff2',
  'fonts/frank-ruhl-libre-hebrew-400-normal.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== SHELL_CACHE && key !== DATA_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;

  // La base (plusieurs dizaines de Mo) : cache dédié, téléchargée une seule fois.
  if (url.pathname.endsWith('/bible.sqlite')) {
    event.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      const cached = await cache.match(event.request, { ignoreSearch: true });
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) {
        // Une copie part en cache pendant que la page lit l'autre (avec la progression).
        event.waitUntil(cache.put(event.request, response.clone()));
      }
      return response;
    })());
    return;
  }

  // Le reste : cache d'abord, réseau sinon ; les pages renvoient l'accueil hors ligne.
  event.respondWith((async () => {
    const cached = await caches.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      // Les fichiers chargés à la demande (polices…) sont gardés pour la prochaine fois hors ligne.
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy)));
      }
      return response;
    } catch (error) {
      if (event.request.mode === 'navigate') {
        const home = await caches.match('index.html');
        if (home) return home;
      }
      throw error;
    }
  })());
});
