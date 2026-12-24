import type { MascotSpec } from "../engine";

/** A candle that burns all night. Drawn as in the approved prototype. */
export const emberB: MascotSpec = { name: "Ember", hp: [74, 146, 170, 108, 1], base: "ember", vname: "Candle", what: "A candle that burns all night", sx: 86, arms: false, eyes: "big", mouth: "open", fp: [120, 172, .86],
    body: f => `<rect x="86" y="118" width="68" height="92" rx="11" ${f}/>`,
    back: `<path d="M120 118V104" stroke="#2b2622" stroke-width="4" stroke-linecap="round"/><g class="flick"><path fill="#ffb347" d="M120 44C134 66 144 78 144 94C144 108 134 116 120 116C106 116 96 108 96 94C96 78 106 66 120 44Z"/><path fill="#fff6dc" d="M120 78C127 88 132 93 132 100C132 108 127 113 120 113C113 113 108 108 108 100C108 93 113 88 120 78Z"/></g>`,
    more: `<path d="M86 132v-4q0-10 11-10h46q11 0 11 10v20q0 6-5 6t-5-6v-8h-7v16q0 6-5 6t-5-6v-14h-9v8q0 5-5 5t-5-5v-8h-6v14q0 5-4 5t-3-5z" class="hl2" opacity=".5"/><ellipse cx="120" cy="212" rx="58" ry="8" class="acc"/>${[[84, 76], [158, 64]].map(([x = 0, y = 0], i) => `<path class="ember-s" style="animation-delay:${i * .9}s" fill="#ffd27a" d="M${x} ${y - 6}l4 6-4 6-4-6z"/>`).join("")}`, acc: "" };
