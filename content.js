(() => {
  const defaults = { enabled: true, speed: false };
  const ads = [
    "ytd-ad-slot-renderer", "ytd-display-ad-renderer", "ytd-promoted-video-renderer",
    "ytd-in-feed-ad-layout-renderer", "ytd-promoted-sparkles-web-renderer",
    "ytd-banner-promo-renderer", "ytd-video-masthead-ad-v3-renderer",
    "ytd-companion-slot-renderer", "ytd-action-companion-ad-renderer",
    "ytd-player-legacy-desktop-watch-ads-renderer", "#player-ads", "#masthead-ad",
    "ytd-rich-item-renderer:has(ytd-ad-slot-renderer)",
    "ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer)",
    "#movie_player .ytp-ad-overlay-container"
  ];
  const skip = [
    "button.ytp-ad-skip-button", "button.ytp-ad-skip-button-modern",
    "button.ytp-skip-ad-button", "button.ytp-ad-skip-button-slot",
    ".ytp-ad-skip-button-container button", ".ytp-skip-ad-button button"
  ].join(",");
  const style = document.createElement("style");
  style.textContent = ads.map(s => s + "{display:none!important}").join("\n");
  let config, timer, accelerated, lastClick = -Infinity;
  function restore() {
    if (!accelerated) return;
    const { video, rate } = accelerated;
    accelerated = null;
    if (video.playbackRate === 8) video.playbackRate = rate;
  }
  function check() {
    const player = document.querySelector("#movie_player.ad-showing");
    const video = player?.querySelector("video.html5-main-video");
    if (accelerated && (!config.speed || accelerated.video !== video ||
        accelerated.src !== video.currentSrc)) restore();
    if (!player) return;
    if (performance.now() - lastClick >= 900) {
      for (const button of player.querySelectorAll(skip)) {
        if (button.disabled || button.closest('[aria-disabled="true"],[aria-hidden="true"]') ||
            !button.getClientRects().length) continue;
        const css = getComputedStyle(button);
        if (css.visibility !== "visible" || css.opacity === "0" || css.pointerEvents === "none") continue;
        lastClick = performance.now();
        restore();
        button.click();
        return;
      }
    }
    if (config.speed && video && !accelerated && !video.paused &&
        Number.isFinite(video.duration) && video.playbackRate < 8) {
      accelerated = { video, rate: video.playbackRate, src: video.currentSrc };
      video.playbackRate = 8;
    }
  }
  function apply(settings) {
    config = settings;
    clearInterval(timer);
    if (!config.enabled) {
      style.remove();
      restore();
      return;
    }
    if (!style.isConnected) document.documentElement.append(style);
    timer = setInterval(check, 250);
    check();
  }
  function init() {
    chrome.storage.local.onChanged.addListener(() => chrome.storage.local.get(defaults, apply));
    chrome.storage.local.get(defaults, apply);
    window.addEventListener("pagehide", restore);
  }
  if (document.documentElement) init();
  else document.addEventListener("DOMContentLoaded", init, { once: true });
})();
