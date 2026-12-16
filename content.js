(() => {
  const defaults = { enabled: true, direct: true, quick: false, fallback: true, speed: false };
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
  const skipGraceMs = 500;
  const maxAdSeconds = 120;
  let config, timer, accelerated, attempt;

  function canClick(button) {
    if (button.matches(":disabled") ||
        button.closest('[aria-disabled="true"],[aria-hidden="true"],[inert]') ||
        !button.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const { left, top, width, height } = button.getBoundingClientRect();
    return width > 0 && height > 0 && getComputedStyle(button).pointerEvents !== "none" &&
      button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  }

  function sameMedia(state, video) {
    return video && state.video === video && state.src === video.currentSrc &&
      state.duration === video.duration;
  }

  function matchesAdClock(player, duration) {
    const clock = player.querySelector(".ytp-time-duration")?.textContent.trim();
    if (!clock || !/^\d+:\d{2}$/.test(clock)) return false;
    const [minutes, seconds] = clock.split(":").map(Number);
    return Math.abs(minutes * 60 + seconds - duration) < 1;
  }

  // A click event alone does not mean YouTube actually skipped the ad.
  function trySkip(player, video) {
    if (!attempt) {
      const button = Array.from(player.querySelectorAll(skip)).find(canClick);
      if (!button) return;
      attempt = {
        button, video, src: video.currentSrc, duration: video.duration,
        time: video.currentTime, clickedAt: performance.now(),
        pending: config.fallback && player.classList.contains("ad-interrupting")
      };
      button.click();
      return;
    }
    const elapsed = performance.now() - attempt.clickedAt;
    if (!attempt.pending || elapsed < skipGraceMs) return;
    attempt.pending = false;

    // Only seek within a short, separate ad that is still playing and skippable.
    const { button, duration, time, src } = attempt;
    if (!config.fallback || elapsed > 2000 || !src || duration > maxAdSeconds ||
        !player.classList.contains("ad-interrupting") || !matchesAdClock(player, duration) ||
        !player.contains(button) || !button.closest(".video-ads") ||
        !button.matches(skip) || !canClick(button) ||
        video.paused || video.seeking || video.ended || video.currentTime <= time ||
        duration - video.currentTime < 1) return;
    const target = duration - 0.15;
    const ranges = video.seekable;
    if (ranges.length === 1 && ranges.start(0) <= target && target <= ranges.end(0)) {
      video.currentTime = target;
    }
  }

  function restore() {
    if (!accelerated) return;
    const { video, rate } = accelerated;
    accelerated = null;
    video.removeEventListener("ended", restore);
    video.removeEventListener("emptied", restore);
    if (video.playbackRate === 8) video.playbackRate = rate;
  }
  function check() {
    const player = document.querySelector("#movie_player.ad-showing");
    const video = player?.querySelector("video.html5-main-video");
    if (accelerated && (!config.speed || !sameMedia(accelerated, video))) restore();
    if (attempt && !sameMedia(attempt, video)) attempt = null;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0 || video.ended) {
      attempt = null;
      return;
    }
    if (config.speed && !accelerated && !video.paused && video.playbackRate < 8) {
      accelerated = { video, rate: video.playbackRate, src: video.currentSrc, duration: video.duration };
      video.addEventListener("ended", restore);
      video.addEventListener("emptied", restore);
      video.playbackRate = 8;
    }
    trySkip(player, video);
  }
  function apply(settings) {
    config = settings;
    const direct = config.enabled && config.direct;
    document.dispatchEvent(new Event(direct && config.quick ? "quietyt:quick-on" : "quietyt:quick-off"));
    document.dispatchEvent(new Event(direct ? "quietyt:direct-on" : "quietyt:direct-off"));
    clearInterval(timer);
    if (!config.enabled) {
      attempt = null;
      style.remove();
      restore();
      return;
    }
    if (!style.isConnected) document.documentElement?.append(style);
    timer = setInterval(check, 250);
    check();
  }
  // Read settings before the initial player data is consumed, even if the
  // document root is not available yet.
  chrome.storage.local.onChanged.addListener(() => chrome.storage.local.get(defaults, apply));
  chrome.storage.local.get(defaults, apply);
  document.addEventListener("DOMContentLoaded", () => {
    if (config?.enabled && !style.isConnected) document.documentElement.append(style);
  }, { once: true });
  window.addEventListener("pagehide", restore);
})();
