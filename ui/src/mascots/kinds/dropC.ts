import type { MascotSpec } from "../engine";

/** A wobbly block of glass. Drawn as in the approved prototype. */
export const dropC: MascotSpec = { name: "Dew", hp: [38, 182, 138, 46, 0], base: "drop", vname: "Jelly", what: "A wobbly block of glass", sx: 50, arms: false, fp: [120, 140, 1.12], own: "L",
    body: f => `<rect x="50" y="62" width="140" height="146" rx="44" ${f}/>`,
    more: `<path d="M72 96q48-22 96 0" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".65"/><path d="M180 150q0 36-36 46" fill="none" stroke="#9fe8ff" stroke-width="5" stroke-linecap="round" opacity=".85"/><path d="M60 140q0-30 14-46" fill="none" stroke="#ffb3e0" stroke-width="4" stroke-linecap="round" opacity=".7"/><circle cx="76" cy="178" r="5" class="hl2" opacity=".5"/>`, acc: "" };
