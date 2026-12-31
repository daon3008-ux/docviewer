// 대구 병원 정보 — 서비스 워커 (daegu-hospital-v11)
//  - 앱 셸(HTML·manifest·아이콘·guide·hospitals.json): 네트워크 우선, 실패하면 캐시(오프라인)
//  - 빌드된 해시 자산(/assets/…): 캐시 우선(파일 이름에 버전 해시가 있어 바뀌면 새로 받음)
const VERSION = "daegu-hospital-v11";
const SHELL_CACHE = VERSION + "-shell";
const RUNTIME_CACHE = VERSION + "-runtime";
const SCOPE_URL = new URL("./", self.location).href;
const INDEX_URL = new URL("./index.html", self.location).href;

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./sources.html",
  "./privacy.html",
  "./licenses.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./guide.css",
  "./guide.js",
  "./body-search.js",
  "./register-sw.js",
  "./data/hospitals.json"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(function (cache) {
        return Promise.all(SHELL_ASSETS.map(function (url) { return cache.add(url).catch(function () {}); }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (key) {
          // 같은 주소를 쓰는 다른 앱(문서뷰어 docviewer-*)의 저장분은 건드리지 않고, 이 앱(daegu-hospital-*)의 옛 캐시만 지웁니다
          return key.startsWith("daegu-hospital-") && key !== SHELL_CACHE && key !== RUNTIME_CACHE;
        }).map(function (key) { return caches.delete(key); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

function cacheable(response) {
  return !!response && response.status === 200 && response.type === "basic";
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers && typeof request.headers.get === "function" && request.headers.get("range")) return;

  if (request.mode === "navigate" || request.destination === "document") {
    event.respondWith(networkFirstNavigation(event, url));
    return;
  }
  if (url.pathname.indexOf("/assets/") !== -1) {
    event.respondWith(cacheFirst(event, request));
    return;
  }
  event.respondWith(networkFirst(event, request));
});

async function networkFirstNavigation(event, url) {
  var home = url.href.split(/[?#]/)[0] === SCOPE_URL || url.pathname === new URL(INDEX_URL).pathname;
  try {
    var response = await fetch(new Request(url.href, { credentials: "same-origin", cache: "no-cache" }));
    if (cacheable(response)) {
      var copy = response.clone();
      event.waitUntil(caches.open(SHELL_CACHE).then(function (cache) { return cache.put(home ? INDEX_URL : url.href, copy); }).catch(function () {}));
    }
    return response;
  } catch (_) {
    var cached = (!home && await caches.match(url.href, { ignoreSearch: true })) || await caches.match(INDEX_URL);
    if (cached) return cached;
    var root = await caches.match(SCOPE_URL);
    return root || Response.error();
  }
}

async function networkFirst(event, request) {
  try {
    var response = await fetch(request);
    if (cacheable(response)) {
      var copy = response.clone();
      event.waitUntil(caches.open(SHELL_CACHE).then(function (cache) { return cache.put(request, copy); }).catch(function () {}));
    }
    return response;
  } catch (_) {
    var cached = await caches.match(request, { ignoreSearch: true });
    return cached || Response.error();
  }
}

async function cacheFirst(event, request) {
  var cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    var response = await fetch(request);
    if (cacheable(response)) {
      var copy = response.clone();
      event.waitUntil(caches.open(RUNTIME_CACHE).then(function (cache) { return cache.put(request, copy); }).catch(function () {}));
    }
    return response;
  } catch (_) {
    return Response.error();
  }
}
