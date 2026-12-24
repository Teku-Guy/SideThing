import type { MascotSpec } from "../engine";
import { fixOr } from "../engine";

/** A mixtape with spinning eyes. Drawn as in the approved prototype. */
export const discB: MascotSpec = { name: "Spin", hp: [20, 200, 130, 52, 0], base: "disc", vname: "Cassette", what: "A mixtape with spinning eyes", sx: 34, arms: false, noCheek: true, fp: [120, 124, 1.9], cf: "#141110", own: "F",
    body: f => `<rect x="32" y="70" width="176" height="120" rx="15" ${fixOr(f, "#141110")}/>`,
    more: `<rect x="46" y="82" width="148" height="72" rx="9" class="acc"/><rect x="66" y="100" width="108" height="40" rx="20" fill="#141110"/>${[92, 148].map(x => `<g class="reel"><circle cx="${x}" cy="120" r="15" fill="#f5efe6"/><path d="M${x} 106v8M${x - 12} 127l7-4M${x + 12} 127l-7-4" stroke="#141110" stroke-width="3" stroke-linecap="round"/></g>`).join("")}<path d="M70 190L82 162H158L170 190Z" fill="#2a2522"/><circle cx="48" cy="176" r="4" fill="#3a332e"/><circle cx="192" cy="176" r="4" fill="#3a332e"/>`, acc: "" };
