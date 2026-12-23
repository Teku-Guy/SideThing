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

async function load(query = "", state = "normal") {
  core.setState(state);
  await cdp("Page.navigate", { url: `${base}/?state=${state}${query}` });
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

const VK = { Enter: 13, m: 77, Escape: 27, Shift: 16, 1: 49, 2: 50, 3: 51, 4: 52, x: 88 };
const CODE = { Enter: "Enter", m: "KeyM", Escape: "Escape", Shift: "ShiftLeft", 1: "Digit1", 2: "Digit2", 3: "Digit3", 4: "Digit4", x: "KeyX" };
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

// ---- The pairing prompt ----

const SETTLE = 850; // PROMPT_SETTLE_MS in app.js, and some room: from here a yes counts
const NO_SETTLE = 1650; // the same for PROMPT_NO_MS: from here a no counts too
const prompt = () => js(`$("pair").hidden ? "" : prompt.phase + " " + prompt.link.offer`);
const answers = () => sent.filter((line) => line.startsWith("agent.pair ")).map((line) => JSON.parse(line.slice(11)));
const link = (payload) => js(`receive("agent.link", ${JSON.stringify(payload)})`);
const offer = (name, rig = "desktop") => link({ rig, state: "pairing", offer: name });
const yes = (name, rig = "desktop") => ({ rig, offer: name, accepted: true });
const no = (name, rig = "desktop") => ({ rig, offer: name, accepted: false });
const repeatEnter = () =>
  cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, autoRepeat: true });
async function loadPrompt(query) {
  await load(query, "pairing");
  await sleep(NO_SETTLE);
  assert.equal(await prompt(), "asking o1");
}

test("pairing: Enter that began on the prompt accepts once, and the prompt goes", { skip }, async () => {
  await load("", "pairing");
  await sleep(SETTLE);
  assert.equal(await js(`$("pair-rig").textContent`), "desktop");
  await down("Enter");
  await repeatEnter();
  assert.deepEqual(answers(), [], "nothing is sent before the key comes up");
  await up("Enter");
  await sleep(150);
  assert.deepEqual(answers(), [yes("o1")]);
  assert.equal(await prompt(), "");
  await sleep(600);
  assert.equal(await js("pcUp()"), true);
  assert.deepEqual(commands(), [], "the yes was not also play or pause");
  await press("Enter");
  assert.equal(answers().length, 1);
  assert.deepEqual(commands(), ["play_pause"], "the next press is an ordinary one");
});

test("pairing: Enter that began before the prompt, or as it came up, does not accept", { skip }, async () => {
  await load();
  await down("Enter");
  await fixture("agent-link-pairing");
  await sleep(SETTLE);
  await repeatEnter();
  await up("Enter");
  await sleep(100);
  assert.equal(await prompt(), "asking o1");
  assert.deepEqual(answers(), []);

  await load();
  await fixture("agent-link-pairing");
  await down("Enter"); // nobody can have read it yet
  await sleep(SETTLE);
  await up("Enter");
  await sleep(100);
  assert.equal(await prompt(), "asking o1");
  assert.deepEqual(answers(), []);
  assert.deepEqual(commands(), []);

  // A held key whose repeats the browser does not mark as repeats is still one press.
  await load();
  await down("Enter");
  await fixture("agent-link-pairing");
  await sleep(SETTLE);
  await down("Enter");
  await down("Enter");
  await up("Enter");
  await sleep(100);
  assert.equal(await prompt(), "asking o1");
  assert.deepEqual(answers(), [], "an unmarked repeat is not a new press");
  await press("Enter");
  assert.deepEqual(answers(), [yes("o1")], "the next press, begun on the prompt, is a yes");
});

test("pairing: a finger or a key that was down before the prompt does not act once it has gone", { skip }, async () => {
  await load();
  await touch('.tab[data-screen="deck"]');
  await down("3");
  await fixture("agent-link-pairing");
  await fixture("agent-link-online");
  await up("3");
  await lift();
  assert.equal(await screen(), "now-playing");
  assert.deepEqual(answers(), []);
});

test("pairing: a tap never accepts; only the button on the screen declines", { skip }, async () => {
  await loadPrompt();
  for (const target of ["#pair-what", "#pair-yes", "#pair-rig"]) await tap(target);
  assert.deepEqual(answers(), []);
  assert.equal(await prompt(), "asking o1");
  await tap("#pair-no");
  assert.deepEqual(answers(), [no("o1")]);
  assert.equal(await prompt(), "");
  assert.equal(await js(`$("pc-what").textContent`), "Not paired with this PC");
});

