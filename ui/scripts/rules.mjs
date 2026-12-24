// Usage: node scripts/rules.mjs [folder or file ...]      (default: src)
// Checks the rules of SPEC.md that can be read from the source, and prints file:line for each break:
//   hex      hex colours live in a look's tokens.css, in src/mascots/, or as the value of a --variable in CSS
//   text     no text under 14 px
//   motion   only transform and opacity move, in CSS, in Tailwind classes and in inline styles. The single
//            properties translate, rotate and scale are transforms too, and count as one
//   glass    nothing around a Liquid `.lg` has a transform, filter, opacity or animation. Only what is around
//            it in the same file is seen, not the component that file is used in
//   css      every CSS file is imported by something, so a look cannot lose its tokens unnoticed
// A line that must break a rule says why beside it, in a comment: rules-ok: <reason>
// Tests are not checked. Exits 1 when anything is found.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ui = join(dirname(fileURLToPath(import.meta.url)), "..");
const targets = process.argv.length > 2 ? process.argv.slice(2).map((path) => resolve(path)) : [join(ui, "src")];
const filesIn = (path) => (statSync(path).isDirectory() ? readdirSync(path).sort().flatMap((name) => filesIn(join(path, name))) : [path]);
const files = targets.flatMap(filesIn).filter((file) => /\.(css|tsx?)$/.test(file) && !/\.test\.tsx?$/.test(file));

const SMALLEST = 14;
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi;
const MAY_MOVE = new Set(["transform", "opacity", "translate", "rotate", "scale", "none"]);
const found = [];

function checkFile(file) {
  const name = relative(ui, file).split(sep).join("/");
  const source = readFileSync(file, "utf8");
  const lines = source.split("\n");
  const add = (offset, rule, words) => {
    const line = source.slice(0, offset).split("\n").length;
    // The reason may stand on the line itself or on the one before.
    if (/rules-ok: \S/.test(lines[line - 1]) || /rules-ok: \S/.test(lines[line - 2] ?? "")) return;
    found.push({ name, line, rule, words });
  };
  const mayHex = name.endsWith("/tokens.css") || name.includes("src/mascots/");
  if (file.endsWith(".css")) checkCss(source, add, mayHex);
  else checkCode(file, source, add, mayHex);
}

/** What a transition's value moves: the first word of each part, or everything when none is named. */
function movedBy(value) {
  if (value.includes("var(")) return [];
  return splitTop(value.replace(/!important/, "")).map((part) => {
    const word = part.trim().split(/\s+/)[0] ?? "";
    return /^[a-z-]+$/i.test(word) && !/^(ease|linear|step)/.test(word) ? word : "all";
  }).filter((word) => !MAY_MOVE.has(word) && !["inherit", "initial", "unset"].includes(word));
}

/** Splits at commas that are not inside brackets. */
function splitTop(text) {
  const parts = [""];
  let depth = 0;
  for (const c of text) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && !depth) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts;
}

const pixels = (number, unit) => (unit === "px" ? Number(number) : unit === "rem" ? Number(number) * 16 : unit === "pt" ? (Number(number) * 4) / 3 : undefined);

function checkCss(source, add, mayHex) {
  // Comments and quoted text become spaces, so places in the file stay where they are.
  const css = source.replace(/\/\*[\s\S]*?\*\/|"[^"\n]*"|'[^'\n]*'/g, (text) => text.replace(/[^\n]/g, " "));
  const around = [];
  let from = 0;
  for (let at = 0, depth = 0; at < css.length; at++) {
    const c = css[at];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (!depth && (c === "{" || c === "}" || c === ";")) {
      const text = css.slice(from, at);
      if (c === "{") around.push(text.trim());
      else {
        const colon = text.indexOf(":");
        if (colon > 0) declaration(text.slice(0, colon).trim(), text.slice(colon + 1).trim(), from + text.length - text.trimStart().length);
        if (c === "}") around.pop();
      }
      from = at + 1;
    }
  }
  function declaration(property, value, at) {
    // A mask reads how solid its colour is, not which one it is.
    if (!mayHex && !property.startsWith("--") && !/^(-webkit-)?mask/.test(property)) for (const [hex] of value.matchAll(HEX)) add(at, "hex", `${hex} in ${property}: use a token`);
    if (property === "font-size" || property === "font") {
      const size = value.match(/(?:^|\s)([\d.]+)(px|rem|pt)/);
      if (size && pixels(size[1], size[2]) < SMALLEST) add(at, "text", `${property}: ${value} is under ${SMALLEST} px`);
    }
    if (/^(-webkit-)?transition(-property)?$/.test(property)) for (const moved of movedBy(value)) add(at, "motion", `transition of ${moved}`);
    const frames = around.find((rule) => rule.startsWith("@keyframes"));
    if (frames && !MAY_MOVE.has(property) && !property.startsWith("animation-")) add(at, "motion", `${frames} moves ${property}`);
  }
}

