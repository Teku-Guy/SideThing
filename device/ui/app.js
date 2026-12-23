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
// receives, as input.event controls. On the Car Thing the kernel codes are KEY_1 to
// KEY_4 for buttons 1 to 4, KEY_M for settings, KEY_ENTER for the dial press and
// KEY_ESC for the back button by the dial (by elimination), see docs/input-map.md.
// Buttons 1 to 4 were seen to switch tabs there; that the others reach the page as
// `m`, Enter and Escape is a (guess). The protocol has no control for the back
// button yet, so it counts as `settings`.
const KEYS = { 1: "b1", 2: "b2", 3: "b3", 4: "b4", Escape: "settings", m: "settings", Enter: "dial_press" };
const HOLD_MS = 600; // a key held this long is a hold, not a press
const TURN_GAP_MS = 300; // the dial has to rest this long before it acts again after clearing a cover
// A pairing prompt takes no answer this soon after it comes into view: nobody has read it
// yet. Longer than HOLD_MS, so a short press that began before the prompt is over by then,
// also when the core reports it at its end.
const PROMPT_SETTLE_MS = HOLD_MS + 100;
// A no counts only when it began this long after the prompt came into view. After a no the
// core asks nobody for a minute or more, so one by accident costs more than a late one.
const PROMPT_NO_MS = 1500;
const PROMPT_WAIT_MS = 4000; // the core answers an agent.pair at once; after this long it did not
const SCREENS = ["now-playing", "pomodoro", "stats", "deck"];
const MAX_BACK = 8; // screens remembered for "back"
const MAX_RIGS = 4; // rigs and engines kept, so a noisy sender cannot grow the page
const MAX_ENGINES = 8;
const MAX_LINKS = 8; // agents whose agent.link is kept
const MAX_TILES = 8; // one 4x2 page

// ---- Link to the core ----
let ws;

const linkUp = () => Boolean(ws) && ws.readyState === WebSocket.OPEN;

// Returns whether the frame went out, so nothing on screen claims what did not happen.
function send(type, payload) {
  if (!linkUp()) return false;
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
  if (type === "pomodoro.state") {
    if (!isPomodoro(p)) throw new Error("not a pomodoro payload");
    showPomodoro(p);
  }
  else if (type === "input.event") {
    $("event").textContent = `${p.control} ${p.action}`;
    handleInput(p.control, p.action, p.delta);
  } else if (type === "media.state") showMedia(p);
  else if (type === "stats.snapshot") {
    if (!isStats(p)) throw new Error("not a stats payload");
    keep(rigs, p.rig, p, MAX_RIGS);
    showStats();
  }
  else if (type === "engine.status") {
    if (typeof p.rig !== "string" || typeof p.engine !== "string") throw new Error("not an engine payload");
    keep(engines, `${p.rig}:${p.engine}`, p, MAX_ENGINES);
    showStats();
  }
  else if (type === "deck.layout") showDeck(p);
  else if (type === "agent.link") {
    if (isAgentLink(p)) showLink(p);
    else if (isNewerLink(p)) showUnknownLink(p);
    else throw new Error("not an agent.link payload");
  }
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
  "screen:off": () => { $("screen-off").hidden = false; endGestures(); },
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
  "media:play-pause": () => mediaCommand({ command: "play_pause" }),
  "media:volume": (delta) => {
    // A fast dial sends many events: add them up and send one command at most every 100 ms.
    // `value` is the number of steps, up or down: PROTOCOL.md does not say yet what volume takes.
    volumeSteps += Number.isFinite(delta) ? delta : 0;
    if (!volumeTimer) volumeTimer = setTimeout(flushVolume, 100);
  },
};

// The media controls are greyed out while no PC is online, and then they send nothing.
function mediaCommand(payload) {
  if (linkUp() && !pcUp()) {
    toast(noticeText(pcProblems()) || "PC not connected");
    return false;
  }
  return command("media.command", { source: mediaSource, ...payload });
}

let volumeSteps = 0;
let volumeTimer = 0;
function flushVolume() {
  volumeTimer = 0;
  const value = volumeSteps;
  volumeSteps = 0;
  if (!value) return;
  if (mediaCommand({ command: "volume", value })) toast(`Volume ${value > 0 ? "+" : ""}${value}`);
}

