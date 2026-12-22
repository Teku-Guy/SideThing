// Tests the UI's input handling in a real browser against the fake core.
// Run from the repo root: node --test tools/ui-test/input.test.js
// Node built-ins only. It drives a Chrome, Chromium or Edge already on the machine over
// the DevTools protocol, so key and touch events are trusted ones. CHROMIUM names the
// program to use; with none found every test is skipped. See device/ui/SPEC.md.
"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { createFakeCore } = require("../fake-core/server.js");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  const windows = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
    .filter(Boolean)
    .flatMap((dir) => ["Google/Chrome/Application/chrome.exe", "Chromium/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"]
      .map((file) => path.join(dir, file)));
  const others = [
    "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/microsoft-edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ];
  return [...windows, ...others].find((file) => fs.existsSync(file));
}

const program = findBrowser();
const skip = program ? false : "skipped: no Chrome, Chromium or Edge found; set CHROMIUM to one";

let core, base, browser, profile, cdp;
let sent = []; // what the UI sent to the core, as "type payload"

before(async () => {
  if (skip) return;
  core = createFakeCore({ log: (line) => { if (line.startsWith("ui -> ")) sent.push(line.slice(6)); } });
  await new Promise((resolve) => core.server.listen(0, "127.0.0.1", resolve));
  base = `http://localhost:${core.server.address().port}`;

  profile = fs.mkdtempSync(path.join(os.tmpdir(), "side-thing-ui-test-"));
  browser = spawn(program, ["--headless=new", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
  let failure = null;
  browser.on("error", (err) => { failure = err; });
  const portFile = path.join(profile, "DevToolsActivePort");
  let port = "";
  for (let i = 0; i < 200 && !port; i += 1) {
    if (failure) throw failure;
    await sleep(100);
    if (fs.existsSync(portFile)) port = fs.readFileSync(portFile, "utf8").split("\n")[0];
  }
  assert.ok(port, `${program} did not open its DevTools port`);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const waiting = new Map();
  let id = 0;
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    const call = waiting.get(msg.id);
    if (!call) return;
    waiting.delete(msg.id);
    if (msg.error) call.reject(new Error(msg.error.message));
    else call.resolve(msg.result);
  };
  cdp = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set((id += 1), { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 800, height: 480, deviceScaleFactor: 1, mobile: false });
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
});

after(async () => {
  if (browser && browser.exitCode === null && browser.pid) {
    const gone = new Promise((resolve) => browser.once("exit", resolve));
    if (cdp) cdp("Browser.close").catch(() => {});
    else browser.kill();
    await Promise.race([gone, sleep(5000)]);
    if (browser.exitCode === null) browser.kill();
  }
  if (core) await core.close();
  // The browser's helpers can hold a file for a moment longer; a leftover is only a temp folder.
  if (profile) try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); } catch {}
});

// ---- What a test can do and see ----

async function js(expression) {
  const { result, exceptionDetails } = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

async function load(query = "") {
  core.setState("normal");
  await cdp("Page.navigate", { url: `${base}/?state=normal${query}` });
  for (let i = 0; i < 100; i += 1) {
    await sleep(50);
    if (await js(`document.readyState === "complete" && document.getElementById("pomo-block")?.textContent !== ""`).catch(() => false)) break;
  }
  sent = [];
}

async function fixture(name) {
  assert.equal((await fetch(`${base}/_fake/send?fixture=${name}`)).status, 200, name);
  await sleep(100);
}
const screenOff = () => fixture("input-event-settings-hold");
const blockDone = () => fixture("pomodoro-state-block-done");

const VK = { Escape: 27, Shift: 16, 1: 49, 2: 50, 3: 51, 4: 52, x: 88 };
const CODE = { Escape: "Escape", Shift: "ShiftLeft", 1: "Digit1", 2: "Digit2", 3: "Digit3", 4: "Digit4", x: "KeyX" };
// `name` is the physical key; `key` what it types, which Shift changes.
const down = (name, key = name) => cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: CODE[name], windowsVirtualKeyCode: VK[name] });
const up = (name, key = name) => cdp("Input.dispatchKeyEvent", { type: "keyUp", key, code: CODE[name], windowsVirtualKeyCode: VK[name] });
async function press(name, ms = 80) {
  await down(name);
  await sleep(ms);
  await up(name);
  await sleep(120);
}
const hold = (name) => press(name, 750);

async function touch(selector) {
  const point = await js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
}
async function lift() {
  await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(150);
}
async function tap(selector) {
  await touch(selector);
  await sleep(100);
  await lift();
}
async function wheel(steps) {
  for (let i = 0; i < steps; i += 1) {
    await cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x: 400, y: 240, deltaX: 0, deltaY: 100 });
    await sleep(40);
  }
}

const screen = () => js(`document.querySelector(".screen:not([hidden])").id.slice(7)`);
const cover = () => js(`["screen-off", "done"].filter((id) => !document.getElementById(id).hidden).join()`);
const commands = () => sent.filter((line) => /^(pomodoro|media)\.command /.test(line)).map((line) => JSON.parse(line.slice(line.indexOf(" "))).command);

const COVERS = { "screen off": screenOff, "block done": blockDone };

// ---- Tests ----

