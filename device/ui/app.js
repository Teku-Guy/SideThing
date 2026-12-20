// Hello world UI: shows raw input and drives the Pomodoro through device core.
const $ = (id) => document.getElementById(id);
let ws;

function send(type, payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ v: 0, type, id: Math.random().toString(16).slice(2, 10), ts: Date.now(), from: "ui", payload }));
}

function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => { $("status").textContent = "connected to core"; send("hello", { role: "ui", version: 0 }); };
  ws.onclose = () => { $("status").textContent = "core offline, retrying..."; setTimeout(connect, 2000); };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === "pomodoro.state") {
      const s = msg.payload.remaining_s;
      $("pomo-phase").textContent = msg.payload.phase;
      $("pomo-time").textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    } else if (msg.type === "input.event") {
      $("event").textContent = `${msg.payload.control} ${msg.payload.action}`;
    }
  };
}

// Until core reads /dev/input, show what Chromium itself receives (guess: dial = wheel, buttons = keys).
addEventListener("wheel", (e) => { $("event").textContent = `dial ${e.deltaY > 0 ? "right" : "left"}`; });
addEventListener("keydown", (e) => { $("event").textContent = `key ${e.key}`; });
addEventListener("pointerdown", (e) => { $("event").textContent = `touch ${e.clientX},${e.clientY}`; });
document.querySelectorAll("#pomodoro button").forEach((b) =>
  b.addEventListener("click", () => send("pomodoro.command", { command: b.dataset.cmd })));

connect();