// ---- The two covers: "screen off" and "block done" ----
// The input that finds a cover up only clears it. The core clears "block done" within
// milliseconds of the report, so a key or a tap has to note at its start that a cover
// was up: by its end the cover is gone.
const covered = () => !$("screen-off").hidden || !$("done").hidden;
const wake = () => { $("screen-off").hidden = true; };

// A cover has just come up: what was already held down began before it, so it must
// neither clear the cover nor act under it.
function endGestures() {
  for (const [id, key] of keysDown) {
    clearTimeout(key.timer);
    keysDown.set(id, { state: "consumed" });
  }
  swallowClick = true; // for a finger that is down; the next tap resets it
  tapAskId = 0;
}

let ignoreTurnsUntil = 0;

// Every input ends up here, from the core (input.event) or from the browser (below).
// `press` is a short press and `hold` a long one. A `hold` with no action does nothing.
function handleInput(control, action, delta) {
  // Letting go is not an input: the release after a settings hold must not undo "screen off".
  if (action === "release") return;
  // One flick of the dial is many turns. If the first one cleared a cover, the rest of
  // that flick is used up too, until the dial has rested.
  if (action === "turn" && (covered() || promptUp() || Date.now() < ignoreTurnsUntil)) {
    ignoreTurnsUntil = Date.now() + TURN_GAP_MS;
    return wake();
  }
  if (covered()) return wake();
  if (promptUp()) {
    // An input.event says that a press happened, not when it began, so it can never be a
    // yes. A no may come from any input.
    if (control === "settings" && action === "press" && takesNo()) answerPrompt(false);
    return;
  }
  if (control === "dial_press") control = "dial"; // the map lists it under the dial, as the config does
  const entry = Object.hasOwn(BUTTON_MAP, control) ? BUTTON_MAP[control] : null;
  const name = entry && Object.hasOwn(entry, action) ? entry[action] : null;
  if (name && Object.hasOwn(ACTIONS, name)) ACTIONS[name](delta);
}

// ---- The link to each PC (agent.link) ----
const LINK_STATES = ["connecting", "offline", "pairing", "online", "attention"];
// The texts of PROTOCOL.md, "Agent links on the UI link": what is wrong, and what to do.
const REASONS = {
  not_paired: { what: "Not paired with this PC", how: "Run side-agent-setup pair on the PC. After a no or no answer, wait up to 15 min or restart the core" },
  paired_elsewhere: { what: "This PC does not hold the device's token", how: "Run side-agent-setup unpair and then pair on the PC" },
  agent_unavailable: { what: "The PC's agent cannot read its settings", how: "Its log on the PC says why" },
  pairing_failed: { what: "Pairing did not finish on the PC", how: "Its log on the PC says why" },
  device_storage: { what: "The device cannot read or save its pairing", how: "The core's log says why" },
};
const links = new Map(); // rig -> { rig, state, offer, replaces, reason, dismissed }

const isAgentLink = (p) =>
  typeof p.rig === "string" && p.rig !== "" && LINK_STATES.includes(p.state) &&
  (p.state === "pairing" ? typeof p.offer === "string" : p.offer === undefined) &&
  (p.replaces === undefined || (p.state === "pairing" && p.replaces === true)) &&
  (p.state === "attention" ? typeof p.reason === "string" && Object.hasOwn(REASONS, p.reason) : p.reason === undefined);

// A state or a reason this page does not know, from a newer core. What was there before is
// no longer true, so the rig counts as not online, with nothing to show.
const isNewerLink = (p) =>
  typeof p.rig === "string" && p.rig !== "" && typeof p.state === "string" &&
  (!LINK_STATES.includes(p.state) ||
    (p.state === "attention" && typeof p.reason === "string" && p.offer === undefined && p.replaces === undefined));

let unknownLogged = false;
function showUnknownLink(p) {
  if (!unknownLogged) console.warn("agent.link with a state or reason this page does not know:", p.state, p.reason);
  unknownLogged = true;
  showLink({ rig: p.rig, state: "unknown" });
}

function showLink({ rig: name, state, offer, replaces, reason }) {
  const old = links.get(name);
  // The core repeats every state to a page that fell behind: the same prompt stays the same.
  if (old && old.state === state && old.offer === offer && old.replaces === replaces && old.reason === reason) return;
  // Not `keep`: a new rig must not push out one whose prompt is up.
  if (!old && links.size >= MAX_LINKS) throw new Error("too many rigs");
  links.set(name, { rig: name, state, offer, replaces, reason, dismissed: false });
  drawLinks();
  updatePrompt();
}

