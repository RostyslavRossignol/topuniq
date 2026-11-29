// Rebus Studio — модель проєкту, п'ять композицій, побудова сцени та рендер на Canvas.
// Усі координати — у пікселях експорту (наприклад 1080×1080); прев'ю лише масштабує сцену.
import { concept, tokenize } from './lexicon.js';
import { drawIcon, iconExists } from './icons.js';

// ———————————————————— Довідники ————————————————————
export const FONTS = [
  { id: 'inter', name: 'Inter', stack: "Inter, system-ui, 'Segoe UI', Roboto, sans-serif", web: 'Inter' },
  { id: 'system', name: 'Системний (system-ui)', stack: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" },
  { id: 'georgia', name: 'Georgia — із засічками', stack: "Georgia, 'Times New Roman', Times, serif" },
  { id: 'times', name: 'Times New Roman', stack: "'Times New Roman', Times, serif" },
  { id: 'courier', name: 'Courier New — моноширинний', stack: "'Courier New', Courier, 'Liberation Mono', monospace" },
  { id: 'impact', name: 'Impact — плакатний', stack: "Impact, Haettenschweiler, 'Arial Narrow Bold', 'Arial Black', sans-serif", fixedWeight: 400 },
  { id: 'arialblack', name: 'Arial Black', stack: "'Arial Black', 'Arial Bold', Gadget, Arial, sans-serif", fixedWeight: 900 },
  { id: 'trebuchet', name: 'Trebuchet MS', stack: "'Trebuchet MS', 'Segoe UI', Tahoma, sans-serif" },
  { id: 'verdana', name: 'Verdana', stack: 'Verdana, Geneva, Tahoma, sans-serif' },
  { id: 'comic', name: 'Comic — рукописний', stack: "'Comic Sans MS', 'Comic Neue', 'Chalkboard SE', 'Comic Sans', 'Segoe Print', cursive" },
];
const EMOJI_FALLBACK = "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', 'Segoe UI Symbol'";
export const EMOJI_STACK = `${EMOJI_FALLBACK}, sans-serif`;

export const WEIGHTS = [
  [400, 'Regular 400'], [500, 'Medium 500'], [600, 'SemiBold 600'], [700, 'Bold 700'], [800, 'ExtraBold 800'], [900, 'Black 900'],
];

export const SIZE_PRESETS = [
  { id: '1080x1080', w: 1080, h: 1080, name: 'Квадрат 1:1 — 1080×1080' },
  { id: '1080x1350', w: 1080, h: 1350, name: 'Портрет 4:5 — 1080×1350' },
  { id: '1080x1920', w: 1080, h: 1920, name: 'Stories 9:16 — 1080×1920' },
  { id: '1200x628', w: 1200, h: 628, name: 'Банер 1.91:1 — 1200×628' },
  { id: 'custom', name: 'Власний розмір…' },
];
export const MAX_SIDE = 4096;
export const MIN_SIDE = 64;

export const PALETTES = [
  { id: 'violet', name: 'Фіолет', bg: { type: 'gradient', c1: '#1e1b4b', c2: '#6d28d9', angle: 135 }, text: '#ffffff', icon: '#f9a8d4', accent: '#f472b6' },
  { id: 'coffee', name: 'Кава з молоком', bg: { type: 'solid', c1: '#f4ece1', c2: '#e7d5bf', angle: 90 }, text: '#3b2416', icon: '#b45309', accent: '#c2410c' },
  { id: 'mono', name: 'Мінімал', bg: { type: 'solid', c1: '#ffffff', c2: '#f1f5f9', angle: 90 }, text: '#0f172a', icon: '#0f172a', accent: '#7c3aed' },
  { id: 'neon', name: 'Неон', bg: { type: 'solid', c1: '#0b0b10', c2: '#18181b', angle: 90 }, text: '#f4f4f5', icon: '#22d3ee', accent: '#a3e635' },
  { id: 'sunset', name: 'Захід сонця', bg: { type: 'gradient', c1: '#f97316', c2: '#db2777', angle: 120 }, text: '#fff7ed', icon: '#ffffff', accent: '#fde047' },
  { id: 'mint', name: 'М’ята', bg: { type: 'solid', c1: '#e6f7ef', c2: '#c7f0dc', angle: 90 }, text: '#053b2f', icon: '#059669', accent: '#f43f5e' },
  { id: 'ocean', name: 'Океан', bg: { type: 'gradient', c1: '#0ea5e9', c2: '#1e3a8a', angle: 160 }, text: '#ffffff', icon: '#e0f2fe', accent: '#fbbf24' },
  { id: 'lemon', name: 'Лимон', bg: { type: 'solid', c1: '#fde047', c2: '#facc15', angle: 90 }, text: '#111827', icon: '#111827', accent: '#dc2626' },
];

export const SWATCHES = ['#ffffff', '#0f172a', '#7c3aed', '#ec4899', '#f97316', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#ef4444', '#a16207', '#64748b'];

export const LAYOUTS = [
  { id: 'inline', name: 'Рядок', hint: 'Символи замість слів', pref: 'icon' },
  { id: 'tiles', name: 'Плитки', hint: 'Піктограма над словом', pref: 'icon' },
  { id: 'big', name: 'Великі символи', hint: 'З дрібними підписами', pref: 'emoji' },
  { id: 'poster', name: 'Постер', hint: 'Слова стовпчиком', pref: 'icon' },
  { id: 'sticker', name: 'Стікери', hint: 'Бейджі з символами', pref: 'emoji' },
];

export const fontById = (id) => FONTS.find((f) => f.id === id) || FONTS[0];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ———————————————————— Кольори ————————————————————
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return { r: 0, g: 0, b: 0 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
export function rgba(hex, a) { const { r, g, b } = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; }
function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function onColor(hex) { return luminance(hex) > 0.42 ? '#111111' : '#ffffff'; }
export const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));

function roleColor(role, st) {
  switch (role) {
    case 'text': return st.text;
    case 'icon': return st.icon;
    case 'accent': return st.accent;
    case 'muted': return rgba(st.text, 0.66);
    case 'tile': return rgba(st.text, 0.09);
    case 'tileLine': return rgba(st.text, 0.3);
    case 'accentSoft': return rgba(st.accent, 0.18);
    case 'onAccent': return onColor(st.accent);
    default: return isHex(role) ? role : st.text;
  }
}

// ———————————————————— Проєкт ————————————————————
export function defaultStyle() {
  const p = PALETTES[0];
  return {
    font: 'inter', weight: 800, sizePct: 100, tracking: -10, textCase: 'auto',
    text: p.text, icon: p.icon, accent: p.accent, stroke: 2,
    bg: { type: p.bg.type, c1: p.bg.c1, c2: p.bg.c2, angle: p.bg.angle, image: null, dim: 35 },
    padding: 8, spacing: 100, align: 'center', palette: p.id,
  };
}

export function newProject(phrase = 'Час — гроші') {
  return {
    app: 'topuniq-rebus', version: 1, id: null, name: '',
    phrase, tokens: tokenize(phrase), symbolMode: 'mix', caption: true, layout: 0,
    canvas: { preset: '1080x1080', w: 1080, h: 1080 },
    style: defaultStyle(),
    edits: {},
  };
}

const str = (v, max = 200, d = '') => (typeof v === 'string' ? v.slice(0, max) : d);
const numIn = (v, a, b, d) => (Number.isFinite(+v) ? clamp(+v, a, b) : d);
function cleanSym(s) {
  if (!s || typeof s !== 'object') return null;
  if (!['icon', 'emoji', 'none'].includes(s.kind)) return null;
  return { kind: s.kind, value: str(s.value, 64) };
}
function cleanOv(o) {
  if (!o || typeof o !== 'object') return null;
  const r = {};
  if (o.dx != null) r.dx = numIn(o.dx, -20000, 20000, 0);
  if (o.dy != null) r.dy = numIn(o.dy, -20000, 20000, 0);
  if (o.k != null) r.k = numIn(o.k, 0.05, 20, 1);
  if (o.rot != null) r.rot = numIn(o.rot, -360, 360, 0);
  if (o.text != null) r.text = str(o.text, 300);
  if (o.sym != null) { const s = cleanSym(o.sym); if (s) r.sym = s; }
  if (o.color != null && isHex(o.color)) r.color = o.color;
  if (o.z != null) r.z = numIn(o.z, -1e7, 1e7, 0);
  if (o.hidden) r.hidden = true;
  return r;
}
function cleanExtra(x) {
  if (!x || typeof x !== 'object' || !['text', 'icon', 'emoji'].includes(x.type)) return null;
  const r = { id: str(x.id, 40) || Math.random().toString(36).slice(2, 9), type: x.type, x: numIn(x.x, -20000, 20000, 0), y: numIn(x.y, -20000, 20000, 0), z: numIn(x.z, -1e7, 1e7, 100000), rot: numIn(x.rot, -360, 360, 0) };
  if (x.type === 'text') { r.text = str(x.text, 300, 'Текст'); r.size = numIn(x.size, 4, 4000, 80); r.role = str(x.role, 16, 'text'); if (x.weight != null) r.weight = numIn(x.weight, 100, 900, 700); r.align = ['left', 'center', 'right'].includes(x.align) ? x.align : 'center'; }
  if (x.type === 'icon') { r.name = str(x.name, 64, 'star'); r.size = numIn(x.size, 4, 4000, 160); r.role = str(x.role, 16, 'icon'); }
  if (x.type === 'emoji') { r.char = str(x.char, 32, '⭐'); r.size = numIn(x.size, 4, 4000, 160); }
  return r;
}

/** Перевіряє та нормалізує проєкт з JSON (стійко до пошкоджених/чужих файлів). */
export function sanitizeProject(raw) {
  if (!raw || typeof raw !== 'object' || raw.app !== 'topuniq-rebus') throw new Error('Це не проєкт Rebus Studio');
  const p = newProject(str(raw.phrase, 80, ''));
  p.id = str(raw.id, 60) || null;
  p.name = str(raw.name, 80);
  if (Array.isArray(raw.tokens)) {
    p.tokens = raw.tokens.slice(0, 40).filter((t) => t && typeof t === 'object').map((t) => ({
      text: str(t.text, 80), core: str(t.core, 80), kind: ['word', 'punct', 'emoji'].includes(t.kind) ? t.kind : 'word',
      concept: Number.isInteger(t.concept) && concept(t.concept) ? t.concept : null, stop: !!t.stop, pick: cleanSym(t.pick),
    }));
  }
  p.symbolMode = ['mix', 'icon', 'emoji'].includes(raw.symbolMode) ? raw.symbolMode : 'mix';
  p.caption = raw.caption !== false;
  p.layout = Number.isInteger(raw.layout) ? clamp(raw.layout, 0, LAYOUTS.length - 1) : 0;
  const c = raw.canvas || {};
  const preset = SIZE_PRESETS.find((s) => s.id === c.preset) ? c.preset : 'custom';
  p.canvas = { preset, w: Math.round(numIn(c.w, MIN_SIDE, MAX_SIDE, 1080)), h: Math.round(numIn(c.h, MIN_SIDE, MAX_SIDE, 1080)) };
  const s = raw.style || {};
  const d = p.style;
  const bg = s.bg || {};
  p.style = {
    font: FONTS.some((f) => f.id === s.font) ? s.font : d.font,
    weight: numIn(s.weight, 100, 900, d.weight),
    sizePct: numIn(s.sizePct, 30, 250, d.sizePct),
    tracking: numIn(s.tracking, -80, 400, d.tracking),
    textCase: ['auto', 'asis', 'upper'].includes(s.textCase) ? s.textCase : d.textCase,
    text: isHex(s.text) ? s.text : d.text,
    icon: isHex(s.icon) ? s.icon : d.icon,
    accent: isHex(s.accent) ? s.accent : d.accent,
    stroke: numIn(s.stroke, 0.5, 4, d.stroke),
    bg: {
      type: ['solid', 'gradient', 'transparent', 'image'].includes(bg.type) ? bg.type : d.bg.type,
      c1: isHex(bg.c1) ? bg.c1 : d.bg.c1, c2: isHex(bg.c2) ? bg.c2 : d.bg.c2,
      angle: numIn(bg.angle, 0, 360, d.bg.angle), image: str(bg.image, 60) || null, dim: numIn(bg.dim, 0, 90, d.bg.dim),
    },
    padding: numIn(s.padding, 0, 25, d.padding),
    spacing: numIn(s.spacing, 30, 250, d.spacing),
    align: ['left', 'center', 'right'].includes(s.align) ? s.align : d.align,
    palette: str(s.palette, 20) || null,
  };
  p.edits = {};
  if (raw.edits && typeof raw.edits === 'object') {
    for (let i = 0; i < LAYOUTS.length; i++) {
      const e = raw.edits[i];
      if (!e || typeof e !== 'object') continue;
      const ov = {};
      if (e.ov && typeof e.ov === 'object') {
        for (const [k, v] of Object.entries(e.ov).slice(0, 300)) { const o = cleanOv(v); if (o && /^[a-z]{1,8}[\w-]{0,40}$/i.test(k)) ov[k] = o; }
      }
      const extras = Array.isArray(e.extras) ? e.extras.slice(0, 80).map(cleanExtra).filter(Boolean) : [];
      p.edits[i] = { ov, extras };
    }
  }
  return p;
}

// ———————————————————— Вимірювання тексту ————————————————————
const MC = document.createElement('canvas').getContext('2d');
const HAS_LS = 'letterSpacing' in MC;
const R = 100;
let mcache = new Map();
let capCache = new Map();
let emojiCache = new Map();
export function clearMeasureCache() { mcache = new Map(); capCache = new Map(); emojiCache = new Map(); }

export function fontCss(fontId, weight, size) {
  const f = fontById(fontId);
  return `${f.fixedWeight || weight} ${size}px ${f.stack}, ${EMOJI_FALLBACK}`;
}

/** Метрики рядка при розмірі шрифту 1 (ширина без «хвостового» інтервалу). */
function measure1(text, fontId, weight, tracking) {
  const key = `${fontId}|${weight}|${tracking}|${text}`;
  let m = mcache.get(key);
  if (m) return m;
  MC.font = fontCss(fontId, weight, R);
  if (HAS_LS) MC.letterSpacing = `${tracking * R}px`;
  const mm = MC.measureText(text);
  let w = mm.width;
  const n = [...text].length;
  if (HAS_LS) { if (n) w -= tracking * R; } else if (n > 1) w += tracking * R * (n - 1);
  if (HAS_LS) MC.letterSpacing = '0px';
  m = { w: Math.max(0, w) / R, asc: (mm.actualBoundingBoxAscent || 0) / R, desc: (mm.actualBoundingBoxDescent || 0) / R };
  mcache.set(key, m);
  return m;
}

function capRatio(fontId, weight) {
  const key = `${fontId}|${weight}`;
  if (!capCache.has(key)) {
    const m = measure1('HНЕ', fontId, weight, 0);
    capCache.set(key, m.asc > 0.3 && m.asc < 1.2 ? m.asc : 0.72);
  }
  return capCache.get(key);
}

function emojiMetrics(ch) {
  if (emojiCache.has(ch)) return emojiCache.get(ch);
  MC.font = `${R}px ${EMOJI_STACK}`;
  MC.textAlign = 'left';
  const m = MC.measureText(ch);
  const w = (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || 0) || m.width || R;
  const h = (m.actualBoundingBoxAscent || 0) + (m.actualBoundingBoxDescent || 0) || R;
  const r = { scale: 1 / Math.max(w / R, h / R, 0.5), cx: ((m.actualBoundingBoxRight || 0) - (m.actualBoundingBoxLeft || 0)) / 2 / R, cy: ((m.actualBoundingBoxAscent || 0) - (m.actualBoundingBoxDescent || 0)) / 2 / R };
  emojiCache.set(ch, r);
  return r;
}

function textGeom(e) {
  const lines = String(e.text ?? '').split('\n');
  const lh = 1.2 * e.size;
  const cap = capRatio(e.font, e.weight) * e.size;
  const ms = lines.map((l) => measure1(l || ' ', e.font, e.weight, e.tracking));
  const widths = ms.map((m, i) => (lines[i] ? m.w * e.size : 0));
  const w = Math.max(0.25 * e.size, ...widths);
  const n = lines.length;
  const b0 = -((n - 1) * lh) / 2 + cap / 2;
  const top = b0 - Math.max(ms[0].asc * e.size, cap);
  const bottom = b0 + (n - 1) * lh + Math.max(ms[n - 1].desc * e.size, 0.08 * e.size);
  return { lines, widths, w, lh, b0, top, bottom };
}

function badgeGeom(e) {
  const h = e.h;
  const ts = 0.4 * h;
  const text = e.text || '';
  const tw = text ? measure1(text, e.font, e.weight, e.tracking).w * ts : 0;
  const pad = 0.36 * h, inset = 0.12 * h, d = h - 2 * inset, gap = 0.17 * h;
  const hasSym = !!e.sym;
  let w;
  if (hasSym && text) w = inset + d + gap + tw + pad;
  else if (hasSym) w = h;
  else w = pad + tw + pad;
  return { w: Math.max(w, h), h, ts, tw, pad, inset, d, gap, hasSym };
}

// ———————————————————— Допоміжні для композицій ————————————————————
const sum = (a) => a.reduce((x, y) => x + y, 0);

/** Розбиття послідовності ширин на n рядків з мінімальною найширшою лінією. Повертає [[from, to), ...]. */
function partition(widths, gap, n) {
  const m = widths.length;
  if (n >= m) return widths.map((_, i) => [i, i + 1]);
  if (n <= 1) return [[0, m]];
  const pre = [0];
  widths.forEach((w, i) => pre.push(pre[i] + w));
  const lw = (a, b) => pre[b] - pre[a] + gap * (b - a - 1);
  const best = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  const cut = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  best[0][0] = 0;
  for (let k = 1; k <= n; k++) {
    for (let i = 1; i <= m; i++) {
      for (let j = k - 1; j < i; j++) {
        const v = Math.max(best[k - 1][j], lw(j, i));
        if (v < best[k][i]) { best[k][i] = v; cut[k][i] = j; }
      }
    }
  }
  const parts = [];
  let i = m;
  for (let k = n; k >= 1; k--) { const j = cut[k][i]; parts.unshift([j, i]); i = j; }
  return parts.filter(([a, b]) => b > a);
}

/** Підбирає кількість рядків і розмір F, щоб блок заповнив рамку boxW×boxH. */
function fitFlow(widths, gap, pitch, lineH, boxW, boxH, maxF, maxLines = 8, lineGain = 1.04) {
  let best = null;
  const m = widths.length;
  for (let n = 1; n <= Math.min(m, maxLines); n++) {
    const parts = partition(widths, gap, n);
    const maxW = Math.max(...parts.map(([a, b]) => sum(widths.slice(a, b)) + gap * (b - a - 1)));
    const hU = (parts.length - 1) * pitch + lineH;
    const F = Math.min(boxW / Math.max(maxW, 0.01), boxH / hU, maxF);
    if (!best || F > best.F * lineGain) best = { F, parts };
  }
  return best;
}

function lineWidth(widths, gap, [a, b]) { return sum(widths.slice(a, b)) + gap * (b - a - 1); }

function startX(L, w) {
  if (L.align === 'left') return L.x0;
  if (L.align === 'right') return L.x1 - w;
  return (L.W - w) / 2;
}

function distribute(n, rows) {
  const base = Math.floor(n / rows), extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Групує токени: службові слова приєднуються до наступного, розділові знаки — відкидаються. */
function groupTokens(tokens, { shortJoin = false } = {}) {
  const out = [];
  let pend = [];
  const hasSym = (t) => t && (t.kind === 'emoji' || t.concept != null || (t.pick && t.pick.kind !== 'none'));
  tokens.forEach((t, i) => {
    if (t.kind === 'punct') return;
    // Емодзі одразу після слова без символу (і не перед іншим словом) доповнює це слово: «каву ☕».
    if (t.kind === 'emoji' && out.length && !pend.length) {
      const prev = tokens[i - 1], next = tokens[i + 1];
      const g = out[out.length - 1];
      if (prev && prev.kind === 'word' && g.idxs.includes(i - 1) && !hasSym(prev) && !(next && next.kind === 'word')) {
        g.idxs.push(i);
        g.main = i;
        return;
      }
    }
    const free = t.kind === 'word' && t.concept == null && !(t.pick && t.pick.kind !== 'none');
    if (free && (t.stop || (shortJoin && t.core.length <= 2))) { pend.push(i); return; }
    out.push({ main: i, idxs: [...pend, i] });
    pend = [];
  });
  if (pend.length) {
    if (out.length) out[out.length - 1].idxs.push(...pend);
    else out.push({ main: pend[0], idxs: pend });
  }
  for (const g of out) g.label = g.idxs.map((j) => tokens[j].core || '').filter(Boolean).join(' ');
  return out;
}

export function symbolFor(token, mode, pref) {
  if (!token) return null;
  if (token.pick) return token.pick.kind === 'none' ? null : token.pick;
  if (token.kind === 'emoji') return { kind: 'emoji', value: token.text };
  if (token.concept == null) return null;
  const c = concept(token.concept);
  if (!c) return null;
  const want = mode === 'mix' ? pref : mode;
  const hasIcon = !!c.icon && iconExists(c.icon);
  if (want === 'emoji' && c.emoji) return { kind: 'emoji', value: c.emoji };
  if (hasIcon) return { kind: 'icon', value: c.icon };
  if (c.emoji) return { kind: 'emoji', value: c.emoji };
  return null;
}

const textEl = (key, text, x, y, size, role, extra = {}) => ({ key, type: 'text', text, x, y, size, role, align: 'center', ...extra });
function symEl(key, sym, x, y, size, role = 'icon') {
  return sym.kind === 'icon' ? { key, type: 'icon', name: sym.value, x, y, size, role } : { key, type: 'emoji', char: sym.value, x, y, size };
}

function makeLayoutCtx(project, li) {
  const { w: W, h: H } = project.canvas;
  const st = project.style;
  const s = Math.min(W, H);
  const pad = (s * clamp(st.padding, 0, 25)) / 100;
  const L = {
    W, H, s, sa: Math.min(Math.sqrt(W * H), s * 1.35), pad, x0: pad, y0: pad, x1: W - pad, y1: H - pad, cw: W - 2 * pad, ch: H - 2 * pad,
    st, tokens: project.tokens || [], phrase: String(project.phrase || '').trim(), caption: !!project.caption,
    spacing: clamp(st.spacing, 30, 250) / 100, sizeK: clamp(st.sizePct, 30, 250) / 100, align: st.align,
    font: st.font, weight: st.weight, tracking: st.tracking / 1000,
  };
  L.tw = (text, weight = null, trackAdd = 0) => measure1(text, L.font, weight ?? L.weight, L.tracking + trackAdd).w;
  L.cap = (weight = null) => capRatio(L.font, weight ?? L.weight);
  L.tc = (text, autoUpper) => (st.textCase === 'upper' || (st.textCase === 'auto' && autoUpper) ? String(text).toLocaleUpperCase('uk-UA') : String(text));
  L.sym = (t) => symbolFor(t, project.symbolMode, LAYOUTS[li].pref);
  return L;
}

/** Підпис з оригінальною фразою + акцентна риска. Повертає висоту, яку треба зарезервувати знизу. */
function captionBlock(L, els) {
  if (!L.caption || !L.phrase) return 0;
  const s = L.s;
  const W500 = 500;
  const track = 0.01;
  const words = L.phrase.split(/\s+/);
  const space = L.tw(' ', W500, track);
  const ww = words.map((w) => L.tw(w, W500, track));
  let size = clamp(L.sa * 0.033, 11, 96);
  let parts;
  for (let n = 1; n <= Math.min(3, words.length); n++) {
    parts = partition(ww, space, n);
    const maxW = Math.max(...parts.map((p) => lineWidth(ww, space, p))) * size;
    if (maxW <= L.cw) break;
  }
  const maxW = Math.max(...parts.map((p) => lineWidth(ww, space, p))) * size;
  if (maxW > L.cw) size *= L.cw / maxW;
  const lines = parts.map(([a, b]) => words.slice(a, b).join(' '));
  const blockW = Math.min(L.cw, maxW);
  const lh = 1.2 * size;
  const capH = L.cap(W500) * size;
  const blockH = (lines.length - 1) * lh + capH;
  const cy = L.y1 - 0.25 * size - blockH / 2;
  els.push(textEl('cap', lines.join('\n'), startX(L, blockW) + blockW / 2, cy, size, 'muted', { weight: W500, trackAdd: track, align: L.align }));
  const barW = 0.06 * s, barH = Math.max(2, 0.0075 * s);
  const barY = cy - blockH / 2 - 0.045 * s;
  els.push({ key: 'capbar', type: 'shape', x: startX(L, barW) + barW / 2, y: barY, w: barW, h: barH, radius: 0.5, fill: 'accent' });
  return L.y1 - barY + 0.06 * s;
}

// ———————————————————— П'ять композицій ————————————————————
const SYM_W = 1.16;
const PUNCT_K = 0.62;

// 1) Рядок: слова зі словника замінені символами, текст переноситься збалансовано.
function buildInline(L) {
  const els = [];
  const capR = captionBlock(L, els);
  const bh = L.y1 - capR - L.y0;
  const items = [];
  L.tokens.forEach((t, i) => {
    const sym = L.sym(t);
    if (sym) items.push({ i, sym, w: SYM_W });
    else {
      const text = L.tc(t.text, false);
      const k = t.kind === 'punct' ? PUNCT_K : 1;
      items.push({ i, text, k, w: L.tw(text) * k });
    }
  });
  if (!items.length) return els;
  const widths = items.map((x) => x.w);
  const gap = 0.3 * L.spacing, pitch = 1.34 * L.spacing, lineH = SYM_W;
  // Для ребуса один рядок читається найкраще; на високих полотнах дозволяємо перенос охочіше.
  const fit = fitFlow(widths, gap, pitch, lineH, L.cw, bh, 0.28 * L.sa, 7, bh > L.cw * 1.25 ? 1.1 : 1.4);
  const F = fit.F * L.sizeK;
  const totalH = ((fit.parts.length - 1) * pitch + lineH) * F;
  const top = L.y0 + (bh - totalH) / 2;
  fit.parts.forEach((part, r) => {
    const lw = lineWidth(widths, gap, part) * F;
    let x = startX(L, lw);
    const cy = top + r * pitch * F + (lineH * F) / 2;
    for (let k = part[0]; k < part[1]; k++) {
      const it = items[k];
      const w = it.w * F;
      if (it.sym) els.push(symEl('s' + it.i, it.sym, x + w / 2, cy, SYM_W * F, 'icon'));
      else els.push(textEl('w' + it.i, it.text, x + w / 2, cy, F * it.k, it.k < 1 ? 'muted' : 'text', it.k < 1 ? { weight: 400 } : {}));
      x += w + gap * F;
    }
  });
  return els;
}

// 2) Плитки: кожне слово — картка, піктограма над словом.
function buildTiles(L) {
  const els = [];
  const capR = captionBlock(L, els);
  const groups = groupTokens(L.tokens);
  const n = groups.length;
  if (!n) return els;
  const bh = L.y1 - capR - L.y0;
  const g = 0.085 * L.spacing;
  let best = null;
  for (let r = 1; r <= n; r++) {
    const c = Math.ceil(n / r);
    const T = Math.min(L.cw / (c + (c - 1) * g), bh / (r + (r - 1) * g));
    if (!best || T > best.T * 1.001) best = { r, T };
  }
  const T = Math.min(best.T, 0.48 * L.s) * L.sizeK;
  const rows = distribute(n, best.r);
  const totalH = best.r * T + (best.r - 1) * g * T;
  let y = L.y0 + (bh - totalH) / 2 + T / 2;
  let k = 0;
  for (const cnt of rows) {
    const rw = cnt * T + (cnt - 1) * g * T;
    let x = startX(L, rw) + T / 2;
    for (let j = 0; j < cnt; j++, k++) {
      const gr = groups[k];
      const i = gr.main;
      const sym = L.sym(L.tokens[i]);
      const label = L.tc(gr.label, false);
      els.push({ key: 't' + i, type: 'shape', x, y, w: T, h: T, radius: 0.2, fill: sym ? 'tile' : null, line: sym ? null : 'tileLine', lineW: Math.max(1, 0.012 * T) });
      if (sym && label) {
        els.push(symEl('s' + i, sym, x, y - 0.1 * T, 0.46 * T, 'icon'));
        const size = Math.min(0.135 * T, (0.8 * T) / Math.max(0.05, L.tw(label)));
        els.push(textEl('w' + i, label, x, y + 0.3 * T, size, 'text'));
      } else if (sym) {
        els.push(symEl('s' + i, sym, x, y, 0.58 * T, 'icon'));
      } else {
        const size = Math.min(0.3 * T, (0.8 * T) / Math.max(0.05, L.tw(label)));
        els.push(textEl('w' + i, label, x, y, size, 'text'));
      }
      x += T + g * T;
    }
    y += T + g * T;
  }
  return els;
}

// 3) Великі символи з дрібними підписами; решта слів — сполучники між ними.
function buildBig(L) {
  const els = [];
  const capR = captionBlock(L, els);
  const bh = L.y1 - capR - L.y0;
  const LBL = 0.13, LBL_GAP = 0.17, LBL_TRACK = 0.14, WORD = 0.44;
  const items = [];
  L.tokens.forEach((t, i) => {
    const sym = L.sym(t);
    if (sym) {
      const label = t.kind === 'emoji' ? '' : L.tc(t.core || t.text, true);
      const lw = label ? L.tw(label, 700, LBL_TRACK) * LBL : 0;
      items.push({ i, sym, label, w: Math.max(1, lw) });
    } else {
      const text = L.tc(t.text, false);
      items.push({ i, text, w: L.tw(text) * WORD });
    }
  });
  if (!items.length) return els;
  const hasLabels = items.some((x) => x.label);
  const lineH = hasLabels ? 1 + LBL_GAP + LBL * 0.8 : 1;
  const widths = items.map((x) => x.w);
  const gap = 0.3 * L.spacing, pitch = lineH + 0.34 * L.spacing;
  const fit = fitFlow(widths, gap, pitch, lineH, L.cw, bh, 0.4 * L.sa, 6, 1.15);
  const F = fit.F * L.sizeK;
  const totalH = ((fit.parts.length - 1) * pitch + lineH) * F;
  const top = L.y0 + (bh - totalH) / 2;
  const capL = L.cap(700);
  fit.parts.forEach((part, r) => {
    const lw = lineWidth(widths, gap, part) * F;
    let x = startX(L, lw);
    const rowTop = top + r * pitch * F;
    for (let k = part[0]; k < part[1]; k++) {
      const it = items[k];
      const w = it.w * F;
      const cx = x + w / 2;
      if (it.sym) {
        els.push(symEl('s' + it.i, it.sym, cx, rowTop + F / 2, F, 'icon'));
        if (it.label) els.push(textEl('c' + it.i, it.label, cx, rowTop + F + LBL_GAP * F + (capL * LBL * F) / 2, LBL * F, 'accent', { weight: 700, trackAdd: LBL_TRACK }));
      } else {
        els.push(textEl('w' + it.i, it.text, cx, rowTop + F / 2, WORD * F, 'text'));
      }
      x += w + gap * F;
    }
  });
  return els;
}

// 4) Постер: слова стовпчиком, кожен рядок підібраний по ширині, піктограма поруч зі словом.
function buildPoster(L) {
  const els = [];
  const capR = captionBlock(L, els);
  // На високих полотнах (Stories) кожне слово — окремий рядок, щоб заповнити висоту.
  const tall = L.ch > L.cw * 1.3;
  const groups = groupTokens(L.tokens, { shortJoin: !tall });
  if (!groups.length) return els;
  const ICON = 0.92, IGAP = 0.16, TGAP = 0.26;
  const tokenW = (j) => {
    const t = L.tokens[j];
    const word = t.kind === 'emoji' ? '' : L.tc(t.core || t.text, true);
    const sym = L.sym(t);
    const ww = word ? L.tw(word) : 0;
    return { j, word, sym, ww, w: ww + (sym ? (word ? IGAP : 0) + ICON : 0) };
  };
  const gW = groups.map((g) => { const parts = g.idxs.map(tokenW); return { parts, w: sum(parts.map((p) => p.w)) + TGAP * (parts.length - 1) }; });
  let lines;
  if (gW.length <= (tall ? 7 : 5)) lines = gW.map((g) => [g]);
  else {
    const n = Math.min(tall ? 8 : 6, Math.ceil(gW.length / 2));
    lines = partition(gW.map((g) => g.w), TGAP, n).map(([a, b]) => gW.slice(a, b));
  }
  const lineItems = lines.map((gs) => gs.flatMap((g) => g.parts));
  const unitW = lineItems.map((parts) => sum(parts.map((p) => p.w)) + TGAP * (parts.length - 1));
  const bar = Math.max(3, 0.014 * L.s), barGap = 0.06 * L.s;
  const bh = L.y1 - capR - L.y0 - bar - barGap;
  const capR1 = L.cap();
  let f = unitW.map((w) => L.cw / Math.max(0.05, w));
  const sorted = f.slice().sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  f = f.map((v) => Math.min(v, 1.35 * med, 0.36 * L.sa));
  const heightOf = (fs) => sum(fs.map((v) => v * capR1)) + sum(fs.slice(1).map((v, i) => 0.3 * L.spacing * Math.min(v, fs[i])));
  let total = heightOf(f);
  if (total > bh) { const k = bh / total; f = f.map((v) => v * k); }
  f = f.map((v) => v * L.sizeK);
  total = heightOf(f);
  let y = L.y0 + bar + barGap + Math.max(0, (bh - total) / 2);
  const blockW = Math.max(...unitW.map((w, i) => w * f[i]));
  const barW = 0.12 * L.s;
  const barX = L.align === 'left' ? startX(L, blockW) + barW / 2 : L.align === 'right' ? startX(L, blockW) + blockW - barW / 2 : L.W / 2;
  els.push({ key: 'bar', type: 'shape', x: barX, y: y - barGap - bar / 2, w: barW, h: bar, radius: 0.5, fill: 'accent' });
  lineItems.forEach((parts, li) => {
    const fs = f[li];
    const lw = unitW[li] * fs;
    let x = startX(L, lw);
    const cy = y + (capR1 * fs) / 2;
    parts.forEach((p, pi) => {
      if (p.word) {
        els.push(textEl('w' + p.j, p.word, x + (p.ww * fs) / 2, cy, fs, p.sym ? 'accent' : 'text'));
        x += p.ww * fs + (p.sym ? IGAP * fs : 0);
      }
      if (p.sym) { els.push(symEl('s' + p.j, p.sym, x + (ICON * fs) / 2, cy, ICON * fs, 'icon')); x += ICON * fs; }
      if (pi < parts.length - 1) x += TGAP * fs;
    });
    y += capR1 * fs + (li < lineItems.length - 1 ? 0.3 * L.spacing * Math.min(fs, f[li + 1]) : 0);
  });
  return els;
}

// 5) Стікери: кожне слово — бейдж; зі символом — заливка акцентом, без символу — контур.
const TILT = [-3.5, 2.5, -1.5, 3, -2.5, 1.5];
function buildStickers(L) {
  const els = [];
  const capR = captionBlock(L, els);
  const groups = groupTokens(L.tokens);
  if (!groups.length) return els;
  const bh = L.y1 - capR - L.y0;
  const TRACK = 0.03;
  const items = groups.map((g) => {
    const t = L.tokens[g.main];
    const sym = L.sym(t);
    const text = t.kind === 'emoji' && g.idxs.length === 1 ? '' : L.tc(g.label, true);
    const geo = badgeGeom({ h: 1, text, sym, font: L.font, weight: L.weight, tracking: L.tracking + TRACK });
    return { i: g.main, sym, text, w: geo.w };
  });
  const widths = items.map((x) => x.w);
  const gap = 0.2 * L.spacing, pitch = 1.32 * L.spacing, lineH = 1;
  const fit = fitFlow(widths, gap, pitch, lineH, L.cw * 0.9, bh * 0.9, 0.22 * L.sa, 7, 1.12);
  const F = fit.F * L.sizeK;
  const totalH = ((fit.parts.length - 1) * pitch + lineH) * F;
  const top = L.y0 + (bh - totalH) / 2;
  let n = 0;
  fit.parts.forEach((part, r) => {
    const lw = lineWidth(widths, gap, part) * F;
    let x = startX(L, lw);
    const cy = top + r * pitch * F + F / 2;
    for (let k = part[0]; k < part[1]; k++, n++) {
      const it = items[k];
      const w = it.w * F;
      els.push({ key: 'b' + it.i, type: 'badge', x: x + w / 2, y: cy, h: F, text: it.text, sym: it.sym, outline: !it.sym, trackAdd: TRACK, rot: TILT[n % TILT.length], shadow: !!it.sym });
      x += w + gap * F;
    }
  });
  return els;
}

const BUILDERS = [buildInline, buildTiles, buildBig, buildPoster, buildStickers];

// ———————————————————— Сцена ————————————————————
function scaleEl(e, k) {
  if (e.size != null) e.size *= k;
  if (e.h != null) e.h *= k;
  if (e.w != null) e.w *= k;
  if (e.lineW != null) e.lineW *= k;
}

function applyOv(e, o) {
  const r = { ...e, bx: e.x, by: e.y, k: 1, rot: e.rot || 0 };
  if (!o) return r;
  if (o.dx) r.x += o.dx;
  if (o.dy) r.y += o.dy;
  if (o.k && o.k !== 1) { r.k = o.k; scaleEl(r, o.k); }
  if (o.rot != null) r.rot = o.rot;
  if (o.text != null && (r.type === 'text' || r.type === 'badge')) r.text = o.text;
  if (o.sym) {
    if (r.type === 'badge') r.sym = o.sym.kind === 'none' ? null : o.sym;
    else if (o.sym.kind === 'icon') { r.type = 'icon'; r.name = o.sym.value; r.role = r.role || 'icon'; }
    else if (o.sym.kind === 'emoji') { r.type = 'emoji'; r.char = o.sym.value; }
  }
  if (o.color) r.colorOv = o.color;
  if (o.z != null) r.z = o.z;
  if (o.hidden) r.hidden = true;
  return r;
}

function resolveStyle(e, st) {
  if (e.type === 'text' || e.type === 'badge') {
    e.font = st.font;
    e.weight = e.weight ?? st.weight;
    e.tracking = st.tracking / 1000 + (e.trackAdd || 0);
  }
  if (e.type === 'text') e.color = e.colorOv || roleColor(e.role || 'text', st);
  else if (e.type === 'icon') { e.color = e.colorOv || roleColor(e.role || 'icon', st); e.stroke = st.stroke; }
  else if (e.type === 'shape') { e.fillC = e.colorOv || (e.fill ? roleColor(e.fill, st) : null); e.lineC = e.line ? roleColor(e.line, st) : null; }
  else if (e.type === 'badge') {
    if (e.outline && !e.colorOv) {
      e.fillC = null; e.lineC = roleColor('tileLine', st); e.textC = st.text; e.circleC = roleColor('tile', st); e.symC = st.icon;
    } else {
      const fill = e.colorOv || st.accent;
      e.fillC = fill; e.lineC = null; e.textC = onColor(fill); e.circleC = onColor(fill); e.symC = fill; e.edgeC = '#ffffff';
    }
    e.stroke = st.stroke;
  }
}

function computeBox(e) {
  if (e.type === 'text') {
    const g = textGeom(e);
    e.box = { x: -g.w / 2, y: g.top, w: g.w, h: g.bottom - g.top };
  } else if (e.type === 'icon' || e.type === 'emoji') {
    e.box = { x: -e.size / 2, y: -e.size / 2, w: e.size, h: e.size };
  } else if (e.type === 'shape') {
    e.box = { x: -e.w / 2, y: -e.h / 2, w: e.w, h: e.h };
  } else if (e.type === 'badge') {
    const g = badgeGeom(e);
    e.box = { x: -g.w / 2, y: -g.h / 2, w: g.w, h: g.h };
  } else e.box = { x: 0, y: 0, w: 0, h: 0 };
}

/** Повна сцена композиції li: елементи макета + ручні правки + додані елементи. */
export function buildScene(project, li = project.layout) {
  const { w: W, h: H } = project.canvas;
  const st = project.style;
  let base = [];
  try { base = BUILDERS[li](makeLayoutCtx(project, li)); } catch (e) { console.error('[Rebus] layout', e); }
  base.forEach((e, i) => { if (e.z == null) e.z = (i + 1) * 10; });
  const ed = (project.edits && project.edits[li]) || {};
  const ov = ed.ov || {};
  const extras = (ed.extras || []).map((x) => ({ ...x, key: 'x' + x.id, extra: true }));
  const all = [...base, ...extras].map((e) => {
    const r = applyOv(e, ov[e.key]);
    resolveStyle(r, st);
    computeBox(r);
    return r;
  });
  const elements = all.filter((e) => !e.hidden).sort((a, b) => a.z - b.z);
  return { W, H, style: st, elements, li };
}

// ———————————————————— Рендер ————————————————————
function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
}

function fillTextTracked(ctx, text, x, y, trackPx) {
  if (HAS_LS || !trackPx) { ctx.fillText(text, x, y); return; }
  let cx = x;
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + trackPx; }
}

