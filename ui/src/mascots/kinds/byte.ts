import type { MascotSpec } from "../engine";

/** A very small computer. Drawn as in the approved prototype. */
export const byte: MascotSpec = { name: "Byte", vname: "Monitor", hp: [44, 176, 136, 70, 0], what: "A very small computer", sx: 58, eyes: "sq", screen: true,
    body: f => `<rect x="104" y="186" width="32" height="16" ${f}/><rect x="78" y="198" width="84" height="14" rx="7" ${f}/><rect x="56" y="80" width="128" height="112" rx="30" ${f}/>`,
    more: `<rect x="70" y="96" width="100" height="80" rx="18" class="scr"/><rect x="78" y="102" width="34" height="7" rx="3.5" class="hl"/>`,
    acc: `<path d="M120 80V60" class="accs"/><circle cx="120" cy="54" r="9" class="acc bulb"/>` };