// Whether what a PC provides can be used. A rig with a link of its own goes by that link.
// Anything else (a tile, the media controls, a rig that another PC relays) does not say
// which PC it needs, so it counts as usable while at least one PC is online.
const pcUp = (name) =>
  links.has(name) ? links.get(name).state === "online" : [...links.values()].some((l) => l.state === "online");

// What to tell the person, the links that need them first.
const pcProblems = () => {
  const all = [...links.values()];
  return [
    ...all.filter((l) => l.state === "attention").map((l) => ({ rig: l.rig, ...REASONS[l.reason] })),
    ...all.filter((l) => l.state === "offline").map((l) => ({ rig: l.rig, what: "PC offline", how: "" })),
  ];
};

// With several PCs each text needs its name.
const noticeText = (problems) => problems.map((p) => (links.size > 1 ? `${p.rig}: ${p.what}` : p.what)).join(" · ");

function drawLinks() {
  $("screen-now-playing").classList.toggle("pc-off", !pcUp());
  $("screen-deck").classList.toggle("pc-off", !pcUp());
  $("screen-stats").classList.toggle("pc-off", !pcUp(rig));
  const problems = pcProblems();
  $("pc-notice").hidden = problems.length === 0;
  $("pc-what").textContent = noticeText(problems);
  // Room for one "what to do": that of the first problem, named when there are more.
  const how = problems[0]?.how;
  $("pc-how").textContent = how ? (problems.length > 1 ? `${problems[0].rig}: ${how}` : how) : "";
}

// ---- The pairing prompt: a state machine ----
//   none      no prompt
//   covered   "Block done" is over it: every input belongs to that notice
//   settling  in view for less than PROMPT_SETTLE_MS: every input is used up
//   asking    the only phase that takes an answer: a yes at once, a no from PROMPT_NO_MS on
//   waiting   answered; the next agent.link takes the prompt away
// `askId` numbers each stretch of asking. A key or a tap notes the number when it begins and
// answers only if it is still the same when it ends. So a press that began before the
// prompt, under a cover, or on another offer answers nothing.
const prompt = { phase: "none", link: null, askId: 0, askFrom: 0, noFrom: 0, accepted: false, note: "", timer: 0 };
const promptUp = () => ["settling", "asking", "waiting"].includes(prompt.phase);
const takesNo = () => prompt.phase === "asking" && performance.now() >= prompt.noFrom;
const PROMPT_NOTE = "Say yes only if you started pairing on that PC";

function enterPhase(phase) {
  clearTimeout(prompt.timer);
  prompt.phase = phase;
  if (phase === "none") prompt.link = null;
  if (phase === "settling") prompt.timer = setTimeout(() => enterPhase("asking"), PROMPT_SETTLE_MS);
  if (phase === "asking") {
    prompt.askId += 1;
    prompt.askFrom = performance.now();
    prompt.noFrom = prompt.askFrom + PROMPT_NO_MS - PROMPT_SETTLE_MS; // not Date: the core can set the clock
  }
  if (phase === "waiting") prompt.timer = setTimeout(promptUnanswered, PROMPT_WAIT_MS);
  $("pair").hidden = phase === "none";
  $("pair-rig").textContent = prompt.link ? prompt.link.rig : "";
  const replaces = prompt.link?.replaces === true;
  $("pair").classList.toggle("replaces", replaces);
  $("pair-replaces").hidden = !replaces;
  if (devKeys) $("pair-yes").textContent = replaces ? "Press the dial: replace the pairing" : "Press the dial: pair";
  $("pair-note").textContent = phase === "waiting" ? "" : prompt.note;
  $("pair-ask").hidden = phase === "waiting";
  $("pair-wait").hidden = phase !== "waiting";
  $("pair-wait").textContent = prompt.accepted ? "Waiting for the PC..." : "Not pairing. Waiting for the PC...";
}

const askPrompt = () => enterPhase($("done").hidden ? "settling" : "covered");

// Runs after every change to `links` or to "Block done".
function updatePrompt() {
  if (prompt.link && links.get(prompt.link.rig) !== prompt.link) enterPhase("none"); // that offer is over
  if (!prompt.link) {
    const next = [...links.values()].find((l) => l.state === "pairing" && !l.dismissed);
    if (!next) return;
    prompt.link = next;
    prompt.note = PROMPT_NOTE;
    wake(); // the person has to see it
    endGestures();
    askPrompt();
  } else if (prompt.phase === "covered" ? $("done").hidden : prompt.phase !== "waiting" && !$("done").hidden) askPrompt();
}

