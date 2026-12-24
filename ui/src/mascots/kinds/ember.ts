import type { MascotSpec } from "../engine";

/** A little campfire. Drawn as in the approved prototype. */
export const ember: MascotSpec = { name: "Ember", vname: "Campfire", hp: [46, 174, 142, 60, 1], what: "A little campfire", sx: 62, arms: false, eyes: "big", mouth: "open", fp: [120, 132, 1],
    body: f => `<g class="flick" transform="translate(0 -12)"><path d="M120 30C126 66 152 82 162 104C168 96 170 86 167 76C188 98 186 132 182 156C182 192 154 212 120 212C86 212 58 192 58 156C54 130 62 112 71 98C76 110 84 112 88 104C92 82 112 68 120 30Z" ${f}/></g>`,
    more: `<g transform="translate(0 -12)"><ellipse cx="88" cy="132" rx="9" ry="22" class="hl" transform="rotate(14 88 132)"/><path class="acc flick" opacity=".92" d="M120 158C132 174 148 180 148 193C148 204 136 211 120 211C104 211 92 204 92 193C92 180 108 174 120 158Z"/><path class="flick" fill="#fff6dc" opacity=".9" d="M120 182C126 190 133 193 133 200C133 206 127 210 120 210C113 210 107 206 107 200C107 193 114 190 120 182Z"/></g>
      <g class="fix log"><rect x="56" y="196" width="128" height="19" rx="9.5" transform="rotate(-7 120 205)"/><rect x="56" y="196" width="128" height="19" rx="9.5" transform="rotate(7 120 205)"/></g><g fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5"><ellipse cx="62" cy="212" rx="4" ry="6" transform="rotate(7 62 212)"/><ellipse cx="178" cy="212" rx="4" ry="6" transform="rotate(-7 178 212)"/></g>
      ${[[70, 70], [176, 58], [150, 26]].map(([x = 0, y = 0], i) => `<path class="ember-s" style="animation-delay:${i * .7}s" fill="#ffd27a" d="M${x} ${y - 6}l4 6-4 6-4-6z"/>`).join("")}`,
    acc: "" };
