// Usage: node scripts/contrast.mjs <look|all> [dark|light|both] [--screen now|pomodoro|stats|deck|settings]
//                                  [--fx rich|lite] [--with "scene=long&pc=off"] [--all] [--json] [--url <address>]
// Measures how readable every piece of text is, from the picture the browser really draws, so
// see-through colours, gradients, blurs and album art all count. Prints each text under the WCAG
// limit: 4.5:1, or 3:1 for text of 24 px and up, or of 18.66 px and up in bold.
// Exits 1 when any text is under its limit. --all prints the texts that pass too.
//
// How: the page is drawn four times at three times its size: as it is, with the text's fill see-through (what is
// behind it), all black and all white. Where black and white differ most is the inside of a letter,
// so there the first picture is the text's colour and the second is its background. The ratio
// printed is the one that a tenth of the letter pixels are at or under: on a photo or a gradient, the worst part counts.
// Text under something else, or cut off, is not drawn, so it is not measured. Needs the UI running: npm run dev
import { evaluate, openPage } from "./browser.mjs";
import { MODES, PROTO_LOOK, PROTO_SCREEN } from "./looks.mjs";
import { openStill, picture, samePicture, steadyPicture } from "./still.mjs";

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : args.splice(at, 2)[1];
};
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args.splice(at, 1).length === 1;
};
const base = option("url") ?? "http://localhost:5199";
const fx = option("fx") ?? "rich";
const extra = option("with");
const only = option("screen");
const showAll = flag("all");
const json = flag("json");
const [which, modeArg = "both"] = args;
const looks = which === "all" ? Object.keys(PROTO_LOOK) : [which];
const modes = modeArg === "both" ? MODES : [modeArg];
const PAGES = [...Object.keys(PROTO_SCREEN), "settings"];
if (looks.some((look) => !Object.hasOwn(PROTO_LOOK, look ?? "")) || modes.some((mode) => !MODES.includes(mode)) || (only && !PAGES.includes(only)) || !["rich", "lite"].includes(fx)) {
  console.error(`usage: node scripts/contrast.mjs <${Object.keys(PROTO_LOOK).join("|")}|all> [dark|light|both] [--screen ${PAGES.join("|")}] [--fx rich|lite] [--with "scene=long"] [--all] [--json] [--url <address>]`);
  process.exit(2);
}

const SCALE = 3;
// Every piece of text on the page with the box of each of its lines. Scrolled lists are measured where they stand.
const FIND = `(() => {
  const found = [], els = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode()); ) {
    const text = node.nodeValue.replace(/\\s+/g, " ").trim();
    const el = node.parentElement;
    if (!text || !el || el.closest("script,style,noscript")) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const lines = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1).map((r) => [r.x, r.y, r.width, r.height]);
    if (!lines.length) continue;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden") continue;
    // A scaled parent changes the size the reader sees.
    const zoom = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
    found.push({ text, lines, size: parseFloat(style.fontSize) * zoom, weight: Number(style.fontWeight),
      above: [], art: Boolean(el.closest("[data-mascot]")), off: Boolean(el.closest(":disabled,[aria-disabled=true]")), hidden: Boolean(el.closest("[aria-hidden=true]")) });
    els.push(el);
  }
  // Where the boxes of two texts cross, such as Settings over a screen, the letters there belong to the one on top.
  const all = document.createElement("style");
  all.textContent = "*{pointer-events:auto!important}";
  document.head.append(all);
  for (let a = 0; a < found.length; a++)
    for (let b = a + 1; b < found.length; b++)
      for (const p of found[a].lines)
        for (const q of found[b].lines) {
          const x0 = Math.max(p[0], q[0]), x1 = Math.min(p[0] + p[2], q[0] + q[2]);
          const y0 = Math.max(p[1], q[1]), y1 = Math.min(p[1] + p[3], q[1] + q[3]);
          if (x1 - x0 < 1 || y1 - y0 < 1 || els[a] === els[b]) continue;
          const stack = document.elementsFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
          const at = [stack.indexOf(els[a]), stack.indexOf(els[b])].map((n) => (n < 0 ? Infinity : n));
          // Neither is hit: the later one in the page is drawn later.
          if (at[0] < at[1]) found[b].above.push(p); else found[a].above.push(q);
        }
  all.remove();
  // Text painted by a gradient shows its background through the letters: that background is the text.
  for (const el of document.querySelectorAll("body *")) {
    if (getComputedStyle(el).webkitBackgroundClip === "text") el.setAttribute("data-ink-gradient", "");
  }
  return found;
})()`;
const INK = (fill) => `(() => {
  let sheet = document.getElementById("contrast-ink");
  if (!sheet) { sheet = document.createElement("style"); sheet.id = "contrast-ink"; document.head.append(sheet); }
  sheet.textContent = ${JSON.stringify(
    fill
      ? `*,*::before,*::after{-webkit-text-fill-color:${fill}!important}svg text,svg tspan{fill:${fill}!important}[data-ink-gradient]{background-image:none!important;background-color:transparent!important}`
      : "",
  )};
  return document.body.offsetWidth;
})()`;

