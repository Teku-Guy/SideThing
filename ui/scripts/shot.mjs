// Usage: node scripts/shot.mjs <url> <out.png>
// Saves an 800x480 PNG of a page, the size of the Car Thing's screen.
import { writeFileSync } from "node:fs";
import { openPage, shoot } from "./browser.mjs";

const [url, out] = process.argv.slice(2);
if (!url || !out) {
  console.error("usage: node scripts/shot.mjs <url> <out.png>");
  process.exit(2);
}
const page = await openPage();
try {
  writeFileSync(out, await shoot(page, url));
  console.log(`saved ${out}`);
} finally {
  await page.close();
}
