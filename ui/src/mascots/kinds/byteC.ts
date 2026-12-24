import type { MascotSpec } from "../engine";

/** A microchip on little legs. Drawn as in the approved prototype. */
export const byteC: MascotSpec = { name: "Byte", hp: [36, 184, 136, 56, 0], base: "byte", vname: "Chip", what: "A microchip on little legs", sx: 66, arms: false, screen: true, eyes: "sq", fp: [120, 136, .95],
    body: f => `<rect x="64" y="84" width="112" height="100" rx="13" ${f}/>`,
    back: `<path class="arm" d="M64 104H46M64 126H46M64 148H46M64 170H46M176 104h18M176 126h18M176 148h18M176 170h18M98 84V66M120 84V66M142 84V66" style="stroke-width:6"/><path class="arm legL" d="M96 184v22h-12" style="stroke-width:7"/><path class="arm legR" d="M144 184v22h12" style="stroke-width:7"/>`,
    more: `<rect x="78" y="98" width="84" height="72" rx="9" class="scr"/><circle cx="76" cy="96" r="4" class="shd"/>`, acc: `<circle cx="164" cy="96" r="4.5" class="acc bulb"/>` };
