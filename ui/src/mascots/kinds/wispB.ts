import type { MascotSpec } from "../engine";
import { sparks, rnd } from "../engine";

/** A soft falling star. Drawn as in the approved prototype. */
export const wispB: MascotSpec = { name: "Glow", hp: [44, 176, 140, 34, 1], base: "wisp", vname: "Star", what: "A soft falling star", sx: 50, arms: false, fp: [120, 136, .95], own: "B",
    body: f => `<path d="M120 48L141 100L196 104L154 140L168 194L120 164L72 194L86 140L44 104L99 100Z" ${rnd(f, 20)}/>`,
    more: sparks([[40, 60, 9], [202, 84, 7], [196, 30, 5], [30, 150, 5]]), acc: "" };
