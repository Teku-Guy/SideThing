// Usage: node scripts/compare.mjs <look> <screen> [dark|light] [--url http://localhost:5199]
// Screenshots the UI's screen and scores it against the prototype's picture of the same screen.
// Writes .compare/<look>-<screen>-<mode>-{ours,diff,pair}.png and prints a report a model can
// read without seeing the pictures: the share of pixels that differ, where on the screen they
// are, and for every piece of text how its place, size, weight and colour differ from the prototype's.
// Start the UI first: npm run dev   (or: npm run build && npm run preview -- --port 5199)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { evaluate, openPage, shoot } from "./browser.mjs";
import { MODES, MOMENT_SCREEN, PROTO_LOOK, PROTO_SCREEN } from "./looks.mjs";
import { textsOf } from "./page-probes.mjs";

const args = process.argv.slice(2);
const urlAt = args.indexOf("--url");
const base = urlAt >= 0 ? args.splice(urlAt, 2)[1] : "http://localhost:5199";
const [look, screen, mode = "dark"] = args;
// A moment is compared as "moment-<name>": it is shown over the screen the prototype shows it over.
const moment = screen?.startsWith("moment-") ? screen.slice(7) : undefined;
const under = moment ? MOMENT_SCREEN[moment] : screen;
if (!base || !Object.hasOwn(PROTO_LOOK, look ?? "") || !Object.hasOwn(PROTO_SCREEN, under ?? "") || !MODES.includes(mode)) {
  console.error("usage: node scripts/compare.mjs <look> <screen> [dark|light] [--url <address>]");
  process.exit(2);
}
const ui = join(dirname(fileURLToPath(import.meta.url)), "..");
const want = PNG.sync.read(readFileSync(join(ui, "reference", look, `${screen}-${mode}.png`)));
const outDir = join(ui, ".compare");
mkdirSync(outDir, { recursive: true });
const name = `${look}-${screen}-${mode}`;

const wantTexts = JSON.parse(readFileSync(join(ui, "reference", look, `${screen}-${mode}.texts.json`), "utf8"));

const page = await openPage();
let got, texts;
try {
  const png = await shoot(page, `${base}/?look=${look}&screen=${under}&mode=${mode}&freeze=1${moment ? `&moment=${moment}` : ""}`);
  texts = await evaluate(page, textsOf("[data-stage]"));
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
// Text, piece by piece: the prototype's place and size against ours. Pieces pair up by their
// words, in order, so the second "Night Drive" on the screen pairs with our second one.
const ours = texts.map((t) => ({ ...t, used: false }));
// Close enough to be the same colour: painting a see-through colour rounds its numbers a little.
const sameColour = (a, b) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 8) && Math.abs(a[3] - b[3]) <= 0.04;
console.log("text (prototype -> ours). OK means within 4 px and the same size and weight:");
let off = 0;
for (const w of wantTexts) {
  const g = ours.find((t) => !t.used && t.text === w.text);
  if (!g) { off++; console.log(`  MISSING "${w.text}" should be at ${w.x},${w.y} ${w.size} weight ${w.weight} rgba(${w.color})`); continue; }
  g.used = true;
  const dx = g.x - w.x, dy = g.y - w.y, problems = [];
  if (Math.abs(dx) > 4 || Math.abs(dy) > 4) problems.push(`moved ${dx >= 0 ? "+" : ""}${dx},${dy >= 0 ? "+" : ""}${dy} px (should be at ${w.x},${w.y}, is at ${g.x},${g.y})`);
  if (g.size !== w.size) problems.push(`size ${g.size}, should be ${w.size}`);
  if (g.cut && !w.cut) problems.push("cut short: the words do not fit their box, the reader sees \"…\"");
  if (g.weight !== w.weight) problems.push(`weight ${g.weight}, should be ${w.weight}`);
  if (!sameColour(g.color, w.color)) problems.push(`colour rgba(${g.color}), should be rgba(${w.color})`);
  if (problems.length) off++;
  console.log(`  ${problems.length ? "FIX" : "OK "} "${w.text}"${problems.length ? ": " + problems.join("; ") : ""}`);
}
for (const g of ours.filter((t) => !t.used)) { off++; console.log(`  EXTRA "${g.text}" at ${g.x},${g.y}: not in the prototype`); }
console.log(`text pieces to fix: ${off} of ${wantTexts.length}`);
console.log(`pictures: .compare/${name}-pair.png (reference left, ours right), .compare/${name}-diff.png`);
