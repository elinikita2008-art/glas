/* sw.js — service worker ИАС «ГЛАС»: офлайн-кэш всех ресурсов.
   Стратегия: cache-first для статики приложения, network-first нет (данные хранятся локально). */
const CACHE = 'glas-v1';
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest',
  'assets/css/base.css', 'assets/css/layout.css', 'assets/css/components.css', 'assets/css/print.css',
  'assets/js/utils.js', 'assets/js/sha256.js', 'assets/js/storage.js', 'assets/js/model.js',
  'assets/js/classifier.js', 'assets/js/sla.js', 'assets/js/similar.js', 'assets/js/respond.js',
  'assets/js/charts.js', 'assets/js/ui.js', 'assets/js/auth.js', 'assets/js/app.js',
  'data/dictionaries.js', 'data/seed.js',
  'assets/js/views/view-new.js', 'assets/js/views/view-check.js', 'assets/js/views/view-dash.js',
  'assets/js/views/view-appeals.js', 'assets/js/views/view-detail.js',
  'assets/js/views/view-reports.js', 'assets/js/views/view-admin.js', 'assets/js/views/view-help.js',
  'assets/icons/icon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.url.startsWith('chrome-extension')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) {
        // фоном обновляем кэш, чтобы приложение всегда было свежим
        fetch(req).then((r) => r.ok && caches.open(CACHE).then((c) => c.put(req, r.clone()))).catch(() => {});
        return hit;
      }
      return fetch(req).then((r) => {
        if (r && r.ok) { const cl = r.clone(); caches.open(CACHE).then((c) => c.put(req, cl)); }
        return r;
      }).catch(() => caches.match('index.html'));
    })
  );
});
