// Service worker : l'appli s'ouvre même avec un réseau faible. Les données passent toujours par le réseau.
const CACHE = 'fouria-__VERSION__';
const SHELL = ['./', 'index.html', 'assets/app.js', 'manifest.webmanifest', 'img/fouria.jpg', 'img/accueil.jpg', 'img/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('fouria-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/maquette/')) return;
  // Réseau d'abord (pour avoir toujours la dernière version), cache si pas de réseau
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
