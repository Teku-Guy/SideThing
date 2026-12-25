// Tests the fake core through its HTTP and WebSocket boundary.
// Run from the repo root: node --test tools/fake-core/server.test.js
"use strict";

const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { test } = require("node:test");
const { createFakeCore, STATES, KEY_HELP } = require("./server.js");

const FIXTURE_DIR = path.join(__dirname, "..", "..", "protocol", "fixtures", "valid");
const HELLO = { role: "ui", version: 0 };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Starts a fake core on a free port. It is closed when the test ends, pass or fail,
// so a failed assertion cannot leave a server holding the run open.
async function start(t, state) {
  const core = createFakeCore({ state });
  t.after(() => core.close());
  await new Promise((resolve) => core.server.listen(0, "127.0.0.1", resolve));
  const port = core.server.address().port;
  return { core, port, host: `localhost:${port}` };
}

// Opens the UI link and collects every frame the core sends.
function open(host, headers) {
  const ws = new WebSocket(`ws://${host}/ws`, headers ? { headers } : undefined);
  const frames = [];
  ws.addEventListener("message", (e) => frames.push(JSON.parse(e.data)));
  const send = (type, payload, id = `t${Math.random()}`) =>
    ws.send(JSON.stringify({ v: 0, type, id, ts: Date.now(), from: "ui", payload }));
  const until = async (pred) => {
    for (let i = 0; i < 200; i += 1) {
      const found = frames.find(pred);
      if (found) return found;
      await sleep(10);
    }
    throw new Error(`no such frame among: ${frames.map((f) => f.type).join(", ")}`);
  };
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("link refused")));
  });
  return { ws, frames, send, until, opened };
}

// Opens the link and says hello.
async function ui(host, headers) {
  const link = open(host, headers);
  await link.opened;
  link.send("hello", HELLO);
  return link;
}

// Writes raw bytes to the port and returns what came back by the time the server
// closed the socket, or after `waitMs` if it stayed open.
function raw(port, bytes, waitMs = 1500) {
  return new Promise((resolve) => {
    const chunks = [];
    const socket = net.connect(port, "127.0.0.1", () => socket.write(bytes));
    const timer = setTimeout(() => socket.destroy(), waitMs);
    socket.on("data", (chunk) => chunks.push(chunk));
    socket.on("error", () => {});
    socket.on("close", () => {
      clearTimeout(timer);
      resolve({ text: Buffer.concat(chunks).toString("latin1") });
    });
  });
}

// An HTTP GET with any headers, including Origin and the upgrade ones.
function get(port, pathname, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port, path: pathname, headers }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("upgrade", (res, socket) => {
      socket.destroy();
      resolve(res.statusCode);
    });
    req.on("error", reject);
  });
}

const UPGRADE = { connection: "Upgrade", upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" };
const HANDSHAKE = "GET /ws HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n" +
  "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n";

// A client frame: masked, as RFC 6455 requires. `first` is the first byte (FIN, RSV, opcode).
function clientFrame(first, payload) {
  const data = Buffer.from(payload);
  const head = data.length < 126 ? Buffer.from([first, 0x80 | data.length]) : Buffer.from([first, 0x80 | 126, data.length >> 8, data.length & 0xff]);
  const mask = Buffer.from([1, 2, 3, 4]);
  return Buffer.concat([head, mask, data.map((byte, i) => byte ^ mask[i % 4])]);
}

const helloFrame = () => clientFrame(0x81, JSON.stringify({ v: 0, type: "hello", id: "h", ts: 1, from: "ui", payload: HELLO }));
const types = (frames) => [...new Set(frames.map((f) => f.type))].sort();
const alive = async (host) => assert.equal((await fetch(`http://${host}/_fake/state`)).status, 200);

test("every state names fixtures that exist, and overrides only existing fields", () => {
  for (const [state, entries] of Object.entries(STATES)) {
    for (const entry of entries) {
      const [name, overrides] = Array.isArray(entry) ? entry : [entry, {}];
      const file = path.join(FIXTURE_DIR, `${name}.json`);
      assert.ok(fs.existsSync(file), `${state}: ${name}`);
      const payload = JSON.parse(fs.readFileSync(file, "utf8")).payload;
      for (const field of Object.keys(overrides)) assert.ok(field in payload, `${state}: ${name}.${field}`);
    }
  }
});

test("normal: hello is answered with every kind of data, in the envelope", async (t) => {
  const { host } = await start(t, "normal");
  const link = await ui(host);
  await link.until((f) => f.type === "engine.status" && f.payload.engine === "basalt");
  assert.deepEqual(types(link.frames), ["agent.link", "deck.layout", "engine.status", "media.state", "pomodoro.state", "stats.snapshot", "time.now"]);
  // The time is this machine's, not the fixture's, and it comes from the core.
  const time = link.frames.find((f) => f.type === "time.now");
  assert.equal(time.from, "device");
  assert.ok(Math.abs(time.payload.time_ms - Date.now()) < 5000);
  assert.equal(time.payload.utc_offset_min, -new Date().getTimezoneOffset());
  assert.ok(!("rough" in time.payload));
  const stats = link.frames.find((f) => f.type === "stats.snapshot");
  const original = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "stats-snapshot-full.json"), "utf8"));
  assert.deepEqual(stats.payload, original.payload);
  assert.deepEqual(Object.keys(stats).sort(), ["from", "id", "payload", "ts", "type", "v"]);
  assert.equal(new Set(link.frames.map((f) => f.id)).size, link.frames.length);
});

