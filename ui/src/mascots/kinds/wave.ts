import type { MascotSpec } from "../engine";
import { EYE } from "../engine";

/** A wav file that sings. Drawn as in the approved prototype. */
export const wave: MascotSpec = { name: "Wav", vname: "Wav file", hp: [48, 178, 112, 26, 0], what: "A wav file that sings", sx: 56, arms: false, noCheek: true, noPhones: false, own: "D",
    body: f => `<path d="M60 38H148L186 76V202Q186 214 174 214H72Q60 214 60 202Z" ${f}/>`,
    more: `<path d="M148 38V66Q148 76 158 76H186Z" class="shd" style="fill:rgba(255,255,255,.14)"/><path d="M148 38V66Q148 76 158 76H186" fill="none" style="stroke:var(--cs, rgba(255,255,255,.3));stroke-width:var(--csw, 2px)"/>
      <g>${[10, 22, 36, 18, 44, 18, 36, 22, 10].map((h, i) => `<rect class="acc wv" x="${78 + i * 10.4}" y="${150 - h / 2}" width="6.4" height="${h}" rx="3.2" style="animation-delay:${-i * .17}s"/>`).join("")}</g>
      <text x="123" y="200" text-anchor="middle" font-family="inherit" font-weight="800" font-size="17" letter-spacing="2" class="acc">.WAV</text>`, acc: "",
    face: st => `<g class="eyes">${EYE(st, 100, 106)}${EYE(st, 146, 106)}</g>` };
