/**
 * How a mascot is drawn. Each mascot is a `MascotSpec`: its own shapes as SVG text, plus a few
 * switches for the shared parts (eyes, mouth, arms, headphones). `drawMascot` puts one together
 * for a state. The drawing code is the approved prototype's, kept as it was drawn there so the
 * characters stay exactly as approved; that is why it builds SVG text and uses fixed colours.
 */
export const MASCOT_STATES = ["idle", "typing", "hot", "cheer", "music", "nap"] as const;
export type MascotState = (typeof MASCOT_STATES)[number];
type Pt = [number, number];

export interface MascotSpec {
  name: string;
  /** The name of this version of the character, such as "Columns". */
  vname: string;
  what: string;
  /** The character this is a version of, when it is not the first version. */
  base?: string;
  /** The look this character was designed for, by the prototype's letter. */
  own?: string;
  /** Where the arms leave the body, from the left edge. */
  sx: number;
  /** Where the headphones sit: left, right, ear height, band height, and 1 for a band behind the body. */
  hp?: [number, number, number, number, number];
  /** Where the shared face goes and how big: x, y, scale. */
  fp?: [number, number, number];
  eyes?: "cat" | "sq" | "big";
  mouth?: "cat" | "open";
  arms?: boolean;
  lids?: boolean;
  screen?: boolean;
  noCheek?: boolean;
  noPhones?: boolean;
  /** A face colour of its own. */
  cf?: string;
  /** The outline of a real lens behind the drawing (Dew). */
  lens?: string;
  body(fill: string): string;
  back?: string | ((fill: string) => string);
  more?: string | string[] | ((id: string) => string);
  over?(fill: string): string;
  acc?: string;
  cheerAcc?: string;
  /** A face of its own, in place of the shared one. */
  face?(state: MascotState): string;
  xtra?(state: MascotState): string;
}

