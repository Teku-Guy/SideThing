import type { MascotSpec } from "../engine";

/** A comet passing through. Drawn as in the approved prototype. */
export const solC: MascotSpec = { name: "Sol", hp: [28, 140, 154, 84, 0], base: "sol", vname: "Comet", what: "A comet passing through", sx: 40, arms: false, fp: [94, 154, 1], own: "G",
    body: f => `<circle cx="94" cy="152" r="56" ${f}/>`,
    back: `<g class="tailc" style="fill:var(--c1)" opacity=".55"><path d="M118 100L220 28L146 124Z"/><path d="M140 124L226 76L150 150Z"/><path d="M96 96L176 22L122 104Z" opacity=".6"/></g>`,
    more: `<ellipse cx="74" cy="124" rx="18" ry="8" class="hl" transform="rotate(-30 74 124)"/><path class="acc spark" d="M200 120Q200 130 210 130Q200 130 200 140Q200 130 190 130Q200 130 200 120Z"/>`, acc: "" };