const GLASS_BREAKERS = /^-?(?:transform(?!-none)|translate|rotate|scale|skew|perspective|filter(?!-none)|blur|brightness|contrast|saturate|hue-rotate|grayscale|invert|sepia|drop-shadow|opacity-(?!100$)|animate-(?!none)|\[(?:transform|filter|opacity|animation|translate|rotate|scale):)/;
const STYLE_BREAKERS = new Set(["transform", "translate", "rotate", "scale", "filter", "opacity", "animation"]);

/** A Tailwind class without what comes before its last colon, so `hover:opacity-50` gives `opacity-50`. */
function bare(word) {
  let depth = 0, start = 0;
  for (let i = 0; i < word.length; i++) {
    if (word[i] === "[" || word[i] === "(") depth++;
    else if (word[i] === "]" || word[i] === ")") depth--;
    else if (word[i] === ":" && !depth) start = i + 1;
  }
  return word.slice(start).replace(/^!|!$/g, "");
}

function checkCode(file, source, add, mayHex) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const isText = (node) => ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node);

  /** Every class or style of one element, as far as its own text says. */
  const looksOf = (element) => {
    const opening = ts.isJsxElement(element) ? element.openingElement : element;
    const classes = [], styles = [];
    for (const attribute of opening.attributes?.properties ?? []) {
      if (!ts.isJsxAttribute(attribute) || !attribute.initializer) continue;
      const which = attribute.name.getText();
      const walk = (node) => {
        if (which === "className" && isText(node)) classes.push(...node.text.split(/\s+/).filter(Boolean));
        if (which === "style" && ts.isPropertyAssignment(node)) styles.push(node.name.getText().replace(/["']/g, ""));
        ts.forEachChild(node, walk);
      };
      walk(attribute.initializer);
    }
    return { classes, styles };
  };

  const visit = (node) => {
    if (isText(node)) {
      const at = node.getStart(), text = node.text;
      // `url(#id)` names a filter, and "#123" in words on the screen is a number.
      if (!mayHex)
        for (const { 0: hex, index } of text.matchAll(HEX))
          if (!text.slice(0, index).endsWith("url(") && !(ts.isJsxText(node) && /^#\d+$/.test(hex))) add(at, "hex", `${hex}: use a token class`);
      if (!ts.isJsxText(node))
        for (const word of text.split(/\s+/)) {
          const cls = bare(word);
          const size = cls.match(/^(?:text-\[(?:length:)?|\[font-size:)([\d.]+)(px|rem|pt)\]/);
          if (cls === "text-xs" || (size && pixels(size[1], size[2]) < SMALLEST)) add(at + Math.max(0, text.indexOf(word)) + 1, "text", `${word} is under ${SMALLEST} px`);
          if (/^transition(-all|-colors|-shadow)?$/.test(cls) && insideClass(node)) add(at + Math.max(0, text.indexOf(word)) + 1, "motion", `${word} moves more than transform and opacity`);
          const moved = cls.match(/^(?:transition-\[|\[transition(?:-property)?:)(.+)\]$/);
          if (moved) for (const one of movedBy(moved[1].replace(/_/g, " "))) add(at + Math.max(0, text.indexOf(word)) + 1, "motion", `transition of ${one}`);
        }
    }
    // An inline style, or an attribute of an SVG text.
    const named = (ts.isPropertyAssignment(node) || ts.isJsxAttribute(node)) && node.initializer ? node.name.getText().replace(/["']/g, "") : "";
    if (named === "fontSize") {
      const size = node.initializer.getText().match(/^[{"'`]*([\d.]+)(px)?["'`}]*$/);
      if (size && Number(size[1]) < SMALLEST) add(node.getStart(), "text", `fontSize ${size[1]} is under ${SMALLEST} px (in an SVG, unless its drawing is enlarged)`);
    }
    if (named === "transition" || named === "transitionProperty") {
      const walk = (part) => {
        if (ts.isStringLiteralLike(part)) for (const moved of movedBy(part.text)) add(part.getStart(), "motion", `transition of ${moved}`);
        ts.forEachChild(part, walk);
      };
      walk(node.initializer);
    }
    if ((ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && looksOf(node).classes.includes("lg")) {
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (!ts.isJsxElement(parent)) continue;
        const { classes, styles } = looksOf(parent);
        const bad = [...classes.filter((word) => GLASS_BREAKERS.test(bare(word))), ...styles.filter((style) => STYLE_BREAKERS.has(style)).map((style) => `style ${style}`)];
        for (const word of bad) add(parent.getStart(), "glass", `${word} on something around a .lg: the glass loses what is behind it`);
      }
    }
    ts.forEachChild(node, visit);
  };
  /** Whether a word such as "transition" is a class and not just a word: in className, or in a text of classes. */
  const insideClass = (node) => {
    if (/\b(flex|grid|absolute|relative|rounded|bg-|text-|px-|py-|size-|h-|w-|duration-)/.test(node.text)) return true;
    for (let parent = node.parent; parent; parent = parent.parent) if (ts.isJsxAttribute(parent)) return parent.name.getText() === "className";
    return false;
  };
  visit(tree);
}

for (const file of files) checkFile(file);
if (process.argv.length === 2) {
  const imported = new Set();
  for (const file of files) {
    const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, path] of source.matchAll(/(?:@import|\bimport|\bfrom)\s+(?:url\()?["'](\.[^"']+\.css)["']/g)) imported.add(resolve(dirname(file), path));
  }
  for (const file of files)
    if (file.endsWith(".css") && !imported.has(resolve(file))) found.push({ name: relative(ui, file).split(sep).join("/"), line: 1, rule: "css", words: "nothing imports this file" });
}
for (const { name, line, rule, words } of found) console.log(`${name}:${line} ${rule}: ${words}`);
console.log(`RULES ${found.length === 0 ? "ok" : `${found.length} broken`} in ${files.length} files`);
if (found.length) process.exitCode = 1;
