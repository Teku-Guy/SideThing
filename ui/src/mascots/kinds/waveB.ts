import type { MascotSpec } from "../engine";

/** A speaker that thumps. Drawn as in the approved prototype. */
export const waveB: MascotSpec = { name: "Wav", hp: [22, 198, 128, 28, 0], base: "wave", vname: "Speaker", what: "A speaker that thumps", sx: 36, arms: false, noCheek: true, fp: [120, 128, .66], cf: "#0c0c0c", own: "D",
    body: f => `<circle cx="120" cy="128" r="86" ${f}/>`,
    more: `<circle class="pulse" cx="120" cy="128" r="66" fill="none" style="stroke:var(--cacc, var(--acc))" stroke-width="5"/><circle class="pulse p2" cx="120" cy="128" r="50" fill="none" style="stroke:var(--cacc, var(--acc))" stroke-width="4" opacity=".6"/><circle cx="120" cy="128" r="34" class="acc"/>`, acc: "" };
