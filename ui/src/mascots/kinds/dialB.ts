import type { MascotSpec } from "../engine";
import { FACE } from "../engine";

/** A gauge with a needle for a nose. Drawn as in the approved prototype. */
export const dialB: MascotSpec = { name: "Knobbi", hp: [18, 202, 160, 66, 0], base: "dial", vname: "Gauge", what: "A gauge with a needle for a nose", sx: 34, arms: false, noCheek: true, own: "E",
    body: f => `<path d="M30 172A90 90 0 0 1 210 172V190Q210 204 196 204H44Q30 204 30 190Z" ${f}/>`,
    more: `<path d="M50 168A70 70 0 0 1 190 168" fill="none" style="stroke:var(--cf)" stroke-width="8" stroke-dasharray="3 15.3" opacity=".5"/><g class="needle"><path d="M120 156L160 108" class="accs" style="stroke-width:7"/></g><circle cx="120" cy="156" r="10" class="acc"/>`, acc: "",
    face: st => FACE(st, [96, 132], [144, 132], [120, 184]) };
