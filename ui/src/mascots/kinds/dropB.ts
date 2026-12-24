import type { MascotSpec } from "../engine";

/** A soap bubble that never pops. Drawn as in the approved prototype. */
export const dropB: MascotSpec = { name: "Dew", hp: [26, 194, 130, 30, 0], base: "drop", vname: "Bubble", what: "A soap bubble that never pops", sx: 38, arms: false, fp: [120, 136, 1.15], own: "L",
    body: f => `<circle cx="120" cy="128" r="82" ${f}/>`,
    more: `<path d="M56 100A70 70 0 0 1 112 58" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".7"/><circle cx="62" cy="122" r="5" class="hl2" opacity=".6"/><path d="M186 150A70 70 0 0 1 136 196" fill="none" stroke="#9fe8ff" stroke-width="5" stroke-linecap="round" opacity=".85"/><path d="M196 110A80 80 0 0 0 170 66" fill="none" stroke="#ffb3e0" stroke-width="4" stroke-linecap="round" opacity=".75"/>`, acc: "" };
