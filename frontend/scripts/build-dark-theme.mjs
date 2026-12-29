#!/usr/bin/env node
/**
 * Builds src/theme-dark.generated.css from the light theme rules in src/index.css.
 *
 * The dark dashboard look uses the same layout and palette as the light theme (rounded white-card structure, pastel
 * chips, solid pills), recoloured for a dark page. Every `:root[data-theme="light"] …` rule is copied to
 * `:root[data-theme="dark"][data-app] …` and its colours are swapped by context:
 *
 *   • on a pastel surface (lime, lavender, sky, mint, yellow, rose, red) nothing changes: ink text stays on pastel;
 *   • on a solid black surface (black pills, the one black tile) black and white swap: an off-white solid with ink text;
 *   • everywhere else white cards become dark surfaces, ink text becomes light text, hairlines become faint light lines
 *     and shadows get deeper.
 *
 * Colours go through `--dk-*` variables defined in src/theme-dark.css, so the look can be tuned there without
 * regenerating. Run after changing light theme rules:   node scripts/build-dark-theme.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '..', 'src', 'index.css');
const OUT = join(here, '..', 'src', 'theme-dark.generated.css');

const LIGHT = ':root[data-theme="light"]';
const DARK = ':root[data-theme="dark"][data-app]';

// Classes whose text sits on a pastel surface set by another rule (so the rule itself shows no pastel background).
const EXTRA_PASTEL = ['.kanban-card-title'];
// Selectors that switch something on or off per theme, not colours: never copied.
const SKIP_SELECTOR = /colors-(dark|light)|\.dark\b|is-dark|is-light/;

/* ── A small CSS reader: rules, @media / @supports blocks; anything else (keyframes, font-face) is skipped ── */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function matchBrace(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    const c = css[i];
    if (c === '"' || c === "'") { // skip strings
      const q = c;
      i += 1;
      while (i < css.length && css[i] !== q) { if (css[i] === '\\') i += 1; i += 1; }
    } else if (c === '{') depth += 1;
    else if (c === '}') { depth -= 1; if (depth === 0) return i; }
  }
  return css.length - 1;
}

function parse(css) {
  const nodes = [];
  let i = 0;
  while (i < css.length) {
    const brace = css.indexOf('{', i);
    const semi = css.indexOf(';', i);
    if (brace === -1) break;
    if (semi !== -1 && semi < brace && css.slice(i, semi).trim().startsWith('@')) { i = semi + 1; continue; } // @import
    const prelude = css.slice(i, brace).trim();
    const close = matchBrace(css, brace);
    const body = css.slice(brace + 1, close);
    if (prelude.startsWith('@media') || prelude.startsWith('@supports')) nodes.push({ at: prelude, children: parse(body) });
    else if (!prelude.startsWith('@')) nodes.push({ sel: prelude, body });
    i = close + 1;
  }
  return nodes;
}

