// NR-SCRIPT (marker the app checks before using a downloaded copy)
(function () {
  "use strict";

  // ---- Settings: come from the app's Settings screen (window.__NR), with these defaults ----
  const S = window.__NR || {};
  function setting(name, fallback) { return S[name] === undefined ? fallback : !!S[name]; }
  const BLOCK_REELS_TAB = true;                              // the endless Reels feed: always blocked
  const HIDE_REELS_IN_FEED = true;                           // reels in your home feed: always hidden
  const HIDE_EXPLORE_GRID = setting("hideExplore", true);    // suggested posts grid (search still works)
  const HIDE_SUGGESTED = setting("hideSuggested", true);     // posts from accounts you don't follow, and ads
  const FOLLOWING_FEED = false;                              // home = only accounts you follow (off: breaks stories)
  const ALLOW_SINGLE_REEL = true;                            // a single reel a friend sends you still opens
  const HIDE_APP_BANNERS = true;                             // "Open in app" / "Get the app" prompts
  const SOUND_ON = setting("soundOn", true);                 // stories and reels from friends play with sound
  const DM_GESTURES = setting("dmGestures", true);           // press and hold to react, swipe right to reply
  const DEBUG_DM = setting("debug", false);                  // small helper boxes while we test
  const SCRIPT_VERSION = "8.0";
  // ---------------------------------------------------

  // Tell the app when we block something, for the home screen stats (counted on this phone only)
  function report(count) {
    try { window.webkit.messageHandlers.nr.postMessage({ type: "blocked", n: count }); } catch (e) {}
  }

  const HOME = FOLLOWING_FEED ? "/?variant=following" : "/";
  const root = document.documentElement;

  // Redirect at most once every 15 seconds, so a page can never get stuck reloading
  function safeRedirect(url) {
    try {
      const last = Number(sessionStorage.getItem("nr-redirect") || 0);
      if (Date.now() - last < 15000) return;
      sessionStorage.setItem("nr-redirect", String(Date.now()));
    } catch (e) {}
    location.replace(url);
  }

  // 1) Work out which page we're on, and leave the Reels feed
  const REEL_PAGE = /^\/reels?\/([^\/]+)/;  // /reel/ID or /reels/ID
  let allowedReel = null;    // the one reel you opened (e.g. from a DM)
  let lastBack = 0;
  let lastPath = "";
  function checkUrl() {
    const path = location.pathname;
    const reel = path.match(REEL_PAGE);

    // The main Reels feed itself is never allowed
    if (BLOCK_REELS_TAB && (path === "/reels" || path === "/reels/")) {
      report(1);
      safeRedirect(HOME);
      return;
    }

    if (reel) {
      if (!ALLOW_SINGLE_REEL) { safeRedirect(HOME); return; }
      if (allowedReel === null) {
        allowedReel = reel[1];               // first reel you open is fine
      } else if (reel[1] !== allowedReel && Date.now() - lastBack > 1000) {
        lastBack = Date.now();
        report(1);
        history.back();                      // swiped to another reel: go back
      }
    } else {
      allowedReel = null;
    }

    if (FOLLOWING_FEED && path === "/" && location.search.indexOf("variant=following") === -1) {
      safeRedirect(HOME);
    }
    if (path !== lastPath) {
      lastPath = path;
      root.classList.toggle("nr-home", path === "/");
      root.classList.toggle("nr-reel", !!reel);
      root.classList.toggle("nr-dm", path.indexOf("/direct/") === 0);
      root.classList.toggle("nr-explore", path.startsWith("/explore") && !path.startsWith("/explore/search"));
      scheduleTidy();
    }
  }

  // On a reel (including one opened from a DM), block the up/down swipe that loads the next one.
  // A reel counts as open if the page is a reel page, or if you're in DMs and a video fills most of the screen.
  function inReelMode() {
    const path = location.pathname;
    if (REEL_PAGE.test(path)) return true;
    if (path.indexOf("/direct/") !== 0) return false;
    const vids = document.getElementsByTagName("video");
    for (let i = 0; i < vids.length; i++) {
      const r = vids[i].getBoundingClientRect();
      if (r.height > window.innerHeight * 0.55 && r.bottom > 0 && r.top < window.innerHeight) return true;
    }
    return false;
  }
  let startX = 0, startY = 0, blocking = false, swiped = false;
  function point(e) { return e.touches ? e.touches[0] : e; }
  function onStart(e) {
    const p = point(e);
    if (!p) return;
    startX = p.clientX; startY = p.clientY;
    blocking = inReelMode();
    swiped = false;
  }
  function onMove(e) {
    if (!blocking) return;
    const p = point(e);
    if (!p) return;
    const t = e.target;
    if (t && t.closest && t.closest("textarea, input")) return;   // still allow typing
    const dy = Math.abs(p.clientY - startY), dx = Math.abs(p.clientX - startX);
    if (dy > 6 && dy > dx) {
      if (!swiped) report(1);
      swiped = true;
      if (e.cancelable) e.preventDefault();      // stop the page scrolling
      e.stopImmediatePropagation();               // stop Instagram's own swipe code seeing it
    }
  }
  function onEnd(e) {
    if (blocking && swiped) e.stopImmediatePropagation();
  }
  function onWheel(e) { e.preventDefault(); e.stopImmediatePropagation(); }
  // These listeners slow scrolling down, so they're only switched on while a reel is open
  let reelGuardOn = false;
  function setReelGuard(on) {
    if (on === reelGuardOn) return;
    reelGuardOn = on;
    const add = on ? window.addEventListener : window.removeEventListener;
    add.call(window, "touchstart", onStart, { passive: true, capture: true });
    add.call(window, "pointerdown", onStart, { passive: true, capture: true });
    add.call(window, "touchmove", onMove, { passive: false, capture: true });
    add.call(window, "pointermove", onMove, { passive: false, capture: true });
    add.call(window, "touchend", onEnd, { capture: true });
    add.call(window, "pointerup", onEnd, { capture: true });
    add.call(window, "wheel", onWheel, { passive: false, capture: true });
  }
  setInterval(function () { setReelGuard(inReelMode()); }, 300);

  // 2) CSS does most of the hiding, instantly and before anything is drawn
  const rules = [".nr-hide { display: none !important; }"];
  if (BLOCK_REELS_TAB) rules.push('a[href="/reels/"], a[href^="/reels/"] { display: none !important; }');
  if (HIDE_REELS_IN_FEED) rules.push('html.nr-home article:has(a[href*="/reel/"]) { display: none !important; }');
  if (HIDE_EXPLORE_GRID) rules.push('html.nr-explore main a[href*="/p/"], html.nr-explore main a[href*="/reel/"] { visibility: hidden !important; }');
  if (DM_GESTURES) {
    rules.push("html.nr-dm, html.nr-dm * { -webkit-touch-callout: none !important; -webkit-user-select: none !important; user-select: none !important; }");
    rules.push("html.nr-dm input, html.nr-dm textarea, html.nr-dm [contenteditable], html.nr-dm [contenteditable] * { -webkit-user-select: text !important; user-select: text !important; }");
  }
  if (HIDE_APP_BANNERS) rules.push('a[href*="apps.apple.com"], a[href*="itunes.apple.com"], a[href^="instagram://"] { display: none !important; }');
  function addStyle() {
    if (document.getElementById("no-reels-style")) return;
    const style = document.createElement("style");
    style.id = "no-reels-style";
    style.textContent = rules.join("\n");
    (document.head || root).appendChild(style);
  }

  // 3) Suggested posts and ads need a quick text check, done once per screen refresh
  function isSuggested(post) {
    const buttons = post.querySelectorAll('button, div[role="button"]');
    for (let i = 0; i < buttons.length; i++) {
      if (buttons[i].textContent.trim() === "Follow") return true;
    }
    const text = post.textContent;
    return text.indexOf("Suggested for you") !== -1 || text.indexOf("Sponsored") !== -1;
  }
  const checked = new WeakMap();   // post -> { key, hide }: each post is only read once
  const counted = new WeakSet();   // posts already counted in the stats
  function postKey(post) {
    const link = post.querySelector('a[href*="/p/"], a[href*="/reel/"]');
    const hasButtons = post.querySelector('button, div[role="button"]') ? 1 : 0;
    return (link ? link.getAttribute("href") : "") + "|" + hasButtons;
  }
  function tidy() {
    addStyle();
    if (location.pathname !== "/") return;
    const posts = document.querySelectorAll("article");
    let newlyBlocked = 0;
    for (let i = 0; i < posts.length; i++) {
      const post = posts[i];
      const isReel = HIDE_REELS_IN_FEED && !!post.querySelector('a[href*="/reel/"]');
      let hide = false;
      if (HIDE_SUGGESTED) {
        const key = postKey(post), seen = checked.get(post);
        if (seen && seen.key === key) {
          hide = seen.hide;
        } else {
          hide = isSuggested(post);
          checked.set(post, { key: key, hide: hide });
          post.classList.toggle("nr-hide", hide);
        }
      }
      if (isReel && !counted.has(post)) { counted.add(post); newlyBlocked++; }
    }
    if (newlyBlocked) report(newlyBlocked);
  }
  let pending = false;
  function scheduleTidy() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; tidy(); });
  }

  // 4) Sound: stories and reels play with sound, unless you tap Instagram's mute button
  let userMuted = false;
  function wantsSound() {
    const p = location.pathname;
    return p.indexOf("/stories/") === 0 || REEL_PAGE.test(p) || p.indexOf("/direct/") === 0;
  }
  function unmute(v) {
    if (!SOUND_ON || userMuted || !wantsSound()) return;
    if (v.muted) v.muted = false;
    if (v.volume < 1) v.volume = 1;
  }
  document.addEventListener("play", function (e) {
    if (e.target && e.target.tagName === "VIDEO") unmute(e.target);
  }, true);
  document.addEventListener("click", function (e) {
    const t = e.target;
    if (t && t.closest && t.closest('[aria-label*="ute"], [aria-label*="udio"], [aria-label*="ound"]')) {
      userMuted = !userMuted;      // you tapped Instagram's own mute/unmute button
    }
  }, true);
  setInterval(function () {
    if (!wantsSound()) { userMuted = false; return; }
    const vids = document.getElementsByTagName("video");
    for (let i = 0; i < vids.length; i++) { if (!vids[i].paused) unmute(vids[i]); }
  }, 600);

  // 5) DM gestures: press and hold a message to react, swipe it right to reply.
  // Instagram shows its React / Reply options after you TAP a message, so we tap it for you,
  // then press the right option in the menu that appears.
  function isVisible(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
  }
  function candidates() {
    return Array.prototype.slice.call(document.querySelectorAll('[aria-label], [role="button"], [role="menuitem"], button')).filter(isVisible);
  }
  function describe(el) {
    const label = (el.getAttribute("aria-label") || "").trim();
    const text = (el.textContent || "").trim().slice(0, 30);
    return label || text;
  }
  function findAction(pattern, list) {
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      const label = (el.getAttribute("aria-label") || "").trim();
      const text = (el.textContent || "").trim();
      if (pattern.test(label) || (text.length < 25 && pattern.test(text))) best = el;   // last match = newest menu
    }
    return best ? (best.closest('[role="button"], button, [role="menuitem"]') || best) : null;
  }
  function press(el) {
    ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (type) {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    });
  }
  let debugBox = null;
  function showDebug(lines) {
    if (!DEBUG_DM) return;
    if (!debugBox) {
      debugBox = document.createElement("div");
      debugBox.style.cssText = "position:fixed;left:8px;right:8px;top:60px;z-index:2147483647;background:rgba(0,0,0,0.85);color:#fff;font:12px -apple-system,sans-serif;padding:10px;border-radius:10px;white-space:pre-wrap;pointer-events:none";
      document.documentElement.appendChild(debugBox);
    }
    debugBox.textContent = lines.join("\n");
    clearTimeout(debugBox.hideTimer);
    debugBox.hideTimer = setTimeout(function () { if (debugBox) { debugBox.remove(); debugBox = null; } }, 6000);
  }
  let suppressClickUntil = 0;
  document.addEventListener("click", function (e) {
    // After a hold or swipe, block the phone's own tap that follows, so it doesn't close the menu we opened
    if (e.isTrusted && Date.now() < suppressClickUntil) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  function messageAction(target, pattern, name) {
    suppressClickUntil = Date.now() + 700;
    const before = candidates();
    const already = findAction(pattern, before);
    if (already) { press(already); if (DEBUG_DM) showDebug([name + ": found straight away"]); return; }
    press(target);                                   // tap the message to open its options
    setTimeout(function () {
      const after = candidates();
      const control = findAction(pattern, after);
      if (control) {
        press(control);
        if (DEBUG_DM) showDebug([name + ": worked"]);
        return;
      }
      const fresh = after.filter(function (el) { return before.indexOf(el) === -1; }).map(describe).filter(Boolean);
      showDebug([name + " button not found. Screenshot this for Claude.", "New after tap: " + (fresh.slice(0, 15).join(" | ") || "(nothing)"),
                 "Visible: " + after.map(describe).filter(Boolean).slice(-15).join(" | ")]);
    }, 250);
  }
  function inThread() { return location.pathname.indexOf("/direct/t/") === 0; }
  let dmStartX = 0, dmStartY = 0, dmTarget = null, holdTimer = null, dmDone = false, dmRow = null;
  function clearHold() { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } }
  function resetRow() {
    if (dmRow) { dmRow.style.transition = "transform 0.15s"; dmRow.style.transform = ""; dmRow = null; }
  }
  function rowOf(el) {
    // The message line: climb up to the widest block that's still shorter than half the screen
    let node = el, best = null;
    for (let i = 0; i < 10 && node && node !== document.body; i++) {
      const r = node.getBoundingClientRect();
      if (r.height > window.innerHeight * 0.5) break;
      if (r.width >= window.innerWidth * 0.9) { best = node; break; }
      node = node.parentElement;
    }
    return best;
  }
  window.addEventListener("touchstart", function (e) {
    if (!DM_GESTURES || !inThread() || inReelMode() || e.touches.length !== 1) return;
    const t = e.target;
    if (t && t.closest && t.closest("textarea, input, [contenteditable]")) return;
    dmStartX = e.touches[0].clientX; dmStartY = e.touches[0].clientY;
    if (dmStartX < 30) return;                 // leave the screen edge for "swipe back"
    dmTarget = t; dmDone = false;
    clearHold();
    holdTimer = setTimeout(function () {       // press and hold = react
      holdTimer = null;
      if (dmTarget && !dmDone) { dmDone = true; messageAction(dmTarget, /^(react|add reaction|choose an emoji|emoji)/i, "React"); }
    }, 450);
  }, { passive: true, capture: true });
  window.addEventListener("touchmove", function (e) {
    if (!dmTarget || !e.touches.length) return;
    const dx = e.touches[0].clientX - dmStartX, dy = Math.abs(e.touches[0].clientY - dmStartY);
    if (Math.abs(dx) > 10 || dy > 10) clearHold();
    if (dmDone || dy > 30 || dx < 0) return;
    if (!dmRow) dmRow = rowOf(dmTarget);
    if (dmRow) { dmRow.style.transition = "none"; dmRow.style.transform = "translateX(" + Math.min(dx, 70) + "px)"; }
    if (dx > 60) { dmDone = true; messageAction(dmTarget, /^reply/i, "Reply"); }   // swipe right = reply
  }, { passive: true, capture: true });
  window.addEventListener("touchend", function () { clearHold(); resetRow(); dmTarget = null; }, { capture: true });
  window.addEventListener("touchcancel", function () { clearHold(); resetRow(); dmTarget = null; }, { capture: true });

  if (DEBUG_DM) setTimeout(function () { showDebug(["Instagram script " + SCRIPT_VERSION + " loaded"]); }, 1500);

  addStyle();
  checkUrl();
  setInterval(checkUrl, 500);
  new MutationObserver(function () {
    if (location.pathname === "/" || !document.getElementById("no-reels-style")) scheduleTidy();
  }).observe(root, { childList: true, subtree: true });
})();
