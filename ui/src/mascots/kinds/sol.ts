import type { MascotSpec } from "../engine";
import { sparks, rnd } from "../engine";

/** A sun by day, a moon when it sleeps. Drawn as in the approved prototype. */
export const sol: MascotSpec = { name: "Sol", vname: "Sun", hp: [46, 174, 130, 52, 0], what: "A sun by day, a moon when it sleeps", sx: 58, arms: false, eyes: "big", fp: [120, 132, 1.2], own: "G",
    body: f => `<g class="rays">${Array.from({ length: 8 }, (_, i) => `<path d="M106 62L120 24L134 62Z" transform="rotate(${i * 45} 120 128)" ${rnd(f, 8)}/><circle cx="120" cy="40" r="5.5" transform="rotate(${i * 45 + 22.5} 120 128)" ${f}/>`).join("")}</g><circle cx="120" cy="128" r="64" ${f}/>`,
    back: `<circle class="corona" cx="120" cy="128" r="80" fill="none" style="stroke:var(--c1)" stroke-width="10" opacity=".3"/>`,
    more: id => `<defs><clipPath id="${id}m"><circle cx="120" cy="128" r="64"/></clipPath></defs><ellipse cx="98" cy="96" rx="22" ry="9" class="hl" style="fill:rgba(255,255,255,.4)" transform="rotate(-28 98 96)"/><circle cx="120" cy="128" r="64" fill="none" stroke="#fff" stroke-width="3" opacity=".35"/>
      <g class="night"><g clip-path="url(#${id}m)"><circle cx="152" cy="106" r="60" fill="#1a1f5c" opacity=".42"/></g><circle cx="88" cy="160" r="7" class="shd"/><circle cx="104" cy="176" r="4" class="shd"/><circle cx="78" cy="118" r="5" class="shd"/>${sparks([[44, 56, 10], [204, 70, 8], [214, 150, 6], [30, 132, 5], [176, 24, 6]])}</g>`, acc: "" };
