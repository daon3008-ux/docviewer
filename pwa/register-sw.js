/* 우영훈 문서뷰어 — 서비스 워커 등록 (새 버전이 제어권을 가져오면 한 번 새로고침) */
(function () {
  if (!("serviceWorker" in navigator)) return;

  // If an older service worker was controlling this page and a new one takes over,
  // reload once so the fresh page shows instead of a stale cached screen.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });

  window.addEventListener("load", function () {
    try {
      navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(function (reg) {
        if (typeof reg.update === "function") {
          reg.update().catch(function () {});
        }
      }).catch(function () {});
    } catch (_) {}
  });
})();