test("empty: idle timer, a paused track with no length, no GPUs, engine down", async (t) => {
  const { host } = await start(t, "empty");
  const link = await ui(host);
  await link.until((f) => f.type === "engine.status");
  const by = (type) => link.frames.find((f) => f.type === type).payload;
  assert.equal(by("pomodoro.state").phase, "idle");
  assert.deepEqual([by("media.state").playing, by("media.state").duration_ms], [false, 0]);
  assert.deepEqual(by("stats.snapshot").gpus, []);
  assert.equal(by("engine.status").up, false);
});

test("offline: nothing from an agent, and commands that need it get no reply", async (t) => {
  const { host } = await start(t, "offline");
  const link = await ui(host);
  await link.until((f) => f.type === "pomodoro.state");
  link.send("action.run", { action_id: "a9" }, "run1");
  link.send("media.command", { source: "pc", command: "play_pause" }, "m1");
  link.send("pomodoro.command", { command: "skip" });
  await link.until((f) => f.type === "pomodoro.state" && f.payload.phase === "break");
  await sleep(1200); // long enough for a repeat of agent data, if any were sent
  assert.deepEqual(types(link.frames), ["agent.link", "deck.layout", "pomodoro.state"]);
  assert.deepEqual(link.frames.filter((f) => f.type === "agent.link").map((f) => f.payload), [{ rig: "desktop", state: "offline" }], "sent once, not repeated");
  assert.deepEqual(link.frames.filter((f) => f.from !== "device"), []);
  assert.deepEqual(link.frames.filter((f) => f.re !== undefined), []);
});

test("core-offline: the link is refused", async (t) => {
  const { host } = await start(t, "core-offline");
  await assert.rejects(open(host).opened, /link refused/);
});

test("commands from the UI are answered", async (t) => {
  const { host } = await start(t, "normal");
  const link = await ui(host);
  await link.until((f) => f.type === "media.state");
  link.send("pomodoro.command", { command: "skip" });
  await link.until((f) => f.type === "pomodoro.state" && f.payload.phase === "break");
  link.send("pomodoro.command", { command: "reset" });
  assert.equal((await link.until((f) => f.type === "pomodoro.state" && f.payload.phase === "idle")).payload.remaining_s, 1425);
  link.send("media.command", { source: "pc", command: "play_pause" });
  await link.until((f) => f.type === "media.state" && f.payload.playing === false);
  link.send("action.run", { action_id: "a2" }, "run2");
  assert.equal((await link.until((f) => f.re === "run2")).payload.ok, true);
  link.ws.send("not json");
  await link.until((f) => f.type === "error");
});

