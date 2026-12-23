// Usage: node scripts/reference.mjs <look>
// Cuts one look out of the prototype into small files a model can read whole:
//   reference/<look>/<screen>-<mode>.png   what the screen must look like
//   reference/<look>/<screen>.html         the prototype's markup for that screen
//   reference/<look>/look.css              the prototype's CSS rules for that look
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { evaluate, openPage, shoot } from "./browser.mjs";
import { MODES, PROTO_LOOK, PROTO_SCREEN } from "./looks.mjs";

const look = process.argv[2];
const letter = PROTO_LOOK[look];
if (!letter) {
  console.error(`usage: node scripts/reference.mjs <${Object.keys(PROTO_LOOK).join("|")}>`);
  process.exit(2);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "reference");
const proto = pathToFileURL(join(root, "prototype.html")).href;
const out = join(root, look);
mkdirSync(out, { recursive: true });

// The prototype keeps one CSS rule per line, so a look's rules can be picked by their selector.
const mine = new RegExp(`(^|[\\s,])(\\.light )?\\.(st|${letter})([ .:{,>]|$)`);
const css = readFileSync(join(root, "prototype.html"), "utf8")
  .split("\n")
  .filter((line) => /^[.@:a-z*\[]/i.test(line) && line.includes("{") && mine.test(line.split("{")[0]))
  .join("\n");
writeFileSync(join(out, "look.css"), css + "\n");

const page = await openPage();
try {
  for (const [screen, protoScreen] of Object.entries(PROTO_SCREEN)) {
    for (const mode of MODES) {
      const url = `${proto}?v=${letter}&s=${protoScreen}${mode === "light" ? "&mode=light" : ""}`;
      writeFileSync(join(out, `${screen}-${mode}.png`), await shoot(page, url));
      if (mode === "dark") {
        const html = await evaluate(page, `document.querySelector(".st").outerHTML`);
        writeFileSync(join(out, `${screen}.html`), html.replace(/></g, ">\n<") + "\n");
      }
    }
  }
} finally {
  await page.close();
}
console.log(`wrote ${out}`);
