import type { MascotSpec } from "../engine";

/** Twenty-five squares that make a face. Drawn as in the approved prototype. */
export const glyphC: MascotSpec = { name: "Dot", hp: [44, 176, 126, 46, 0], base: "glyph", vname: "Pixels", what: "Twenty-five squares that make a face", sx: 50, arms: false, noCheek: true, own: "M",
    body: f => Array.from({ length: 25 }, (_, i) => `<rect x="${58 + (i % 5) * 26}" y="${64 + Math.floor(i / 5) * 26}" width="20" height="20" rx="4" ${f} opacity=".28"/>`).join(""),
    more: "", acc: "",
    face: st => { const px = (c: number, r: number, h = 20, dy = 0) => `<rect class="fc" x="${58 + c * 26}" y="${64 + r * 26 + dy}" width="20" height="${h}" rx="4"/>`;
      const eyes = st === "nap" ? px(1, 1, 7, 13) + px(3, 1, 7, 13) : st === "cheer" ? px(1, 0) + px(3, 0) : px(1, 1) + px(3, 1);
      const mouth = st === "hot" ? px(2, 3) : st === "cheer" ? px(0, 2) + px(4, 2) + px(1, 3) + px(2, 3) + px(3, 3) : st === "nap" ? px(2, 3, 9, 6) : px(1, 3) + px(2, 3) + px(3, 3);
      return `<g class="eyes">${eyes}</g>${mouth}`; } };
