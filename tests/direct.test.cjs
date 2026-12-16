// Run from the extension directory with node --test tests/direct.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "..", "direct.js"), "utf8");
const id = "abcdefghijk";

function fixture({ query = "", live = false, stream = "https://cdn.googlevideo.com/media?private=1" } = {}) {
  const handlers = new Map();
  let timer;
  const links = [], retries = [];
  const doc = {
    readyState: "loading", hidden: false,
    head: { append: link => links.push(link) },
    createElement: () => ({ remove() { links.splice(links.indexOf(this), 1); } }),
    addEventListener: (name, fn) => handlers.set(name, fn)
  };
  const player = {
    classList: { contains: () => false },
    getVideoData: () => ({ video_id: id }),
    getCurrentTime: () => 0,
    loadVideoById: (...args) => retries.push(args)
  };
  const video = {
    isConnected: true, currentTime: 0, readyState: 0,
    matches: () => true, closest: s => s === "#movie_player" ? player : null
  };
  const emit = name => handlers.get(name)({ target: video, isTrusted: true });
  const flush = () => { const fn = timer; timer = undefined; fn?.(); };
  const json = { parse: JSON.parse };
  const ctx = {
    window: { addEventListener: doc.addEventListener }, document: doc,
    location: new URL("https://www.youtube.com/watch?v=" + id + query),
    URL, navigator: {}, JSON: json, Response: class { json() { return Promise.resolve(this.data); } },
    setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = undefined; }
  };
  vm.runInNewContext(source, ctx);
  emit("quietyt:quick-on");
  emit("quietyt:direct-on");
  const input = {
    videoDetails: { videoId: id, isLiveContent: live }, streamingData: { serverAbrStreamingUrl: stream },
    playabilityStatus: { status: "OK" }, captions: { keep: true },
    playerAds: [{}], adSlots: [{}], adPlacements: [{}], adBreakHeartbeatParams: {}
  };
  const raw = JSON.stringify(input);
  ctx.window.ytInitialPlayerResponse = input;
  return { ctx, input, raw, emit, flush, video, links, retries, player };
}

test("filter initial, multipart and native responses, keep media and captions", async () => {
  const { input, raw, ctx, links, emit } = fixture();
  const original = JSON.parse(raw);
  for (const field of ["videoDetails", "streamingData", "playabilityStatus", "captions"]) {
    assert.deepEqual(input[field], original[field]);
  }
  assert.deepEqual(Object.keys(input).sort(), ["captions", "playabilityStatus", "streamingData", "videoDetails"]);
  assert.equal(links[0].href, "https://cdn.googlevideo.com");
  const parts = ctx.JSON.parse(JSON.stringify([{responseContext:{}}, {playerResponse:original}]));
  assert.deepEqual(parts[1].playerResponse, input);
  const response = new ctx.Response();
  response.url = "https://www.youtube.com/youtubei/v1/player?test";
  response.data = JSON.parse(raw);
  assert.deepEqual(await response.json(), input);
  emit("quietyt:direct-off");
  assert.equal(links.length, 0);
  assert.equal(ctx.JSON.parse, JSON.parse);
  assert.deepEqual(ctx.JSON.parse(raw), original);
});

test("preconnect only to an HTTPS media origin", () => {
  for (const stream of ["https://googlevideo.com.example.com", "http://cdn.googlevideo.com", "invalid"]) {
    assert.equal(fixture({ stream }).links.length, 0);
  }
});

test("an initial stall can only retry once", () => {
  const { emit, flush, retries } = fixture();
  for (let i = 0; i < 3; i++) { emit("waiting"); flush(); }
  assert.deepEqual(retries, [[id, 0]]);
});

test("never restart live video, playlists, timestamps or a video already playing", () => {
  for (const options of [{live:true}, {query:"&list=abc"}, {query:"&t=45"}, {query:"#t=12"}]) {
    const { emit, flush, retries } = fixture(options);
    emit("waiting"); flush();
    assert.equal(retries.length, 0);
  }
  for (const event of ["playing", "seeking", "pause", "pointerdown", "keydown", "loadedmetadata",
    "yt-navigate-start", "pagehide", "visibilitychange", "quietyt:direct-off", "quietyt:quick-off"]) {
    const { emit, flush, retries } = fixture();
    emit("waiting"); emit(event); flush();
    assert.equal(retries.length, 0, event);
  }
  const { video, emit, flush, retries } = fixture();
  emit("waiting"); video.currentTime = 33; flush();
  assert.equal(retries.length, 0);
});