// A squat six-sided basalt column, seen from the front: [outline, top face, left and right faces, layer lines]
export const prism = (cx: number, ty: number, w: number, h: number, d: number) => {
  const p = (a: number[][]) => a.map(([x, y]) => `${x},${y}`).join(" "), L = cx - w, R = cx + w, l = cx - w / 2, r = cx + w / 2;
  const band = (k: number) => `M${L} ${ty + k}L${l} ${ty + h + k}L${r} ${ty + h + k}L${R} ${ty + k}`;
  return { out: p([[L, ty], [l, ty - h], [r, ty - h], [R, ty], [R, ty + d], [r, ty + h + d], [l, ty + h + d], [L, ty + d]]),
    top: p([[L, ty], [l, ty - h], [r, ty - h], [R, ty], [r, ty + h], [l, ty + h]]), left: p([[L, ty], [l, ty + h], [l, ty + h + d], [L, ty + d]]), right: p([[R, ty], [r, ty + h], [r, ty + h + d], [R, ty + d]]), band };
};
export const CS = [prism(120, 176, 70, 13, 30), prism(118, 120, 55, 11, 42), prism(124, 86, 36, 8, 24), prism(126, 68, 15, 4, 9)] as const;
export const FACE = (st: MascotState, [ax, ay]: Pt, [bx, by]: Pt, [mx, my]: Pt) => {
  const e = (x: number, y: number) => st === "nap" ? `<path class="fs" d="M${x - 6} ${y}q6 5 12 0"/>` : st === "cheer" ? `<path class="fs" d="M${x - 6} ${y + 3}l6-7 6 7"/>` : st === "hot" ? `<circle class="fc" cx="${x}" cy="${y + 3}" r="4.5"/>` : `<circle class="fc" cx="${x}" cy="${y + (st === "typing" ? 3 : 0)}" r="5.6"/>`;
  const brows = st === "hot" ? `<path class="fs" d="M${ax - 7} ${ay - 8}l12 5M${bx + 7} ${by - 8}l-12 5"/>` : "";
  const m = st === "hot" ? `<ellipse class="fc" cx="${mx}" cy="${my + 3}" rx="4" ry="5"/>` : st === "cheer" ? `<path class="fc" d="M${mx - 9} ${my - 2}q9 12 18 0z"/>` : st === "nap" ? `<circle class="fc" cx="${mx}" cy="${my + 2}" r="2.6"/>` : `<path class="fs" d="M${mx - 7} ${my}q7 6 14 0"/>`;
  return `<g class="eyes">${e(ax, ay)}${e(bx, by)}</g>${brows}${m}`;
};
export const hotFill = (f: string) => f.includes("e8312f");
export const EYE = (st: MascotState, x: number, y: number) => st === "nap" ? `<path class="fs" d="M${x - 6} ${y}q6 5 12 0"/>` : st === "cheer" ? `<path class="fs" d="M${x - 6} ${y + 3}l6-7 6 7"/>` : st === "hot" ? `<path class="fs" d="M${x - 7} ${y - 8}l14 4" transform="rotate(${x < 120 ? 12 : -28} ${x} ${y - 6})"/><circle class="fc" cx="${x}" cy="${y + 3}" r="4.5"/>` : `<circle class="fc" cx="${x}" cy="${y + (st === "typing" ? 3 : 0)}" r="5.6"/>`;
export const sparks = (a: [number, number, number][]) => a.map(([x, y, r], i) => `<path class="acc spark" style="animation-delay:${i * .5}s" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z"/>`).join("");
// liquid glass for a drawn shape: colour that swirls inside it, a lit inner edge, and a rim
export const glass = (id: string, d: string, cols: [number, number, number, string][]) => `<defs><clipPath id="${id}c"><path d="${d}"/></clipPath><filter id="${id}f" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="10"/></filter><filter id="${id}e"><feGaussianBlur stdDeviation="3"/></filter></defs><g clip-path="url(#${id}c)"><g filter="url(#${id}f)"><g class="inner">${cols.map(([x, y, r, c]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join("")}</g></g><path d="${d}" fill="none" stroke="#fff" stroke-width="14" opacity=".42" filter="url(#${id}e)"/></g>`;
export const KNOB = (() => { const N = 14, p = (a: number, r: number) => `${(120 + r * Math.cos(a)).toFixed(1)} ${(128 + r * Math.sin(a)).toFixed(1)}`; let d = `M${p(0, 88)}`; for (let i = 0; i < N; i++) { const a = i * 2 * Math.PI / N, b = (i + 1) * 2 * Math.PI / N; d += `Q${p((a + b) / 2, 71)} ${p(b, 88)}`; } return d + "Z"; })();
export const rnd = (f: string, w: number) => hotFill(f) ? `${f} stroke="#e8312f" stroke-width="${w}" stroke-linejoin="round"` : f.replace('style="', `style="stroke-linejoin:round;stroke-width:${w}px;stroke:${(f.match(/url\([^)]*\)/) ?? [""])[0]};`);
export const accOr = (f: string) => hotFill(f) ? f : 'class="acc"';
export const fixOr = (f: string, c: string) => hotFill(f) ? f : `fill="${c}"`;

