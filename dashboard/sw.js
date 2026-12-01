// LIFE: офлайн-оболонка. Свої файли з кешу, запити до Supabase не чіпаємо.
// Нова версія кешу = нова назва: старий кеш стирається при активації. Міняй разом з APP_VERSION в app.js.
const VERSION = 'life-starter-v3';
const SHELL = [
  '/', '/theme-boot.js', '/config.local.js', '/config.js', '/vendor/supabase.js', '/styles.css', '/app.js', '/manifest.webmanifest',
  '/money/money.js', '/money/money.css', '/fonts/Onest.ttf', '/icons/icon.svg', '/icons/apple-touch-icon.png', '/icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // чужі хости (обкладинки в «Розвагах», Supabase) браузер бере сам, без кешу оболонки
  if (url.origin !== self.location.origin) return;
  // Спершу мережа (щоб оновлення приходили одразу), без мережі кеш
  const nav = '/';
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request.mode === 'navigate' ? nav : e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request.mode === 'navigate' ? nav : e.request, { ignoreSearch: true })),
  );
});