test("?state= on the page sets a cookie; the control URLs switch and send; paths stay inside the UI", async (t) => {
  const { host } = await start(t, "normal");
  const page = await fetch(`http://${host}/?state=empty`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<script src="app.js">/);
  const cookie = page.headers.get("set-cookie").split(";")[0];
  assert.match(cookie, /^fake_core_state=empty\.[0-9a-f]+$/);
  assert.match((await fetch(`http://${host}/`)).headers.get("set-cookie"), /Max-Age=0/);

  const link = await ui(host, { cookie });
  assert.equal((await link.until((f) => f.type === "deck.layout")).payload.profile, "compact");
  assert.equal((await fetch(`http://${host}/_fake/state?set=nope`)).status, 400);

  await fetch(`http://${host}/_fake/send?fixture=input-event-dial-turn`);
  assert.equal((await link.until((f) => f.type === "input.event")).payload.delta, -2);
  assert.equal((await fetch(`http://${host}/_fake/send?fixture=..%2Fx`)).status, 400);
  assert.equal((await fetch(`http://${host}/%2e%2e/%2e%2e/AGENTS.md`)).status, 404);
});

test("every control of the default button map can be played as an input.event", async (t) => {
  const { host } = await start(t, "normal");
  const link = await ui(host);
  await link.until((f) => f.type === "deck.layout");
  const inputs = {
    "b1-press": { control: "b1", action: "press" },
    "b2-press": { control: "b2", action: "press" },
    "b2-hold": { control: "b2", action: "hold" },
    "b3-press": { control: "b3", action: "press" },
    "b3-hold": { control: "b3", action: "hold" },
    "b4-press": { control: "b4", action: "press" },
    "settings-press": { control: "settings", action: "press" },
    "settings-hold": { control: "settings", action: "hold" },
    "settings-release": { control: "settings", action: "release" },
    "dial-turn": { control: "dial", action: "turn", delta: -2 },
    "dial-turn-right": { control: "dial", action: "turn", delta: 1 },
    "dial-press": { control: "dial_press", action: "press" },
  };
  for (const name of Object.keys(inputs)) {
    assert.equal((await fetch(`http://${host}/_fake/send?fixture=input-event-${name}`)).status, 200, name);
  }
  const played = () => link.frames.filter((f) => f.type === "input.event");
  await link.until(() => played().length === Object.keys(inputs).length);
  assert.deepEqual(played().map((f) => f.payload), Object.values(inputs));
  assert.ok(played().every((f) => f.from === "device"));
});

// ---- The block done notice ----

const pomodoros = (link) => link.frames.filter((f) => f.type === "pomodoro.state");

test("block-done: the notice stays up until the UI reports input, then the timer goes on", async (t) => {
  const { host } = await start(t, "block-done");
  const link = await ui(host);
  await link.until(() => pomodoros(link).length >= 2); // hello, then a tick
  assert.ok(pomodoros(link).every((f) => f.payload.block_done === true));

  const before = pomodoros(link).length;
  link.send("input.event", { control: "dial_press", action: "press" });
  await link.until(() => pomodoros(link).length > before + 1); // the answer, then a tick
  for (const { payload } of pomodoros(link).slice(before)) {
    assert.ok(!("block_done" in payload), "left out, not false");
    assert.deepEqual([payload.phase, payload.block_index], ["break", 1]);
  }
});

test("input with no notice up gets no answer", async (t) => {
  const { host } = await start(t, "empty"); // an idle timer, so no ticks either
  const link = await ui(host);
  await link.until((f) => f.type === "engine.status");
  link.send("input.event", { control: "b1", action: "press" });
  link.send("action.run", { action_id: "a1" }, "after");
  await link.until((f) => f.re === "after");
  assert.equal(pomodoros(link).length, 1);
  assert.deepEqual(link.frames.filter((f) => f.type === "error"), []);
});

test("a pomodoro.command clears the notice, and reset goes back to block 0", async (t) => {
  for (const [command, index] of [["pause", 1], ["skip", 2], ["reset", 0]]) {
    const { host } = await start(t, "block-done");
    const link = await ui(host);
    await link.until((f) => f.type === "pomodoro.state");
    link.send("pomodoro.command", { command });
    const { payload } = await link.until((f) => f.type === "pomodoro.state" && !f.payload.block_done);
    assert.ok(!("block_done" in payload), command);
    assert.equal(payload.block_index, index, command);
  }
});

