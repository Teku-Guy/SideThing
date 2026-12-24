#!/usr/bin/env node
// Scores the UI's drawing of a mascot against the prototype's, state by state, on a plain grey.
//   node scripts/mascot-compare.mjs <mascot|all> [look] [dark|light] [--url http://localhost:5199]
// Prints the share of differing pixels inside the 400x400 square around the mascot, and writes
// a side-by-side picture (prototype left, ours right) to .compare/mascot-<id>-<state>-<look>.png
// for every state over 0.5%.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { evaluate, openPage, shoot } from "./browser.mjs";
import { PROTO_LOOK } from "./looks.mjs";

const args = process.argv.slice(2);
const urlAt = args.indexOf("--url");
const base = urlAt >= 0 ? args.splice(urlAt, 2)[1] : "http://localhost:5199";
const [which = "all", look = "green-room", mode = "dark"] = args;
const ui = join(dirname(fileURLToPath(import.meta.url)), "..");
const all = readdirSync(join(ui, "src/mascots/kinds")).map((file) => file.replace(/\.ts$/, "")).sort();
const kinds = which === "all" ? all : [which];
if (!Object.hasOwn(PROTO_LOOK, look) || kinds.some((kind) => !all.includes(kind))) {
  console.error(`usage: mascot-compare.mjs <${all.slice(0, 3).join("|")}|...|all> [${Object.keys(PROTO_LOOK).join("|")}] [dark|light]`);
  process.exit(2);
}
const STATES = ["idle", "typing", "hot", "cheer", "music", "nap"];
const BOX = { x: 200, y: 40, size: 400 };
const proto = pathToFileURL(join(ui, "reference/prototype.html")).href;
const out = join(ui, ".compare");
mkdirSync(out, { recursive: true });

// The prototype's own drawing, alone on the same grey at the same place, with nothing moving.
const alone = (kind, state) => `(() => {
  document.documentElement.classList.toggle("light", ${mode === "light"});
  document.body.className = ${JSON.stringify(mode === "light" ? "light" : "")};
  document.body.innerHTML = '<style>*,*::before,*::after{animation:none!important;transition:none!important}.st::before,.st::after{display:none!important}</style>'
    + '<div class="st ${PROTO_LOOK[look]}" style="position:fixed;left:0;top:0;width:800px;height:480px;margin:0;border-radius:0;background:#808080">'
    + '<div style="position:absolute;left:250px;top:90px;width:300px;height:300px">' + buddy(${JSON.stringify(kind)}, ${JSON.stringify(state)}, 300) + '</div></div>';
  return true;
})()`;

const crop = (png) => {
  const part = new PNG({ width: BOX.size, height: BOX.size });
  PNG.bitblt(png, part, BOX.x, BOX.y, BOX.size, BOX.size, 0, 0);
  return part;
};

/** The share of the square that is not the plain grey, in percent. */
const drawnShare = (png) => {
  let drawn = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    if (Math.abs(png.data[i] - 128) > 3 || Math.abs(png.data[i + 1] - 128) > 3 || Math.abs(png.data[i + 2] - 128) > 3) drawn += 1;
  }
  return (drawn / (png.width * png.height)) * 100;
};

const page = await openPage();
let worst = 0;
try {
  for (const kind of kinds) {
    const line = [];
    for (const state of STATES) {
      const theirs = crop(PNG.sync.read(await shoot(page, `${proto}?v=${PROTO_LOOK[look]}`, { before: alone(kind, state), settleMs: 250 })));
      const ours = crop(PNG.sync.read(await shoot(page, `${base}/?look=${look}&mode=${mode}&gallery=mascots&mascot=${kind}&state=${state}&still=1&plain=1&freeze=1`, { settleMs: 350 })));
      // A blank picture on either side would match a blank on the other: that is an error, not a pass.
      for (const [name, png] of [["the prototype's", theirs], ["our", ours]]) {
        if (drawnShare(png) < 0.5) throw new Error(`${name} picture of ${kind} ${state} is blank`);
      }
      const differing = pixelmatch(theirs.data, ours.data, null, BOX.size, BOX.size, { threshold: 0.1 });
      const share = (differing / (BOX.size * BOX.size)) * 100;
      worst = Math.max(worst, share);
      line.push(`${state} ${share.toFixed(2)}%`);
      if (share > 0.5) {
        const pair = new PNG({ width: BOX.size * 2 + 8, height: BOX.size });
        pair.data.fill(255);
        PNG.bitblt(theirs, pair, 0, 0, BOX.size, BOX.size, 0, 0);
        PNG.bitblt(ours, pair, 0, 0, BOX.size, BOX.size, BOX.size + 8, 0);
        writeFileSync(join(out, `mascot-${kind}-${state}-${look}.png`), PNG.sync.write(pair));
      }
    }
    console.log(`${kind.padEnd(8)} ${look} ${mode}: ${line.join("  ")}`);
  }
} finally {
  await page.close();
}
console.log(`worst: ${worst.toFixed(2)}%`);
