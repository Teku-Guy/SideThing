import type { MascotSpec } from "../engine";

/** A very small volcano. Drawn as in the approved prototype. */
export const cairnC: MascotSpec = { name: "Cairn", hp: [48, 172, 166, 60, 1], base: "cairn", vname: "Volcano", what: "A very small volcano", sx: 72, lids: true, fp: [120, 164, 1],
    body: f => `<path d="M38 214L92 96Q98 84 110 84H130Q142 84 148 96L202 214Z" ${f}/>`,
    back: `<g fill="#b9b3c2">${[[112, 60, 11], [130, 44, 9], [118, 26, 7]].map(([x = 0, y = 0, r = 0], i) => `<circle class="puff" cx="${x}" cy="${y}" r="${r}" style="animation-delay:${i * .8}s"/>`).join("")}</g>`,
    more: `<path d="M38 214L92 96Q98 84 110 84H120V214Z" class="shd" style="fill:rgba(0,0,0,.12)"/><path d="M79 126h82M66 156h108M52 186h136" class="strata"/><path d="M73 141h94M59 171h122" class="strata s2"/>
      <g class="lavaf"><path d="M98 86v20a6 6 0 0 0 12 0V94h7v30a6 6 0 0 0 12 0V94h5v12a5 5 0 0 0 10 0V86Z"/><ellipse cx="120" cy="86" rx="24" ry="6"/></g><ellipse cx="114" cy="85" rx="10" ry="2.4" class="hl2" opacity=".5"/>
      ${[[96, 60], [146, 52], [124, 34]].map(([x = 0, y = 0], i) => `<path class="ember-s erupt" style="animation-delay:${i * .25}s" fill="#ffd27a" d="M${x} ${y - 6}l4 6-4 6-4-6z"/>`).join("")}`,
    acc: `<path d="M178 172v-34" class="accs" style="stroke-width:4"/><path class="acc flag" d="M178 138l22 8-22 8z"/>` };
