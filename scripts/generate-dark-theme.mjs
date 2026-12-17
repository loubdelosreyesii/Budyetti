// Generates src/app/theme-dark.css from src/app/globals.css, and app-dark.css from app.css.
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
// globals.css comes first: it defines the colour variables that both files use.
const FILES = [
  { src: "globals.css", out: "theme-dark.css" },
  { src: "app.css", out: "app-dark.css" },
];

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

// Light mode uses calmed tints; dark mode is derived from the vivid step each one stands for.
const VIVID = {
  "#e6f1ec": "#ecfdf5", "#d3e6dd": "#d0fae5", "#a9cfbf": "#a4f4cf", "#86bda8": "#5ee9b5", "#5fab90": "#00d492",
  "#3f9d7a": "#00bc7d", "#0f664a": "#007a55", "#0b5139": "#006045", "#dfece4": "#e7f6ec",
  "#e6f2f0": "#f0fdfa", "#cfe6e1": "#cbfbf1", "#f8f2e0": "#fffbeb", "#f3e6bd": "#fef3c7", "#ead79a": "#fde68a", "#9a4a0c": "#b45309", "#0c655e": "#0f766e",
};

/** Map one colour to its dark-mode counterpart for a usage kind. */
function darken(token, kind) {
  const [r, g, b, alpha] = parseColor(VIVID[token.toLowerCase()] ?? token);
  let [L, a, bb] = rgbToLab([r, g, b]);
  const C = Math.hypot(a, bb);
  const accent = C >= 0.07;
  // Neutrals take the slate tint in dark mode: page slate-950, cards 900, borders 800.
  const hue = ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  const neutral = C < 0.003 || (C < 0.06 && hue >= 235 && hue <= 288);
  // Undo the light-mode softening of greys, so dark surfaces and captions keep their own scale.
  if (neutral && (kind === "bg" || kind === "border") && L > 0.849) L = Math.min(1, (L + 0.456) / 1.45);
  else if (neutral && kind === "text" && L > 0.47 && L < 0.506) L = 0.47 + (L - 0.47) / 0.106;
  const slate = (lightness, chroma) => format(labToRgbInGamut([lightness, chroma * -0.1, chroma * -0.995]), alpha);
  // Brand emerald uses the landing page's dark steps: 400 for text, 950 and 900 for tints.
  const emerald = C >= 0.018 && hue >= 155 && hue <= 175;
  if (emerald && kind === "text" && L < 0.93) return format([0, 212, 146], alpha);
  if (emerald && kind === "bg" && L >= 0.9) return format(L >= 0.965 ? [0, 44, 34] : [0, 79, 59], alpha);
  if (kind === "bg" && L >= 0.9 && C >= 0.01 && hue > 175 && hue <= 200) return format(L >= 0.965 ? [2, 47, 46] : [11, 79, 74], alpha); // teal tints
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
      if (neutral) return slate(clamp(0.279 + Math.max(0, 0.95 - L) * 0.6, 0.279, 0.8), 0.041);
      L2 = L >= 0.95 ? 0.33 : clamp(0.33 + (0.95 - L) * 0.6, 0.33, 0.8);
      k = 0.8;
      break;
    case "shadow":
      if (L < 0.5) return token; // real shadows stay dark
      return darken(token, "border");
    case "page":
      return slate(0.129, 0.042);
    default: // bg
      if (alpha < 1 && L < 0.5) return token; // dark scrims stay dark
      if (accent && L < 0.85) { L2 = clamp(L, 0.42, 0.62); break; }
      // Very light surfaces keep their relative order (white cards sit above the page);
      // anything below that band (chips, tints, dark fills) gets lighter with depth.
      if (neutral) return slate(L >= 0.975 ? 0.208 - (1 - L) * 0.6 : clamp(0.25 + (0.975 - L) * 0.9, 0.25, 0.92), 0.042);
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
const colorVars = new Set();
const darkVars = [];
const warnings = [];
const sources = FILES.map(({ src }) => {
  const from = path.join(root, "src/app", src);
  return postcss.parse(readFileSync(from, "utf8"), { from });
});

for (const source of sources) source.walkDecls((d) => {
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
function containerFor(rule, out) {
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

// Credit card artwork is dark with white text in both themes, so its colours are not converted.
const CARD_ARTWORK = /^\.card-visual(?:\.[\w-]+)?(?:::(?:before|after))?$/;

function mirrorRule(rule, out) {
  const skipped = inSkippedAtRule(rule);
  if (skipped) {
    rule.walkDecls((d) => { if (COLOR_TOKEN.test(d.value)) warnings.push(`colour inside @${skipped.name} kept as is: ${d.toString()}`); COLOR_TOKEN.lastIndex = 0; });
    return;
  }
  const keepColors = rule.selectors.every((selector) => CARD_ARTWORK.test(selector));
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
    decls.push(postcss.decl({ prop: d.prop, value: convertValue(d.value, keepColors ? "keep" : kind), important: d.important }));
  });
  if (!decls.length) return;
  const target = containerFor(rule, out);
  if (!target) return;
  // One rule per line, like the source files.
  for (const d of decls) d.raws.before = " ";
  target.append(postcss.rule({
    selectors: rule.selectors.map(prefix),
    raws: { between: " ", after: " ", semicolon: true },
  }).append(decls));
}

const outputs = sources.map((source) => {
  const out = postcss.root();
  source.walkRules((rule) => mirrorRule(rule, out));
  return out;
});

// Light-mode aliases so var(--x--kind) also resolves outside dark mode.
const lightAliases = [...colorVars].flatMap((n) => ["bg", "text", "border"].map((k) => `--${n}--${k}: var(--${n});`));
outputs[0].prepend(postcss.parse(`:root { ${lightAliases.join(" ")} }\n:root.dark { color-scheme: dark; ${darkVars.map((v) => `${v.prop}: ${v.value};`).join(" ")} }`));

outputs.forEach((out, index) => {
  const { src, out: file } = FILES[index];
  const header = `/* Generated by scripts/generate-dark-theme.mjs from ${src}. Do not edit by hand. */\n`;
  writeFileSync(path.join(root, "src/app", file), header + out.toResult().css.replace(/\n{3,}/g, "\n\n") + "\n");
  console.log(`${file}: ${out.nodes.length} top-level blocks written.`);
});
for (const w of warnings) console.warn("  note:", w);
