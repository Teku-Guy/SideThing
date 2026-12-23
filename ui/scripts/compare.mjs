// Usage: node scripts/compare.mjs <look> <screen> [dark|light] [--url http://localhost:5199]
// Screenshots the UI's screen and scores it against the prototype's picture of the same screen.
// Writes .compare/<look>-<screen>-<mode>-{ours,diff,pair}.png and prints a report a model can
// read without seeing the pictures: the share of pixels that differ, where on the screen they
// are, and every piece of text with its place, size and colour.
// Start the UI first: npm run dev   (or: npm run build && npm run preview -- --port 5199)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { evaluate, openPage, shoot } from "./browser.mjs";
import { MODES, PROTO_LOOK, PROTO_SCREEN } from "./looks.mjs";

const args = process.argv.slice(2);
const urlAt = args.indexOf("--url");
const base = urlAt >= 0 ? args.splice(urlAt, 2)[1] : "http://localhost:5199";
const [look, screen, mode = "dark"] = args;
if (!PROTO_LOOK[look] || !PROTO_SCREEN[screen] || !MODES.includes(mode)) {
  console.error("usage: node scripts/compare.mjs <look> <screen> [dark|light] [--url <address>]");
  process.exit(2);
}
const ui = join(dirname(fileURLToPath(import.meta.url)), "..");
const want = PNG.sync.read(readFileSync(join(ui, "reference", look, `${screen}-${mode}.png`)));
const outDir = join(ui, ".compare");
mkdirSync(outDir, { recursive: true });
const name = `${look}-${screen}-${mode}`;

// Every visible piece of text on the screen: what a reader would list if asked what they see.
const TEXTS = `(() => {
  const stage = document.querySelector("[data-stage]") ?? document.body;
  const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  const found = [];
  for (let node; (node = walker.nextNode()); ) {
    const text = node.nodeValue.trim();
    if (!text) continue;
    const box = node.parentElement.getBoundingClientRect();
    const style = getComputedStyle(node.parentElement);
    if (!box.width || style.visibility === "hidden") continue;
    found.push({ text, x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height),
      size: style.fontSize, weight: style.fontWeight, color: style.color });
  }
  return found;
})()`;

const page = await openPage();
let got, texts;
try {
  const png = await shoot(page, `${base}/?look=${look}&screen=${screen}&mode=${mode}`);
  texts = await evaluate(page, TEXTS);
  writeFileSync(join(outDir, `${name}-ours.png`), png);
  got = PNG.sync.read(png);
} finally {
  await page.close();
}

const { width, height } = want;
if (got.width !== width || got.height !== height) {
  console.error(`size mismatch: ours ${got.width}x${got.height}, reference ${width}x${height}`);
  process.exit(1);
}
const diff = new PNG({ width, height });
const differing = pixelmatch(want.data, got.data, diff.data, width, height, { threshold: 0.15 });
writeFileSync(join(outDir, `${name}-diff.png`), PNG.sync.write(diff));

// Reference on the left, ours on the right, for whoever reads pictures.
const pair = new PNG({ width: width * 2 + 8, height });
PNG.bitblt(want, pair, 0, 0, width, height, 0, 0);
PNG.bitblt(got, pair, 0, 0, width, height, width + 8, 0);
writeFileSync(join(outDir, `${name}-pair.png`), PNG.sync.write(pair));

// Where the differences are: a 4x3 grid of the screen, each cell's share of differing pixels.
const COLS = 4, ROWS = 3, cells = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (diff.data[i] === 255 && diff.data[i + 1] === 0) cells[Math.floor((y * ROWS) / height)][Math.floor((x * COLS) / width)]++;
  }
const cellArea = (width / COLS) * (height / ROWS);
const percent = (differing / (width * height)) * 100;

console.log(`COMPARE ${name}`);
console.log(`differing pixels: ${percent.toFixed(2)}%`);
console.log("by area (rows top to bottom, columns left to right, % of each area that differs):");
for (const row of cells) console.log("  " + row.map((count) => `${((count / cellArea) * 100).toFixed(0)}%`.padStart(4)).join(" "));
console.log(`text on our screen (${texts.length} pieces): x,y w×h size weight colour "text"`);
for (const t of texts) console.log(`  ${t.x},${t.y} ${t.w}×${t.h} ${t.size} ${t.weight} ${t.color} "${t.text}"`);
console.log(`pictures: .compare/${name}-pair.png (reference left, ours right), .compare/${name}-diff.png`);
