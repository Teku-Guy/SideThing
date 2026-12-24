import type { MascotSpec } from "../engine";
import { hotFill } from "../engine";

/** A record that DJs itself. Drawn as in the approved prototype. */
export const disc: MascotSpec = { name: "Spin", vname: "Record", what: "A record that DJs itself", sx: 34, arms: false, noPhones: true, fp: [120, 128, .66], cf: "#2a1f18", own: "F",
    xtra: st => { const glove = (x: number, y: number, c: string) => `<g class="${c}"><circle cx="${x}" cy="${y}" r="12" fill="#fdfdfd" stroke="#2a1f18" stroke-width="2.5"/><path d="M${x - 5} ${y - 4}v8M${x} ${y - 5}v10M${x + 5} ${y - 4}v8" stroke="#2a1f18" stroke-width="2" stroke-linecap="round"/></g>`;
      return st !== "music" ? "" : `<path d="M42 100Q42 26 112 26Q150 26 166 44" fill="none" stroke="#2b2a30" stroke-width="8" stroke-linecap="round"/><rect x="30" y="92" width="20" height="38" rx="9" class="acc"/><rect x="158" y="30" width="20" height="38" rx="9" class="acc" transform="rotate(48 168 49)"/>` + glove(40, 164, "djL") + glove(170, 98, "djR") + `
        <rect x="80" y="226" width="80" height="7" rx="3.5" fill="#3a332e"/><rect class="fader acc" x="112" y="221" width="16" height="17" rx="4"/>`; },
    body: f => `<circle cx="120" cy="128" r="88" ${hotFill(f) ? f : 'fill="#141110"'}/>`,
    more: `<g fill="none" stroke="#3a332e" stroke-width="1.6">${[78, 68, 58, 48].map(r => `<circle cx="120" cy="128" r="${r}"/>`).join("")}</g><g class="sheen" fill="none" stroke="#fff" stroke-linecap="round"><circle cx="120" cy="128" r="72" stroke-width="5" stroke-dasharray="46 500" opacity=".22"/><circle cx="120" cy="128" r="56" stroke-width="4" stroke-dasharray="30 400" stroke-dashoffset="-180" opacity=".16"/></g><circle cx="120" cy="128" r="38" class="acc"/><g class="tone"><path class="arm" d="M214 40L170 96"/><rect x="158" y="90" width="18" height="12" rx="3" transform="rotate(-52 167 96)" style="fill:var(--carm)"/></g>`, acc: "" };
