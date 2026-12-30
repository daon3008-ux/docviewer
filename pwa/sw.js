const CACHE = "docviewer-v3";
const ASSETS = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];
const INDEX_URL = new URL("./index.html", self.location).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// Network-first: always try the network for the latest HTML and assets, cache the fresh
// response, and fall back to the cache only when the network fails (offline).
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === "navigate" || request.destination === "document";
  const networkRequest = isNavigation
    ? new Request(url.href, { credentials: "same-origin", cache: "no-cache" })
    : request;

  event.respondWith(
    fetch(networkRequest)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          event.waitUntil(
            caches.open(CACHE)
              .then((cache) => cache.put(request.url, copy))
              .catch(() => {})
          );
        }
        return response;
      })
      .catch(() =>
        caches.match(request.url).then((cached) => {
          if (cached) return cached;
          if (isNavigation) {
            return caches.match(INDEX_URL).then((fallback) => fallback || Response.error());
          }
          return Response.error();
        })
      )
  );
});
