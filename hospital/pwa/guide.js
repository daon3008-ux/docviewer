/* 대구 병원 정보 — 홈 화면 설치 안내 (아이폰·아이패드 Safari 전용, 안드로이드·데스크톱은 표시하지 않음) */
(function () {
  "use strict";
  // 설치형 앱 안에서는 홈 화면 설치 안내가 필요 없습니다.
  if (/\.invalid$/.test(location.hostname)) return;

  const ua = navigator.userAgent || "";
  const isIPad = /iPad/i.test(ua) ||
    ((navigator.platform === "MacIntel" || /Macintosh/.test(ua)) && navigator.maxTouchPoints > 1);
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || isIPad;
  // 아이폰·아이패드에서만 설치 안내를 띄웁니다. 안드로이드·데스크톱(인앱 브라우저 포함)에서는 설치 버튼·안내창·화살표가 전혀 나타나지 않습니다.
  if (!isIOS) return;
  const isStandalone = window.navigator.standalone === true ||
    (typeof window.matchMedia === "function" && (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches
    ));
  const isInApp = /KAKAOTALK|NAVER|Instagram|Line\/|FBAN|FBAV|FB_IAB|FB_AN|DaumApps|Twitter|Snapchat|TikTok|musical_ly|YouTube|;\s*wv\)/i.test(ua);
  const isKakao = /KAKAOTALK/i.test(ua);
  // 아이폰의 크롬·엣지·파이어폭스 등. iOS 15~16.3에서는 사파리로만 홈 화면에 추가할 수 있어 사파리로 안내합니다.
  const isOtherIOS = isIOS && !isInApp && /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|Whale|SamsungBrowser|DuckDuckGo|Brave/i.test(ua);
  const needSafari = isInApp || isOtherIOS;
  // iOS 26부터 "iPhone OS" 숫자는 18로 고정되어 있어 사파리 버전(Version/27.3)으로 구분합니다.
  const safari = Number((/Version\/(\d+)/.exec(ua) || [])[1] || 0);
  const layout = isIPad ? "ipad" : safari >= 27 ? "27" : safari >= 26 ? "26" : "old";
  document.querySelectorAll("[data-ios]").forEach(function (el) {
    if (el.getAttribute("data-ios").split(" ").indexOf(layout) < 0) el.classList.add("hidden");
  });

  const pill = document.getElementById("btnInstall");
  const sheet = document.getElementById("iosSheet");
  const inappNote = document.getElementById("inappNote");
  const inappFallback = document.getElementById("inappFallback");
  const inappAndroidNote = document.getElementById("inappAndroidNote");
  const btnOpenSafari = document.getElementById("btnOpenSafari");
  const btnCopyUrl = document.getElementById("btnCopyUrl");
  const copyFeedback = document.getElementById("copyFeedback");
  const stepsList = document.getElementById("installSteps");
  const shareGuide = document.getElementById("shareGuide");
  const btnGuideMore = document.getElementById("btnShareGuideMore");
  const btnGuideX = document.getElementById("btnShareGuideX");
  const btnClose = document.getElementById("btnSheetClose");
  const btnX = document.getElementById("btnSheetX");
  if (!pill || !sheet || !btnClose || !btnX) return;

  let deferredPrompt = null;
  let lastFocus = null;
  // 닫기는 현재 페이지에서만 유지됩니다. 새로고침·재방문하면 다시 보입니다.
  let guideDismissed = false;

  function showGuide() {
    if (!shareGuide || needSafari || isStandalone || guideDismissed) return;
    shareGuide.classList.add("is-" + layout);
    shareGuide.classList.remove("hidden");
    // 노란 화살표가 아래 가운데를 가리므로, 화살표가 떠 있는 동안에는 설치 버튼을 숨깁니다.
    pill.classList.add("hidden");
  }
  function hideGuide() {
    if (shareGuide) shareGuide.classList.add("hidden");
    // 닫은 뒤에는 설치 버튼도 함께 숨겨 다시 나타나지 않게 합니다.
    if (guideDismissed) { pill.classList.add("hidden"); return; }
    if (!isStandalone && needSafari) pill.classList.remove("hidden");
  }

  function openSheet() {
    lastFocus = document.activeElement;
    if (inappNote) inappNote.classList.toggle("hidden", !needSafari);
    hideGuide();
    sheet.classList.remove("hidden");
    document.body.classList.add("sheet-open");
    try { btnClose.focus({ preventScroll: true }); } catch (_) {}
  }
  function closeSheet() {
    if (sheet.classList.contains("hidden")) return;
    sheet.classList.add("hidden");
    document.body.classList.remove("sheet-open");
    // 닫기를 누르면 노란 화살표와 설치 버튼도 함께 숨기고, 이 페이지를 떠날 때까지 다시 띄우지 않습니다.
    guideDismissed = true;
    hideGuide();
    if (lastFocus && typeof lastFocus.focus === "function" && !(lastFocus.classList && lastFocus.classList.contains("hidden"))) {
      try { lastFocus.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  // --- 인앱 브라우저 (카카오톡, 네이버, 인스타그램, 페이스북, 라인 …) ---
  function currentUrl() {
    return location.href.split("#")[0];
  }
  function openInBrowser() {
    const target = currentUrl();
    const enc = encodeURIComponent(target);
    let scheme = "";
    if (isKakao) scheme = "kakaotalk://web/openExternal?url=" + enc;
    else if (isIOS) scheme = "x-safari-" + target;
    else scheme = "intent://" + target.replace(/^https?:\/\//, "") + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" + enc + ";end";
    if (copyFeedback) copyFeedback.textContent = "여는 중입니다… 안 열리면 오른쪽 위 메뉴(⋯ 또는 ⋮)에서 ‘Safari로 열기’를 눌러 주세요.";
    try { window.location.href = scheme; } catch (_) {}
  }
  function legacyCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (_) { return false; }
  }
  function copyLink() {
    const text = currentUrl();
    const done = function (ok) {
      if (!copyFeedback) return;
      if (ok) {
        copyFeedback.textContent = "주소를 복사했습니다. Safari 주소창에 붙여넣어 열어 주세요.";
        if (btnCopyUrl) btnCopyUrl.textContent = "복사됨 ✓";
        window.setTimeout(function () { if (btnCopyUrl) btnCopyUrl.textContent = "주소 복사하기"; }, 2400);
      } else {
        copyFeedback.textContent = "복사가 안 되면 주소창의 주소를 길게 눌러 복사해 주세요: " + text;
      }
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { done(legacyCopy(text)); });
    } else {
      done(legacyCopy(text));
    }
  }
  if (btnOpenSafari) btnOpenSafari.addEventListener("click", openInBrowser);
  if (btnCopyUrl) btnCopyUrl.addEventListener("click", copyLink);

  // --- 진입: iOS Safari(설치 전). 열 때마다 안내, 닫기는 새로고침까지. ---
  if (!isStandalone) {
    if (isInApp) {
      pill.classList.remove("hidden");
      if (!isIOS) {
        if (stepsList) stepsList.classList.add("hidden");
        if (inappAndroidNote) inappAndroidNote.classList.remove("hidden");
        if (btnOpenSafari) btnOpenSafari.textContent = "브라우저로 열기";
        if (inappFallback) inappFallback.textContent = "버튼이 안 열리면 오른쪽 위 ⋮ 메뉴에서 ‘브라우저로 열기’를 누르거나, 주소를 복사해 브라우저 주소창에 붙여넣어 주세요.";
      }
      window.setTimeout(openSheet, 350);
    } else if (isOtherIOS) {
      const title = document.getElementById("inappTitle");
      const why = document.getElementById("inappWhy");
      if (title) title.textContent = "Safari에서 열어 주세요";
      if (why) why.textContent = "아이폰에서는 Safari가 가장 확실합니다.";
      if (inappFallback) inappFallback.textContent = "버튼이 안 열리면 주소를 복사해 Safari 주소창에 붙여넣어 주세요.";
      pill.classList.remove("hidden");
    } else if (isIOS) {
      pill.classList.remove("hidden");
      window.setTimeout(function () {
        if (sheet.classList.contains("hidden")) showGuide();
      }, 350);
    }
  }

  pill.addEventListener("click", function () {
    if (isInApp) { openSheet(); return; }
    if (isIOS && !isStandalone) { openSheet(); return; }
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      promptEvent.prompt();
      if (promptEvent.userChoice && typeof promptEvent.userChoice.then === "function") {
        promptEvent.userChoice.then(function (choice) {
          if (choice && choice.outcome === "accepted") pill.classList.add("hidden");
        }).catch(function () {});
      }
    }
  });

  if (btnGuideMore) btnGuideMore.addEventListener("click", openSheet);
  if (btnGuideX) btnGuideX.addEventListener("click", function () {
    guideDismissed = true;
    hideGuide();
  });

  btnClose.addEventListener("click", closeSheet);
  btnX.addEventListener("click", closeSheet);
  sheet.addEventListener("click", function (e) { if (e.target === sheet) closeSheet(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });

  // Android · 데스크톱 Chromium: 한 번에 설치
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    if (!isStandalone) pill.classList.remove("hidden");
  });
  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    pill.classList.add("hidden");
    guideDismissed = true;
    hideGuide();
    if (!sheet.classList.contains("hidden")) {
      sheet.classList.add("hidden");
      document.body.classList.remove("sheet-open");
    }
  });
})();
