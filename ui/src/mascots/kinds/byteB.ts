import type { MascotSpec } from "../engine";

/** A floppy disk that never forgets. Drawn as in the approved prototype. */
export const byteB: MascotSpec = { name: "Byte", hp: [42, 182, 152, 46, 0], base: "byte", vname: "Floppy", what: "A floppy disk that never forgets", sx: 54, fp: [122, 154, 1], cf: "#2b2a30",
    body: f => `<path d="M54 58H166L190 82V200Q190 210 180 210H64Q54 210 54 200Z" ${f}/>`,
    more: `<rect x="84" y="58" width="68" height="36" rx="3" fill="#b9bcc6"/><rect x="128" y="64" width="13" height="24" rx="2" fill="#15151a"/><rect x="70" y="116" width="104" height="80" rx="7" fill="#fdfdfd"/><path d="M82 128h80" stroke="#000" stroke-opacity=".12" stroke-width="3"/><path d="M54 58H166L190 82" fill="none" class="hl" style="stroke:rgba(255,255,255,.25);stroke-width:3"/>`,
    acc: `<rect x="62" y="66" width="12" height="12" rx="3" class="acc bulb"/>` };