test("a sent block-done fixture ends a block in a running state and is not taken back", async (t) => {
  const { host } = await start(t, "normal");
  const link = await ui(host);
  await link.until((f) => f.type === "pomodoro.state");
  assert.equal(pomodoros(link)[0].payload.block_index, 0);
  await fetch(`http://${host}/_fake/send?fixture=pomodoro-state-block-done`);
  const done = () => pomodoros(link).filter((f) => f.payload.block_done === true);
  await link.until(() => done().length >= 2);
  assert.equal(pomodoros(link).at(-1).payload.block_done, true);
});

// ---- The link to the agent, and pairing ----

const linkStates = (link) => link.frames.filter((f) => f.type === "agent.link").map((f) => f.payload.reason || f.payload.state);
const linkState = (link, state) => link.until(() => linkStates(link).at(-1) === state);
const answer = (link, accepted, offer = "o1", id) => link.send("agent.pair", { rig: "desktop", offer, accepted }, id);

test("every link state of PROTOCOL.md has a state to see it in", async (t) => {
  const { host } = await start(t, "normal");
  const states = {
    normal: "online", offline: "offline", connecting: "connecting", pairing: "pairing", "pairing-not-loopback": "pairing",
    "pairing-replaces": "pairing",
    "not-paired": "not_paired", "paired-elsewhere": "paired_elsewhere", "agent-unavailable": "agent_unavailable",
    "pairing-failed": "pairing_failed", "device-storage": "device_storage",
  };
  const link = await ui(host);
  for (const [state, expected] of Object.entries(states)) {
    await fetch(`http://${host}/_fake/state?set=${state}`);
    await linkState(link, expected);
  }
});

test("pairing: a yes gives connecting, then online with the agent's data", async (t) => {
  const { host } = await start(t, "pairing");
  const link = await ui(host);
  await linkState(link, "pairing");
  link.send("action.run", { action_id: "a1" }, "early");
  answer(link, true);
  answer(link, false); // only the first answer counts
  await linkState(link, "online");
  assert.deepEqual(linkStates(link), ["pairing", "connecting", "online"]);
  await link.until((f) => f.type === "stats.snapshot");
  link.send("action.run", { action_id: "a1" }, "late");
  await link.until((f) => f.re === "late");
  assert.ok(!link.frames.some((f) => f.re === "early"), "no reply while the agent was not online");
});

test("pairing: a no gives not_paired; an answer to an old offer or another rig is ignored", async (t) => {
  const { host } = await start(t, "pairing");
  const link = await ui(host);
  await linkState(link, "pairing");
  answer(link, true, "o0");
  link.send("agent.pair", { rig: "laptop", offer: "o1", accepted: true });
  link.send("agent.pair", { rig: "desktop", offer: "o1", accepted: "yes" }, "bad");
  assert.equal((await link.until((f) => f.re === "bad")).payload.code, "bad_payload");
  await sleep(700);
  assert.deepEqual(linkStates(link), ["pairing"]);
  answer(link, false);
  await linkState(link, "not_paired");
  answer(link, true);
  await sleep(700);
  assert.deepEqual(linkStates(link), ["pairing", "not_paired"]);
});

test("pairing: a state that comes during the login is not taken back by it", async (t) => {
  const { host } = await start(t, "pairing");
  const link = await ui(host);
  await linkState(link, "pairing");
  answer(link, true);
  await linkState(link, "connecting");
  await fetch(`http://${host}/_fake/send?fixture=agent-link-pairing-failed`);
  await sleep(700);
  assert.deepEqual(linkStates(link), ["pairing", "connecting", "pairing_failed"]);
});

test("pairing-not-loopback: a yes is ignored and the prompt stays; a no is taken", async (t) => {
  const { host } = await start(t, "pairing-not-loopback");
  const link = await ui(host);
  await linkState(link, "pairing");
  answer(link, true);
  await sleep(700);
  assert.deepEqual(linkStates(link), ["pairing"]);
  answer(link, false);
  await linkState(link, "not_paired");
});

// ---- Review follow-ups, numbered as in the review ----

