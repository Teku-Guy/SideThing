import type { MascotSpec } from "../engine";

/** An acorn with a cap. Drawn as in the approved prototype. */
export const pipC: MascotSpec = { name: "Pip", hp: [46, 174, 112, 60, 0], base: "pip", vname: "Acorn", what: "An acorn with a cap", sx: 62, arms: false, eyes: "big", fp: [120, 152, 1],
    body: f => `<path d="M68 122C68 172 96 206 120 215C144 206 172 172 172 122Z" ${f}/>`,
    more: `<path class="acc" d="M58 124C58 92 88 72 120 72C152 72 182 92 182 124Q120 140 58 124Z"/><path d="M74 104q46-18 92 0M66 116q54-16 108 0M92 86q28-10 56 0" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="3" stroke-linecap="round"/><ellipse cx="96" cy="150" rx="8" ry="18" class="hl" transform="rotate(14 96 150)"/>`,
    acc: `<path d="M120 72q-3-18 9-24" class="accs"/><path class="fix lf lfR" d="M129 48C140 32 160 32 168 44C160 58 142 60 129 48Z"/>` };
