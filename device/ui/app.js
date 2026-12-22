// Side Thing UI: four screens, the button map, and a WebSocket to the device core.
// Plain JS, no build step. See SPEC.md in this folder.
"use strict";

const $ = (id) => document.getElementById(id);

// ---- The button map: the one place that says what each control does ----
// Keys are input.event `control` values, then the `action`. Values name an entry in
// ACTIONS below. The default map is the one in the v1 spec. To remap, change this
// table only. The core will own it later and read it from the config.
const BUTTON_MAP = {
  b1: { press: "screen:now-playing" },
  b2: { press: "screen:pomodoro", hold: "pomodoro:toggle" },
  b3: { press: "screen:stats", hold: "stats:next-rig" },
  b4: { press: "screen:deck" },
  settings: { press: "back", hold: "screen:off" },
  dial: { turn: "media:volume" },
  dial_press: { press: "media:play_pause" },
};

// Dev mode, and the device until the core reads /dev/input: what Chromium itself
// receives, as input.event controls. Keys 1 to 4 and Escape are the dev keys;
// `m` and Enter are what the device's settings button and dial press send (guess).
// None of the codes is recorded in docs/input-map.md yet, so all of this is a guess.
const KEYS = { 1: "b1", 2: "b2", 3: "b3", 4: "b4", Escape: "settings", m: "settings", Enter: "dial_press" };
const HOLD_MS = 600; // a key held this long is a hold, not a press
const SCREENS = ["now-playing", "pomodoro", "stats", "deck"];
const MAX_BACK = 8; // screens remembered for "back"
const MAX_RIGS = 4; // rigs and engines kept, so a noisy sender cannot grow the page
const MAX_ENGINES = 8;
const MAX_TILES = 8; // one 4x2 page

// ---- Link to the core ----
let ws;

function send(type, payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ v: 0, type, id: Math.random().toString(16).slice(2, 10), ts: Date.now(), from: "ui", payload }));
}

function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => {
    $("status").textContent = "connected to core";
    $("status").parentElement.classList.remove("offline");
    send("hello", { role: "ui", version: "0" });
  };
  ws.onclose = () => {
    $("status").textContent = "core offline, retrying...";
    $("status").parentElement.classList.add("offline");
    clearData();
    setTimeout(connect, 2000);
  };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch (err) { console.warn("core sent a frame that is not JSON:", err); return; }
    if (!msg || typeof msg !== "object" || !msg.payload || typeof msg.payload !== "object") return;
    // A payload that is not what PROTOCOL.md says must not stop the page.
    try { receive(msg.type, msg.payload); } catch (err) { console.warn("bad frame from core:", msg.type, String(err)); }
  };
}

function receive(type, p) {
  if (type === "pomodoro.state") showPomodoro(p);
  else if (type === "input.event") {
    $("event").textContent = `${p.control} ${p.action}`;
    handleInput(p.control, p.action, p.delta);
  } else if (type === "media.state") showMedia(p);
  else if (type === "stats.snapshot") { keep(rigs, String(p.rig), p, MAX_RIGS); showStats(); }
  else if (type === "engine.status") { keep(engines, `${p.rig}:${p.engine}`, p, MAX_ENGINES); showStats(); }
  else if (type === "deck.layout") showDeck(p);
  else if (type === "error") console.warn("core refused a frame:", p.code, p.message);
}

// ---- Screens ----
let current = null;
const backStack = [];

function show(screen, remember = true) {
  if (!SCREENS.includes(screen) || screen === current) return;
  if (remember && current) {
    backStack.push(current);
    if (backStack.length > MAX_BACK) backStack.shift();
  }
  current = screen;
  for (const name of SCREENS) $(`screen-${name}`).hidden = name !== screen;
  document.querySelectorAll(".tab").forEach((tab) => {
    if (tab.dataset.screen === screen) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
}

let toastTimer = 0;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 1200);
}

