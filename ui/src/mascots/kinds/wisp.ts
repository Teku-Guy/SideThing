import type { MascotSpec } from "../engine";
import { sparks, glass } from "../engine";

/** A wisp of aurora caught in glass. Drawn as in the approved prototype. */
export const wisp: MascotSpec = { name: "Glow", vname: "Wisp", hp: [42, 178, 134, 38, 0], what: "A wisp of aurora caught in glass", sx: 56, arms: false, fp: [120, 128, 1.15], own: "B",
    body: f => `<path d="M120 52C164 52 186 90 186 134C186 162 180 186 188 210C170 216 160 198 150 205C140 212 132 196 120 205C108 214 100 198 90 205C80 212 70 216 52 210C60 186 54 162 54 134C54 90 76 52 120 52Z" ${f}/>`,
    more: id => glass(id, "M120 52C164 52 186 90 186 134C186 162 180 186 188 210C170 216 160 198 150 205C140 212 132 196 120 205C108 214 100 198 90 205C80 212 70 216 52 210C60 186 54 162 54 134C54 90 76 52 120 52Z", [[92, 170, 40, "#12b3a6"], [156, 150, 38, "#ff3d8a"], [118, 92, 36, "#6a3cff"]]) + `<path d="M70 132C70 100 86 76 106 68" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".75"/><circle cx="74" cy="152" r="4" class="hl2" opacity=".7"/><path d="M176 150q2 28-4 44" fill="none" stroke="#9fe8ff" stroke-width="4" stroke-linecap="round" opacity=".8"/>` + sparks([[40, 60, 9], [202, 84, 7], [196, 30, 5], [30, 150, 5]]), acc: "" };
