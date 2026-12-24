import type { MascotSpec } from "../engine";

/** A seedling in a pot. Drawn as in the approved prototype. */
export const pip: MascotSpec = { name: "Pip", vname: "Potted", hp: [54, 166, 122, 56, 0], what: "A seedling in a pot", sx: 60, arms: false, eyes: "big", fp: [120, 124, 1.06],
    body: f => `<circle cx="120" cy="120" r="54" ${f}/>`,
    more: `<ellipse cx="96" cy="88" rx="20" ry="9" class="hl" transform="rotate(-28 96 88)"/><g class="shd"><circle cx="86" cy="140" r="1.8"/><circle cx="92" cy="146" r="1.8"/><circle cx="148" cy="146" r="1.8"/><circle cx="154" cy="140" r="1.8"/></g>
      <path class="acc pot" d="M72 170L80 210Q81 216 88 216H152Q159 216 160 210L168 170Z"/><rect class="acc pot" x="62" y="156" width="116" height="20" rx="8"/><path d="M70 176h100" stroke="#000" stroke-opacity=".16" stroke-width="4"/><path d="M72 162h36" stroke="#fff" stroke-opacity=".35" stroke-width="4" stroke-linecap="round"/>`,
    acc: `<path d="M120 68V50" fill="none" stroke="#5fd08a" stroke-width="5" stroke-linecap="round" class="fixs"/><path class="fix lf lfL" d="M120 54C106 24 76 22 58 38C66 62 98 68 120 54Z"/><path class="fix lf lfR" d="M120 54C134 24 164 22 182 38C174 62 142 68 120 54Z"/>`,
    cheerAcc: `<g class="bloom">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="120" cy="22" rx="8" ry="13" class="acc" transform="rotate(${a} 120 36)"/>`).join("")}<circle cx="120" cy="36" r="7" fill="#ffd27a"/></g>` };
