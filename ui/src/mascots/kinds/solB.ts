import type { MascotSpec } from "../engine";

/** A moon that keeps the night shift. Drawn as in the approved prototype. */
export const solB: MascotSpec = { name: "Sol", hp: [52, 132, 140, 48, 0], base: "sol", vname: "Moon", what: "A moon that keeps the night shift", sx: 44, arms: false, noCheek: true, fp: [94, 138, .9], own: "G",
    body: f => `<path d="M152 42A88 88 0 1 0 200 172A68 68 0 1 1 152 42Z" ${f}/>`,
    more: `<ellipse cx="72" cy="96" rx="16" ry="7" class="hl" transform="rotate(-40 72 96)"/>` + [[176, 96, 10], [204, 128, 6]].map(([x = 0, y = 0, r = 0], i) => `<path class="acc spark" style="animation-delay:${i * .8}s" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z"/>`).join(""), acc: "" };
