// Keeps a picture of every screen as it should look, and says which screens no longer look that way.
//   node scripts/baseline.mjs record                      write a picture of every screen and moment
//   node scripts/baseline.mjs check                       compare the build with those pictures, PASS or FAIL for each
//   node scripts/baseline.mjs --update <look> <screen>    write one screen again, after a change you meant to make
// <screen> is now, pomodoro, stats, deck, or moment-<vol|hold|done|peek|frame|glance|off|pair>.
// Options: --only <look>   --threshold <percent of pixels, 0.10>   --dir <folder, ui/baseline>   --url <address>
// A failing check exits 1 and leaves <name>-{now,diff}.png in .compare/baseline/.
// Pictures are ui/baseline/<look>/<screen>-<mode>.png, moments in dark only. Needs the UI running: npm run dev
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { openPage } from "./browser.mjs";
import { MODES, MOMENT_SCREEN, PROTO_LOOK, PROTO_SCREEN } from "./looks.mjs";
import { openStill, steadyPicture } from "./still.mjs";

const LOOKS = Object.keys(PROTO_LOOK);
const MOMENTS = ["vol", "hold", "done", "peek", "frame", "glance", "off", "pair"];
// States of a screen that the frozen sample does not show, each with the address that draws it.
// The timer's setup screen, with the presets, is one: the sample is a running work phase.
const STATES = { "pomodoro-setup": "screen=pomodoro&pomo=setup&work=50&break=10" };
const NAMES = [...Object.keys(PROTO_SCREEN), ...Object.keys(STATES), ...MOMENTS.map((moment) => `moment-${moment}`)];
const ui = join(dirname(fileURLToPath(import.meta.url)), "..");

function stop(problem) {
  console.error(`${problem}
usage: node scripts/baseline.mjs <record|check> [--only <look>]
       node scripts/baseline.mjs --update <look> <screen>
options: --threshold <percent> --dir <folder> --url <address>
looks: ${LOOKS.join(" ")}
screens: ${NAMES.join(" ")}`);
  process.exit(2);
}

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  if (at < 0) return fallback;
  const [, value] = args.splice(at, 2);
  if (!value) stop(`--${name} needs a value`);
  return value;
};
const base = option("url", "http://localhost:5199");
const dir = resolve(option("dir", join(ui, "baseline")));
const only = option("only");
const threshold = Number(option("threshold", "0.10"));
if (only && !LOOKS.includes(only)) stop(`no look called ${only}`);
if (!Number.isFinite(threshold) || threshold < 0) stop("--threshold must be a number, 0 or more");
let mode, one;
const updateAt = args.indexOf("--update");
if (updateAt >= 0) {
  const [, look, screen] = args.splice(updateAt, 3);
  if (!LOOKS.includes(look) || !NAMES.includes(screen)) stop("--update needs a look and a screen");
  one = { look, screen };
  mode = "record";
  if (args[0] === "record" || args[0] === "check") args.shift();
} else mode = args.shift();
if (!["record", "check"].includes(mode) || args.length) stop(args.length ? `not understood: ${args.join(" ")}` : "say record or check");

const jobs = LOOKS.flatMap((look) =>
  NAMES.flatMap((screen) => (screen.startsWith("moment-") ? ["dark"] : MODES).map((colours) => ({ look, screen, colours }))),
).filter((job) => (one ? job.look === one.look && job.screen === one.screen : !only || job.look === only));

const fileOf = ({ look, screen, colours }) => join(dir, look, `${screen}-${colours}.png`);
const nameOf = ({ look, screen, colours }) => `${look}/${screen}-${colours}`;
if (mode === "check" && !jobs.some((job) => existsSync(fileOf(job)))) {
  console.error(`No pictures in ${dir}. Record them from a build that looks right: node scripts/baseline.mjs record`);
  process.exit(1);
}

const urlOf = ({ look, screen, colours }) => {
  const moment = screen.startsWith("moment-") ? screen.slice(7) : undefined;
  if (STATES[screen]) return `${base}/?look=${look}&${STATES[screen]}&mode=${colours}&fx=rich&buddyShows=off&freeze=1`;
  return `${base}/?look=${look}&screen=${moment ? MOMENT_SCREEN[moment] : screen}&mode=${colours}&fx=rich&buddyShows=off&freeze=1${moment ? `&moment=${moment}` : ""}`;
};

const failDir = join(ui, ".compare", "baseline");
/** One line for a picture: [passed, words]. */
function judge(job, now) {
  if (mode === "record") {
    mkdirSync(join(dir, job.look), { recursive: true });
    writeFileSync(fileOf(job), now.file);
    return [true, `saved ${nameOf(job)}`];
  }
  if (!existsSync(fileOf(job))) return [false, `FAIL ${nameOf(job)}: no recorded picture`];
  const want = PNG.sync.read(readFileSync(fileOf(job))), got = now;
  const { width, height } = want;
  if (got.width !== width || got.height !== height) return [false, `FAIL ${nameOf(job)}: is ${got.width}x${got.height}, was ${width}x${height}`];
  const diff = new PNG({ width, height });
  // Strict on purpose: both pictures come from the same drawing code, so there is no smoothing to forgive.
  const differing = pixelmatch(want.data, got.data, diff.data, width, height, { threshold: 0.05, includeAA: true });
  const share = (differing / (width * height)) * 100;
  const passed = share <= threshold;
  if (!passed) {
    mkdirSync(failDir, { recursive: true });
    const file = join(failDir, nameOf(job).replace("/", "-"));
    writeFileSync(`${file}-now.png`, now.file);
    writeFileSync(`${file}-diff.png`, PNG.sync.write(diff));
  }
  return [passed, `${passed ? "PASS" : "FAIL"} ${nameOf(job)} ${share.toFixed(2)}%`];
}

// Four browsers share the work. The lines still come out in order.
const lines = [];
let printed = 0, failed = 0, next = 0;
const report = (at, [passed, words]) => {
  if (!passed) failed++;
  lines[at] = words;
  while (lines[printed]) console.log(lines[printed++]);
};
await Promise.all(
  Array.from({ length: Math.min(4, jobs.length) }, async () => {
    const page = await openPage();
    try {
      for (let at; (at = next++) < jobs.length; ) {
        try {
          await openStill(page, urlOf(jobs[at]));
          report(at, judge(jobs[at], await steadyPicture(page)));
        } catch (error) {
          report(at, [false, `FAIL ${nameOf(jobs[at])}: ${error.message}`]);
        }
      }
    } finally {
      await page.close();
    }
  }),
);
if (mode === "check") {
  // A picture nobody checks any more, such as one of a screen that was removed.
  const known = new Set(LOOKS.flatMap((look) => NAMES.flatMap((screen) => MODES.map((colours) => `${look}/${screen}-${colours}.png`))));
  for (const look of LOOKS.filter((id) => existsSync(join(dir, id))))
    for (const file of readdirSync(join(dir, look))) if (file.endsWith(".png") && !known.has(`${look}/${file}`)) console.log(`note: ${look}/${file} belongs to no screen`);
  console.log(`BASELINE ${jobs.length - failed} of ${jobs.length} pass (threshold ${threshold.toFixed(2)}%)${failed ? ". Pictures of the failures: .compare/baseline/. If the change is meant: node scripts/baseline.mjs --update <look> <screen>" : ""}`);
} else console.log(`BASELINE recorded ${jobs.length - failed} of ${jobs.length} pictures in ${dir}`);
if (failed) process.exitCode = 1;
