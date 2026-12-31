// 문서뷰어 — 서비스 워커 (docviewer-v18: v1.5.1 — [선택 해제] 시 사본 즉시 삭제, [기록 비우기] 시 연결 해제 목록까지 삭제, 웹 PWA 사본 파일명|크기 복합 키(Android v1.5.1·PWA v18). 캐시 정리는 docviewer-* 캐시로만 한정, PDF 엔진 pdfjs-dist 4.10.38 유지)
//
// 전체 엔진은 약 81MB(한글 WASM 29MB 포함)라서 install 때 한꺼번에 precache하지 않습니다.
//  - install: 앱 셸(index.html, manifest, 아이콘, app.css, app.js, polyfills.js, guide.css, guide.js, register-sw.js)만 가볍게 precache
//  - HTML · JS · CSS · manifest: 네트워크 우선(온라인에서는 항상 최신을 받고, 받은 응답을 캐시에 갱신)
//  - vendor/ · chunks/ · fonts/ · hwp.worker.js · licenses.txt: 요청이 오면 캐시에 저장하고 다음부터는 캐시 우선
//    (한글 WASM·글꼴처럼 크고 바뀌지 않는 자산이라 한 번 받으면 다시 내려받지 않음)
const VERSION = "docviewer-v18";
const SHELL_CACHE = VERSION + "-shell";
const RUNTIME_CACHE = VERSION + "-runtime";
const SCOPE_URL = new URL("./", self.location).href;
const INDEX_URL = new URL("./index.html", self.location).href;

// install 때 가볍게 미리 저장하는 앱 셸 (엔진 자산 제외)
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./app.css",
  "./app.js",
  "./polyfills.js",
  "./guide.css",
  "./guide.js",
  "./register-sw.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(
        SHELL_ASSETS.map((url) => cache.add(url).catch(() => {}))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith("docviewer-") && key !== SHELL_CACHE && key !== RUNTIME_CACHE).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function isEngineAsset(url) {
  const p = url.pathname;
  return p.indexOf("/vendor/") !== -1 ||
    p.indexOf("/chunks/") !== -1 ||
    p.indexOf("/fonts/") !== -1 ||
    /\/hwp\.worker\.js$/.test(p) ||
    /\/licenses\.txt$/.test(p);
}

function cacheable(response) {
  return !!response && response.status === 200 && response.type === "basic";
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // 부분 요청(Range)은 브라우저 기본 처리에 맡깁니다.
  if (request.headers && typeof request.headers.get === "function" && request.headers.get("range")) return;

  const isNavigation = request.mode === "navigate" || request.destination === "document";

  if (isNavigation) {
    event.respondWith(networkFirstNavigation(event, url));
    return;
  }
  if (isEngineAsset(url)) {
    event.respondWith(cacheFirst(event, request));
    return;
  }
  event.respondWith(networkFirst(event, request));
});

// 페이지 이동: 네트워크 우선, 오프라인이면 캐시된 index.html
async function networkFirstNavigation(event, url) {
  try {
    const response = await fetch(new Request(url.href, { credentials: "same-origin", cache: "no-cache" }));
    if (cacheable(response)) {
      const copy = response.clone();
      event.waitUntil(
        caches.open(SHELL_CACHE)
          .then((cache) => cache.put(INDEX_URL, copy))
          .catch(() => {})
      );
    }
    return response;
  } catch (_) {
    const cached = await caches.match(INDEX_URL);
    if (cached) return cached;
    const root = await caches.match(SCOPE_URL);
    return root || Response.error();
  }
}

// 앱 셸·HTML·JS·CSS: 네트워크 우선, 실패하면 캐시
async function networkFirst(event, request) {
  try {
    const response = await fetch(request);
    if (cacheable(response)) {
      const copy = response.clone();
      event.waitUntil(
        caches.open(SHELL_CACHE)
          .then((cache) => cache.put(request, copy))
          .catch(() => {})
      );
    }
    return response;
  } catch (_) {
    const cached = await caches.match(request, { ignoreSearch: true });
    return cached || Response.error();
  }
}

// 엔진 자산: 캐시 우선, 없으면 받아서 런타임 캐시에 저장
async function cacheFirst(event, request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (cacheable(response)) {
      const copy = response.clone();
      event.waitUntil(
        caches.open(RUNTIME_CACHE)
          .then((cache) => cache.put(request, copy))
          .catch(() => {})
      );
    }
    return response;
  } catch (_) {
    return Response.error();
  }
}