const linear = Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const lightness = (d, i) => 0.2126 * linear[d[i]] + 0.7152 * linear[d[i + 1]] + 0.0722 * linear[d[i + 2]];
const hex = (d, i) => "#" + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("");

function measure(item, { real, bare, black, white }) {
  const { width, height } = real;
  const inside = [];
  let most = 0;
  for (const [x, y, w, h] of item.lines) {
    const x0 = Math.max(0, Math.floor(x * SCALE)), x1 = Math.min(width, Math.ceil((x + w) * SCALE));
    const y0 = Math.max(0, Math.floor(y * SCALE)), y1 = Math.min(height, Math.ceil((y + h) * SCALE));
    for (let py = y0; py < y1; py++)
      for (let px = x0; px < x1; px++) {
        const cx = px / SCALE, cy = py / SCALE;
        if (item.above.some((r) => cx >= r[0] && cx < r[0] + r[2] && cy >= r[1] && cy < r[1] + r[3])) continue;
        const i = (py * width + px) * 4;
        // Smoothed edges can be coloured, so a pixel counts as inside a letter only when all three colours say so.
        const ink = Math.min(white.data[i] - black.data[i], white.data[i + 1] - black.data[i + 1], white.data[i + 2] - black.data[i + 2]);
        if (ink > 12) { inside.push([i, ink]); if (ink > most) most = ink; }
      }
  }
  // Nothing of it is drawn: something covers it or it is cut off.
  const core = inside.filter(([, ink]) => ink >= most * 0.97);
  if (core.length < 6) return undefined;
  const ratios = core.map(([i]) => {
    const a = lightness(real.data, i), b = lightness(bare.data, i);
    return [(Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), i];
  }).sort((p, q) => p[0] - q[0]);
  const [ratio, i] = ratios[Math.floor(ratios.length * 0.1)];
  const large = item.size >= 24 || (item.size >= 18.66 && item.weight >= 700);
  const [x, y] = item.lines[0];
  return { text: item.text, ratio, typical: ratios[ratios.length >> 1][0], need: large ? 3 : 4.5, size: Math.round(item.size * 10) / 10, weight: item.weight,
    x: Math.round(x), y: Math.round(y), ink: hex(real.data, i), behind: hex(bare.data, i), off: item.off, art: item.art, hidden: item.hidden };
}

const MOVED = "the page changed while it was measured";
/** Measures again when the page changed under it, or was broken by a file that is being saved. */
async function measureSteady(page, ...job) {
  for (let left = 2; ; left--) {
    try {
      return await measurePage(page, ...job);
    } catch (error) {
      if (!left) throw error;
      await new Promise((done) => setTimeout(done, 1500));
    }
  }
}

