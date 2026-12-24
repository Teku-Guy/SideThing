import type { MascotSpec } from "../engine";

/** A seed with a sprout. Drawn as in the approved prototype. */
export const pipB: MascotSpec = { name: "Pip", hp: [38, 182, 152, 78, 0], base: "pip", vname: "Seed", what: "A seed with a sprout", sx: 56, eyes: "big",
    body: f => `<ellipse cx="94" cy="210" rx="19" ry="8" ${f}/><ellipse cx="146" cy="210" rx="19" ry="8" ${f}/><path d="M120 88C162 88 188 118 188 156C188 194 158 210 120 210C82 210 52 194 52 156C52 118 78 88 120 88Z" ${f}/>`,
    more: `<ellipse cx="90" cy="118" rx="22" ry="10" class="hl" transform="rotate(-24 90 118)"/>`,
    acc: `<path d="M120 88V64" class="accs"/><path class="acc leaf" d="M120 66C120 46 138 38 154 42C152 60 138 68 120 66Z"/><path class="acc" d="M120 72C120 58 108 52 96 54C97 68 108 74 120 72Z"/>`,
    cheerAcc: `<g class="bloom">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="120" cy="40" rx="8" ry="13" class="acc" transform="rotate(${a} 120 54)"/>`).join("")}<circle cx="120" cy="54" r="7" fill="#ffd27a"/></g>` };