function answerPrompt(accepted) {
  const { rig: name, offer } = prompt.link;
  if (!send("agent.pair", { rig: name, offer, accepted })) return; // the link is closing, and the prompt with it
  prompt.accepted = accepted;
  enterPhase("waiting");
}

// The core said nothing. After a no there is nothing left to ask. After a yes the prompt
// is still open: a core that other machines can reach ignores a yes.
function promptUnanswered() {
  if (prompt.accepted) {
    prompt.note = "Not paired yet. Accept on the device itself, with the core listening on loopback";
    askPrompt();
  } else {
    prompt.link.dismissed = true;
    enterPhase("none");
    updatePrompt(); // another PC may be asking too
  }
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

const isCount = (n) => Number.isInteger(n) && n >= 0;
const isPomodoro = (p) =>
  ["work", "break", "idle"].includes(p.phase) && isCount(p.block_index) && isCount(p.blocks_total) && isCount(p.remaining_s);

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
  if (done && $("done").hidden) { wake(); endGestures(); } // a new notice must be seen, so it ends "screen off"
  $("done").hidden = !done;
  updatePrompt();
}

// ---- Placeholders for the screens that later tickets build. Text only. ----
const DEFAULT_SOURCE = "pc"; // until a media.state names one
let mediaSource = DEFAULT_SOURCE;
const text = (value) => (typeof value === "string" ? value : ""); // never "null" or "undefined"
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
  $("media-app").textContent = [text(p.app), p.playing ? "playing" : "paused"].filter(Boolean).join(" - ");
  $("media-title").textContent = text(p.title);
  $("media-artist").textContent = text(p.artist);
  const known = p.duration_ms > 0 && p.position_ms >= 0;
  $("media-bar").style.width = known ? `${Math.min(100, (p.position_ms / p.duration_ms) * 100)}%` : "0";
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
  drawLinks(); // the rig on this screen may be another one now
}

function showDeck(p) {
  const page = Array.isArray(p.pages) && p.pages.length ? p.pages[0] : null;
  $("deck-page").textContent = page && text(page.name) ? `Deck - ${page.name}` : "Deck";
  const tiles = page && Array.isArray(page.tiles) ? page.tiles : [];
  document.querySelectorAll("#deck-grid .tile").forEach((el, i) => {
    el.textContent = i < MAX_TILES ? text(tiles[i]?.label) : "";
  });
}

// When the core goes away, what the screens show is no longer true.
function clearData() {
  links.clear();
  rigs.clear();
  engines.clear();
  rig = null;
  mediaSource = DEFAULT_SOURCE;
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
  updatePrompt();
}

// ---- Input from the browser ----
// Two jobs. First, dev mode: the keys in KEYS and the wheel act as the buttons and the
// dial, through the same handleInput as the core's events. Second, tell the core there
// was input, by the interim rule in device/core/SPEC.md (it clears "block done").
// `?keys=off` turns the first job off, for when the core reads /dev/input and sends
// input.event itself, so that a press is not handled twice. With no link nothing else
// can wake the screen, so then a key or a turn still clears "screen off".
const devKeys = new URLSearchParams(location.search).get("keys") !== "off";
const report = (control, action, delta) =>
  send("input.event", delta === undefined ? { control, action } : { control, action, delta });

addEventListener("wheel", (e) => {
  // The device's dial is a horizontal wheel (REL_HWHEEL), and turning it right gave
  // "volume up" there, so right is positive. That Chromium reports it on deltaX is a
  // (guess); a desktop mouse wheel uses deltaY.
  const delta = (e.deltaY || e.deltaX) > 0 ? 1 : -1;
  $("event").textContent = `dial ${delta > 0 ? "right" : "left"}`;
  report("dial", "turn", delta);
  if (devKeys) handleInput("dial", "turn", delta);
  else if (!linkUp()) wake();
});

