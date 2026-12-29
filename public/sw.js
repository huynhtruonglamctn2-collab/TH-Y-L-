const APP_CACHE = 'thuylo-gis-shell-v9';
const TILE_CACHE = 'thuylo-gis-tiles-v1';
const BASE_PATH = new URL('./', self.location.href).pathname;
const withBase = (rel) => `${BASE_PATH}${rel}`;

const APP_ASSETS = [
  BASE_PATH,
  withBase('index.html'),
  withBase('manifest.json'),
  withBase('icon.svg'),
  withBase('pwa-192x192.png'),
  withBase('pwa-512x512.png'),
  withBase('pwa-maskable-512x512.png'),
  withBase('apple-touch-icon.png'),
];

const CREDENTIALED_PWA_PATHS = new Set([
  withBase('manifest.json'),
  withBase('icon.svg'),
  withBase('pwa-192x192.png'),
  withBase('pwa-512x512.png'),
  withBase('pwa-maskable-512x512.png'),
  withBase('apple-touch-icon.png'),
]);

function isValidResponseForPath(pathname, response) {
  if (!response || response.status !== 200) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (pathname.endsWith('/manifest.json')) {
    return ct.includes('json') && !ct.includes('text/html');
  }
  if (pathname.endsWith('.png')) {
    return ct.includes('image/png') && !ct.includes('text/html');
  }
  if (pathname.endsWith('.svg')) {
    return ct.includes('image/svg') && !ct.includes('text/html');
  }
  if (pathname.endsWith('.js') || pathname.endsWith('.mjs')) {
    return (ct.includes('javascript') || ct.includes('ecmascript')) && !ct.includes('text/html');
  }
  if (pathname.endsWith('.css')) {
    return ct.includes('text/css') && !ct.includes('text/html');
  }
  return true;
}

/**
 * Safari/WebKit throws "Response served by service worker has redirections" if
 * a navigation response has `response.redirected === true`. Unwrapping into a
 * fresh Response preserves the final 200 payload without triggering WebKit abort.
 */
async function cleanNavigationResponse(response) {
  if (!response || !response.redirected) return response;
  try {
    const body = await response.clone().arrayBuffer();
    const headers = new Headers(response.headers);
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) =>
      Promise.all(
        APP_ASSETS.map(async (assetPath) => {
          try {
            const response = await fetch(assetPath, {
              credentials: 'include',
              cache: 'no-cache',
            });
            if (isValidResponseForPath(assetPath, response) && !response.redirected) {
              await cache.put(assetPath, response);
            }
          } catch {
            // Skip individual asset failure so SW install still succeeds
          }
        })
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== APP_CACHE && k !== TILE_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  const isMapTile =
    url.hostname.includes('arcgisonline.com') ||
    url.hostname.includes('arcgis.com') ||
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('cartocdn.com');

  if (isMapTile) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response && response.status === 200) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Never intercept API routes, Firebase auth handlers, version metadata, or Vite dev-server module URLs
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/__/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.endsWith('/build-info.json') ||
    url.pathname.includes('/downloads/')
  ) {
    return;
  }

  // Always attach same-origin credentials for manifest and PWA icons so cookie-gated
  // preview proxies never block anonymous manifest/icon fetches.
  if (CREDENTIALED_PWA_PATHS.has(url.pathname)) {
    event.respondWith(
      caches.open(APP_CACHE).then(async (cache) => {
        const cached = await cache.match(url.pathname);
        try {
          const response = await fetch(request.url, {
            credentials: 'include',
            cache: 'no-cache',
          });
          if (isValidResponseForPath(url.pathname, response) && !response.redirected) {
            cache.put(url.pathname, response.clone()).catch(() => {});
            return response;
          }
          if (cached) return cached;
          return response;
        } catch {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Network-first for HTML navigations with WebKit/iOS Safari redirect-safe unwrapping
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then(async (response) => {
          const safeResp = await cleanNavigationResponse(response);
          const ct = (safeResp.headers.get('content-type') || '').toLowerCase();
          if (safeResp.status === 200 && ct.includes('text/html') && !response.redirected) {
            caches
              .open(APP_CACHE)
              .then((cache) => cache.put(withBase('index.html'), safeResp.clone()))
              .catch(() => {});
          }
          return safeResp;
        })
        .catch(async () => {
          const cache = await caches.open(APP_CACHE);
          const fallback =
            (await cache.match(withBase('index.html'))) || (await cache.match(BASE_PATH));
          return fallback ? cleanNavigationResponse(fallback) : Response.error();
        })
    );
    return;
  }

  // Network-first for bundled JS/CSS assets with strict MIME validation so iOS Safari never loads stale or HTML-corrupted scripts
  event.respondWith(
    caches.open(APP_CACHE).then(async (cache) => {
      try {
        const response = await fetch(request);
        if (isValidResponseForPath(url.pathname, response) && !response.redirected) {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch {
        const cached = await cache.match(request);
        return cached || Response.error();
      }
    })
  );
});
