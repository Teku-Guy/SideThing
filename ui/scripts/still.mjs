// Opens a page of the UI and holds it completely still, for pictures that must be the same every time.
import { PNG } from "pngjs";
import { evaluate } from "./browser.mjs";

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// The dev server tells open pages to swap a file in as soon as someone saves it. A picture must be
// of one version, so these pages never connect to it.
const NO_HOT_RELOAD = `(() => {
  const Real = WebSocket;
  window.WebSocket = new Proxy(Real, { construct: (_, [url, protocol]) =>
    String(protocol).startsWith("vite") ? Object.assign(new EventTarget(), { readyState: 0, send() {}, close() {} }) : new Real(url, protocol) });
})()`;
const prepared = new WeakSet();

/**
 * Opens a page and waits until React has drawn, the fonts are loaded and the images decoded.
 * Then every CSS animation and transition is taken to a fixed place: ones that end to their
 * end, ones that go round for ever to their start. Throws when the UI is not there or is broken.
 */
export async function openStill(page, url) {
  if (!prepared.has(page)) {
    prepared.add(page);
    await page.send("Page.enable");
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: NO_HOT_RELOAD });
  }
  const { errorText } = await page.send("Page.navigate", { url });
  if (errorText) throw new Error(`Could not open ${url}: ${errorText}. Is the UI running (npm run dev)?`);
  for (let i = 0; ; i++) {
    const state = await evaluate(page, `document.querySelector("vite-error-overlay") ? "broken" : document.readyState === "complete" && document.querySelector("[data-stage]") ? "ready" : "loading"`).catch(() => "loading");
    if (state === "ready") break;
    if (i > 150) throw new Error(state === "broken" ? "the page shows a build error: a source file is broken or half saved" : `nothing was drawn at ${url}`);
    await sleep(100);
  }
  await sleep(300);
  await page.send("Runtime.evaluate", {
    awaitPromise: true,
    expression: `(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
      for (const move of document.getAnimations()) {
        const ends = Number.isFinite(move.effect?.getComputedTiming().endTime);
        try { if (ends) move.finish(); else { move.pause(); move.currentTime = 0; } } catch {}
      }
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    })()`,
  });
  if (await evaluate(page, `Boolean(document.querySelector("vite-error-overlay"))`)) throw new Error("the page shows a build error: a source file is broken or half saved");
}

/** How far a colour may be off, of 255, between two pictures of the same page: the browser rounds blurs and gradients a little differently each time. */
const ROUNDING = 6;

/** Whether two decoded pictures show the same page. */
export function samePicture(a, b) {
  if (a.width !== b.width || a.height !== b.height) return false;
  if (a.data.equals(b.data)) return true;
  for (let i = 0; i < a.data.length; i++) if (Math.abs(a.data[i] - b.data[i]) > ROUNDING) return false;
  return true;
}

/** Takes a picture and decodes it. `file` is the PNG as it came. */
export async function picture(page) {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  const file = Buffer.from(data, "base64");
  const { width, height, data: pixels } = PNG.sync.read(file);
  return { width, height, data: pixels, file };
}

/** The page once two pictures in a row are the same. Throws when it never stands still. */
export async function steadyPicture(page) {
  let last = await picture(page);
  for (let i = 0; i < 12; i++) {
    await sleep(100);
    const now = await picture(page);
    if (samePicture(now, last)) return now;
    last = now;
  }
  throw new Error("the page never stood still: something moves at freeze=1");
}
