// Hello world UI: shows raw input and drives the Pomodoro through device core.
const $ = (id) => document.getElementById(id);
let ws;

function send(type, payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ v: 0, type, id: Math.random().toString(16).slice(2, 10), ts: Date.now(), from: "ui", payload }));
}

const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function showPomodoro(p) {
  $("pomo-phase").textContent = p.phase;
  $("pomo-time").textContent = clock(p.remaining_s);
  // The device has no speaker, so a block that ended covers the whole screen.
  // Core sets block_done and clears it on the first input; the UI only follows.
  const over = p.block_index >= p.blocks_total;
  $("done-next").textContent = over ? "session finished" : `now: ${p.phase} ${clock(p.remaining_s)}`;
  $("done").hidden = p.block_done !== true;
}

function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => { $("status").textContent = "connected to core"; send("hello", { role: "ui", version: "0" }); };
  ws.onclose = () => { $("status").textContent = "core offline, retrying..."; setTimeout(connect, 2000); };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch (err) { console.warn("core sent a frame that is not JSON:", err); return; }
    if (!msg || typeof msg.payload !== "object" || msg.payload === null) return;
    if (msg.type === "pomodoro.state") {
      showPomodoro(msg.payload);
    } else if (msg.type === "input.event") {
      $("event").textContent = `${msg.payload.control} ${msg.payload.action}`;
    } else if (msg.type === "error") {
      console.warn("core refused a frame:", msg.payload.code, msg.payload.message);
    }
  };
}

// Until core reads /dev/input, show what Chromium itself receives and tell core
// there was input, by the interim rule in device/core/SPEC.md
// (guess: dial = wheel, buttons = keys 1 to 4 and m).
const KEYS = { 1: "b1", 2: "b2", 3: "b3", 4: "b4", m: "settings" };
const press = (control) => send("input.event", { control, action: "press" });
addEventListener("wheel", (e) => {
  const delta = e.deltaY > 0 ? 1 : -1;
  $("event").textContent = `dial ${delta > 0 ? "right" : "left"}`;
  send("input.event", { control: "dial", action: "turn", delta });
});
addEventListener("keydown", (e) => {
  $("event").textContent = `key ${e.key}`;
  if (!e.repeat) press(KEYS[e.key] || "dial_press");
});
addEventListener("pointerdown", (e) => {
  $("event").textContent = `touch ${Math.round(e.clientX)},${Math.round(e.clientY)}`;
  press("dial_press");
});
document.querySelectorAll("#pomodoro button").forEach((b) =>
  b.addEventListener("click", () => send("pomodoro.command", { command: b.dataset.cmd })));

connect();
