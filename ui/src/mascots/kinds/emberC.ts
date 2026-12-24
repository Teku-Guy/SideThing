import type { MascotSpec } from "../engine";

/** A lantern with a flame inside. Drawn as in the approved prototype. */
export const emberC: MascotSpec = { name: "Ember", hp: [70, 150, 150, 88, 1], base: "ember", vname: "Lantern", what: "A lantern with a flame inside", sx: 80, arms: false, eyes: "big", mouth: "open", fp: [120, 150, .92],
    body: f => `<rect x="82" y="96" width="76" height="98" rx="16" ${f}/>`,
    back: `<path d="M98 84q22-40 44 0" class="accs" style="stroke-width:6"/>`,
    more: `<ellipse cx="120" cy="150" rx="30" ry="40" fill="#ffb347" class="lavaf" opacity=".55"/><path d="M104 96v98M136 96v98" stroke="#000" stroke-opacity=".16" stroke-width="3"/><path class="acc" d="M92 82h56l10 14H82Z"/><rect class="acc" x="78" y="192" width="84" height="18" rx="7"/><ellipse cx="98" cy="122" rx="6" ry="16" class="hl2" opacity=".4"/>`, acc: "" };