test("1: a prototype key is not a state", async (t) => {
  const { host } = await start(t, "normal");
  for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
    assert.equal((await fetch(`http://${host}/_fake/state?set=${name}`)).status, 400, name);
    const page = await fetch(`http://${host}/?state=${name}`);
    assert.equal(page.status, 200, name);
    assert.match(page.headers.get("set-cookie"), /Max-Age=0/, name);
    const link = await ui(host, { cookie: `fake_core_state=${name}.0` });
    await link.until((f) => f.type === "deck.layout");
  }
  assert.equal((await (await fetch(`http://${host}/_fake/state`)).text()).trim(), "normal");
  assert.throws(() => createFakeCore({ state: "constructor" }), /unknown state/);
});

test("2: a request that cannot be parsed gets 400 and the server keeps running", async (t) => {
  const { host, port } = await start(t, "normal");
  const targets = ["http://[", "//%5c%5clocalhost%5c", "/index.html%00", "/%E0%A4%A", "/%00"];
  for (const target of targets) {
    const plain = await raw(port, `GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`);
    assert.match(plain.text, /^HTTP\/1\.1 400 /, `GET ${target}`);
  }
  for (const target of ["http://[", "//%5c%5clocalhost%5c"]) {
    const upgrade = await raw(port, HANDSHAKE.replace("/ws", target));
    assert.match(upgrade.text, /^HTTP\/1\.1 400 /, `upgrade ${target}`);
  }
  await alive(host);
});

test("3: a page from another origin cannot open the link or use the control URLs", async (t) => {
  const { core, host, port } = await start(t, "normal");
  for (const origin of ["http://example.invalid", "http://localhost.example.invalid", "null"]) {
    assert.equal(await get(port, "/_fake/state?set=empty", { origin }), 403, origin);
    assert.equal(await get(port, "/_fake/send?fixture=input-event-dial-turn", { origin }), 403, origin);
    assert.equal(await get(port, "/ws", { ...UPGRADE, origin }), 403, origin);
  }
  assert.equal(core.state, "normal");
  for (const origin of [`http://localhost:${port}`, `http://127.0.0.1:${port}`, `http://[::1]:${port}`]) {
    assert.equal(await get(port, "/_fake/state", { origin }), 200, origin);
    assert.equal(await get(port, "/ws", { ...UPGRADE, origin }), 101, origin);
  }
  await alive(host);
});

test("4: a frame sent in the same packet as the handshake is read", async (t) => {
  const { port } = await start(t, "normal");
  const reply = await raw(port, Buffer.concat([Buffer.from(HANDSHAKE), helloFrame()]), 400);
  assert.match(reply.text, /^HTTP\/1\.1 101 /);
  assert.match(reply.text, /"type":"deck.layout"/);
});

test("5: a protocol error closes the socket at once and later bytes are not kept", async (t) => {
  const { core, host, port } = await start(t, "normal");
  const bad = {
    "reserved bit": clientFrame(0xc1, "{}"),
    "ping over 125 bytes": clientFrame(0x89, "x".repeat(126)),
    "split ping": clientFrame(0x09, "x"),
    "unknown opcode": clientFrame(0x83, "x"),
    "binary frame": clientFrame(0x82, "x"),
    "unmasked frame": Buffer.from([0x81, 0x02, 0x7b, 0x7d]),
  };
  for (const [name, frame] of Object.entries(bad)) {
    const began = Date.now();
    const reply = await raw(port, Buffer.concat([Buffer.from(HANDSHAKE), helloFrame(), frame]), 3000);
    assert.ok(Date.now() - began < 2500, `${name}: socket was left open`);
    assert.match(reply.text, /^HTTP\/1\.1 101 /, name);
    assert.ok(reply.text.endsWith("\x88\x02\x03\xea"), `${name}: no close frame with code 1002`);
  }
  // A megabyte after the bad frame must not be buffered or hold the close up.
  const began = Date.now();
  await raw(port, Buffer.concat([Buffer.from(HANDSHAKE), bad["reserved bit"], Buffer.alloc(1 << 20, 0x81)]), 3000);
  assert.ok(Date.now() - began < 2500, "socket was left open under a flood");
  for (let i = 0; i < 100 && core.connections.size > 0; i += 1) await sleep(10);
  assert.equal(core.connections.size, 0);
  await alive(host);
});

