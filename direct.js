// Runs in the YouTube page, without extension APIs or access to extension storage.
(() => {
  const initialKey = "ytInitialPlayerResponse";
  let active = false;
  let originalParse, originalJson;
  let quick = false;
  let retryTimer;
  let startupId;
  let handledId;
  let connection;

  // Prepare only the origin of the selected video. Never prefetch a media URL.
  function warmConnection(stream) {
    if (!document.head || !stream || document.hidden || navigator.connection?.saveData) return;
    let url;
    try { url = new URL(stream); } catch { return; }
    if (url.protocol !== "https:" || url.port || !url.hostname.endsWith(".googlevideo.com") ||
        connection?.href === url.origin + "/") return;
    connection?.remove();
    connection = document.createElement("link");
    connection.rel = "preconnect";
    connection.crossOrigin = "anonymous";
    connection.href = url.origin;
    document.head.append(connection);
  }

  // A rebuffer in the middle of a video must never restart the video.
  function cancelRetry() {
    clearTimeout(retryTimer);
  }

  function onWaiting(event) {
    if (!active || !quick || !event.isTrusted || !startupId || handledId === startupId) return;
    const video = event.target;
    if (!video.matches?.("#movie_player video.html5-main-video") ||
        video.currentTime !== 0 || video.readyState !== 0) return;
    const id = startupId;
    const url = new URL(location.href);
    if (url.pathname !== "/watch" || url.searchParams.get("v") !== id || url.hash ||
        ["list", "start", "end", "t", "time_continue"].some(k => url.searchParams.has(k))) return;
    handledId = id;
    cancelRetry();
    retryTimer = setTimeout(() => {
      const player = video.closest("#movie_player");
      if (!active || !quick || location.href !== url.href || startupId !== id ||
          document.hidden || !video.isConnected || !player || player.classList.contains("ad-showing") ||
          video.paused || video.seeking || video.ended || video.error || video.currentTime !== 0 ||
          video.readyState !== 0 || player.getVideoData?.()?.video_id !== id ||
          player.getCurrentTime?.() !== 0 || typeof player.loadVideoById !== "function") return;
      // Let the native player resolve the same video once. Never loop or reload the tab.
      player.loadVideoById(id, 0);
    }, 1200);
  }

  document.addEventListener("waiting", onWaiting, true);
  for (const event of ["playing", "pause", "seeking", "loadedmetadata"]) {
    document.addEventListener(event, e => {
      if (!e.target.matches?.("#movie_player video.html5-main-video")) return;
      cancelRetry();
      if (event === "playing" && startupId && !e.target.closest(".ad-showing")) handledId = startupId;
    }, true);
  }
  for (const event of ["pointerdown", "keydown", "yt-navigate-start", "visibilitychange"]) {
    document.addEventListener(event, cancelRetry, true);
  }
  window.addEventListener("pagehide", cancelRetry);
  document.addEventListener("quietyt:quick-on", () => { quick = true; });
  document.addEventListener("quietyt:quick-off", () => { quick = false; cancelRetry(); });

  // Only change ad schedules in playable video responses. Leave the media,
  // player settings, captions, and playability decisions intact.
  function filterPlayer(player) {
    if (!player?.streamingData || player.playabilityStatus?.status !== "OK") return;
    const id = player.videoDetails?.videoId;
    if (typeof id !== "string" || id.length !== 11) return;
    if (location.pathname === "/watch" && new URL(location.href).searchParams.get("v") === id) {
      warmConnection(player.streamingData.serverAbrStreamingUrl);
      if (player.adSlots?.length && !player.videoDetails.isLiveContent && !player.videoDetails.isLive) {
        startupId = id;
      }
    }
    if (Array.isArray(player.adSlots)) delete player.adSlots;
    if (Array.isArray(player.adPlacements)) delete player.adPlacements;
    if (Array.isArray(player.playerAds)) delete player.playerAds;
    delete player.adBreakHeartbeatParams;
  }

  // Initial watch page: intercept one assignment, then restore a data property.
  function setInitial(value) {
    if (active) filterPlayer(value);
    Object.defineProperty(window, initialKey, {
      configurable: true, enumerable: true, writable: true, value
    });
  }

  // In-page navigation and ad schedule refreshes can return multiple parts.
  function filterResponse(value) {
    if (!active || !value || typeof value !== "object") return value;
    if (Array.isArray(value)) {
      if (value[0]?.playerResponse || value[0]?.responseContext) {
        for (const part of value) filterPlayer(part?.playerResponse);
      }
    } else {
      filterPlayer(value.playerResponse ?? value);
    }
    return value;
  }

  function parse(text, reviver) {
    const value = Reflect.apply(originalParse, this, arguments);
    return typeof reviver === "function" ? value : filterResponse(value);
  }

  // Response.json() uses the browser's internal parser, not window.JSON.parse.
  function json() {
    const result = Reflect.apply(originalJson, this, arguments);
    if (!active || !/^https:\/\/www\.youtube\.com\/youtubei\/v1\/(player|get_watch)(\?|$)/.test(this.url)) return result;
    return result.then(filterResponse);
  }

  document.addEventListener("quietyt:direct-on", () => {
    if (active) return;
    active = true;
    originalParse ??= JSON.parse;
    originalJson ??= Response.prototype.json;
    if (JSON.parse === originalParse) JSON.parse = parse;
    if (Response.prototype.json === originalJson) Response.prototype.json = json;
    if (location.pathname !== "/watch" || document.readyState !== "loading") return;
    if (Object.hasOwn(window, initialKey)) {
      filterPlayer(window[initialKey]);
    } else {
      Object.defineProperty(window, initialKey, { configurable: true, set: setInitial });
    }
  });

  document.addEventListener("quietyt:direct-off", () => {
    active = false;
    cancelRetry();
    startupId = undefined;
    connection?.remove();
    connection = undefined;
    if (JSON.parse === parse) JSON.parse = originalParse;
    if (Response.prototype.json === json) Response.prototype.json = originalJson;
    if (Object.getOwnPropertyDescriptor(window, initialKey)?.set === setInitial) {
      delete window[initialKey];
    }
  });
})();