test("pairing: the settings and the back button decline and do nothing else; other input does nothing", { skip }, async () => {
  for (const key of ["m", "Escape"]) {
    await load();
    await press("4");
    await fixture("agent-link-pairing");
    await sleep(NO_SETTLE);
    for (const other of ["1", "2", "x"]) await press(other);
    await hold("3");
    await wheel(3);
    assert.deepEqual(answers(), []);
    await press(key);
    assert.deepEqual(answers(), [no("o1")], key);
    assert.equal(await prompt(), "");
    assert.equal(await screen(), "deck");
    assert.deepEqual(commands(), []);
  }
});

test("pairing: a prompt wakes a dark screen", { skip }, async () => {
  await load();
  await screenOff();
  await fixture("agent-link-pairing");
  assert.equal(await cover(), "");
  await press("Enter"); // meant for the dark screen
  assert.deepEqual(answers(), []);
  assert.match(await prompt(), / o1$/);
});

test("pairing: block done is over the prompt, and the input that clears it answers nothing", { skip }, async () => {
  for (const act of [() => press("Enter", 900), () => press("Escape", 900), () => tap("#pair-no"), () => wheel(1)]) {
    await loadPrompt();
    await blockDone();
    assert.equal(await js(`document.elementFromPoint(400, 240).closest("#done") !== null`), true);
    await act();
    await sleep(100);
    assert.equal(await cover(), "");
    assert.deepEqual(answers(), []);
    assert.match(await prompt(), /^(settling|asking) o1$/);
  }
  await sleep(SETTLE);
  await press("Enter");
  assert.deepEqual(answers(), [yes("o1")], "the next press answers");

  // A block that ends while the key is down ends that press too.
  await loadPrompt();
  await down("Enter");
  await blockDone();
  await up("Enter");
  assert.equal(await cover(), "done");
  assert.deepEqual(answers(), []);

  // A prompt that comes while the notice is up waits under it.
  await load();
  await blockDone();
  await fixture("agent-link-pairing");
  assert.equal(await prompt(), "covered o1");
  assert.equal(await cover(), "done");
});

test("pairing: a newer offer does not take a press or a tap that began on the older one", { skip }, async () => {
  await loadPrompt();
  await down("Enter");
  await offer("o2");
  await sleep(NO_SETTLE);
  await up("Enter");
  assert.equal(await prompt(), "asking o2");
  await touch("#pair-no");
  await offer("o3");
  await sleep(SETTLE);
  await lift();
  assert.deepEqual(answers(), []);
  await press("Enter");
  assert.deepEqual(answers(), [yes("o3")]);
});

test("pairing: the prompt goes with the state or the core's link, and the key that was down does nothing", { skip }, async () => {
  const coreGone = async () => { core.setState("core-offline"); await sleep(300); };
  for (const end of [() => fixture("agent-link-offline"), () => fixture("agent-link-online"), coreGone]) {
    for (const key of ["Enter", "Escape"]) {
      await load();
      await press("4");
      await fixture("agent-link-pairing");
      await sleep(NO_SETTLE);
      await down(key);
      await end();
      assert.equal(await prompt(), "");
      await up(key);
      await sleep(150);
      assert.deepEqual(answers(), []);
      assert.deepEqual(commands(), []);
      assert.equal(await screen(), "deck");
    }
  }
  assert.equal(await js("links.size"), 0, "the last end was the core's link");
});

test("pairing: a yes that replaces a pairing is asked for differently", { skip }, async () => {
  const look = () => js(`[$("pair-replaces").hidden ? "" : $("pair-replaces").textContent, $("pair-yes").textContent, getComputedStyle($("pair")).backgroundColor]`);
  await loadPrompt();
  const first = await look();
  assert.equal(first[0], "");
  await fixture("agent-link-pairing-replaces");
  const second = await look();
  assert.equal(second[0], "This will replace the pairing this device already has");
  assert.notEqual(second[1], first[1]);
  assert.notEqual(second[2], first[2]);
  await sleep(SETTLE);
  await press("Enter");
  assert.deepEqual(answers(), [yes("o2")]);
  await fixture("agent-link-pairing");
  assert.deepEqual(await look(), first, "and nothing of it is left on the next prompt");
});