// ---- Actions the button map can name ----
const ACTIONS = {
  "screen:now-playing": () => show("now-playing"),
  "screen:pomodoro": () => show("pomodoro"),
  "screen:stats": () => show("stats"),
  "screen:deck": () => show("deck"),
  "screen:off": () => { $("screen-off").hidden = false; },
  back: () => { if (backStack.length) show(backStack.pop(), false); },
  "pomodoro:toggle": () => {
    const running = pomodoroRunning();
    send("pomodoro.command", { command: running ? "pause" : "start" });
    pomo.running = !running;
    pomo.tickAt = Date.now();
    toast(running ? "Pomodoro paused" : "Pomodoro started");
  },
  "stats:next-rig": () => {
    const names = [...rigs.keys()];
    if (names.length) rig = names[(names.indexOf(rig) + 1) % names.length];
    showStats();
    toast(names.length > 1 ? `Rig: ${rig}` : "No other rig");
  },
  "media:play_pause": () => send("media.command", { source: mediaSource, command: "play_pause" }),
  "media:volume": (delta) => {
    // A fast dial sends many events: add them up and send one command at most every 100 ms.
    // `value` is the number of steps, up or down: PROTOCOL.md does not say yet what volume takes.
    volumeSteps += Number.isFinite(delta) ? delta : 0;
    if (!volumeTimer) volumeTimer = setTimeout(flushVolume, 100);
  },
};

let volumeSteps = 0;
let volumeTimer = 0;
function flushVolume() {
  volumeTimer = 0;
  if (!volumeSteps) return;
  send("media.command", { source: mediaSource, command: "volume", value: volumeSteps });
  toast(`Volume ${volumeSteps > 0 ? "+" : ""}${volumeSteps}`);
  volumeSteps = 0;
}

// Every input ends up here, from the core (input.event) or from the browser (below).
// `press` is a short press and `hold` a long one. A `hold` with no action does nothing.
function handleInput(control, action, delta) {
  // Letting go is not an input: the release after a settings hold must not undo "screen off".
  if (action === "release") return;
  // The first input after "screen off" or "block done" only clears the cover.
  if (!$("screen-off").hidden) { $("screen-off").hidden = true; return; }
  if (!$("done").hidden) return;
  const entry = Object.hasOwn(BUTTON_MAP, control) ? BUTTON_MAP[control] : null;
  const name = entry && Object.hasOwn(entry, action) ? entry[action] : null;
  if (name && Object.hasOwn(ACTIONS, name)) ACTIONS[name](delta);
}

// ---- Pomodoro ----
const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
// pomodoro.state does not say if the timer runs, so it is worked out here: the core
// sends a state every second while it runs, with a new remaining_s.
const pomo = { last: null, running: false, tickAt: 0 };
const pomodoroRunning = () => pomo.running && Date.now() - pomo.tickAt < 2500;

function showPomodoro(p) {
  const last = pomo.last;
  if (p.phase === "idle") pomo.running = false;
  else if (last && last.phase === p.phase && last.block_index === p.block_index) {
    pomo.running = last.remaining_s !== p.remaining_s;
    if (pomo.running) pomo.tickAt = Date.now();
  }
  pomo.last = { phase: p.phase, block_index: p.block_index, remaining_s: p.remaining_s };

  $("pomo-phase").textContent = p.phase;
  $("pomo-time").textContent = clock(p.remaining_s);
  $("pomo-block").textContent = `block ${p.block_index} of ${p.blocks_total}`;
  // The device has no speaker, so a block that ended covers the whole screen.
  // Core sets block_done and clears it on the first input; the UI only follows.
  const over = p.block_index >= p.blocks_total;
  $("done-next").textContent = over ? "session finished" : `now: ${p.phase} ${clock(p.remaining_s)}`;
  $("done").hidden = p.block_done !== true;
}

// ---- Placeholders for the screens that later tickets build. Text only. ----
let mediaSource = "pc";
const rigs = new Map(); // rig -> last stats.snapshot payload
const engines = new Map(); // "rig:engine" -> last engine.status payload
let rig = null; // the rig the Stats screen shows

// Keeps the newest `max` entries of a map.
function keep(map, key, value, max) {
  map.delete(key);
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value);
}

function showMedia(p) {
  if (typeof p.source === "string") mediaSource = p.source;
  $("media-app").textContent = `${p.app} - ${p.playing ? "playing" : "paused"}`;
  $("media-title").textContent = p.title;
  $("media-artist").textContent = p.artist;
  const known = p.duration_ms > 0;
  $("media-bar").style.width = known ? `${Math.min(100, Math.max(0, (p.position_ms / p.duration_ms) * 100))}%` : "0";
  $("media-time").textContent = known ? `${clock(Math.floor(p.position_ms / 1000))} / ${clock(Math.floor(p.duration_ms / 1000))}` : "";
}

