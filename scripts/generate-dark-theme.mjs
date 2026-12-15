// Generates src/app/theme-dark.css from src/app/globals.css.
//
// Every rule that sets a colour-related property is mirrored under `:root.dark`,
// with each colour converted to a dark-mode equivalent in OKLab. Mirroring all
// colour declarations (not only the ones that change) keeps the cascade order of
// the light theme intact in dark mode. Run: node scripts/generate-dark-theme.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import postcss from "postcss";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(root, "src/app/globals.css");
const OUT = path.join(root, "src/app/theme-dark.css");

// Root custom properties: how each one is mainly used. Unlisted ones default to "bg".
const VAR_KINDS = {
  accent: "accent", "accent-dark": "text", "accent-deep": "text",
  positive: "accent", "positive-dark": "text", "positive-deep": "text", danger: "text",
  ink: "text", muted: "text", line: "border",
  surface: "bg", page: "page", "accent-soft": "bg", "accent-softer": "bg", "chart-empty": "border",
};

/* ---------- colour maths (sRGB <-> OKLab) ---------- */
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function rgbToLab([r, g, b]) {
  [r, g, b] = [r, g, b].map((v) => toLin(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function labToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toSrgb);
}
function labToRgbInGamut([L, a, b]) {
  for (let k = 1; k > 0; k -= 0.05) {
    const rgb = labToRgb([L, a * k, b * k]);
    if (rgb.every((v) => v >= -0.001 && v <= 1.001)) return rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
  }
  return labToRgb([L, 0, 0]).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1] };