test("pairing: a no counts later than a yes: before that, keys, the button and the core's event do nothing", { skip }, async () => {
  for (const act of [() => press("m"), () => press("Escape"), () => tap("#pair-no"), () => fixture("input-event-settings-press")]) {
    await load("", "pairing");
    await sleep(SETTLE);
    assert.equal(await prompt(), "asking o1");
    await act();
    assert.deepEqual(answers(), []);
    assert.equal(await prompt(), "asking o1");
    await sleep(NO_SETTLE - SETTLE);
    await act();
    assert.deepEqual(answers(), [no("o1")]);
  }
  // Held from before a no counts until after: it began too early.
  await load("", "pairing");
  await sleep(SETTLE);
  await down("Escape");
  await sleep(NO_SETTLE - SETTLE);
  await up("Escape");
  assert.deepEqual(answers(), []);
});

test("pairing: a tap on the button while the prompt settles does nothing", { skip }, async () => {
  await load();
  await fixture("agent-link-pairing");
  await tap("#pair-no");
  await touch("#pair-no"); // and one that is held until a no counts
  await sleep(NO_SETTLE);
  await lift();
  assert.deepEqual(answers(), []);
  assert.equal(await prompt(), "asking o1");
});

test("pairing: the core's own dial press, turn and settings hold answer nothing, with the keys on", { skip }, async () => {
  await loadPrompt();
  for (const name of ["dial-press", "dial-turn", "settings-hold", "settings-release"]) await fixture(`input-event-${name}`);
  assert.deepEqual(answers(), []);
  assert.deepEqual(commands(), []);
  assert.equal(await cover(), "");
  assert.equal(await prompt(), "asking o1");
});

test("pairing: the same offer coming back does not take the Enter that was held", { skip }, async () => {
  await loadPrompt();
  await down("Enter");
  await fixture("agent-link-offline");
  await fixture("agent-link-pairing");
  await sleep(SETTLE);
  await up("Enter");
  assert.deepEqual(answers(), []);
  assert.equal(await prompt(), "asking o1");
});

test("pairing: with the focus on the button, Space does nothing and Enter is still the dial's yes", { skip }, async () => {
  const typed = async (key, code, vk, text) => { // with its character, so the browser would click a focused button
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk, text });
    await sleep(80);
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
    await sleep(120);
  };
  await loadPrompt();
  await js(`$("pair-no").focus()`);
  assert.equal(await js("document.activeElement.id"), "pair-no");
  await typed(" ", "Space", 32, " ");
  assert.deepEqual(answers(), []);
  await typed("Enter", "Enter", 13, "\r");
  assert.deepEqual(answers(), [yes("o1")]);
});

