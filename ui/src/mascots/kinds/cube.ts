import type { MascotSpec } from "../engine";
import { EYE, sparks, hotFill } from "../engine";

/** Four cards that stick together. Drawn as in the approved prototype. */
export const cube: MascotSpec = { name: "Tile", vname: "Cards", what: "Four cards that stick together", sx: 52, arms: false, noCheek: true, noPhones: true, own: "H",
    body: f => [[54, 70], [124, 70], [54, 140]].map(([x = 0, y = 0], i) => `<rect class="tl t${i}${hotFill(f) ? "" : " skin"}" x="${x}" y="${y}" width="62" height="62" rx="17" ${f.replace('class="skin" ', "")}/>`).join(""),
    more: `<rect class="tl t3 acc" x="124" y="140" width="62" height="62" rx="17"/>`, acc: "",
    face: st => { const T = (i: number, inner: string) => `<g class="tl t${i}">${inner}</g>`;
      const deck = (x: number) => `<circle cx="${x}" cy="171" r="23" fill="#15151a"/><circle cx="${x}" cy="171" r="15" fill="none" stroke="#3a3a40" stroke-width="1.5"/><g class="reel"><path d="M${x - 18} 171a18 18 0 0 1 9-15.600" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"/><circle cx="${x}" cy="171" r="7" class="acc"/><circle cx="${x + 3}" cy="169" r="1.6" fill="#15151a"/></g>`;
      const spark4 = `<path d="M155 157Q155 171 169 171Q155 171 155 185Q155 171 141 171Q155 171 155 157Z" style="fill:var(--ink)"/>`;
      const mouth = st === "hot" ? `<ellipse class="fc" cx="85" cy="173" rx="5" ry="6"/>` : st === "cheer" ? `<path class="fc" d="M72 165q13 16 26 0z"/>` : st === "nap" ? `<circle class="fc" cx="85" cy="172" r="3"/>` : `<path class="fs" d="M76 168q9 8 18 0"/>`;
      if (st === "music") return T(0, `<g class="eyes">${EYE(st, 85, 96)}</g>`) + T(1, `<g class="eyes">${EYE(st, 155, 96)}</g>`) + `<path class="fs" d="M102 114q18 14 36 0" style="stroke-width:4"/>` + T(2, deck(85)) + T(3, `<rect x="124" y="140" width="62" height="62" rx="17" style="fill:var(--c2)"/>` + deck(155))
        + `<path d="M46 104Q46 48 120 48Q194 48 194 104" fill="none" stroke="#2b2a30" stroke-width="8" stroke-linecap="round"/><rect x="36" y="86" width="20" height="38" rx="9" class="acc"/><rect x="184" y="86" width="20" height="38" rx="9" class="acc"/>`;
      return T(0, `<g class="eyes">${EYE(st, 85, 100)}</g>`) + T(1, `<g class="eyes">${EYE(st, 155, 100)}</g>`) + T(2, mouth) + T(3, st === "hot" ? `<path d="M155 154v22" stroke="var(--ink)" style="stroke:var(--ink)" stroke-width="7" stroke-linecap="round"/><circle cx="155" cy="188" r="4.5" style="fill:var(--ink)"/>` : spark4)
        + (st === "nap" ? sparks([[204, 58, 9], [222, 96, 6], [186, 30, 5]]) : ""); } };