// Keys that are down, each with what its release will do:
//   { state: "down", control, timer }  not yet a hold: the release is a press
//   { state: "held" }                  the hold has run: the release does nothing
//   { state: "answer", accepted, askId } began on a pairing prompt that was asking: the release answers it
//   { state: "consumed" }              a cover was or came up: neither hold nor release does anything
// Listed by e.code, the physical key: e.key changes when Shift goes down in between.
const keysDown = new Map();
const keyId = (e) => e.code || e.key; // code is empty for some virtual keyboards

// What a key that goes down on a pairing prompt will do. The dial press is the only yes.
const PROMPT_KEYS = { dial_press: true, settings: false };
// `at` is when the key went down (e.timeStamp, the clock of performance.now()), not when
// this page got to it: after a stall the settle timer can run before a keydown that is
// older than it. A key that was already down answers nothing either: a repeat that the
// browser did not mark as one would otherwise turn a held key into a new press.
const promptKey = (control, at, again) =>
  devKeys && !again && control && Object.hasOwn(PROMPT_KEYS, control) && prompt.phase === "asking" &&
  at >= (PROMPT_KEYS[control] ? prompt.askFrom : prompt.noFrom)
    ? { state: "answer", accepted: PROMPT_KEYS[control], askId: prompt.askId }
    : { state: "consumed" };

addEventListener("keydown", (e) => {
  const id = keyId(e);
  const control = Object.hasOwn(KEYS, e.key) ? KEYS[e.key] : null;
  const wasCovered = covered();
  // Before every return below: the browser must not click a focused button with a key
  // that is a control, with one that only cleared a cover, or with one on a prompt.
  if (control || wasCovered || promptUp() || keysDown.has(id)) e.preventDefault();
  if (e.repeat) return;
  $("event").textContent = `key ${e.key}`;
  report(control || "dial_press", "press");
  const again = keysDown.has(id); // a keyup this page never saw, or a repeat not marked as one
  clearTimeout(keysDown.get(id)?.timer);
  keysDown.delete(id);
  if (wasCovered && (devKeys || !linkUp())) {
    wake();
    keysDown.set(id, { state: "consumed" });
  } else if (promptUp()) {
    keysDown.set(id, promptKey(control, e.timeStamp, again));
  } else if (devKeys && control) {
    const timer = setTimeout(() => {
      keysDown.set(id, { state: "held" });
      $("event").textContent = `${control} hold`;
      handleInput(control, "hold");
    }, HOLD_MS);
    keysDown.set(id, { state: "down", control, timer });
  }
});
addEventListener("keyup", (e) => {
  const key = keysDown.get(keyId(e));
  keysDown.delete(keyId(e));
  if (key?.state === "answer" && prompt.phase === "asking" && key.askId === prompt.askId) answerPrompt(key.accepted);
  if (key?.state !== "down") return;
  clearTimeout(key.timer);
  handleInput(key.control, "press");
});
// A window that loses focus never sees the keyup: drop the pending holds.
addEventListener("blur", () => {
  for (const key of keysDown.values()) clearTimeout(key.timer);
  keysDown.clear();
});

// A tap that starts under a cover is used up by clearing it. Its click comes after the
// cover is gone and would land on what was underneath, so it is stopped here. Only the
// next tap ends that, not a timer: a finger can rest on the glass for any time.
// A tap on a pairing prompt is used up too. Its one use is the "Do not pair" button.
let swallowClick = false;
let tapAskId = 0; // the `askId` of the prompt the tap began on, 0 for none
addEventListener("pointerdown", (e) => {
  if (e.isPrimary) { // a second finger makes no click
    swallowClick = covered() || promptUp();
    tapAskId = !covered() && takesNo() ? prompt.askId : 0;
  }
  $("event").textContent = `touch ${Math.round(e.clientX)},${Math.round(e.clientY)}`;
  report("dial_press", "press");
  wake();
}, true);
addEventListener("click", (e) => {
  if (!swallowClick) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.target === $("pair-no") && prompt.phase === "asking" && tapAskId === prompt.askId) answerPrompt(false);
}, true);
// A tapped button must not keep the focus, or a later key would click it again.
addEventListener("mousedown", (e) => e.preventDefault());

document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => show(tab.dataset.screen)));
document.querySelectorAll("#pomo-buttons button").forEach((b) =>
  b.addEventListener("click", () => pomodoroCommand(b.dataset.cmd)));

if (!devKeys) $("pair-yes").textContent = "This page cannot accept: it was loaded with ?keys=off";
drawLinks();
show(SCREENS[0], false);
connect();
