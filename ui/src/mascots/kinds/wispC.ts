import type { MascotSpec } from "../engine";

/** A cloud lit from inside. Drawn as in the approved prototype. */
export const wispC: MascotSpec = { name: "Glow", hp: [20, 200, 152, 72, 0], base: "wisp", vname: "Cloud", what: "A cloud lit from inside", sx: 40, arms: false, fp: [120, 150, 1.05], own: "B",
    body: f => `<path d="M70 194C42 194 28 174 32 154C34 136 50 126 66 128C70 100 98 84 124 92C144 78 174 88 180 114C204 116 216 134 212 156C210 180 190 194 168 194Z" ${f}/>`,
    more: `<ellipse cx="96" cy="114" rx="24" ry="9" class="hl" transform="rotate(-18 96 114)"/>` + [[84, 214, 6], [120, 222, 7], [156, 214, 6]].map(([x = 0, y = 0, r = 0], i) => `<path class="acc spark" style="animation-delay:${i * .4}s" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z"/>`).join(""), acc: "" };
