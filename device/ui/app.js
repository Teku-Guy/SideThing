// Side Thing UI: four screens, the button map, and a WebSocket to the device core.
// Plain JS, no build step. See SPEC.md in this folder.
"use strict";

const $ = (id) => document.getElementById(id);

// ---- The button map: the one place that says what each control does ----
// It has the shape and the action names of [buttons] in config/example.toml, so the
// dial press is `press` of `dial`. Values name an entry in ACTIONS below. The default
// map is the one in the v1 spec. To remap, change this table only. The core will own
// it later and read it from the config.
const BUTTON_MAP = {
  b1: { press: "screen:now-playing" },
  b2: { press: "screen:pomodoro", hold: "pomodoro:start-stop" },
  b3: { press: "screen:stats", hold: "stats:toggle-rig" },
  b4: { press: "screen:deck" },
  settings: { press: "nav:back", hold: "screen:off" },
  dial: { turn: "media:volume", press: "media:play-pause" },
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

// Returns whether the frame went out, so nothing on screen claims what did not happen.
function send(type, payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify({ v: 0, type, id: Math.random().toString(16).slice(2, 10), ts: Date.now(), from: "ui", payload }));
  return true;
}

// Sends what the user asked for, or says that it could not.
function command(type, payload) {
  const sent = send(type, payload);
  if (!sent) toast("Core offline");
  return sent;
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
  else if (type === "stats.snapshot") {
    if (!isStats(p)) throw new Error("not a stats payload");
    keep(rigs, p.rig, p, MAX_RIGS);
    showStats();
  }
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
  "nav:back": () => { if (backStack.length) show(backStack.pop(), false); },
  "pomodoro:start-stop": () => {
    const running = pomodoroRunning();
    if (pomodoroCommand(running ? "pause" : "start")) toast(running ? "Pomodoro paused" : "Pomodoro started");
  },
  "stats:toggle-rig": () => {
    const names = [...rigs.keys()];
    if (names.length) rig = names[(names.indexOf(rig) + 1) % names.length];
    showStats();
    toast(names.length > 1 ? `Rig: ${rig}` : "No other rig");
  },
  "media:play-pause": () => command("media.command", { source: mediaSource, command: "play_pause" }),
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
  const value = volumeSteps;
  volumeSteps = 0;
  if (!value) return;
  if (command("media.command", { source: mediaSource, command: "volume", value })) toast(`Volume ${value > 0 ? "+" : ""}${value}`);
}

// ---- The two covers: "screen off" and "block done" ----
// The input that finds a cover up only clears it. The core clears "block done" within
// milliseconds of the report, so a key or a tap has to note at its start that a cover
// was up: by its end the cover is gone.
const covered = () => !$("screen-off").hidden || !$("done").hidden;
const wake = () => { $("screen-off").hidden = true; };

// Every input ends up here, from the core (input.event) or from the browser (below).
// `press` is a short press and `hold` a long one. A `hold` with no action does nothing.
function handleInput(control, action, delta) {
  // Letting go is not an input: the release after a settings hold must not undo "screen off".
  if (action === "release") return;
  if (covered()) return wake();
  if (control === "dial_press") control = "dial"; // the map lists it under the dial, as the config does
  const entry = Object.hasOwn(BUTTON_MAP, control) ? BUTTON_MAP[control] : null;
  const name = entry && Object.hasOwn(entry, action) ? entry[action] : null;
  if (name && Object.hasOwn(ACTIONS, name)) ACTIONS[name](delta);
}

// ---- Pomodoro ----
const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
// pomodoro.state does not say if the timer runs, so it is worked out here: a command
// this page sent decides at once, and otherwise a remaining_s that moved means it runs.
// The core sends a state every second while it runs, so silence means it does not.
const pomo = { last: null, running: false, tickAt: 0, commandAt: 0 };
const pomodoroRunning = () => pomo.running && Date.now() - pomo.tickAt < 2500;

function pomodoroCommand(name) {
  if (!command("pomodoro.command", { command: name })) return false;
  if (name === "start" || name === "pause") {
    pomo.running = name === "start";
    pomo.tickAt = pomo.commandAt = Date.now();
  }
  return true;
}

