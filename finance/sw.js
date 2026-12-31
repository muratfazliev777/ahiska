// Офлайн-кэш оболочки приложения. При изменении файлов увеличьте VERSION.
const VERSION = 'aura-v1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/store.js', 'js/parser.js', 'js/charts.js', 'js/insights.js', 'js/sync.js', 'js/csv.js', 'js/demo.js',
  'js/telegram.js', 'js/cloud.js', 'js/bot.js', 'js/vendor/telegram-web-app.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon.svg',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Сеть в приоритете (чтобы обновления приходили сразу), кэш — если офлайн.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && !url.search) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