test("with no cover, a tap, a press, a hold and a turn all act", { skip }, async () => {
  await load();
  await tap('.tab[data-screen="deck"]');
  assert.equal(await screen(), "deck");
  await press("3");
  assert.equal(await screen(), "stats");
  await press("Escape");
  assert.equal(await screen(), "deck");
  await wheel(2);
  await sleep(200);
  assert.ok(commands().includes("volume"));
  await hold("Escape");
  assert.equal(await cover(), "screen-off", "and letting go does not clear it");
});

for (const [name, raise] of Object.entries(COVERS)) {
  test(`${name}: a key only clears it, pressed or held`, { skip }, async () => {
    for (const act of [() => press("4"), () => hold("2"), () => press("x")]) {
      await load();
      await raise();
      assert.notEqual(await cover(), "");
      await act();
      assert.equal(await cover(), "");
      assert.equal(await screen(), "now-playing");
      assert.deepEqual(commands(), []);
    }
    await press("4");
    assert.equal(await screen(), "deck", "the next press acts");
  });

  test(`${name}: a tap only clears it, and does not click what is underneath`, { skip }, async () => {
    await load();
    await press("2");
    await raise();
    await tap('[data-cmd="reset"]');
    assert.equal(await cover(), "");
    assert.deepEqual(commands(), []);
    await tap('[data-cmd="reset"]');
    assert.deepEqual(commands(), ["reset"], "the next tap acts");
  });

  test(`${name}: a flick of the dial only clears it, from the browser and from the core`, { skip }, async () => {
    for (const flick of [() => wheel(6), async () => { for (let i = 0; i < 4; i += 1) await fixture("input-event-dial-turn-right"); }]) {
      await load();
      await raise();
      await wheel(1); // the core clears "block done" only on what the browser reports
      await flick();
      await sleep(200);
      assert.equal(await cover(), "");
      assert.deepEqual(commands(), []);
      await sleep(400);
      await wheel(1);
      await sleep(200);
      assert.deepEqual(commands(), ["volume"], "after a rest the dial acts again");
    }
  });
}

test("block done ends screen off, so one press does not clear both unseen", { skip }, async () => {
  await load();
  await screenOff();
  await blockDone();
  assert.equal(await cover(), "done");
});

test("two keys: one that was down when the screen went off neither wakes it nor acts", { skip }, async () => {
  for (const wait of [250, 900]) { // let go as a press, and as a hold
    await load();
    await down("Escape");
    await sleep(450);
    await down("2");
    await sleep(wait);
    assert.equal(await cover(), "screen-off");
    await up("2");
    await up("Escape");
    await sleep(100);
    assert.equal(await cover(), "screen-off");
    assert.deepEqual(commands(), []);
    assert.equal(await screen(), "now-playing");
  }
});

test("a key or a finger that was down when a block ended does nothing", { skip }, async () => {
  await load();
  await press("2");
  await down("4");
  await blockDone();
  await up("4");
  await sleep(700);
  assert.equal(await cover(), "done");
  assert.equal(await screen(), "pomodoro");

  await load();
  await press("2");
  await touch('[data-cmd="reset"]');
  await blockDone();
  await lift();
  assert.equal(await cover(), "done");
  assert.deepEqual(commands(), []);
});

test("Shift during a key does not leave its hold running", { skip }, async () => {
  await load();
  await down("2");
  await down("Shift");
  await up("2", "@");
  await up("Shift");
  await sleep(800);
  assert.equal(await screen(), "pomodoro", "it was a press");
  assert.deepEqual(commands(), []);
});

test("a window that loses focus drops the key that was down", { skip }, async () => {
  await load();
  await down("2");
  await js(`dispatchEvent(new Event("blur"))`);
  await sleep(800);
  await up("2");
  assert.equal(await screen(), "now-playing");
  assert.deepEqual(commands(), []);
});

test("?keys=off: keys do not act, but wake the screen when the core is gone", { skip }, async () => {
  await load("&keys=off");
  await press("3");
  assert.equal(await screen(), "now-playing");
  await screenOff();
  await press("4");
  assert.equal(await cover(), "screen-off", "the core's input.event wakes it");
  core.setState("core-offline");
  await sleep(300);
  await press("4");
  assert.equal(await cover(), "");
  assert.equal(await screen(), "now-playing");
});

test("a malformed frame changes nothing and prints no null, undefined or NaN", { skip }, async () => {
  await load();
  await press("2");
  const result = await js(`(() => {
    const before = $("screen-pomodoro").textContent;
    let refused = 0;
    for (const p of [{}, { block_done: true }, { phase: "work", block_index: 0, blocks_total: 4, remaining_s: null, block_done: true }])
      try { receive("pomodoro.state", p); } catch { refused += 1; }
    const same = before === $("screen-pomodoro").textContent && $("done").hidden;
    receive("media.state", { source: "phone", playing: true, title: null, duration_ms: 1000 });
    receive("deck.layout", { pages: [{ tiles: [{ label: null }, {}, null] }] });
    const text = $("screen-now-playing").textContent + $("screen-deck").textContent;
    const source = mediaSource;
    clearData();
    return { refused, same, bad: /null|undefined|NaN/.test(text), source, reset: mediaSource };
  })()`);
  assert.deepEqual(result, { refused: 3, same: true, bad: false, source: "phone", reset: "pc" });
});