export function drawMascot(k: MascotSpec, kind: string, st: MascotState, size: number, id: string): string {
  const x = k.sx, X = 240 - x;
  const fill = `class="skin" style="fill:url(#${id})"`;
  const happyHot = (k.base || kind) === "ember" && st === "hot", dy = st === "typing" ? 4 : 0;
  const cat = (x: number) => `<ellipse cx="${x}" cy="${132 + dy}" rx="8.5" ry="9.5" fill="#f5c542" class="iris"/><ellipse class="fc pupil" cx="${x}" cy="${132 + dy}" rx="${st === "hot" ? 5.5 : 3}" ry="7.6"/><circle class="hl2" cx="${x + 2.6}" cy="${128 + dy}" r="2.1"/>`;
  const open = k.eyes === "cat" ? cat(101) + cat(137) : k.eyes === "sq" ? `<rect class="fc" x="98" y="${126 + dy}" width="11" height="11" rx="2.5"/><rect class="fc" x="127" y="${126 + dy}" width="11" height="11" rx="2.5"/>`
    : k.eyes === "big" ? `<circle class="fc" cx="102" cy="${132 + dy}" r="7"/><circle class="fc" cx="134" cy="${132 + dy}" r="7"/><circle class="hl2" cx="104.5" cy="${129.5 + dy}" r="2.4"/><circle class="hl2" cx="136.5" cy="${129.5 + dy}" r="2.4"/>`
    : `<circle class="fc" cx="104" cy="${132 + dy}" r="4.8"/><circle class="fc" cx="132" cy="${132 + dy}" r="4.8"/>`;
  const eyes = st === "nap" ? '<path class="fs" d="M98 132q6 5 12 0M126 132q6 5 12 0"/>' : st === "cheer" || happyHot ? '<path class="fs" d="M98 135l6-7 6 7M126 135l6-7 6 7"/>'
    : st === "hot" && k.eyes === "cat" ? '<path class="fs" d="M92 120l14 5M146 120l-14 5"/>' + open : st === "hot" ? '<path class="fs" d="M98 128l11 5M138 128l-11 5"/><circle class="fc" cx="104" cy="137" r="4"/><circle class="fc" cx="132" cy="137" r="4"/>' : open;
  const idleMouth = k.mouth === "cat" ? '<path class="fs" d="M109 142q4.5 6 9 0q4.5 6 9 0" style="stroke-width:2.6"/><path d="M114 137q4-2 8 0l-4 5z" fill="#ff8fa8"/>' : k.mouth === "open" ? '<path class="fc" d="M110 142h16q-2 9-8 9t-8-9z"/>' : k.eyes === "sq" ? '<path class="fs" d="M110 146h16"/>' : '<path class="fs" d="M111 143q7 6 14 0"/>';
  const mouth = happyHot ? '<path class="fc" d="M107 141q11 14 22 0z"/>' : st === "hot" ? '<ellipse class="fc" cx="118" cy="149" rx="4" ry="5"/>' : st === "cheer" ? '<path class="fc" d="M109 142q9 12 18 0z"/>' : st === "nap" ? '<circle class="fc" cx="118" cy="146" r="2.6"/>' : st === "typing" && k.eyes === "sq" ? '<rect class="fc cur" x="113" y="143" width="10" height="5" rx="1.5"/>' : idleMouth;
  const arm = st === "typing" ? [`M${x} 142Q${x - 8} 172 90 192`, `M${X} 142Q${X + 8} 172 150 192`] : st === "cheer" ? [`M${x} 138Q${x - 22} 126 ${x - 26} 100`, `M${X} 138Q${X + 22} 126 ${X + 26} 100`] : st === "nap" ? [`M${x} 144Q${x - 8} 160 ${x + 2} 170`, `M${X} 144Q${X + 8} 160 ${X - 2} 170`] : [`M${x} 142Q${x - 16} 152 ${x - 18} 166`, `M${X} 142Q${X + 16} 152 ${X + 18} 166`];
  const hp = k.hp || [x - 14, X - 6, 136, 84, 0], hl = hp[0] + 10, hr = hp[1] + 10, hc = (hl + hr) / 2;
  const band = `<path d="M${hl} ${hp[2] - 12}Q${hl} ${hp[3]} ${hc} ${hp[3]}Q${hr} ${hp[3]} ${hr} ${hp[2] - 12}" fill="none" stroke="#2b2a30" stroke-width="8" stroke-linecap="round"/>`;
  const extra = ({
    typing: '<rect x="68" y="192" width="104" height="16" rx="5" fill="#2b2a30"/><path d="M76 200h88" stroke="#8d8c96" stroke-width="3" stroke-dasharray="6 4" stroke-linecap="round"/>',
    music: (hp[4] ? "" : band) + `<rect x="${hp[0]}" y="${hp[2] - 18}" width="20" height="36" rx="9" class="acc"/><rect x="${hp[1]}" y="${hp[2] - 18}" width="20" height="36" rx="9" class="acc"/><rect x="${hp[0] + 3}" y="${hp[2] - 12}" width="5" height="24" rx="2.5" fill="#fff" opacity=".3"/><rect x="${hp[1] + 3}" y="${hp[2] - 12}" width="5" height="24" rx="2.5" fill="#fff" opacity=".3"/>`
  } as Record<string, string>)[k.noPhones && st === "music" ? "none" : st] || "";
  const out = ({
    typing: '<g transform="translate(170 36) scale(1.25)"><rect width="52" height="30" rx="15" class="acc"/><circle class="dot" cx="14" cy="15" r="3.6" style="fill:var(--ink)"/><circle class="dot" cx="26" cy="15" r="3.6" style="fill:var(--ink)"/><circle class="dot" cx="38" cy="15" r="3.6" style="fill:var(--ink)"/></g>',
    hot: happyHot ? '<g fill="none" stroke="#ffb347" stroke-width="3.5" stroke-linecap="round"><path class="steam" d="M70 60q-6-8 0-14q6-6 0-14"/><path class="steam" d="M172 56q-6-8 0-14q6-6 0-14"/></g>' : '<g fill="#6ecbff"><path class="drop" d="M62 96q-5 8 0 11q5-3 0-11z"/><path class="drop" d="M180 104q-5 8 0 11q5-3 0-11z"/><path class="drop" d="M170 74q-5 8 0 11q5-3 0-11z"/></g><g fill="none" stroke="#ffb347" stroke-width="3" stroke-linecap="round"><path class="steam" d="M92 44q-6-8 0-14q6-6 0-14"/><path class="steam" d="M150 40q-6-8 0-14q6-6 0-14"/></g>',
    nap: '<g font-family="inherit" font-weight="800" class="acc"><text class="z" x="184" y="80" font-size="20">z</text><text class="z" x="184" y="80" font-size="20">z</text><text class="z" x="184" y="80" font-size="20">z</text></g>',
    cheer: [[-70, -80, "#ff5c9a"], [70, -90, "#ffd27a"], [-96, -30, "#6ecbff"], [98, -40, "#7dffbd"], [-40, -110, "#b49bff"], [36, -116, "#ff8a4c"], [-110, -70, "#7dffbd"], [112, -76, "#ff5c9a"]].map(([dx, dy, c], i) => `<rect class="bit" x="116" y="70" width="8" height="8" rx="2" fill="${c}" style="--dx:${dx}px;--dy:${dy}px;animation-delay:${i * .12}s"/>`).join(""),
    music: '<g font-family="inherit" font-weight="800" class="acc"><text class="note" x="196" y="84" font-size="26">♪</text><text class="note" x="22" y="92" font-size="22">♫</text></g>'
  } as Record<string, string>)[st] || "";
  const fp = k.fp || [120, 134, 1], cheeks = k.noCheek ? "" : `<circle class="chk" cx="92" cy="143" r="6" fill="#ff8f8f" opacity="${st === "hot" ? .85 : .5}"/><circle class="chk" cx="144" cy="143" r="6" fill="#ff8f8f" opacity="${st === "hot" ? .85 : .5}"/>`;
  const lids = k.lids && !["nap", "cheer", "hot"].includes(st) ? `<path d="M96 ${124 + dy}h16v6.2h-16zM124 ${124 + dy}h16v6.2h-16z" style="fill:url(#${id})"/>` : "";
  const face = k.face ? k.face(st) : `<g transform="translate(${fp[0] - 120 * fp[2]} ${fp[1] - 134 * fp[2]}) scale(${fp[2]})">${cheeks}<g class="eyes">${eyes}</g>${lids}${mouth}</g>` + (k.xtra ? k.xtra(st) : "");
  const lens = k.lens ? `<clipPath id="${id}L" clipPathUnits="objectBoundingBox"><path d="${k.lens}" transform="scale(.0041667)"/></clipPath>` : "";
  const svg = `<svg class="cn cn-${st} cn-k-${kind}${k.base ? " cn-k-" + k.base : ""}${k.screen ? " cn-scr" : ""}" viewBox="0 0 240 240" style="width:${size}px;height:${size}px${k.cf ? ";--cf:" + k.cf : ""}" role="img" aria-label="${k.name}, ${st}"><defs>${lens}<linearGradient id="${id}" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" style="stop-color:var(--c1)"/><stop offset="1" style="stop-color:var(--c2)"/></linearGradient></defs>
    <ellipse class="shadow" cx="120" cy="218" rx="72" ry="8" style="fill:rgba(0,0,0,.22)"/>
    <g class="body">${st === "music" && hp[4] && !k.noPhones ? band : ""}${typeof k.back === "function" ? k.back(fill) : k.back || ""}<g class="art2">${k.body(fill)}</g>${typeof k.more === "function" ? k.more(id) : (k.more ?? "")}${st === "hot" ? `<g class="heat">${k.body('fill="#e8312f"')}</g>` : ""}${k.over ? k.over(fill) : ""}${st === "cheer" && k.cheerAcc ? (k.acc ?? "") + k.cheerAcc : (k.acc ?? "")}
      ${k.arms === false ? "" : `<path class="arm armL" d="${arm[0]}"/><path class="arm armR" d="${arm[1]}"/>`}
      ${face}${extra}</g>${out}</svg>`;
  return k.lens ? `<span class="lensw" style="width:${size}px;height:${size}px"><i class="lens" style="clip-path:url(#${id}L)"></i>${svg}</span>` : svg;
}