test("pairing: a mouse is a touch: it can decline on the button and never accepts", { skip }, async () => {
  const at = (selector) => js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const mouse = (type, point) => cdp("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  await loadPrompt();
  const text = await at("#pair-yes");
  const button = await at("#pair-no");
  await mouse("mousePressed", text);
  await mouse("mouseReleased", text);
  await mouse("mousePressed", text); // and a slide onto the button
  await mouse("mouseMoved", button);
  await mouse("mouseReleased", button);
  await sleep(100);
  assert.deepEqual(answers(), []);
  await mouse("mousePressed", button);
  await mouse("mouseReleased", button);
  await sleep(100);
  assert.deepEqual(answers(), [no("o1")]);
});

test("pairing: an offer nobody answered goes, and the row says so", { skip }, async () => {
  await loadPrompt();
  await fixture("agent-link-not-paired");
  assert.equal(await prompt(), "");
  assert.match(await notice(), /^Not paired with this PC/);
  assert.deepEqual(answers(), []);
});

test("pairing: two rigs ask one after the other", { skip }, async () => {
  await loadPrompt();
  await offer("p1", "laptop");
  assert.equal(await prompt(), "asking o1", "the one that is up stays");
  await press("Escape");
  assert.equal(await prompt(), "settling p1");
  await sleep(NO_SETTLE);
  await press("Escape");
  assert.deepEqual(answers(), [no("o1"), no("p1", "laptop")]);
});

test("pairing: no answer from the core: a yes asks again and says why, a no takes the prompt away", { skip }, async () => {
  await load("", "pairing-not-loopback");
  await sleep(NO_SETTLE);
  await down("m"); // held until the prompt asks again: then it is not a press of that time
  await press("Enter");
  assert.match(await js(`$("pair-wait").textContent`), /^Waiting for the PC/);
  assert.equal(await js(`$("pair-ask").hidden`), true);
  await press("Enter");
  await press("Escape");
  assert.deepEqual(answers(), [yes("o1")], "nothing more is sent while it waits");
  await sleep(4000);
  assert.match(await js(`$("pair-note").textContent`), /on the device itself, with the core listening on loopback/);
  await sleep(NO_SETTLE);
  await up("m");
  assert.equal(await prompt(), "asking o1");
  assert.deepEqual(answers(), [yes("o1")]);
  await offer("o9"); // the fake core does not know this one, so it stays silent
  await sleep(NO_SETTLE);
  await press("Escape");
  assert.equal(await prompt(), "waiting o9");
  assert.match(await js(`$("pair-wait").textContent`), /^Not pairing/);
  await sleep(4100);
  assert.equal(await prompt(), "");
  await offer("o9");
  assert.equal(await prompt(), "", "the same offer, repeated, does not come back");
  await offer("o10");
  assert.equal(await prompt(), "settling o10");
});

test("pairing with ?keys=off: nothing accepts, and the core's settings press declines", { skip }, async () => {
  await loadPrompt("&keys=off");
  assert.match(await js(`$("pair-yes").textContent`), /cannot accept/);
  await press("Enter");
  await press("Escape");
  await fixture("input-event-dial-press");
  assert.deepEqual(answers(), []);
  await fixture("input-event-settings-press");
  assert.deepEqual(answers(), [no("o1")]);
});

// ---- PC offline ----

const grey = () => js(`["now-playing", "stats", "deck", "pomodoro"].filter((id) => $("screen-" + id).classList.contains("pc-off")).join()`);
const notice = () => js(`$("pc-notice").hidden ? "" : [$("pc-what").textContent, $("pc-how").textContent].filter(Boolean).join(". ")`);

// The row, whatever it wraps to, is shown whole; the screen above it keeps all it shows; and a message stays off the row.
const fits = () => js(`(() => {
  const main = document.querySelector("main").getBoundingClientRect();
  const shown = [...document.querySelector(".screen:not([hidden])").children].map((el) => el.getBoundingClientRect()).filter((r) => r.height);
  toast($("pc-what").textContent);
  const row = $("pc-notice").getBoundingClientRect();
  return ["pc-what", "pc-how"].every((id) => $(id).scrollWidth <= $(id).clientWidth && $(id).scrollHeight <= $(id).clientHeight + 1) &&
    shown.every((r) => r.top >= main.top && r.bottom <= main.bottom) && main.bottom <= row.top && row.right <= 800 &&
    row.bottom <= document.querySelector("footer").getBoundingClientRect().top && $("toast").getBoundingClientRect().bottom <= row.top;
})()`);

test("offline: what needs the PC greys out and sends nothing, and comes back when it is online", { skip }, async () => {
  await load();
  assert.equal(await grey(), "");
  assert.equal(await notice(), "");
  await fixture("agent-link-offline");
  assert.equal(await grey(), "now-playing,stats,deck");
  assert.equal(await notice(), "PC offline");
  assert.equal(await js(`getComputedStyle($("deck-grid")).opacity`), "0.45");
  await press("Enter");
  await wheel(2);
  await sleep(200);
  assert.deepEqual(commands(), []);
  assert.equal(await js(`$("toast").textContent`), "PC offline");
  await press("2");
  assert.ok(await js(`$("screen-pomodoro").scrollHeight <= $("screen-pomodoro").clientHeight &&
    $("screen-pomodoro").getBoundingClientRect().bottom <= $("pc-notice").getBoundingClientRect().top`));
  await tap('[data-cmd="reset"]');
  assert.deepEqual(commands(), ["reset"], "the Pomodoro still works");
  await fixture("agent-link-online");
  assert.equal(await grey(), "");
  assert.equal(await notice(), "");
});

test("every reason has its text, and it fits", { skip }, async () => {
  await load();
  for (const [name, text] of Object.entries({
    "not-paired": /^Not paired with this PC\. .*side-agent-setup pair .*no answer.*15 min.*restart the core/,
    "paired-elsewhere": /side-agent-setup unpair and then pair/,
    "agent-unavailable": /^The PC's agent cannot read its settings/,
    "pairing-failed": /^Pairing did not finish on the PC/,
    "device-storage": /^The device cannot read or save its pairing/,
  })) {
    await fixture(`agent-link-${name}`);
    assert.match(await notice(), text);
    assert.equal(await grey(), "now-playing,stats,deck");
    for (const key of ["1", "2", "3", "4"]) {
      await press(key);
      assert.ok(await fits(), `${name}, screen ${key}`);
    }
  }
  // The device may have wider letters: the longest one then takes a third line and is still whole.
  await fixture("agent-link-not-paired");
  await js(`$("pc-how").style.letterSpacing = "2px"`);
  for (const key of ["1", "2", "3", "4"]) {
    await press(key);
    assert.ok(await fits(), `wide letters, screen ${key}`);
  }
  await fixture("agent-link-connecting");
  assert.equal(await notice(), "");
});

test("several rigs: tiles stay while one is online, stats go by their own rig, and each text names its rig", { skip }, async () => {
  await load();
  await link({ rig: "laptop", state: "offline" });
  assert.equal(await js("rig"), "laptop");
  assert.equal(await grey(), "stats");
  assert.equal(await notice(), "laptop: PC offline");
  await hold("3");
  assert.equal(await js("rig"), "desktop");
  assert.equal(await grey(), "");
  await link({ rig: "desktop", state: "attention", reason: "not_paired" });
  assert.equal(await grey(), "now-playing,stats,deck");
  const row = "desktop: Not paired with this PC · laptop: PC offline";
  assert.match(await notice(), new RegExp(`^${row}\\. desktop: Run side-agent-setup pair `), "and the first one that needs the person says what to do");
  await press("Enter");
  assert.equal(await js(`$("toast").textContent`), row, "the message says the same as the row");
  assert.ok(await fits());
});

test("a row that is too long is cut off and does not widen the page", { skip }, async () => {
  await load();
  for (let i = 0; i < 6; i += 1) await link({ rig: `a-long-name-${i}`, state: "offline" });
  assert.deepEqual(await js(`["tabs", "pc-notice"].map((id) => $(id).getBoundingClientRect().right)`), [800, 800]);
  assert.ok(await js(`$("pc-what").getBoundingClientRect().right <= 800 && $("pc-what").scrollWidth > $("pc-what").clientWidth`));
});

test("a state or a reason from a newer core takes away what was there, and is logged once", { skip }, async () => {
  for (const news of [{ rig: "desktop", state: "constructor" }, { rig: "desktop", state: "resting", offer: "o1", more: 1 }, { rig: "desktop", state: "attention", reason: "constructor" }]) {
    await load();
    await js("window.warned = 0; console.warn = () => { window.warned += 1; }");
    await link(news);
    assert.equal(await grey(), "now-playing,stats,deck");
    assert.equal(await notice(), "");
    await fixture("agent-link-pairing");
    assert.equal(await prompt(), "settling o1");
    await link(news);
    assert.equal(await prompt(), "");
    assert.equal(await js("warned"), 1);
    await fixture("agent-link-online");
    assert.equal(await grey(), "");
  }
});

test("a malformed agent.link is dropped, and the number of rigs is bounded", { skip }, async () => {
  await loadPrompt();
  const result = await js(`(() => {
    const bad = [{}, { rig: "desktop" }, { rig: 5, state: "online" }, { rig: "", state: "online" },
      { rig: "desktop", state: "pairing" }, { rig: "desktop", state: "pairing", offer: 1 }, { rig: "desktop", state: "online", offer: "o1" },
      { rig: "desktop", state: "attention" }, { rig: "desktop", state: "attention", reason: "new", offer: "o1" },
      { rig: "desktop", state: 7 }, { state: "new" }, { rig: "desktop", state: "attention", reason: ["not_paired"] }, { rig: "desktop", state: "offline", reason: "not_paired" },
      { rig: "desktop", state: "pairing", offer: "o2", replaces: false }, { rig: "desktop", state: "online", replaces: true }];
    let refused = 0;
    for (const p of bad) try { receive("agent.link", p); } catch { refused += 1; }
    return { missed: bad.length - refused, links: links.size };
  })()`);
  assert.deepEqual(result, { missed: 0, links: 1 });
  assert.equal(await prompt(), "asking o1");
  await js(`for (let i = 0; i < 50; i += 1) try { receive("agent.link", { rig: "r" + i, state: "offline" }); } catch {}`);
  assert.equal(await js("links.size"), 8);
  assert.equal(await prompt(), "asking o1", "and its rig was not pushed out");
  await js(`links.clear(); receive("agent.link", { rig: "<b>x</b>", state: "pairing", offer: "o" })`);
  assert.equal(await js(`$("pair-rig").childElementCount + $("pair-rig").textContent`), "0<b>x</b>");
});
