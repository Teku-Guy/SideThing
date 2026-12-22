// Tests the fake core through its HTTP and WebSocket boundary. Run: node --test tools/fake-core
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { createFakeCore, STATES } = require("./server.js");

const FIXTURE_DIR = path.join(__dirname, "..", "..", "protocol", "fixtures", "valid");

async function start(state) {
  const core = createFakeCore({ state });
  await new Promise((resolve) => core.server.listen(0, "127.0.0.1", resolve));
  return { core, host: `localhost:${core.server.address().port}` };
}

// Opens the UI link and collects every frame the core sends.
function open(host, headers) {
  const ws = new WebSocket(`ws://${host}/ws`, headers ? { headers } : undefined);
  const frames = [];
  ws.addEventListener("message", (e) => frames.push(JSON.parse(e.data)));
  const send = (type, payload, id = `t${frames.length}`) =>
    ws.send(JSON.stringify({ v: 0, type, id, ts: Date.now(), from: "ui", payload }));
  const until = async (pred) => {
    for (let i = 0; i < 200; i += 1) {
      const found = frames.find(pred);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`no such frame among: ${frames.map((f) => f.type).join(", ")}`);
  };
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("link refused")));
  });
  return { ws, frames, send, until, opened };
}

const types = (frames) => [...new Set(frames.map((f) => f.type))].sort();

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

test("normal: hello is answered with every kind of data, in the envelope", async () => {
  const { core, host } = await start("normal");
  const ui = open(host);
  await ui.opened;
  ui.send("hello", { role: "ui", version: 0 });
  await ui.until((f) => f.type === "engine.status" && f.payload.engine === "basalt");
  assert.deepEqual(types(ui.frames), ["deck.layout", "engine.status", "media.state", "pomodoro.state", "stats.snapshot"]);
  const stats = ui.frames.find((f) => f.type === "stats.snapshot");
  const original = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "stats-snapshot-full.json"), "utf8"));
  assert.deepEqual(stats.payload, original.payload);
  assert.deepEqual(Object.keys(stats).sort(), ["from", "id", "payload", "ts", "type", "v"]);
  assert.equal(new Set(ui.frames.map((f) => f.id)).size, ui.frames.length);
  await core.close();
});

test("empty: idle timer, nothing playing, no GPUs, engine down", async () => {
  const { core, host } = await start("empty");
  const ui = open(host);
  await ui.opened;
  ui.send("hello", { role: "ui", version: 0 });
  await ui.until((f) => f.type === "engine.status");
  const by = (type) => ui.frames.find((f) => f.type === type).payload;
  assert.equal(by("pomodoro.state").phase, "idle");
  assert.equal(by("media.state").playing, false);
  assert.deepEqual(by("stats.snapshot").gpus, []);
  assert.equal(by("engine.status").up, false);
  await core.close();
});

test("offline: only the core's own messages, and an action fails", async () => {
  const { core, host } = await start("offline");
  const ui = open(host);
  await ui.opened;
  ui.send("hello", { role: "ui", version: 0 });
  ui.send("action.run", { action_id: "a9" }, "run1");
  const result = await ui.until((f) => f.type === "action.result");
  assert.deepEqual([result.re, result.payload.action_id, result.payload.ok], ["run1", "a9", false]);
  ui.send("media.command", { source: "pc", command: "play_pause" }, "m1");
  assert.equal((await ui.until((f) => f.type === "error")).re, "m1");
  assert.deepEqual(types(ui.frames), ["action.result", "deck.layout", "error", "pomodoro.state"]);
  await core.close();
});

test("core-offline: the link is refused", async () => {
  const { core, host } = await start("core-offline");
  await assert.rejects(open(host).opened, /link refused/);
  await core.close();
});

test("commands from the UI are answered", async () => {
  const { core, host } = await start("normal");
  const ui = open(host);
  await ui.opened;
  ui.send("hello", { role: "ui", version: 0 });
  await ui.until((f) => f.type === "media.state");
  ui.send("pomodoro.command", { command: "skip" });
  await ui.until((f) => f.type === "pomodoro.state" && f.payload.phase === "break");
  ui.send("pomodoro.command", { command: "reset" });
  assert.equal((await ui.until((f) => f.type === "pomodoro.state" && f.payload.phase === "idle")).payload.remaining_s, 1425);
  ui.send("media.command", { source: "pc", command: "play_pause" });
  await ui.until((f) => f.type === "media.state" && f.payload.playing === false);
  ui.send("action.run", { action_id: "a2" }, "run2");
  assert.equal((await ui.until((f) => f.re === "run2")).payload.ok, true);
  ui.ws.send("not json");
  await ui.until((f) => f.type === "error");
  await core.close();
});

test("?state= on the page picks the state through a cookie; the control URLs switch and send", async () => {
  const { core, host } = await start("normal");
  const page = await fetch(`http://${host}/?state=empty`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<script src="app.js">/);
  const cookie = page.headers.get("set-cookie").split(";")[0];
  assert.equal(cookie, "fake_core_state=empty");
  assert.match((await fetch(`http://${host}/`)).headers.get("set-cookie"), /Max-Age=0/);

  const ui = open(host, { cookie });
  await ui.opened;
  ui.send("hello", { role: "ui", version: 0 });
  assert.equal((await ui.until((f) => f.type === "deck.layout")).payload.profile, "compact");

  assert.equal((await (await fetch(`http://${host}/_fake/state?set=normal`)).text()).trim(), "normal");
  await ui.until((f) => f.type === "deck.layout" && f.payload.profile === "default");
  assert.equal((await fetch(`http://${host}/_fake/state?set=nope`)).status, 400);

  await fetch(`http://${host}/_fake/send?fixture=input-event-dial-turn`);
  assert.equal((await ui.until((f) => f.type === "input.event")).payload.delta, -2);
  assert.equal((await fetch(`http://${host}/_fake/send?fixture=..%2Fx`)).status, 400);
  assert.equal((await fetch(`http://${host}/%2e%2e/%2e%2e/AGENTS.md`)).status, 404);
  await core.close();
});
