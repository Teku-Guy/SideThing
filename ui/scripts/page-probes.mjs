// Expressions run inside a page. Each returns JSON.

/** Every visible piece of text under a root: its words, box, size, weight and colour. */
export const textsOf = (rootSelector) => `(() => {
  const root = document.querySelector(${JSON.stringify(rootSelector)}) ?? document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found = [];
  // Colours come back in whatever notation the page used. Painting one pixel turns any of
  // them into the same four numbers: red, green, blue (0 to 255) and opacity (0 to 1).
  const ink = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (color) => {
    ink.clearRect(0, 0, 1, 1);
    ink.fillStyle = color;
    ink.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ink.getImageData(0, 0, 1, 1).data;
    return [r, g, b, Math.round((a / 255) * 100) / 100];
  };
  for (let node; (node = walker.nextNode()); ) {
    const text = node.nodeValue.trim();
    if (!text) continue;
    // The box of the words themselves, not of the element around them, so wrapping the
    // words in another element does not move them in the report.
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    const style = getComputedStyle(node.parentElement);
    if (!box.width || style.visibility === "hidden") continue;
    found.push({ text, x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height),
      size: style.fontSize, weight: style.fontWeight, color: rgba(style.color),
      // True when the words do not fit their box and the reader sees them cut short.
      cut: node.parentElement.scrollWidth > node.parentElement.clientWidth + 1 });
  }
  return found;
})()`;

/**
 * The CSS rules that apply to something under a root, as text, in source order, plus the
 * keyframes they name. Asking the browser which rules match is what keeps shared rules in.
 */
export const cssOf = (rootSelector) => `(() => {
  const root = document.querySelector(${JSON.stringify(rootSelector)});
  const nodes = [root, ...root.querySelectorAll("*")];
  const kept = [], frames = new Map();
  const visit = (rules) => {
    for (const rule of rules) {
      if (rule instanceof CSSKeyframesRule) { frames.set(rule.name, rule.cssText); continue; }
      if (rule instanceof CSSMediaRule) { visit(rule.cssRules); continue; }
      if (!(rule instanceof CSSStyleRule)) continue;
      // Pseudo-elements and states never match an element as written, so test without them.
      const plain = rule.selectorText.replace(/::?(before|after|hover|active|focus-visible|focus)/g, "");
      const hit = plain.split(",").some((part) => {
        // A rule for light mode applies under ".light", which the dark page does not have.
        const bare = part.replace(/(^|\\s)(body)?\\.light\\s+/g, " ").trim();
        try { return bare && nodes.some((node) => node.matches(bare)); } catch { return false; }
      });
      if (hit) kept.push(rule.cssText);
    }
  };
  for (const sheet of document.styleSheets) { try { visit(sheet.cssRules); } catch {} }
  const used = [...frames].filter(([name]) => kept.some((text) => text.includes(name))).map(([, text]) => text);
  return [...kept, ...used];
})()`;