function drawTextEl(ctx, e) {
  const g = textGeom(e);
  ctx.font = fontCss(e.font, e.weight, e.size);
  ctx.fillStyle = e.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const trackPx = e.tracking * e.size;
  if (HAS_LS) ctx.letterSpacing = `${trackPx}px`;
  g.lines.forEach((line, i) => {
    if (!line) return;
    const lw = g.widths[i];
    const x = e.align === 'left' ? -g.w / 2 : e.align === 'right' ? g.w / 2 - lw : -lw / 2;
    fillTextTracked(ctx, line, x, g.b0 + i * g.lh, trackPx);
  });
  if (HAS_LS) ctx.letterSpacing = '0px';
}

function drawEmoji(ctx, ch, size) {
  const m = emojiMetrics(ch);
  const fs = size * m.scale * 0.94;
  ctx.font = `${fs}px ${EMOJI_STACK}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#000';
  ctx.fillText(ch, -m.cx * fs, m.cy * fs);
}

function drawSymbol(ctx, sym, size, color, stroke) {
  if (!sym) return;
  if (sym.kind === 'icon') drawIcon(ctx, sym.value, size, color, stroke);
  else if (sym.kind === 'emoji') drawEmoji(ctx, sym.value, size);
}

function drawBadge(ctx, e) {
  const g = badgeGeom(e);
  const { w, h } = g;
  if (e.fillC) {
    const edge = 0.075 * h;
    ctx.save();
    if (e.shadow) {
      ctx.shadowColor = 'rgba(15,23,42,0.28)';
      ctx.shadowBlur = 0.32 * h;
      ctx.shadowOffsetY = 0.09 * h;
    }
    roundRectPath(ctx, -w / 2 - edge, -h / 2 - edge, w + 2 * edge, h + 2 * edge, h / 2 + edge);
    ctx.fillStyle = e.edgeC || '#fff';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fillStyle = e.fillC;
    ctx.fill();
  } else {
    roundRectPath(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.lineWidth = Math.max(1, 0.05 * h);
    ctx.strokeStyle = e.lineC;
    ctx.stroke();
  }
  let tx = -g.tw / 2;
  if (g.hasSym) {
    const cx = e.text ? -w / 2 + g.inset + g.d / 2 : 0;
    ctx.beginPath();
    ctx.arc(cx, 0, g.d / 2, 0, Math.PI * 2);
    ctx.fillStyle = e.circleC;
    ctx.fill();
    ctx.save();
    ctx.translate(cx, 0);
    drawSymbol(ctx, e.sym, e.sym.kind === 'icon' ? g.d * 0.62 : g.d * 0.68, e.symC, e.stroke * 1.1);
    ctx.restore();
    tx = -w / 2 + g.inset + g.d + g.gap;
  }
  if (e.text) {
    const cap = capRatio(e.font, e.weight) * g.ts;
    ctx.font = fontCss(e.font, e.weight, g.ts);
    ctx.fillStyle = e.textC;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const trackPx = e.tracking * g.ts;
    if (HAS_LS) ctx.letterSpacing = `${trackPx}px`;
    fillTextTracked(ctx, e.text, tx, cap / 2, trackPx);
    if (HAS_LS) ctx.letterSpacing = '0px';
  }
}

function drawElement(ctx, e) {
  switch (e.type) {
    case 'text': drawTextEl(ctx, e); break;
    case 'icon': drawIcon(ctx, e.name, e.size, e.color, e.stroke); break;
    case 'emoji': drawEmoji(ctx, e.char, e.size); break;
    case 'shape': {
      roundRectPath(ctx, -e.w / 2, -e.h / 2, e.w, e.h, (e.radius || 0) * Math.min(e.w, e.h));
      if (e.fillC) { ctx.fillStyle = e.fillC; ctx.fill(); }
      if (e.lineC) { ctx.lineWidth = e.lineW || 2; ctx.strokeStyle = e.lineC; ctx.stroke(); }
      break;
    }
    case 'badge': drawBadge(ctx, e); break;
    default: break;
  }
}

function drawBackground(ctx, scene, assets) {
  const { W, H, style } = scene;
  const bg = style.bg;
  if (bg.type === 'transparent') return;
  if (bg.type === 'gradient') {
    const a = ((bg.angle || 0) * Math.PI) / 180;
    const dx = Math.cos(a), dy = Math.sin(a);
    const half = (Math.abs(W * dx) + Math.abs(H * dy)) / 2;
    const gr = ctx.createLinearGradient(W / 2 - dx * half, H / 2 - dy * half, W / 2 + dx * half, H / 2 + dy * half);
    gr.addColorStop(0, bg.c1);
    gr.addColorStop(1, bg.c2);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  ctx.fillStyle = bg.c1;
  ctx.fillRect(0, 0, W, H);
  if (bg.type === 'image') {
    const rec = bg.image && assets && assets.get(bg.image);
    const img = rec && rec.img;
    if (img) {
      const iw = img.width, ih = img.height;
      const k = Math.max(W / iw, H / ih);
      ctx.drawImage(img, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k);
      if (bg.dim > 0) { ctx.fillStyle = rgba(bg.c1, bg.dim / 100); ctx.fillRect(0, 0, W, H); }
    }
  }
}

/**
 * Малює сцену на ctx. scale — множник від пікселів експорту до пікселів canvas.
 * background:false — лише елементи (прозорий фон).
 */
export function drawScene(ctx, scene, { scale = 1, background = true, assets = null, ox = 0, oy = 0, clip = true } = {}) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  if (clip) { ctx.beginPath(); ctx.rect(0, 0, scene.W, scene.H); ctx.clip(); }
  if (background) drawBackground(ctx, scene, assets);
  for (const e of scene.elements) {
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.rot) ctx.rotate((e.rot * Math.PI) / 180);
    try { drawElement(ctx, e); } catch (err) { console.error('[Rebus] draw', err); }
    ctx.restore();
  }
  ctx.restore();
}

// ———————————————————— Геометрія для редактора ————————————————————
export function toLocal(e, x, y) {
  const a = (-(e.rot || 0) * Math.PI) / 180;
  const dx = x - e.x, dy = y - e.y;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}

export function corners(e, pad = 0) {
  const b = e.box;
  const a = ((e.rot || 0) * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [[b.x - pad, b.y - pad], [b.x + b.w + pad, b.y - pad], [b.x + b.w + pad, b.y + b.h + pad], [b.x - pad, b.y + b.h + pad]]
    .map(([x, y]) => ({ x: e.x + x * c - y * s, y: e.y + x * s + y * c }));
}

export function hitTest(scene, x, y, tol = 0) {
  for (let i = scene.elements.length - 1; i >= 0; i--) {
    const e = scene.elements[i];
    const p = toLocal(e, x, y);
    const b = e.box;
    if (p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol) return e;
  }
  return null;
}

/** Межі вмісту (без фону) у координатах сцени. */
export function contentBounds(scene, margin = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of scene.elements) {
    const extra = e.type === 'badge' && e.fillC ? 0.3 * e.h : 0;
    for (const p of corners(e, extra)) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: scene.W, h: scene.H };
  x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin);
  x1 = Math.min(scene.W, x1 + margin); y1 = Math.min(scene.H, y1 + margin);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/** Чекає на завантаження веб-шрифту для тексту фрази (кирилиця — окремий підмножинний файл). */
export async function ensureFonts(project, timeout = 2500) {
  if (!document.fonts) return;
  const f = fontById(project.style.font);
  if (!f.web) return;
  const sample = `${project.phrase || ''} AaЯяЇїҐґЄєІі0123456789`;
  const weights = new Set([project.style.weight, 500, 700]);
  // Не блокуємо інтерфейс на повільній мережі: після тайм-ауту малюємо запасним шрифтом,
  // а подія fonts 'loadingdone' перемалює все, щойно веб-шрифт підвантажиться.
  const load = Promise.all([...weights].map((w) => document.fonts.load(`${w} 64px ${f.web}`, sample).catch(() => null)));
  await Promise.race([load, new Promise((r) => setTimeout(r, timeout))]);
}
