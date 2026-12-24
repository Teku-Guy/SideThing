import type { MascotSpec } from "../engine";
import { accOr } from "../engine";

/** A note that hops along. Drawn as in the approved prototype. */
export const waveC: MascotSpec = { name: "Wav", hp: [38, 138, 172, 116, 1], base: "wave", vname: "Note", what: "A note that hops along", sx: 50, arms: false, fp: [98, 172, .92], cf: "#0c0c0c", own: "D",
    body: f => `<rect x="134" y="48" width="13" height="126" rx="6.5" ${accOr(f)}/><path d="M147 48C180 56 196 80 182 114C180 90 166 80 147 78Z" ${accOr(f)}/><ellipse cx="98" cy="170" rx="50" ry="40" transform="rotate(-14 98 170)" ${accOr(f)}/>`,
    more: `<ellipse cx="78" cy="148" rx="18" ry="8" class="hl2" opacity=".3" transform="rotate(-30 78 148)"/>`, acc: "" };
