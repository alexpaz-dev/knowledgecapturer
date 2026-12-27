// Service worker: permite instalar la app y abrirla sin conexión.
// Red primero (así siempre se usa la última versión) y caché como respaldo.
// La API de GitHub no pasa por aquí: va siempre a la red.
const CACHE = 'knowledgecapturer-v4';
const ASSETS = [
  './', 'index.html', 'app.css', 'manifest.webmanifest',
  'app.js', 'covers.js', 'db.js', 'dom.js', 'lib.js', 'markdown.js', 'reader.js', 'sync.js', 'vault.js',
  'fonts/schibsted-grotesk.woff2', 'fonts/literata.woff2', 'fonts/literata-italic.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok && !url.search) { // lo compartido llega con ?title=…: no se guarda
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(event.request, { ignoreSearch: true })) || caches.match('index.html')),
  );
});
