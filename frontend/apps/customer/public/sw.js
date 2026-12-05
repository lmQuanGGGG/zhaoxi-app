/* ZhaoXi customer service worker: fast repeat loads and an offline fallback.
 * - /_next/static: cache-first (content-hashed, immutable)
 * - same-origin images and /_next/image: stale-while-revalidate
 * - public GET APIs (no user data): network-first with a short timeout, cached copy when offline/slow
 * - page navigations: network only; the static home shell is served when offline
 * Personal APIs, cross-origin requests and non-GET requests are never touched. */
const VERSION = "zx-customer-v1";
const STATIC_CACHE = `${VERSION}-static`;
const IMAGE_CACHE = `${VERSION}-images`;
const API_CACHE = `${VERSION}-api`;
const PAGE_CACHE = `${VERSION}-pages`;
const API_TIMEOUT_MS = 4000;
const PUBLIC_API = [
  /^\/api\/platform-modules(\?|$)/,
  /^\/api\/platform-services(\/|\?|$)/,
  /^\/api\/customer-ui-config(\?|$)/,
  /^\/api\/customer-support-config(\?|$)/,
  /^\/api\/food-pricing(\?|$)/,
  /^\/api\/platform-recommendations(\?|$)/,
  /^\/api\/public\//,
];
const IMAGE_PATH = /^\/(_next\/image|ui\/|marketplace\/|couriers\/|restaurants\/|support-qr\/|brand-logo\.png|icon)/;

self.addEventListener("install", (event) => {
  // The home page is a static shell without personal data; keep it as the offline fallback.
  event.waitUntil(caches.open(PAGE_CACHE).then((cache) => cache.add("/")).catch(() => null).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      // Navigation preload starts the page request while the worker boots.
      .then(() => self.registration.navigationPreload?.enable())
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) void cache.put(request, response.clone()).then(() => trim(STATIC_CACHE, 400));
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (response.ok) void cache.put(request, response.clone()).then(() => trim(IMAGE_CACHE, 200));
    return response;
  });
  if (cached) {
    network.catch(() => null);
    return cached;
  }
  return network;
}

async function networkFirst(request, cacheName, timeoutMs) {
  // Resolve with the cached copy only if the network is slower than timeoutMs or fails.
  const cache = await caches.open(cacheName);
  const network = fetch(request).then((response) => {
    if (response.ok) void cache.put(request, response.clone()).then(() => trim(cacheName, 150));
    return response;
  });
  void network.catch(() => null);
  const timeout = new Promise((resolve) => setTimeout(resolve, timeoutMs)).then(() => cache.match(request));
  try {
    return await Promise.race([network, timeout.then((hit) => hit || network)]);
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        return (await event.preloadResponse) || (await fetch(request));
      } catch {
        return (await caches.match("/", { cacheName: PAGE_CACHE })) || Response.error();
      }
    })());
    return;
  }
  if (request.destination === "image" || IMAGE_PATH.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
  if (PUBLIC_API.some((pattern) => pattern.test(url.pathname + url.search))) {
    event.respondWith(networkFirst(request, API_CACHE, API_TIMEOUT_MS));
  }
});
