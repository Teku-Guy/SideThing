import type { MascotSpec } from "../engine";

/** The Car Thing itself, in a few lines. Drawn as in the approved prototype. */
export const glyph: MascotSpec = { name: "Dot", vname: "Outline", hp: [18, 202, 130, 62, 0], what: "The Car Thing itself, in a few lines", sx: 30, arms: false, noCheek: true, fp: [100, 130, 1.15], own: "M",
    body: f => `<rect x="30" y="80" width="140" height="100" rx="20" ${f}/><g class="ring"><circle cx="180" cy="130" r="32" ${f}/><path class="arm" d="M180 104v12" style="stroke-width:5"/></g>`,
    more: `<path class="arm" d="M50 68h16M78 68h16M106 68h16M134 68h16" style="stroke-width:5"/>`, acc: "" };
