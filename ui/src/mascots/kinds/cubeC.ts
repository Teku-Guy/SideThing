import type { MascotSpec } from "../engine";

/** A card that grew up. Drawn as in the approved prototype. */
export const cubeC: MascotSpec = { name: "Tile", hp: [44, 166, 156, 52, 0], base: "cube", vname: "Cube", what: "A card that grew up", sx: 54, arms: false, fp: [112, 158, 1], own: "H",
    body: f => `<polygon points="56,98 86,66 200,66 170,98" ${f}/><polygon points="170,98 200,66 200,180 170,212" ${f}/><rect x="56" y="98" width="114" height="114" rx="6" ${f}/>`,
    more: `<polygon points="170,98 200,66 200,180 170,212" class="acc" opacity=".9"/><polygon points="56,98 86,66 200,66 170,98" class="hl" style="fill:rgba(255,255,255,.28)"/>`, acc: "" };
