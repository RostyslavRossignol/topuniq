// Emoji Studio — перевірка довжини та сумісності емодзі.
import { compatInfo, codePoints, isRegional, normKey } from './data.js';

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('uk', { granularity: 'grapheme' }) : null;
const encoder = new TextEncoder();

/** Графеми (те, що людина бачить як один символ). Без Intl.Segmenter — запасний варіант за кодовими точками. */
export function graphemes(s) {
  const str = String(s ?? '');
  if (segmenter) return Array.from(segmenter.segment(str), (x) => x.segment);
  return [...str];
}

export const EMOJI_GRAPHEME_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u{20E3}/u;
const RI_OR_KEYCAP_RE = /\p{Regional_Indicator}|\u{20E3}/u;
const PICTO_RE = /\p{Extended_Pictographic}/u;
const EMOJI_PRESENTATION_RE = /\p{Emoji_Presentation}|\u{FE0F}|\u{200D}/u;

/**
 * Чи є графема емодзі (а не звичайним символом тексту на кшталт ★, ✓, ©, ™).
 * Невідомі браузеру нові емодзі (площина U+1F000+) теж вважаються емодзі.
 */
export function looksLikeEmoji(g, db) {
  if (RI_OR_KEYCAP_RE.test(g)) return true;
  if (!PICTO_RE.test(g)) return false;
  if (EMOJI_PRESENTATION_RE.test(g)) return true; // 😀, ❤️ (з U+FE0F), ZWJ-послідовності
  const cp = g.codePointAt(0);
  if (cp >= 0x1f000) return true; // піктограми U+1F000+ (зокрема нові, яких браузер ще не знає)
  // Текстові за замовчуванням символи без U+FE0F (❤ ☀ ✔ ➡): емодзі, якщо вони є в каталозі.
  // ©, ®, ™, ‼ тощо (до U+2190) у звичайному тексті вважаємо текстом.
  return cp >= 0x2190 && !!(db && db.find(g));
}

export const UNITS = [
  { id: 'graphemes', name: 'графеми', hint: 'символи, які бачить людина' },
  { id: 'utf16', name: 'UTF-16', hint: 'одиниці коду: так рахують JavaScript, Telegram, багато форм' },
  { id: 'codepoints', name: 'кодові точки', hint: 'символи Unicode, з яких складаються емодзі' },
  { id: 'bytes', name: 'байти UTF-8', hint: 'розмір у базах даних і SMS-шлюзах' },
];

export function unitLength(s, unit) {
  const str = String(s ?? '');
  if (unit === 'utf16') return str.length;
  if (unit === 'codepoints') return [...str].length;
  if (unit === 'bytes') return encoder.encode(str).length;
  return graphemes(str).length;
}

export function textStats(s, db) {
  const str = String(s ?? '');
  const g = graphemes(str);
  return {
    graphemes: g.length,
    codepoints: [...str].length,
    utf16: str.length,
    bytes: encoder.encode(str).length,
    emoji: g.filter((x) => looksLikeEmoji(x, db)).length,
  };
}

/** Індекс графеми, з якої починається перевищення ліміту (або -1). */
export function overflowIndex(s, limit, unit) {
  if (!(limit > 0)) return -1;
  let used = 0;
  const g = graphemes(s);
  for (let i = 0; i < g.length; i++) {
    used += unit === 'graphemes' ? 1 : unitLength(g[i], unit);
    if (used > limit) return i;
  }
  return -1;
}

/**
 * Аналіз усіх емодзі в тексті: версія, кваліфікація, стандартність (RGI).
 * Повертає унікальні послідовності з кількістю входжень.
 */
export function analyzeEmoji(text, db) {
  const map = new Map();
  for (const g of graphemes(text)) {
    if (!looksLikeEmoji(g, db)) continue;
    if (map.has(g)) { map.get(g).count++; continue; }
    map.set(g, { seq: g, count: 1, ...classify(g, db) });
  }
  return [...map.values()];
}

function classify(seq, db) {
  const cps = [...seq].map((c) => c.codePointAt(0));
  const issues = [];
  const found = db ? db.find(seq) : null;
  const hasZwj = cps.includes(0x200d);
  const regionalCount = cps.filter(isRegional).length;
  if (found) {
    const entry = found.entry;
    const isLetter = entry.g === -1;
    const info = {
      known: true,
      rgi: !isLetter,
      label: entry.uk,
      labelEn: entry.en,
      version: found.version,
      fullyQualified: found.emoji,
      codes: codePoints(seq),
      compat: compatInfo(isLetter ? 0 : found.version),
    };
    if (seq !== found.emoji) {
      if (normKey(seq) === normKey(found.emoji) && found.emoji.includes('\u{FE0F}')) {
        issues.push({ level: 'warn', text: 'Без U+FE0F: може показатися чорно-білим текстовим символом. Натисніть «Виправити FE0F».' });
      } else if (seq.includes('\u{FE0E}')) {
        issues.push({ level: 'info', text: 'Містить U+FE0E — примусовий текстовий (чорно-білий) вигляд.' });
      }
    }
    return { ...info, issues };
  }
  // Не знайдено в стандарті
  let text;
  if (regionalCount === 2 && cps.length === 2) text = 'Невідомий прапор: такої пари регіональних індикаторів немає у стандарті — покажеться як дві літери.';
  else if (hasZwj) text = 'Нестандартна ZWJ-послідовність (не RGI): більшість платформ розкладе її на окремі емодзі.';
  else if (cps.some((c) => c >= 0x1f3fb && c <= 0x1f3ff)) text = 'Модифікатор тону шкіри там, де стандарт його не передбачає: покажеться окремим кольоровим квадратиком.';
  else if (cps.includes(0xe0067) || (cps.some((c) => c >= 0xe0020 && c <= 0xe007f))) text = 'Тег-послідовність прапора, якої немає у стандарті (RGI).';
  else text = 'Символ не входить до стандартного переліку емодзі (можливо, зарезервований або нестандартна комбінація).';
  issues.push({ level: 'err', text });
  return { known: false, rgi: false, label: 'Невідома послідовність', labelEn: '', version: null, fullyQualified: null, codes: codePoints(seq), compat: null, issues };
}

