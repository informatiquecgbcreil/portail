// Service Worker — rend le portail installable et utilisable hors-ligne.
// Stratégies : coquille d'app + fichiers statiques en cache (mise à jour en
// arrière-plan), réponses d'API en « réseau d'abord » avec repli sur le cache
// (les activités déjà consultées restent accessibles sans connexion).
// L'espace formateur (/api/admin/) n'est jamais mis en cache.

// ⚠️ Incrémentez la version à chaque mise à jour pour rafraîchir le cache.
const CACHE = 'portail-cache-v3';

const CORE = [
  '/',
  '/index.html',
  '/css/styles.css',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/js/app.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // POST/PUT… : toujours réseau (pas de file d'attente hors-ligne)
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // ressources externes : non gérées

  // L'admin n'est jamais mise en cache (données sensibles, authentifiées).
  if (url.pathname.startsWith('/api/admin/') || url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return;

  // Navigations → réseau d'abord, repli sur la coquille en cache.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(req).then((r) => r || caches.match('/index.html'))));
    return;
  }

  // API publique → réseau d'abord, repli sur le cache.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(req));
    return;
  }

  // Fichiers statiques → cache d'abord, mise à jour en arrière-plan.
  event.respondWith(staleWhileRevalidate(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const cached = await cache.match(req);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'Hors-ligne', offline: true }), {
      status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  const network = fetch(req)
    .then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; })
    .catch(() => null);
  return cached || (await network) || fetch(req);
}
