// NR-SCRIPT youtube (marker the app checks before using a downloaded copy)
(function () {
  "use strict";

  // ---- Settings: come from the app's Settings screen (window.__NR), with these defaults ----
  const S = window.__NR || {};
  function setting(name, fallback) { return S[name] === undefined ? fallback : !!S[name]; }
  const HIDE_SHORTS = setting("ytHideShorts", true);   // Shorts shelves, the Shorts tab, the Shorts player
  const HIDE_HOME = setting("ytHideHome", true);       // skip the recommended home feed, start on Subscriptions
  const DEBUG = setting("debug", false);
  const SCRIPT_VERSION = "8.0";
  const START = "/feed/subscriptions";
  // ---------------------------------------------------

  const root = document.documentElement;

  function report(count) {
    try { window.webkit.messageHandlers.nr.postMessage({ type: "blocked", n: count }); } catch (e) {}
  }

  // Redirect at most once every 10 seconds per address, so a page can never get stuck reloading
  function safeRedirect(url) {
    try {
      const last = Number(sessionStorage.getItem("nr-yt-redirect") || 0);
      if (Date.now() - last < 10000) return;
      sessionStorage.setItem("nr-yt-redirect", String(Date.now()));
    } catch (e) {}
    location.replace(url);
  }

  // 1) Pages: a Short opens as a normal video (one at a time, no swiping); home goes to Subscriptions
  function checkUrl() {
    const path = location.pathname;
    if (HIDE_SHORTS && path.indexOf("/shorts") === 0) {
      const id = path.split("/")[2];
      report(1);
      safeRedirect(id ? "/watch?v=" + id : START);
      return;
    }
    if (HIDE_HOME && (path === "/" || path === "")) {
      safeRedirect(START);
    }
  }

  // 2) CSS hides Shorts everywhere they appear: shelves, single tiles, the bottom tab, search filters
  const SHORTS = [
    "ytm-reel-shelf-renderer",
    "ytm-shorts-lockup-view-model",
    "ytm-shorts-lockup-view-model-v2",
    "ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model)",
    "ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model-v2)",
    "ytm-rich-section-renderer:has(a[href^='/shorts/'])",
    "grid-shelf-view-model:has(ytm-shorts-lockup-view-model)",
    "grid-shelf-view-model:has(ytm-shorts-lockup-view-model-v2)",
    "ytm-item-section-renderer:has(ytm-reel-shelf-renderer)",
    "ytm-video-with-context-renderer:has(a[href^='/shorts/'])",
    "ytm-compact-video-renderer:has(a[href^='/shorts/'])",
    "ytm-rich-item-renderer:has(a[href^='/shorts/'])",
    "ytm-pivot-bar-item-renderer:has(.pivot-shorts)",
    "ytm-pivot-bar-item-renderer:has(a[href^='/shorts'])",
    "a[href^='/shorts']"
  ];
  const BANNERS = ["ytm-mealbar-promo-renderer", "ytm-statement-banner-renderer"];
  function addStyle() {
    if (document.getElementById("nr-yt-style")) return;
    const rules = [];
    if (HIDE_SHORTS) rules.push(SHORTS.join(",\n") + " { display: none !important; }");
    rules.push(BANNERS.join(", ") + " { display: none !important; }");
    const style = document.createElement("style");
    style.id = "nr-yt-style";
    style.textContent = rules.join("\n");
    (document.head || root).appendChild(style);
  }

  // 3) Count the Shorts we hid, once each, for the home screen stats
  const counted = new WeakSet();
  const COUNTABLE = "ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytm-reel-shelf-renderer ytm-reel-item-renderer";
  function tidy() {
    addStyle();
    if (!HIDE_SHORTS) return;
    const found = document.querySelectorAll(COUNTABLE);
    let fresh = 0;
    for (let i = 0; i < found.length; i++) {
      if (!counted.has(found[i])) { counted.add(found[i]); fresh++; }
    }
    if (fresh) report(fresh);
  }
  let pending = false;
  function scheduleTidy() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; tidy(); }, 300);
  }

  function showDebug(text) {
    if (!DEBUG) return;
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;left:8px;right:8px;top:60px;z-index:2147483647;background:rgba(0,0,0,0.85);color:#fff;font:12px -apple-system,sans-serif;padding:10px;border-radius:10px;pointer-events:none";
    box.textContent = text;
    root.appendChild(box);
    setTimeout(function () { box.remove(); }, 4000);
  }

  addStyle();
  checkUrl();
  setInterval(checkUrl, 500);
  new MutationObserver(scheduleTidy).observe(root, { childList: true, subtree: true });
  setTimeout(function () { showDebug("YouTube script " + SCRIPT_VERSION + " loaded"); }, 1500);
})();
