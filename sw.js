/* CRM Personale — service worker: rende l'app utilizzabile anche offline.
 * Strategia "rete prima, poi cache": online si usa sempre la versione più recente. */
const CACHE = 'crm-personale-v13';
const ASSETS = [
  './', 'index.html', 'css/style.css?v=13', 'manifest.webmanifest', 'icons/icon.svg', 'fonts/archivo.woff2',
  'js/utils.js?v=13', 'js/areas.js?v=13', 'js/quick.js?v=13', 'js/store.js?v=13', 'js/ui.js?v=13', 'js/forms.js?v=13', 'js/views.js?v=13', 'js/sync.js?v=13', 'js/network.js?v=13', 'js/novita.js?v=13', 'js/home.js?v=13', 'js/app.js?v=13',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('crm-personale-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Solo i file dell'app: le chiamate a GitHub (sincronizzazione) non passano mai dalla cache.
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('index.html'))),
  );
});
