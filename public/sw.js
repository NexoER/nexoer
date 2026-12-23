const CACHE_PREFIX = 'nexoer-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v1.2.0`;

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './logo.svg',
  './apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
];

function isCacheableResponse(response, allowHtml) {
  if (!response || response.status !== 200 || response.type !== 'basic' || response.redirected) {
    return false;
  }
  const cacheControl = response.headers.get('cache-control') || '';
  if (/\bno-store\b/i.test(cacheControl)) {
    return false;
  }
  if (!allowHtml) {
    const contentType = response.headers.get('content-type') || '';
    if (/^\s*text\/html\b/i.test(contentType)) {
      return false;
    }
  }
  return true;
}

function isCacheableStaticAsset(pathname) {
  if (pathname.endsWith('/sw.js')) return false;
  return /\.(?:js|css|svg|png|webmanifest|woff2?)$/i.test(pathname);
}

/**
 * Extrai assets relativos `./assets/...` referenciados pelo `index.html` recém-cacheado
 * para garantir funcionamento offline já na primeira visita após o `install`.
 */
function extractHashedAssetsFromHtml(html) {
  const assets = new Set();
  const regex = /(?:src|href)=["'](\.\/assets\/[^"'\s]+)["']/gi;
  let match = regex.exec(html);
  while (match !== null) {
    assets.add(match[1]);
    match = regex.exec(html);
  }
  return Array.from(assets);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(CORE_ASSETS);
        try {
          const indexResp = await cache.match('./index.html');
          if (indexResp) {
            const html = await indexResp.text();
            const hashedAssets = extractHashedAssetsFromHtml(html);
            if (hashedAssets.length > 0) {
              await cache.addAll(hashedAssets);
            }
          }
        } catch {
          // Segue mesmo se algum asset com hash não puder ser pré-cacheado agora
        }
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;
  if (url.pathname.endsWith('/sw.js')) return;

  const isNavigate = request.mode === 'navigate';
  const isManifest = url.pathname.endsWith('/manifest.webmanifest');

  // Navegação e manifest: Network-First para sempre receber novas versões no GitHub Pages
  if (isNavigate || isManifest) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response, isNavigate)) {
            const clone = response.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, clone))
                .catch(() => {}),
            );
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request, { cacheName: CACHE_NAME });
          if (cached) return cached;
          if (isNavigate) {
            const fallback = await caches.match('./index.html', { cacheName: CACHE_NAME });
            if (fallback) return fallback;
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        }),
    );
    return;
  }

  // Assets estáticos com hash (JS/CSS/ícones): Cache-First restrito ao cache próprio
  if (isCacheableStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request, { cacheName: CACHE_NAME }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (isCacheableResponse(response, false)) {
            const clone = response.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, clone))
                .catch(() => {}),
            );
          }
          return response;
        }).catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }));
      }),
    );
  }
});