function splitTop(text, sep) {
  const out = [];
  let depth = 0;
  let cur = '';
  let quote = '';
  for (const c of text) {
    if (quote) { cur += c; if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === '(' || c === '[') depth += 1;
    if (c === ')' || c === ']') depth -= 1;
    if (c === sep && depth === 0) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

const decls = (body) => splitTop(body, ';').map((d) => {
  const at = d.indexOf(':');
  return at === -1 ? null : { prop: d.slice(0, at).trim(), value: d.slice(at + 1).trim() };
}).filter((d) => d && d.prop);

/* ── Context of a rule: pastel, solid black, or plain ── */
const PASTEL = /var\(--c\b|var\(--tint-|var\(--tt-|var\(--color-primary|#e4f56c|#d7cefb|#cfe2f3|#d5eee1|#f6eba0|#f9dbe4|#eef9a0|#dfeea8|#d9d2f7|#c9dff2|#ef4444|#5b45d6|#8f7ff0|#7fb0dc|#ab9cf4|#8fbde8|#ebd15c|#6fcb98/i;
const INK = /#111114|#2e2e35|#1b1b20|#26262b|#3a3a42/i;
const isBgProp = (p) => p === 'background' || p === 'background-color' || p === 'background-image';

// A rule is a surface of its own only when it paints an opaque colour; a translucent overlay (a white badge on a pastel
// card) or `transparent` takes the context of whatever it sits on.
function ownContext(list) {
  const bg = list.filter((d) => isBgProp(d.prop)).map((d) => d.value).join(' ');
  if (!bg) return null;
  if (PASTEL.test(bg)) return 'pastel';
  if (INK.test(bg)) return 'ink';
  return /#[0-9a-f]{3,8}\b|var\(--/i.test(bg) ? 'plain' : null;
}

// "a .b:hover > .c.d::before" → compounds without pseudo parts, as class lists in written order: [['.b'], ['.c', '.d']]
function compounds(selector) {
  return selector.replace(LIGHT, '').trim().split(/\s*[>+~]\s*|\s+/).filter(Boolean)
    .map((part) => (part.replace(/::?[a-z-]+(\([^)]*\))?/gi, '').match(/\.[\w-]+/g) || []));
}

/* ── Colour swaps ── */
const HAIR = ['#ebebe6', '#e4e4de', '#e6e6e0', '#f0f0ec', '#efefeb', '#e8e8e3', '#efeff0'];
const SOFT = ['#fafaf8', '#f4f4f1', '#f6f6f3', '#f1f1ed', '#f3f3ef', '#f6f6f2', ...HAIR];
const kind = (prop) => {
  if (isBgProp(prop)) return 'bg';
  if (/^(border|outline)/.test(prop)) return 'line';
  if (/shadow|filter/.test(prop)) return 'shadow';
  return 'fg';
};
const rgbaRe = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/gi;
const round = (n) => Math.round(n * 1000) / 1000;

// Off-whites that aren't in the lists above (#fbfbf9, #f7f7f4, …): very light and nearly grey.
function nearWhite(hex) {
  const h = hex.replace('#', '');
  if (h.length !== 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return Math.min(r, g, b) >= 200 && Math.max(r, g, b) - Math.min(r, g, b) <= 14;
}
// Very pale pastels used as faint fills (a lime-tinted today column, pale lavender/sky discs): a faint glow of that pastel.
const PALE_PASTEL = {
  '#fbfdf0': 'rgba(228, 245, 108, 0.06)',
  '#eaf2fa': 'rgba(143, 189, 232, 0.14)',
  '#ece8fd': 'rgba(171, 156, 244, 0.16)',
  '#f3fac4': 'rgba(228, 245, 108, 0.12)',
};
// Off-white panels set back from the cards (the chat list, the open project's inner well): a shade darker than a card.
const SUNK = ['#fbfbf9', '#f7f7f4'];

function swapPlain(value, k) {
  let v = value.replace(rgbaRe, (m, r, g, b, a = '1') => {
    const alpha = Number(a);
    if (r === '17' && g === '17' && b === '20') {
      if (k === 'shadow') return `rgba(0, 0, 0, ${round(Math.min(0.75, alpha * 2.5 + 0.12))})`;
      return `rgba(244, 244, 241, ${round(alpha)})`;
    }
    if (r === '255' && g === '255' && b === '255') {
      if (k === 'shadow') return m;
      if (k === 'fg') return m;
      return `rgba(244, 244, 241, ${round(alpha * (k === 'line' ? 0.3 : 0.1))})`;
    }
    return m;
  });
  v = v.replace(/#[0-9a-f]{3,8}\b/gi, (hex) => {
    const h = hex.toLowerCase();
    if (k === 'fg') {
      if (['#111114', '#2a2a30', '#2e2e35', '#1b1b20'].includes(h)) return 'var(--dk-text)';
      if (['#3c3c44', '#54545c'].includes(h)) return 'var(--dk-sub)';
      if (['#6c6c74', '#74747d', '#8a8a92', '#62656f'].includes(h)) return 'var(--dk-muted)';
      if (['#b7b7bd'].includes(h)) return 'var(--dk-faint)';
      return hex;
    }
    if (h === '#ffffff' || h === '#fff') return k === 'shadow' || k === 'line' ? 'var(--dk-card)' : 'var(--dk-card)';
    if (h === '#111114' || h === '#2e2e35') return 'var(--dk-solid)';
    if (k === 'bg') {
      if (PALE_PASTEL[h]) return PALE_PASTEL[h];
      if (SOFT.includes(h)) return 'var(--dk-soft)';
      if (h === '#d9d9d2') return 'var(--dk-soft-2)';
      if (SUNK.includes(h)) return 'var(--dk-sunk)';
      if (nearWhite(h)) return 'var(--dk-soft)'; // other off-whites are hover / chip fills: a shade lighter than a card
    }
    if (k === 'line' || k === 'shadow') {
      if (h === '#d9d9d2') return 'var(--dk-line-strong)';
      if (HAIR.includes(h) || SOFT.includes(h) || nearWhite(h)) return 'var(--dk-line)';
    }
    return hex;
  });
  return v;
}

function swapInk(value) {
  return value
    .replace(rgbaRe, (m, r, g, b, a = '1') => (r === '255' && g === '255' && b === '255' ? `rgba(17, 17, 20, ${a})` : m))
    .replace(/#[0-9a-f]{3,8}\b/gi, (hex) => {
      const h = hex.toLowerCase();
      if (h === '#111114') return 'var(--dk-solid)';
      if (['#2e2e35', '#1b1b20', '#26262b', '#3a3a42'].includes(h)) return 'var(--dk-solid-hover)'; // black's hover shades
      if (h === '#ffffff' || h === '#fff') return 'var(--dk-on-solid)';
      return hex;
    });
}

/* ── Build ── */
const tree = parse(stripComments(readFileSync(SRC, 'utf8')));

// Pass 1: which class combinations are pastel or solid black surfaces (and which are plain cards).
const stems = new Map(EXTRA_PASTEL.map((c) => [c, 'pastel']));
const plainStems = new Set();
(function collect(nodes) {
  nodes.forEach((n) => {
    if (n.children) { collect(n.children); return; }
    if (!n.sel.includes(LIGHT)) return;
    const ctx = ownContext(decls(n.body));
    if (!ctx) return;
    splitTop(n.sel, ',').filter((s) => s.includes(LIGHT)).forEach((s) => {
      // Only a resting element counts as a surface: a hover or :first-child rule says nothing about the class at large.
      const lastRaw = s.trim().split(/\s*[>+~]\s*|\s+/).pop();
      if (/:[a-z]/i.test(lastRaw)) return;
      const last = compounds(s).pop();
      if (!last || !last.length) return;
      if (ctx === 'plain') plainStems.add(last.join(''));
      else stems.set(last.join(''), ctx);
    });
  });
}(tree));

// Pastel families: a card class that is always pastel (every tone of `.tf-ov-project` is a pastel card, and the bare
// class has no white background). Text classes named after it (`.tf-ov-project-sub`) sit on that pastel.
const pastelFamilies = new Set();
stems.forEach((ctx, key) => {
  if (ctx !== 'pastel') return;
  const base = (key.match(/\.[\w-]+/g) || [])[0];
  if (base && !plainStems.has(base) && !['.tone-', '.is-'].some((p) => base.startsWith(p))) pastelFamilies.add(base);
});

function inheritedContext(selector) {
  const parts = compounds(selector);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const classes = parts[i];
    if (classes.some((c) => pastelFamilies.has(c) || [...pastelFamilies].some((f) => c.startsWith(`${f}-`)))) return 'pastel';
    let best = null;
    let bestSize = 0;
    stems.forEach((ctx, key) => {
      const need = key.match(/\.[\w-]+/g) || [];
      if (need.length > bestSize && need.every((c) => classes.includes(c))) { best = ctx; bestSize = need.length; }
    });
    if (best) return best;
  }
  return 'plain';
}

let count = 0;
function emit(nodes, indent = '') {
  const out = [];
  nodes.forEach((n) => {
    if (n.children) {
      const inner = emit(n.children, `${indent}  `);
      if (inner.trim()) out.push(`${indent}${n.at} {\n${inner}${indent}}\n`);
      return;
    }
    if (!n.sel.includes(LIGHT)) return;
    const selectors = splitTop(n.sel, ',').map((s) => s.trim())
      .filter((s) => s.includes(LIGHT) && s !== LIGHT && !SKIP_SELECTOR.test(s));
    if (!selectors.length) return;
    const list = decls(n.body).filter((d) => !d.prop.startsWith('--') && d.prop !== 'color-scheme');
    if (!list.length) return;
    const own = ownContext(list);
    // Group selectors by the context they inherit, so one light rule can become several dark ones.
    const groups = new Map();
    selectors.forEach((s) => {
      const ctx = own && own !== 'plain' ? own : (own === 'plain' ? 'plain' : inheritedContext(s));
      if (!groups.has(ctx)) groups.set(ctx, []);
      groups.get(ctx).push(s.replace(LIGHT, DARK));
    });
    groups.forEach((sels, ctx) => {
      const lines = list.map(({ prop, value }) => {
        const v = ctx === 'pastel' ? value : ctx === 'ink' ? swapInk(value) : swapPlain(value, kind(prop));
        return `${indent}  ${prop}: ${v};`;
      });
      // A pastel surface keeps ink text in the dark theme too (in the light theme ink was simply inherited).
      // (Not on the saturated ones, purple and red, which carry white text.)
      const bg = list.filter((d) => isBgProp(d.prop)).map((d) => d.value).join(' ');
      const saturated = /#5b45d6|#ef4444|#8f7ff0|#7fb0dc|var\(--color-primary/i.test(bg) && !/var\(--tint-|#e4f56c|#d7cefb|#cfe2f3|#d5eee1|#f6eba0|#f9dbe4/i.test(bg);
      if (own === 'pastel' && !saturated && !list.some((d) => d.prop === 'color')) lines.push(`${indent}  color: var(--dk-on-pastel);`);
      const body = lines.join('\n');
      out.push(`${indent}${sels.join(',\n' + indent)} {\n${body}\n${indent}}\n`);
      count += 1;
    });
  });
  return out.join('');
}

const header = `/* GENERATED by scripts/build-dark-theme.mjs from the light theme rules in index.css. Do not edit by hand:
 * change the light rules (or the --dk-* colours in theme-dark.css) and run  node scripts/build-dark-theme.mjs */\n\n`;
writeFileSync(OUT, header + emit(tree));
console.log(`theme-dark.generated.css: ${count} rules`);
