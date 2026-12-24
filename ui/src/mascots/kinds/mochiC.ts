import type { MascotSpec } from "../engine";

/** A tabby in a box. Drawn as in the approved prototype. */
export const mochiC: MascotSpec = { name: "Mochi", hp: [44, 176, 104, 38, 1], base: "mochi", vname: "In a box", what: "A tabby in a box", sx: 50, arms: false, eyes: "cat", mouth: "cat", fp: [120, 104, 1.02],
    body: f => `<g class="earL"><path d="M66 90L70 36L108 64Z" ${f}/></g><g class="earR"><path d="M174 90L170 36L132 64Z" ${f}/></g><path d="M120 52C158 52 182 74 182 102C182 130 156 146 120 146C84 146 58 130 58 102C58 74 82 52 120 52Z" ${f}/>`,
    back: `<path class="arm tail" d="M176 156Q216 150 210 114Q208 100 198 104" style="stroke-width:12"/><path class="fix box" d="M46 150h148l-10-22H56z" style="filter:brightness(.72)"/>`,
    more: `<path d="M76 78L78 50L98 65Z" fill="#ffb3c7" opacity=".85"/><path d="M164 78L162 50L142 65Z" fill="#ffb3c7" opacity=".85"/><ellipse cx="120" cy="120" rx="22" ry="13" class="hl2" opacity=".24"/><ellipse cx="94" cy="74" rx="22" ry="8" class="hl" transform="rotate(-20 94 74)"/>
      <path d="M108 58v12M120 55v14M132 58v12M64 98h12M66 108l11-2M176 98h-12M174 108l-11-2" class="wh" style="stroke-width:3.2;opacity:.42"/><path d="M96 118h-22M97 124l-20 7M144 118h22M143 124l20 7" class="wh"/>
      <rect class="fix box" x="46" y="148" width="148" height="68" rx="5"/><rect x="112" y="148" width="16" height="68" fill="#fff" opacity=".28"/><path d="M46 148L24 132L34 124L58 144ZM194 148L216 132L206 124L182 144Z" class="fix box" style="filter:brightness(1.12)"/><path d="M62 196h30M62 204h20" stroke="#000" stroke-opacity=".22" stroke-width="3" stroke-linecap="round"/>`,
    over: f => `<ellipse cx="86" cy="149" rx="14" ry="9" ${f}/><ellipse cx="154" cy="149" rx="14" ry="9" ${f}/><path d="M80 148v5M86 149v5M92 148v5M148 148v5M154 149v5M160 148v5" class="wh" style="opacity:.4"/>`,
    acc: "" };
