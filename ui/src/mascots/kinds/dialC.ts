import type { MascotSpec } from "../engine";

/** A switch that is always on. Drawn as in the approved prototype. */
export const dialC: MascotSpec = { name: "Knobbi", hp: [18, 202, 132, 70, 0], base: "dial", vname: "Switch", what: "A switch that is always on", sx: 34, arms: false, noCheek: true, fp: [158, 132, .8], cf: "#0c0c0c", own: "E",
    body: f => `<rect x="30" y="88" width="180" height="88" rx="44" ${f}/>`,
    more: `<rect x="30" y="88" width="180" height="88" rx="44" class="shd" style="fill:rgba(0,0,0,.16)"/><path d="M62 132h30" style="stroke:var(--cf)" stroke-width="7" stroke-linecap="round" opacity=".35"/><circle cx="158" cy="132" r="37" class="acc"/><ellipse cx="146" cy="112" rx="14" ry="6" class="hl2" opacity=".35" transform="rotate(-24 146 112)"/>`, acc: "" };