/** Замінює мінімально кваліфіковані емодзі (без U+FE0F) на повні форми. */
export function fixQualification(text, db) {
  let changed = 0;
  const out = graphemes(text).map((g) => {
    if (!looksLikeEmoji(g, db) || g.includes('\u{FE0E}')) return g;
    const f = db.find(g);
    if (f && f.emoji !== g && f.entry.g !== -1) { changed++; return f.emoji; }
    return g;
  });
  return { text: out.join(''), changed };
}

// ---------- Чи малює цей браузер емодзі (canvas) ----------
const PROBE_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla","Android Emoji","EmojiOne Color","Segoe UI Symbol",sans-serif';

/**
 * Створює «зонд» рендерингу. test(seq) повертає:
 *  ok — один кольоровий гліф; mono — чорно-білий/текстовий гліф; tofu — немає гліфа (квадратик);
 *  split — послідовність розпалась на кілька гліфів (ZWJ, тон шкіри або прапор не підтримано).
 */
export function createRenderProbe() {
  const size = 32;
  const W = size * 4;
  const H = Math.round(size * 1.6);
  let canvas;
  let ctx;
  try {
    canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  } catch (e) { ctx = null; }
  if (!ctx) return { test: () => 'unknown', available: false };
  ctx.font = `${size}px ${PROBE_FONT}`;
  ctx.textBaseline = 'middle';
  const draw = (s, color) => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = color;
    ctx.fillText(s, 4, H / 2);
    return ctx.getImageData(0, 0, W, H).data;
  };
  const refWidth = ctx.measureText('\u{1F600}').width || size;
  const tofuRef = draw('\u{10FFFD}', '#ff0000');
  const tofuWidth = ctx.measureText('\u{10FFFD}').width;
  const cache = new Map();
  function test(seq) {
    if (cache.has(seq)) return cache.get(seq);
    const red = draw(seq, '#ff0000');
    const blue = draw(seq, '#0000ff');
    let ink = 0;
    let differ = 0;
    let sameAsTofu = true;
    for (let i = 0; i < red.length; i += 4) {
      const a = red[i + 3];
      const b = blue[i + 3];
      if (red[i] !== tofuRef[i] || a !== tofuRef[i + 3]) sameAsTofu = false;
      if (!a && !b) continue;
      ink++;
      if (Math.abs(red[i] - blue[i]) > 24 || Math.abs(red[i + 2] - blue[i + 2]) > 24) differ++;
    }
    const width = ctx.measureText(seq).width;
    let res;
    if (!ink || (sameAsTofu && Math.abs(width - tofuWidth) < 0.5)) res = 'tofu';
    else if (width > refWidth * 1.45) res = 'split';
    else if (differ / ink > 0.5) res = 'mono'; // колір гліфа залежить від fillStyle → звичайний (не кольоровий) шрифт
    else res = 'ok';
    cache.set(seq, res);
    return res;
  }
  return { test, available: true };
}

export const RENDER_TEXT = {
  ok: { level: 'ok', short: 'показується', text: 'У цьому браузері показується як кольоровий емодзі.' },
  mono: { level: 'warn', short: 'чорно-білий', text: 'Цей браузер малює символ чорно-білим текстовим шрифтом.' },
  tofu: { level: 'err', short: 'квадратик ☐', text: 'У цьому браузері немає гліфа — видно порожній квадратик (tofu).' },
  split: { level: 'err', short: 'розпадається', text: 'Цей браузер показує послідовність як кілька окремих символів (ZWJ, тон шкіри чи прапор не підтримано).' },
  unknown: { level: 'info', short: 'не перевірено', text: 'Не вдалося перевірити рендеринг.' },
};

/** Пояснення результату зонда з урахуванням прапорів і окремих літер-індикаторів. */
export function renderInfo(seq, render, known = true) {
  const cps = [...String(seq)].map((c) => c.codePointAt(0));
  const allRegional = cps.length > 0 && cps.every(isRegional);
  if (allRegional && render !== 'ok' && render !== 'unknown' && render !== 'tofu') {
    if (cps.length === 1) return { level: 'info', short: 'літера', text: 'Окремий регіональний індикатор показується як літера.' };
    // Невідомий прапор — дві літери будуть усюди, пояснення вже є в описі проблеми
    if (!known) return { level: 'err', short: 'дві літери', text: '' };
    return { level: 'warn', short: 'дві літери', text: 'Цей браузер показує прапор двома літерами: у системі немає кольорових прапорів (так поводиться Windows). На iOS, Android і macOS буде прапор.' };
  }
  return RENDER_TEXT[render] || RENDER_TEXT.unknown;
}
