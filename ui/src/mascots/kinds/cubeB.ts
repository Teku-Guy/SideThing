import type { MascotSpec } from "../engine";
import { hotFill } from "../engine";

/** Three cards in a pile. Drawn as in the approved prototype. */
export const cubeB: MascotSpec = { name: "Tile", hp: [30, 190, 147, 62, 0], base: "cube", vname: "Stack", what: "Three cards in a pile", sx: 42, arms: false, fp: [120, 148, .92], own: "H",
    body: f => `<rect class="tl ${hotFill(f) ? "" : "skin"}" x="60" y="176" width="120" height="38" rx="16" ${f.replace('class="skin" ', "")}/><rect class="tl ${hotFill(f) ? "" : "skin"}" x="42" y="124" width="156" height="46" rx="19" ${f.replace('class="skin" ', "")} style="${hotFill(f) ? "" : (f.match(/style="([^"]*)"/) ?? ["", ""])[1] + ";"}animation-delay:.12s"/>`,
    more: `<rect class="tl acc" x="58" y="80" width="124" height="38" rx="16" style="animation-delay:.24s"/><path d="M120 88Q120 99 131 99Q120 99 120 110Q120 99 109 99Q120 99 120 88Z" style="fill:var(--ink)"/>`, acc: "" };