test("6: a port in use gives one line that names --port, not a stack trace", async (t) => {
  const { port } = await start(t, "normal");
  const { code, stderr } = await new Promise((resolve) => {
    execFile(process.execPath, [path.join(__dirname, "server.js"), "--port", String(port)], { timeout: 10000 }, (err, stdout, stderr) =>
      resolve({ code: err ? err.code : 0, stderr }));
  });
  assert.equal(code, 1);
  assert.match(stderr, /--port/);
  assert.equal(stderr.trim().split("\n").length, 1, stderr);
});

test("8: action.run without action_id gets an error, not a result", async (t) => {
  const { host } = await start(t, "normal");
  const link = await ui(host);
  link.send("action.run", {}, "run3");
  link.send("action.run", { action_id: 7 }, "run4");
  const error = await link.until((f) => f.re === "run3");
  assert.deepEqual([error.type, error.from, error.payload.code, error.payload.re], ["error", "device", "bad_payload", "run3"]);
  assert.equal((await link.until((f) => f.re === "run4")).type, "error");
  assert.deepEqual(link.frames.filter((f) => f.type === "action.result"), []);
});

test("9: the most recent switch wins for every page, open or reconnecting", async (t) => {
  const { host } = await start(t, "normal");
  const cookieFor = async (state) => (await fetch(`http://${host}/?state=${state}`)).headers.get("set-cookie").split(";")[0];
  const profile = async (link) => (await link.until((f) => f.type === "deck.layout")).payload.profile;

  // A browser's own choice holds while nothing switches.
  const cookie = await cookieFor("empty");
  const first = await ui(host, { cookie });
  const other = await ui(host);
  assert.equal(await profile(first), "compact");
  assert.equal(await profile(other), "default");

  // A switch reaches both open pages at once, whatever they chose.
  await fetch(`http://${host}/_fake/state?set=offline`);
  for (const link of [first, other]) {
    // Only hello and a switch send deck.layout, so the second one marks the switch.
    // Nothing after it may be agent data, whenever a once-a-second repeat lands.
    await link.until(() => link.frames.filter((f) => f.type === "deck.layout").length === 2);
    await sleep(1100);
    const after = link.frames.slice(link.frames.findLastIndex((f) => f.type === "deck.layout"));
    assert.equal(after[0].payload.profile, "default");
    assert.deepEqual(types(after), ["agent.link", "deck.layout", "pomodoro.state"]);
  }
  // And the old choice does not come back when that page reconnects.
  const again = await ui(host, { cookie });
  assert.equal(await profile(again), "default");
  await sleep(50);
  assert.deepEqual(types(again.frames), ["agent.link", "deck.layout", "pomodoro.state"]);

  // A page that chose core-offline is let in after a switch away from it.
  const offlineCookie = await cookieFor("core-offline");
  await assert.rejects(open(host, { cookie: offlineCookie }).opened, /link refused/);
  await fetch(`http://${host}/_fake/state?set=normal`);
  const back = await ui(host, { cookie: offlineCookie });
  await back.until((f) => f.type === "stats.snapshot");

  // Switching to core-offline closes open pages and refuses new ones.
  const closed = new Promise((resolve) => back.ws.addEventListener("close", resolve));
  await fetch(`http://${host}/_fake/state?set=core-offline`);
  await closed;
  await assert.rejects(open(host).opened, /link refused/);

  // Loading the page with ?state= again is the newest choice for that browser.
  const fresh = await ui(host, { cookie: await cookieFor("empty") });
  assert.equal(await profile(fresh), "compact");
});

test("11: a frame before hello gets an error and is not acted on", async (t) => {
  const { host } = await start(t, "normal");
  const link = open(host);
  await link.opened;
  link.send("pomodoro.command", { command: "reset" }, "early1");
  link.send("action.run", { action_id: "a1" }, "early2");
  const error = await link.until((f) => f.re === "early2");
  assert.equal((await link.until((f) => f.re === "early1")).type, "error");
  assert.deepEqual([error.type, error.from], ["error", "device"]);
  await sleep(1100); // no data is played before hello either
  assert.deepEqual(types(link.frames), ["error"]);
  link.send("hello", HELLO);
  // The early reset was dropped: the timer is still the running one from the fixture.
  assert.equal((await link.until((f) => f.type === "pomodoro.state")).payload.phase, "work");
});

test("13: the key help lists every key", () => {
  assert.equal(KEY_HELP, "1 normal, 2 empty, 3 offline, 4 core-offline, d dial turn, s settings press, q quit");
});

