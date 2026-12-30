/* 대구 병원 정보 — 서비스 워커 등록 (새 버전이 제어권을 가져오면 한 번 새로고침) */
(function () {
  if (!("serviceWorker" in navigator)) return;
  // Android 앱(WebView)·로컬 파일에서는 등록하지 않습니다.
  if (!/^https?:$/.test(location.protocol)) return;
  if (/(^|\.)invalid$/.test(location.hostname)) return;
  if (/;\s*wv\)/i.test(navigator.userAgent || "")) return;

  var hadController = !!navigator.serviceWorker.controller;
  var reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });

  window.addEventListener("load", function () {
    try {
      navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(function (reg) {
        if (typeof reg.update === "function") reg.update().catch(function () {});
      }).catch(function () {});
    } catch (_) {}
  });
})();
