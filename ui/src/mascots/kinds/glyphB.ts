import type { MascotSpec } from "../engine";

/** A face between two brackets. Drawn as in the approved prototype. */
export const glyphB: MascotSpec = { name: "Dot", hp: [36, 184, 134, 44, 0], base: "glyph", vname: "Brackets", what: "A face between two brackets", sx: 40, arms: false, noCheek: true, fp: [120, 134, 1.55], own: "M",
    body: () => "", more: `<path class="arm" d="M78 62H50V198H78M162 62H190V198H162" style="stroke-width:9;stroke-linejoin:round"/>`, acc: "" };