async function measurePage(page, look, mode, screen) {
  const where = screen === "settings" ? "screen=now&settings=1" : `screen=${screen}`;
  await openStill(page, `${base}/?look=${look}&mode=${mode}&fx=${fx}&${where}&freeze=1${extra ? `&${extra}` : ""}`);
  const seen = new Map();
  // Settings is longer than the screen: go down it a view at a time.
  for (let step = 0; step < 12; step++) {
    const items = await evaluate(page, FIND);
    const shots = { real: await steadyPicture(page) };
    for (const [name, fill] of [["bare", "transparent"], ["black", "#000"], ["white", "#fff"]]) {
      await evaluate(page, INK(fill));
      shots[name] = await picture(page);
    }
    await evaluate(page, INK(""));
    // A part that still moves would mix two different pages into one measurement.
    if (!samePicture(shots.real, await picture(page))) throw new Error(MOVED);
    for (const item of items) {
      const result = measure(item, shots);
      if (!result) continue;
      // The same text in the same column, further down the list, is the same text.
      const key = screen === "settings" ? `${result.text}|${result.x}` : `${result.text}|${result.x}|${result.y}`;
      const before = seen.get(key);
      if (!before || result.ratio < before.ratio) seen.set(key, { look, mode, screen, ...result });
    }
    const more = await evaluate(page, `(() => {
      let moved = false;
      for (const el of document.querySelectorAll("body *")) {
        if (el.scrollHeight <= el.clientHeight + 4 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
        const from = el.scrollTop;
        el.scrollTo({ top: from + el.clientHeight * 0.7, behavior: "instant" });
        if (el.scrollTop > from + 1) moved = true;
      }
      return moved;
    })()`);
    if (!more) break;
  }
  return [...seen.values()];
}

const jobs = looks.flatMap((look) => modes.flatMap((mode) => (only ? [only] : PAGES).map((screen) => [look, mode, screen])));
const results = new Map();
let failedToOpen = 0;
await Promise.all(
  Array.from({ length: Math.min(4, jobs.length) }, async (_, worker) => {
    const page = await openPage();
    try {
      await page.send("Emulation.setDeviceMetricsOverride", { width: 800, height: 480, deviceScaleFactor: SCALE, mobile: false });
      for (let at = worker; at < jobs.length; at += Math.min(4, jobs.length)) {
        try {
          results.set(at, await measureSteady(page, ...jobs[at]));
        } catch (error) {
          failedToOpen++;
          console.error(`ERROR ${jobs[at].join(" ")}: ${error.message}`);
        }
      }
    } finally {
      await page.close();
    }
  }),
);

const all = [...results.keys()].sort((a, b) => a - b).flatMap((at) => results.get(at));
// WCAG leaves out controls that are switched off and words that are part of a drawing, such as the
// numbers on a buddy that is a dial. The exit code does too. The first are still printed.
const isLow = (r) => r.ratio < r.need;
const failures = all.filter((r) => isLow(r) && !r.off && !r.art);
if (json) console.log(JSON.stringify(showAll ? all : failures, null, 1));
else {
  for (const r of all) {
    if ((!isLow(r) || r.art) && !showAll) continue;
    const verdict = !isLow(r) ? "ok  " : r.art ? "art " : r.off ? "off " : "FAIL";
    const typical = r.typical - r.ratio > 0.3 ? `, ${r.typical.toFixed(2)} at its middle` : "";
    console.log(`${verdict} ${r.look} ${r.mode} ${r.screen} "${r.text.slice(0, 50)}" ${r.ratio.toFixed(2)}:1 (needs ${r.need}${typical}) at ${r.x},${r.y}  ${r.size}px w${r.weight}  text ${r.ink} on ${r.behind}${r.hidden ? "  aria-hidden" : ""}`);
  }
  console.log(`CONTRAST ${failures.length} of ${all.length} texts under the limit${failedToOpen ? `, ${failedToOpen} pages not measured` : ""}`);
}
if (failures.length || failedToOpen) process.exitCode = 1;
