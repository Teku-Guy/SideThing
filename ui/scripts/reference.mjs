// Usage: node scripts/reference.mjs <look>
// Cuts one look out of the prototype into small files a model can read whole:
//   reference/<look>/<screen>-<mode>.png   what the screen must look like
//   reference/<look>/<screen>.html         the prototype's markup for that screen
//   reference/<look>/<screen>-<mode>.texts.json   where each piece of text sits in it
//   reference/<look>/look.css              every CSS rule the prototype applies to those screens
// The prototype loads its fonts from Google Fonts, so this needs the network.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { evaluate, openPage, shoot } from "./browser.mjs";
import { MODES, MOMENT_SCREEN, PROTO_LOOK, PROTO_SCREEN } from "./looks.mjs";
import { cssOf, textsOf } from "./page-probes.mjs";

const look = process.argv[2];
const letter = Object.hasOwn(PROTO_LOOK, look ?? "") ? PROTO_LOOK[look] : undefined;
if (!letter) {
  console.error(`usage: node scripts/reference.mjs <${Object.keys(PROTO_LOOK).join("|")}>`);
  process.exit(2);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "reference");
const proto = pathToFileURL(join(root, "prototype.html")).href;
const out = join(root, look);
mkdirSync(out, { recursive: true });

// The prototype's track position and timer tick every second. Stop them and put them back to
// their starting values, so a picture never depends on how long the page took to load.
// Aurora, Liquid and Car Mode have parts that drift, pulse or shift colour all the time, so a picture of them would catch a
// different moment on every run. For those looks the prototype's motion is switched off, which
// leaves every part in its resting place.
const STILL = "BLE".includes(letter)
  ? `document.head.insertAdjacentHTML("beforeend", "<style>*,*::before,*::after{animation:none!important;transition:none!important}</style>");`
  : "";
const FREEZE = `${STILL} for (let id = 1; id < 1000; id++) clearInterval(id); pos = 108; left = 37 * 60 + 42; paint();`;
// The prototype's name for each moment. Their overlays loop an animation (the arc sweeping, the
// ring filling), so motion is switched off for these pictures in every look.
const MOMENTS = Object.keys(MOMENT_SCREEN);
const MOMENT_STILL = `document.head.insertAdjacentHTML("beforeend", "<style>.ov *,.ov *::before,.ov *::after{animation:none!important;transition:none!important}</style>");`;
const page = await openPage();
const css = new Set();
try {
  for (const [screen, protoScreen] of Object.entries(PROTO_SCREEN)) {
    for (const mode of MODES) {
      const url = `${proto}?v=${letter}&s=${protoScreen}${mode === "light" ? "&mode=light" : ""}`;
      writeFileSync(join(out, `${screen}-${mode}.png`), await shoot(page, url, { before: FREEZE }));
      // Where every piece of text sits in the prototype, for compare.mjs to measure against.
      const texts = await evaluate(page, textsOf(".st"));
      writeFileSync(join(out, `${screen}-${mode}.texts.json`), JSON.stringify(texts, null, 1) + "\n");
      if (mode === "dark") {
        const html = await evaluate(page, `document.querySelector(".st").outerHTML`);
        writeFileSync(join(out, `${screen}.html`), html.replace(/></g, ">\n<") + "\n");
        for (const rule of await evaluate(page, cssOf(".st"))) css.add(rule);
      }
    }
  }
  // The Settings page in this look: the prototype's list-and-dial version, as a picture and its
  // markup. The app's page has fewer rows and no mascot yet, so this is a guide to sizes and
  // style, not something compare.mjs scores.
  // The moments between the screens (the volume overlay, hold to confirm, block done and the
  // rest): each as a picture in dark and light, and the markup of its overlay.
  for (const moment of MOMENTS) {
    for (const mode of MODES) {
      const url = `${proto}?v=${letter}&m=${moment}${mode === "light" ? "&mode=light" : ""}`;
      writeFileSync(join(out, `moment-${moment}-${mode}.png`), await shoot(page, url, { before: FREEZE + MOMENT_STILL }));
      const texts = await evaluate(page, textsOf(".st"));
      writeFileSync(join(out, `moment-${moment}-${mode}.texts.json`), JSON.stringify(texts, null, 1) + "\n");
      if (mode === "dark") {
        // The PC-off screen is a screen of its own, not an overlay.
        const piece = moment === "off" ? ".st .main" : ".st .ov";
        const html = await evaluate(page, `document.querySelector(${JSON.stringify(piece)}).outerHTML`);
        writeFileSync(join(out, `moment-${moment}.html`), html.replace(/></g, ">\n<") + "\n");
        for (const rule of await evaluate(page, cssOf(piece))) css.add(rule);
      }
    }
  }
  for (const mode of MODES) {
    const url = `${proto}?v=${letter}&m=seta${mode === "light" ? "&mode=light" : ""}`;
    writeFileSync(join(out, `settings-${mode}.png`), await shoot(page, url, { before: FREEZE }));
    if (mode === "dark") {
      const html = await evaluate(page, `document.querySelector(".st .ov").outerHTML`);
      writeFileSync(join(out, "settings.html"), html.replace(/></g, ">\n<") + "\n");
      for (const rule of await evaluate(page, cssOf(".st .ov"))) css.add(rule);
    }
  }
} finally {
  await page.close();
}
writeFileSync(join(out, "look.css"), [...css].join("\n") + "\n");
console.log(`wrote ${out}`);