function parseColor(token) {
  const t = token.toLowerCase();
  if (NAMED[t]) return NAMED[t];
  if (t.startsWith("#")) {
    let h = t.slice(1);
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const parts = t.replace(/^rgba?\(|\)$/g, "").split(/[\s,/]+/).filter(Boolean);
  const nums = parts.map((p) => (p.endsWith("%") ? (parseFloat(p) / 100) * (parts.indexOf(p) < 3 ? 255 : 1) : parseFloat(p)));
  return [nums[0], nums[1], nums[2], nums.length > 3 ? nums[3] : 1];
}

function format([r, g, b], alpha) {
  if (alpha < 1) return `rgba(${r},${g},${b},${+alpha.toFixed(3)})`;
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

/** Map one colour to its dark-mode counterpart for a usage kind. */
function darken(token, kind) {
  const [r, g, b, alpha] = parseColor(token);
  const [L, a, bb] = rgbToLab([r, g, b]);
  const C = Math.hypot(a, bb);
  const accent = C >= 0.07;
  let L2 = L, k = 1;
  switch (kind) {
    case "keep":
      return token;
    case "accent":
      L2 = clamp(L, 0.5, 0.72);
      break;
    case "text":
      if (L >= 0.93) return token; // white text sits on coloured fills; keep it
      if (accent) L2 = clamp(1.05 - 0.55 * L, 0.68, 0.88);
      else L2 = clamp(1.165 - 0.846 * L, 0.55, 0.95);
      break;
    case "border":
      if (accent && L < 0.85) { L2 = Math.max(L, 0.55); break; }
      L2 = L >= 0.95 ? 0.33 : clamp(0.33 + (0.95 - L) * 0.6, 0.33, 0.8);
      k = 0.8;
      break;
    case "shadow":
      if (L < 0.5) return token; // real shadows stay dark
      return darken(token, "border");
    case "page":
      L2 = 0.185;
      k = 0.6;
      break;
    default: // bg
      if (accent && L < 0.85) { L2 = clamp(L, 0.42, 0.62); break; }
      // Very light surfaces keep their relative order (white cards sit above the page);
      // anything below that band (chips, tints, dark fills) gets lighter with depth.
      L2 = L >= 0.95 ? 0.215 + (L - 0.95) * 0.6 : clamp(0.215 + (0.95 - L) * 0.9, 0.215, 0.92);
      k = C > 0 ? Math.min(1.2, 0.045 / C) : 1;
      break;
  }
  return format(labToRgbInGamut([L2, a * k, bb * k]), alpha);
}

/* ---------- property classification ---------- */
const COLOR_TOKEN = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/g;
function propKind(prop) {
  const p = prop.toLowerCase();
  if (p.startsWith("--")) return VAR_KINDS[p.slice(2)] ?? "bg";
  if (/^(color|fill|stroke|caret-color|accent-color|text-decoration(-color)?|-webkit-text-fill-color|text-emphasis-color)$/.test(p)) return "text";
  if (/^(border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|column-rule(-color)?)$/.test(p)) return "border";
  if (/^(box-shadow|text-shadow)$/.test(p)) return "shadow";
  if (/^background(-color|-image)?$/.test(p)) return "bg";
  return null; // not a colour property
}
const useKind = (kind) => (kind === "shadow" ? "border" : kind === "accent" || kind === "page" ? "bg" : kind);

/* ---------- transform ---------- */
const source = postcss.parse(readFileSync(SRC, "utf8"), { from: SRC });
const out = postcss.root();
const colorVars = new Set();
const darkVars = [];
const warnings = [];

source.walkDecls((d) => {
  if (d.prop.startsWith("--") && d.parent.type === "rule" && d.parent.selector.trim() === ":root" && COLOR_TOKEN.test(d.value)) {
    colorVars.add(d.prop.slice(2));
  }
  COLOR_TOKEN.lastIndex = 0;
});

const convertValue = (value, kind) =>
  value
    .replace(COLOR_TOKEN, (t) => darken(t, kind))
    .replace(/var\(--([\w-]+)\)/g, (m, name) => {
      if (!colorVars.has(name)) return m;
      const varKind = useKind(VAR_KINDS[name] ?? "bg");
      const want = useKind(kind);
      return varKind === want ? m : `var(--${name}--${want})`;
    });

const prefix = (sel) => {
  const s = sel.trim();
  if (s.startsWith(":root")) return ":root.dark" + s.slice(5);
  if (/^html\b/.test(s)) return "html.dark" + s.slice(4);
  return `:root.dark ${s}`;
};

function inSkippedAtRule(node) {
  for (let p = node.parent; p && p.type !== "root"; p = p.parent) {
    if (p.type === "atrule" && /keyframes|theme|font-face|property/.test(p.name)) return p;
  }
  return null;
}

// Rebuild the at-rule ancestry (e.g. @media) for a rule inside `out`.
function containerFor(rule) {
  const chain = [];
  for (let p = rule.parent; p && p.type !== "root"; p = p.parent) {
    if (p.type === "atrule") chain.unshift(p);
    else if (p.type === "rule") return null; // nested style rules are not used here
  }
  let target = out;
  for (const at of chain) {
    const last = target.last;
    if (last && last.type === "atrule" && last.name === at.name && last.params === at.params) target = last;
    else {
      const copy = postcss.atRule({ name: at.name, params: at.params });
      target.append(copy);
      target = copy;
    }
  }
  return target;
}

source.walkRules((rule) => {
  const skipped = inSkippedAtRule(rule);
  if (skipped) {
    rule.walkDecls((d) => { if (COLOR_TOKEN.test(d.value)) warnings.push(`colour inside @${skipped.name} kept as is: ${d.toString()}`); COLOR_TOKEN.lastIndex = 0; });
    return;
  }
  const decls = [];
  rule.each((d) => {
    if (d.type !== "decl") return;
    const isRootVar = d.prop.startsWith("--") && rule.selector.trim() === ":root";
    if (isRootVar) {
      if (!colorVars.has(d.prop.slice(2))) return;
      const name = d.prop.slice(2);
      const kind = VAR_KINDS[name] ?? "bg";
      if (!(name in VAR_KINDS)) warnings.push(`--${name} treated as a background colour`);
      darkVars.push({ prop: d.prop, value: convertValue(d.value, kind) });
      for (const k of ["bg", "text", "border"]) darkVars.push({ prop: `--${name}--${k}`, value: d.value.replace(COLOR_TOKEN, (t) => darken(t, k)) });
      return;
    }
    const kind = propKind(d.prop);
    if (!kind) return;
    decls.push(postcss.decl({ prop: d.prop, value: convertValue(d.value, kind), important: d.important }));
  });
  if (!decls.length) return;
  const target = containerFor(rule);
  if (!target) return;
  target.append(postcss.rule({ selectors: rule.selectors.map(prefix) }).append(decls));
});

// Light-mode aliases so var(--x--kind) also resolves outside dark mode.
const lightAliases = [...colorVars].flatMap((n) => ["bg", "text", "border"].map((k) => `--${n}--${k}: var(--${n});`));
out.prepend(postcss.parse(`:root { ${lightAliases.join(" ")} }\n:root.dark { color-scheme: dark; ${darkVars.map((v) => `${v.prop}: ${v.value};`).join(" ")} }`));

const header = "/* Generated by scripts/generate-dark-theme.mjs from globals.css. Do not edit by hand. */\n";
writeFileSync(OUT, header + out.toResult().css.replace(/\n{3,}/g, "\n\n") + "\n");
console.log(`theme-dark.css: ${out.nodes.length} top-level blocks written.`);
for (const w of warnings) console.warn("  note:", w);