function showPomodoro(p) {
  const last = pomo.last;
  const now = Date.now();
  if (p.phase === "idle") pomo.running = false;
  else if (last && last.phase === p.phase && last.block_index === p.block_index) {
    // The answer to a pause can carry one last second, so it does not count as moving.
    if (last.remaining_s !== p.remaining_s && now - pomo.commandAt > 500) pomo.running = true;
    if (last.remaining_s !== p.remaining_s) pomo.tickAt = now;
  } else pomo.tickAt = now; // the next block of a running timer
  pomo.last = { phase: p.phase, block_index: p.block_index, remaining_s: p.remaining_s };

  $("pomo-phase").textContent = p.phase;
  $("pomo-time").textContent = clock(p.remaining_s);
  // block_index is 0-based, and equals blocks_total once the last block has ended.
  $("pomo-block").textContent = `block ${Math.min(p.block_index + 1, p.blocks_total)} of ${p.blocks_total}`;
  // The device has no speaker, so a block that ended covers the whole screen.
  // Core sets block_done and clears it on the first input; the UI only follows.
  const over = p.block_index >= p.blocks_total;
  $("done-next").textContent = over ? "session finished" : `now: ${p.phase} ${clock(p.remaining_s)}`;
  const done = p.block_done === true;
  if (done && $("done").hidden) wake(); // a new notice must be seen, so it ends "screen off"
  $("done").hidden = !done;
}

// ---- Placeholders for the screens that later tickets build. Text only. ----
let mediaSource = "pc";
const rigs = new Map(); // rig -> last stats.snapshot payload
const engines = new Map(); // "rig:engine" -> last engine.status payload
let rig = null; // the rig the Stats screen shows

// Keeps at most `max` entries. A known key keeps its place, so the order of the rigs
// does not change under "next rig"; only a new key pushes the oldest one out.
function keep(map, key, value, max) {
  if (!map.has(key) && map.size >= max) map.delete(map.keys().next().value);
  map.set(key, value);
}

// What showStats reads. A payload without it is dropped, so it cannot break the screen.
const isStats = (p) =>
  typeof p.rig === "string" && Number.isFinite(p.cpu?.usage_pct) &&
  Number.isFinite(p.ram?.used_mb) && Number.isFinite(p.ram?.total_mb) && Array.isArray(p.gpus) &&
  p.gpus.every((g) => typeof g?.name === "string" && Number.isFinite(g.usage_pct) && Number.isFinite(g.temp_c));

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
  $("stats-engines").textContent = [...engines.values()].filter((e) => e.rig === rig)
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

addEventListener("wheel", (e) => {
  // The dial may arrive on either wheel axis (guess).
  const delta = (e.deltaY || e.deltaX) > 0 ? 1 : -1;
  $("event").textContent = `dial ${delta > 0 ? "right" : "left"}`;
  report("dial", "turn", delta);
  if (devKeys) handleInput("dial", "turn", delta);
});

// Keys that are down, each with what its release will do:
//   { state: "down", timer }  not yet a hold: the release is a press
//   { state: "held" }         the hold has run: the release does nothing
//   { state: "consumed" }     it cleared a cover: neither hold nor release does anything
const keysDown = new Map();

addEventListener("keydown", (e) => {
  const control = Object.hasOwn(KEYS, e.key) ? KEYS[e.key] : null;
  const wasCovered = covered();
  // Before every return below: the browser must not click a focused button with a key
  // that is a control, or with one that only cleared a cover.
  if (control || wasCovered || keysDown.get(e.key)?.state === "consumed") e.preventDefault();
  if (e.repeat) return;
  $("event").textContent = `key ${e.key}`;
  report(control || "dial_press", "press");
  if (!devKeys) return;
  clearTimeout(keysDown.get(e.key)?.timer); // a keyup this page never saw
  if (wasCovered) {
    wake();
    keysDown.set(e.key, { state: "consumed" });
  } else if (control) {
    const timer = setTimeout(() => {
      keysDown.set(e.key, { state: "held" });
      $("event").textContent = `${control} hold`;
      handleInput(control, "hold");
    }, HOLD_MS);
    keysDown.set(e.key, { state: "down", timer });
  }
});
addEventListener("keyup", (e) => {
  const key = keysDown.get(e.key);
  keysDown.delete(e.key);
  if (key?.state !== "down") return;
  clearTimeout(key.timer);
  handleInput(KEYS[e.key], "press");
});
// A window that loses focus never sees the keyup: drop the pending holds.
addEventListener("blur", () => {
  for (const key of keysDown.values()) clearTimeout(key.timer);
  keysDown.clear();
});

// A tap that starts under a cover is used up by clearing it. Its click comes after the
// cover is gone and would land on what was underneath, so it is stopped here. Only the
// next tap ends that, not a timer: a finger can rest on the glass for any time.
let swallowClick = false;
addEventListener("pointerdown", (e) => {
  if (e.isPrimary) swallowClick = covered(); // a second finger makes no click
  $("event").textContent = `touch ${Math.round(e.clientX)},${Math.round(e.clientY)}`;
  report("dial_press", "press");
  wake();
}, true);
addEventListener("click", (e) => {
  if (!swallowClick) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
// A tapped button must not keep the focus, or a later key would click it again.
addEventListener("mousedown", (e) => e.preventDefault());

document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => show(tab.dataset.screen)));
document.querySelectorAll("#pomo-buttons button").forEach((b) =>
  b.addEventListener("click", () => pomodoroCommand(b.dataset.cmd)));

show(SCREENS[0], false);
connect();
