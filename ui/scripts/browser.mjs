// Drives a Chrome, Chromium or Edge that is already installed, over its debugging port.
// No browser is downloaded and no package is needed: Node 22 has WebSocket and fetch built in.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

export function findBrowser() {
  const found = CANDIDATES.find((path) => path && existsSync(path));
  if (!found) throw new Error("No Chrome, Chromium or Edge found. Set CHROME_PATH to one.");
  return found;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Starts a headless browser with one 800x480 page. Returns { send, close }. */
export async function openPage({ width = 800, height = 480 } = {}) {
  const profile = mkdtempSync(join(tmpdir(), "sidething-shot-"));
  const child = spawn(
    findBrowser(),
    ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "about:blank"],
    { stdio: "ignore" },
  );
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) {
    child.kill();
    throw new Error("The browser did not open its debugging port.");
  }
  const cleanUp = async () => {
    child.kill();
    await sleep(200);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // The browser can hold its profile for a moment on Windows. The folder is in the temp dir.
    }
  };
  let socket;
  try {
    const port = readFileSync(portFile, "utf8").split("\n")[0].trim();
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = targets.find((target) => target.type === "page");
    if (!page) throw new Error("The browser opened no page.");
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((done, fail) => {
      socket.onopen = done;
      socket.onerror = () => fail(new Error("Could not connect to the browser."));
    });
  } catch (error) {
    await cleanUp();
    throw error;
  }
  let nextId = 0;
  const waiting = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const entry = waiting.get(message.id);
    if (!entry) return;
    waiting.delete(message.id);
    if (message.error) entry.fail(new Error(message.error.message));
    else entry.done(message.result);
  };
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      const id = ++nextId;
      waiting.set(id, { done, fail });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const close = async () => {
    socket.close();
    await cleanUp();
  };
  try {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  } catch (error) {
    await close();
    throw error;
  }
  return { send, close };
}

/** Loads a page, waits for it to settle, and returns a PNG of the 800x480 screen. */
export async function shoot(page, url, { settleMs = 700, before } = {}) {
  const { errorText } = await page.send("Page.navigate", { url });
  if (errorText) throw new Error(`Could not open ${url}: ${errorText}. Is the UI running?`);
  // Wait for the page to finish loading, then a fixed moment for entrance motion to end.
  for (let i = 0; i < 100; i++) {
    const { result } = await page.send("Runtime.evaluate", { expression: "document.readyState" });
    if (result.value === "complete") break;
    await sleep(100);
  }
  await sleep(settleMs);
  // An expression to run in the page just before the picture, such as stopping a clock.
  if (before) await page.send("Runtime.evaluate", { expression: before });
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  return Buffer.from(data, "base64");
}

/** Runs an expression in the page and returns its JSON value. */
export async function evaluate(page, expression) {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
}
