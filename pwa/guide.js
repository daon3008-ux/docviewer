/* 우영훈 문서뷰어 — 홈 화면 설치 안내 (아이폰·아이패드 5종 + 인앱 브라우저 보조 + 설치 버튼) */
(function () {
  "use strict";

  const ua = navigator.userAgent || "";
  const isIPad = /iPad/i.test(ua) ||
    ((navigator.platform === "MacIntel" || /Macintosh/.test(ua)) && navigator.maxTouchPoints > 1);
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || isIPad;
  const isStandalone = window.navigator.standalone === true ||
    (typeof window.matchMedia === "function" && (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches
    ));
  const isInApp = /KAKAOTALK|NAVER|Instagram|Line\/|FBAN|FBAV|FB_IAB|FB_AN|DaumApps|Twitter|Snapchat|TikTok|musical_ly|YouTube|;\s*wv\)/i.test(ua);
  const isKakao = /KAKAOTALK/i.test(ua);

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
  // Closing hides the guide only for this loaded page; a reload or revisit shows it again.
  let guideDismissed = false;

  function showGuide() {
    if (!shareGuide || isInApp || isStandalone || guideDismissed) return;
    if (sheet && !sheet.classList.contains("hidden")) return;
    if (isIPad) shareGuide.classList.add("is-ipad");
    shareGuide.classList.remove("hidden");
  }
  function hideGuide() {
    if (shareGuide) shareGuide.classList.add("hidden");
  }

  function openSheet() {
    lastFocus = document.activeElement;
    if (inappNote) inappNote.classList.toggle("hidden", !isInApp);
    hideGuide();
    sheet.classList.remove("hidden");
    document.body.classList.add("sheet-open");
    btnClose.focus({ preventScroll: true });
  }
  function closeSheet() {
    if (sheet.classList.contains("hidden")) return;
    sheet.classList.add("hidden");
    document.body.classList.remove("sheet-open");
    guideDismissed = false;
    if (lastFocus && typeof lastFocus.focus === "function") {
      lastFocus.focus({ preventScroll: true });
    }
    // After closing the 3-step sheet, the yellow arrow keeps pointing at the share button.
    if (isIOS && !isInApp && !isStandalone) showGuide();
  }

  // --- In-app browsers (KakaoTalk, NAVER, Instagram, Facebook, Line ...) ---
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

  // --- Entry: iOS Safari (Safari, not installed). Shown on every load; closing lasts until reload. ---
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
    } else if (isIOS) {
      pill.classList.remove("hidden");
      if (isIPad && shareGuide) shareGuide.classList.add("is-ipad");
      window.setTimeout(function () {
        if (sheet.classList.contains("hidden")) showGuide();
      }, 350);
    }
  }

  pill.addEventListener("click", function () {
    if (isInApp) {
      openSheet();
      return;
    }
    if (isIOS && !isStandalone) {
      openSheet();
      return;
    }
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
  sheet.addEventListener("click", function (e) {
    if (e.target === sheet) closeSheet();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeSheet();
  });

  // Android · desktop Chromium: one-tap install prompt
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