// ---- Second review ----

test("cross-site requests without Origin are refused; plain ones still work", async (t) => {
  const { core, port } = await start(t, "normal");
  const crossSite = { "sec-fetch-site": "cross-site" };
  assert.equal(await get(port, "/_fake/state?set=empty", crossSite), 403);
  assert.equal(await get(port, "/_fake/send?fixture=input-event-dial-turn", crossSite), 403);
  assert.equal(await get(port, "/ws", { ...UPGRADE, ...crossSite }), 403);
  assert.equal(core.state, "normal");
  for (const site of ["same-origin", "none"]) {
    assert.equal(await get(port, "/_fake/state", { "sec-fetch-site": site }), 200, site);
    assert.equal(await get(port, "/ws", { ...UPGRADE, "sec-fetch-site": site }), 101, site);
  }
  assert.equal(await get(port, "/_fake/state"), 200);
  assert.equal(await get(port, "/ws", UPGRADE), 101);
});

test("a frame that breaks the envelope rules gets an error and is not acted on", async (t) => {
  const { host } = await start(t, "normal");
  const link = await ui(host);
  await link.until((f) => f.type === "media.state");
  const good = { v: 0, type: "pomodoro.command", ts: 1766140000141, from: "ui", payload: { command: "reset" } };
  const bad = {
    "ts is a float": { ts: 1.5 },
    "ts is a string": { ts: "1766140000141" },
    "ts is negative": { ts: -1 },
    "ts is missing": { ts: undefined },
    "from is the device": { from: "device" },
    "from is an agent": { from: "agent:desktop" },
    "from is missing": { from: undefined },
    "payload is an array": { payload: [] },
    "payload is null": { payload: null },
    "re is a number": { re: 5 },
    "another version": { v: 1 },
    "an unknown top-level field": { extra: true },
  };
  for (const [name, change] of Object.entries(bad)) {
    const id = `bad ${name}`;
    link.ws.send(JSON.stringify({ ...good, id, ...change }));
    assert.equal((await link.until((f) => f.re === id)).type, "error", name);
  }
  link.ws.send("[]");
  link.ws.send("null");
  await link.until(() => link.frames.filter((f) => f.type === "error").length === Object.keys(bad).length + 2);
  // None of the resets ran: the timer never went idle.
  assert.deepEqual(link.frames.filter((f) => f.type === "pomodoro.state" && f.payload.phase === "idle"), []);
  // A frame that keeps every rule, with the optional `re`, still works.
  link.ws.send(JSON.stringify({ ...good, id: "good", re: "x" }));
  await link.until((f) => f.type === "pomodoro.state" && f.payload.phase === "idle");
});

test("a bad port gives one line and no stack trace", async () => {
  for (const port of ["70000", "-1", "1.5", "abc"]) {
    const { code, stderr } = await new Promise((resolve) => {
      execFile(process.execPath, [path.join(__dirname, "server.js"), "--port", port], { timeout: 10000 }, (err, stdout, stderr) =>
        resolve({ code: err ? err.code : 0, stderr }));
    });
    assert.equal(code, 2, port);
    assert.match(stderr, /0 to 65535/, port);
    assert.equal(stderr.trim().split("\n").length, 1, stderr);
  }
});

test("a page that stops reading is dropped instead of queued for without end", async (t) => {
  const { core, port } = await start(t, "normal");
  const socket = net.connect(port, "127.0.0.1");
  t.after(() => socket.destroy());
  socket.on("error", () => {});
  socket.pause(); // never read
  socket.write(Buffer.concat([Buffer.from(HANDSHAKE), helloFrame()]));
  for (let i = 0; i < 100 && core.connections.size === 0; i += 1) await sleep(10);
  assert.equal(core.connections.size, 1);
  const [conn] = core.connections;
  let most = 0;
  // Up to about 250 MB of frames: far more than the kernel will hold for a stalled reader.
  for (let batch = 0; batch < 500 && core.connections.size > 0; batch += 1) {
    for (let i = 0; i < 1000; i += 1) core.sendFixture("stats-snapshot-full");
    most = Math.max(most, conn.socket.writableLength);
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(core.connections.size, 0);
  assert.ok(most < 4 << 20, `queue reached ${most} bytes`);
});
