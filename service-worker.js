/* Офлайн-кэш MSF-043. Версия должна совпадать с PROJECT_VERSION. */
const CACHE_PREFIX = 'msf043-';
const CACHE_VERSION = 'v0.0.7';
const CACHE_REVISION = 'r3';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}-${CACHE_REVISION}`;

const PRECACHE_URLS = [
  './',
  './index.html',
  './404.html',
  './manifest.webmanifest',
  './theme-wolframium-light.webmanifest',
  './theme-wolframium-dark.webmanifest',
  './theme-uranium-light.webmanifest',
  './theme-uranium-dark.webmanifest',
  './theme-aurum-light.webmanifest',
  './theme-aurum-dark.webmanifest',
  './theme-argentum-light.webmanifest',
  './theme-argentum-dark.webmanifest',
  './theme-cuprum-light.webmanifest',
  './theme-cuprum-dark.webmanifest',
  './theme-manifest.json',
  './assets/css/theme.css',
  './assets/css/style.css',
  './assets/css/theme.css?v=v0.0.7-r3',
  './assets/css/style.css?v=v0.0.7-r3',
  './assets/data/project.js',
  './assets/data/delivery.js',
  './assets/data/routes.js',
  './assets/data/reports.js',
  './assets/data/themes.js',
  './assets/js/app.js',
  './assets/js/app.js?v=v0.0.7-r3',
  './assets/js/access-control.js',
  './assets/js/webhook.js',
  './assets/js/theme.js',
  './assets/js/utils.js',
  './assets/js/formatters.js',
  './assets/js/report-engine.js',
  './assets/js/report-form.js',
  './assets/js/report-store.js',
  './assets/js/views/view-utils.js',
  './assets/js/views/static-pages.js',
  './assets/js/views/reports-view.js',
  './assets/js/views/drafts-view.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

async function cacheResponse(request, response) {
  if (response?.ok && response.type === 'basic') {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) await cacheResponse(request, response);
        return response;
      } catch {
        return (await caches.match(request))
          || (await caches.match('./index.html'))
          || (await caches.match('./404.html'))
          || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) await cacheResponse(request, response);
      return response;
    } catch {
      return (await caches.match(request)) || Response.error();
    }
  })());
});
