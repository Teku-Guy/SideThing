import type { MascotSpec } from "../engine";

/** A very round cat loaf. Drawn as in the approved prototype. */
export const mochiB: MascotSpec = { name: "Mochi", hp: [26, 194, 152, 66, 1], base: "mochi", vname: "Loaf", what: "A very round cat loaf", sx: 46, arms: false, eyes: "big", mouth: "cat", fp: [120, 146, 1.1],
    body: f => `<g class="earL"><path d="M62 118C56 92 66 66 82 60C98 68 112 84 116 100Z" ${f}/></g><g class="earR"><path d="M178 118C184 92 174 66 158 60C142 68 128 84 124 100Z" ${f}/></g><path d="M120 92C174 92 202 126 202 166C202 200 168 215 120 215C72 215 38 200 38 166C38 126 66 92 120 92Z" ${f}/><ellipse cx="96" cy="207" rx="17" ry="9" ${f}/><ellipse cx="144" cy="207" rx="17" ry="9" ${f}/>`,
    more: `<path d="M74 104C72 90 76 78 83 74C91 80 98 88 101 97Z" fill="#ffb3c7" opacity=".85"/><path d="M166 104C168 90 164 78 157 74C149 80 142 88 139 97Z" fill="#ffb3c7" opacity=".85"/>
      <path class="arm tail" d="M198 186Q230 184 222 152Q218 138 206 146"/><path d="M106 100v11M120 97v13M134 100v11" class="wh" style="stroke-width:3.4"/><path d="M70 150h-17M72 159l-15 6M170 150h17M168 159l15 6" class="wh"/>
      <ellipse cx="90" cy="118" rx="24" ry="8" class="hl" transform="rotate(-18 90 118)"/><path d="M82 205a14 8 0 0 1 28 0M130 205a14 8 0 0 1 28 0" class="wh" style="opacity:.4"/><path d="M92 204v5M100 204v5M140 204v5M148 204v5" class="wh" style="opacity:.4"/>`,
    acc: `<path d="M78 180Q120 198 162 180" class="accs"/><circle cx="120" cy="194" r="7.5" class="acc"/><path d="M120 194v4" stroke="#000" stroke-opacity=".3" stroke-width="2" stroke-linecap="round"/>` };
