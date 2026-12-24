import type { MascotSpec } from "../engine";
import { CS } from "../engine";

/** Basalt columns in layers. Drawn as in the approved prototype. */
export const cairn: MascotSpec = { name: "Cairn", hp: [50, 170, 142, 46, 1], vname: "Columns", what: "Basalt columns in layers", sx: 64, lids: true, fp: [118, 154, .95],
    body: f => `<polygon points="${CS[0].out}" ${f}/><polygon points="${CS[1].out}" ${f}/><g class="top"><polygon points="${CS[2].out}" ${f}/></g>`,
    more: ([0, 1, 2] as const).map(i => `<g${i === 2 ? ' class="top"' : ""}><polygon points="${CS[i].left}" class="shd"/><polygon points="${CS[i].right}" class="shd" style="fill:rgba(0,0,0,.26)"/><polygon points="${CS[i].top}" class="hl" style="fill:rgba(255,255,255,.2)"/><path d="${CS[i].band(([8, 10, 7] as const)[i])}" class="strata"/><path d="${CS[i].band(([24, 33, 19] as const)[i])}" class="strata s2"/><path d="${CS[i].band(([16, 21, 13] as const)[i])}" class="lava"/></g>`).join("") + `<path class="fix moss" d="M63 120L90.500 109L104 109C100 116 92 115 88 121C80 119 74 124 63 126Z"/><g class="fix sprig"><path d="M178 178C180 166 186 160 194 158" fill="none" stroke="#5fd08a" stroke-width="3.5" stroke-linecap="round"/><path d="M194 158C202 150 212 152 214 160C206 166 198 164 194 158Z"/><path d="M186 166C180 156 184 148 192 146C196 154 192 162 186 166Z"/></g>`,
    acc: `<g class="top"><polygon points="${CS[3].out}" class="acc"/><polygon points="${CS[3].top}" class="hl2" opacity=".35"/></g>` };
