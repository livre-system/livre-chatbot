const CACHE_NAME = 'livre-shell-v244';
const APP_SHELL = [
  './',
  './index.html',
  './css/style.css?v=dashboard-release-20261231-96',
  './css/ui-refresh.css?v=ui-20261231-msg1',
  './css/branding.css?v=dashboard-release-20261231-msg1',
  './css/livi-ia.css?v=livi-ia-5',
  './css/lv-settings.css?v=3',
  './css/livre-ui.css?v=3',
  './js/app.js?v=dashboard-release-20261231-livi2',
  './js/messages.js?v=1',
  './js/livre-scene.js?v=3',
  './js/motion.js?v=2',
  './js/livi-live.js?v=2',
  './js/boot.js?v=boot-20261208-01',
  './images/favicon.png',
  './images/icon-192.png',
  './images/icon-512.png',
  './images/logo_livre.png',
  './manifest.webmanifest'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    Promise.all([
      caches.keys().then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      )),
      self.clients.claim(),
    ])
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  const requestUrl = new URL(event.request.url);
  const isNavigation = event.request.mode === 'navigate' || requestUrl.pathname === '/' || requestUrl.pathname.endsWith('/index.html');
  event.respondWith(
    (isNavigation
      ? fetch(event.request).then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
          return response;
        }).catch(() => caches.match('./index.html'))
      : /\.(css|js)$/.test(requestUrl.pathname)
      // CSS y JS: primero red (siempre la última versión), caché solo si no hay conexión
      ? fetch(event.request, { cache: 'no-store' }).then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          return response;
        }).catch(() => caches.match(event.request))
      : caches.match(event.request).then(cached => cached || fetch(event.request, { cache: 'no-store' }).then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          return response;
        }).catch(() => caches.match('./index.html')))
    )
  );
});
