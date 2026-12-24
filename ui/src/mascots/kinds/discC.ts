import type { MascotSpec } from "../engine";

/** A radio with a round grille. Drawn as in the approved prototype. */
export const discC: MascotSpec = { name: "Spin", hp: [26, 194, 144, 66, 0], base: "disc", vname: "Radio", what: "A radio with a round grille", sx: 38, arms: false, noCheek: true, fp: [94, 146, .82], cf: "#f5efe6", own: "F",
    body: f => `<rect x="38" y="84" width="164" height="118" rx="20" ${f}/>`,
    back: `<path class="arm" d="M168 86L204 34" style="stroke-width:5"/><circle cx="204" cy="34" r="6" class="acc"/><rect x="60" y="198" width="22" height="14" rx="5" style="fill:var(--carm)"/><rect x="158" y="198" width="22" height="14" rx="5" style="fill:var(--carm)"/>`,
    more: `<circle cx="94" cy="144" r="42" fill="#141110"/><circle cx="94" cy="144" r="33" fill="none" stroke="#3a332e" stroke-width="2"/><circle cx="162" cy="120" r="17" class="acc"/><path d="M162 108v9" stroke="#141110" stroke-width="4" stroke-linecap="round"/><rect x="142" y="154" width="42" height="11" rx="5.500" fill="#141110"/><rect x="164" y="154" width="5" height="11" class="acc"/>`, acc: "" };