function showStats() {
  if (rig === null || !rigs.has(rig)) rig = rigs.size ? rigs.keys().next().value : null;
  const s = rig === null ? null : rigs.get(rig);
  const gb = (mb) => (mb / 1024).toFixed(1);
  $("stats-rig").textContent = s ? `Stats - ${rig}` : "Stats";
  $("stats-cpu").textContent = s ? `CPU ${Math.round(s.cpu.usage_pct)}%` : "Nothing from the PC yet";
  $("stats-ram").textContent = s ? `RAM ${gb(s.ram.used_mb)} / ${gb(s.ram.total_mb)} GB` : "";
  $("stats-gpus").textContent = s
    ? s.gpus.slice(0, 4).map((g) => `${g.name} ${Math.round(g.usage_pct)}% ${Math.round(g.temp_c)}°C`).join(" · ") || "No GPU"
    : "";
  $("stats-engines").textContent = [...engines.values()]
    .map((e) => `${e.engine} ${e.up ? (e.model ? `up: ${e.model}` : "up") : "down"}`).join(" · ");
}

function showDeck(p) {
  const page = Array.isArray(p.pages) && p.pages.length ? p.pages[0] : null;
  $("deck-page").textContent = page ? `Deck - ${page.name}` : "Deck";
  const tiles = page && Array.isArray(page.tiles) ? page.tiles : [];
  document.querySelectorAll("#deck-grid .tile").forEach((el, i) => {
    el.textContent = i < MAX_TILES && tiles[i] ? String(tiles[i].label) : "";
  });
}

// When the core goes away, what the screens show is no longer true.
function clearData() {
  rigs.clear();
  engines.clear();
  rig = null;
  showStats();
  showDeck({});
  $("media-app").textContent = "Now playing";
  $("media-title").textContent = "Nothing from the PC yet";
  $("media-artist").textContent = "";
  $("media-time").textContent = "";
  $("media-bar").style.width = "0";
  pomo.last = null;
  pomo.running = false;
  $("pomo-phase").textContent = "idle";
  $("pomo-time").textContent = "--:--";
  $("pomo-block").textContent = "";
  $("done").hidden = true;
}

// ---- Input from the browser ----
// Two jobs. First, dev mode: the keys in KEYS and the wheel act as the buttons and the
// dial, through the same handleInput as the core's events. Second, tell the core there
// was input, by the interim rule in device/core/SPEC.md (it clears "block done").
// `?keys=off` turns the first job off, for when the core reads /dev/input and sends
// input.event itself, so that a press is not handled twice.
const devKeys = new URLSearchParams(location.search).get("keys") !== "off";
const report = (control, action, delta) =>
  send("input.event", delta === undefined ? { control, action } : { control, action, delta });
const holdTimers = new Map(); // key -> timer, while the key is down and not yet a hold

addEventListener("wheel", (e) => {
  // The dial may arrive on either wheel axis (guess).
  const delta = (e.deltaY || e.deltaX) > 0 ? 1 : -1;
  $("event").textContent = `dial ${delta > 0 ? "right" : "left"}`;
  report("dial", "turn", delta);
  if (devKeys) handleInput("dial", "turn", delta);
});
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const control = Object.hasOwn(KEYS, e.key) ? KEYS[e.key] : null;
  $("event").textContent = `key ${e.key}`;
  report(control || "dial_press", "press");
  if (!devKeys || !control || holdTimers.has(e.key)) return;
  e.preventDefault();
  holdTimers.set(e.key, setTimeout(() => {
    holdTimers.set(e.key, 0);
    $("event").textContent = `${control} hold`;
    handleInput(control, "hold");
  }, HOLD_MS));
});
addEventListener("keyup", (e) => {
  if (!holdTimers.has(e.key)) return;
  const timer = holdTimers.get(e.key);
  holdTimers.delete(e.key);
  if (!timer) return; // it was a hold, already handled
  clearTimeout(timer);
  handleInput(KEYS[e.key], "press");
});
// A window that loses focus never sees the keyup: drop the pending holds.
addEventListener("blur", () => {
  for (const timer of holdTimers.values()) clearTimeout(timer);
  holdTimers.clear();
});
addEventListener("pointerdown", (e) => {
  $("event").textContent = `touch ${Math.round(e.clientX)},${Math.round(e.clientY)}`;
  report("dial_press", "press");
  // A touch wakes the screen like any input; the tap itself is then not used.
  if (!$("screen-off").hidden) { $("screen-off").hidden = true; e.preventDefault(); }
});

document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => show(tab.dataset.screen)));
document.querySelectorAll("#pomo-buttons button").forEach((b) =>
  b.addEventListener("click", () => send("pomodoro.command", { command: b.dataset.cmd })));

show(SCREENS[0], false);
connect();
