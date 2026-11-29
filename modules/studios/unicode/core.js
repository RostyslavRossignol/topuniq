// Unicode Studio — чисті функції обробки тексту (без DOM). Усе виконується локально в браузері.
// Сегментація графем/слів/речень (Intl.Segmenter), лічильники, декоративні стилі Unicode,
// нормалізація з порівнянням, пошук невидимих символів, аналіз змішаних скриптів, компактний режим, CSV.

// ---------------------------------------------------------------------------
// Сегментація
// ---------------------------------------------------------------------------
export const hasSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
const graphemeSeg = hasSegmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const wordSeg = hasSegmenter ? new Intl.Segmenter('uk', { granularity: 'word' }) : null;
const sentenceSeg = hasSegmenter ? new Intl.Segmenter('uk', { granularity: 'sentence' }) : null;

// Запасний варіант для старих браузерів: наближене розбиття на графеми.
const GRAPHEME_FALLBACK = /\r\n|\p{Regional_Indicator}{2}|\P{M}(?:\p{M}|\u200D\p{Extended_Pictographic}|[\uFE00-\uFE0F]|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}])*|\p{M}+/gu;

/** Графеми з позиціями: [{ segment, index }] (index — у кодових одиницях UTF-16). */
export function segmentGraphemes(s) {
  if (!s) return [];
  if (graphemeSeg) return Array.from(graphemeSeg.segment(s), (x) => ({ segment: x.segment, index: x.index }));
  const out = [];
  for (const m of s.matchAll(GRAPHEME_FALLBACK)) out.push({ segment: m[0], index: m.index });
  return out;
}

export function graphemes(s) {
  return segmentGraphemes(s).map((g) => g.segment);
}

export function graphemeCount(s) {
  if (!s) return 0;
  if (graphemeSeg) {
    let n = 0;
    for (const _ of graphemeSeg.segment(s)) n++; // eslint-disable-line no-unused-vars
    return n;
  }
  return segmentGraphemes(s).length;
}

/** Слова з позиціями: [{ segment, index, isWordLike }] */
export function segmentWords(s) {
  if (!s) return [];
  if (wordSeg) return Array.from(wordSeg.segment(s), (x) => ({ segment: x.segment, index: x.index, isWordLike: !!x.isWordLike }));
  const out = [];
  let last = 0;
  for (const m of s.matchAll(/[\p{L}\p{N}\p{M}]+(?:['’ʼ][\p{L}\p{M}]+)*/gu)) {
    if (m.index > last) out.push({ segment: s.slice(last, m.index), index: last, isWordLike: false });
    out.push({ segment: m[0], index: m.index, isWordLike: true });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ segment: s.slice(last), index: last, isWordLike: false });
  return out;
}

export function wordCount(s) {
  return segmentWords(s).filter((w) => w.isWordLike).length;
}

export function splitSentences(s) {
  if (!s) return [];
  if (sentenceSeg) return Array.from(sentenceSeg.segment(s), (x) => x.segment);
  return s.match(/[^.!?…]+(?:[.!?…]+["»”)]*\s*|$)/g) || [s];
}

const utf8 = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
export function utf8Length(s) {
  if (utf8) return utf8.encode(s).length;
  return unescape(encodeURIComponent(s)).length;
}

/** Усі лічильники для тексту. */
export function countStats(s) {
  s = s || '';
  return {
    graphemes: graphemeCount(s),
    codePoints: Array.from(s).length,
    utf16: s.length,
    utf8: utf8Length(s),
    words: wordCount(s),
    lines: s === '' ? 0 : s.split(/\r\n|\r|\n|\u2028|\u2029/).length,
  };
}

export function cpHex(cp) {
  return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
}

// ---------------------------------------------------------------------------
// Детермінований генератор випадкових чисел (щоб «Згенерувати ще» давало відтворювані, але різні набори)
// ---------------------------------------------------------------------------
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.pick = (arr) => arr[Math.floor(next() * arr.length) % arr.length];
  next.int = (n) => Math.floor(next() * n) % n;
  return next;
}

// ---------------------------------------------------------------------------
// Декоративні стилі Unicode (лише латиниця й цифри — кирилиця не має аналогів у Unicode)
// ---------------------------------------------------------------------------
// Блок Mathematical Alphanumeric Symbols (U+1D400–U+1D7FF) має «дірки»: частина літер
// була закодована раніше в блоці Letterlike Symbols (U+2100–U+214F). Їх підставляємо окремо.
const MATH = {
  bold: { upper: 0x1D400, lower: 0x1D41A, digit: 0x1D7CE },
  italic: { upper: 0x1D434, lower: 0x1D44E, holes: { h: 0x210E } },
  boldItalic: { upper: 0x1D468, lower: 0x1D482 },
  script: { upper: 0x1D49C, lower: 0x1D4B6, holes: { B: 0x212C, E: 0x2130, F: 0x2131, H: 0x210B, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211B, e: 0x212F, g: 0x210A, o: 0x2134 } },
  boldScript: { upper: 0x1D4D0, lower: 0x1D4EA },
  fraktur: { upper: 0x1D504, lower: 0x1D51E, holes: { C: 0x212D, H: 0x210C, I: 0x2111, R: 0x211C, Z: 0x2128 } },
  boldFraktur: { upper: 0x1D56C, lower: 0x1D586 },
  doubleStruck: { upper: 0x1D538, lower: 0x1D552, digit: 0x1D7D8, holes: { C: 0x2102, H: 0x210D, N: 0x2115, P: 0x2119, Q: 0x211A, R: 0x211D, Z: 0x2124 } },
  sans: { upper: 0x1D5A0, lower: 0x1D5BA, digit: 0x1D7E2 },
  sansBold: { upper: 0x1D5D4, lower: 0x1D5EE, digit: 0x1D7EC },
  sansItalic: { upper: 0x1D608, lower: 0x1D622 },
  sansBoldItalic: { upper: 0x1D63C, lower: 0x1D656 },
  monospace: { upper: 0x1D670, lower: 0x1D68A, digit: 0x1D7F6 },
};

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';

function buildMathMap(def) {
  const m = new Map();
  const holes = def.holes || {};
  for (let i = 0; i < 26; i++) {
    const U = UPPER[i], L = LOWER[i];
    m.set(U, String.fromCodePoint(holes[U] || def.upper + i));
    m.set(L, String.fromCodePoint(holes[L] || def.lower + i));
  }
  if (def.digit) for (let i = 0; i < 10; i++) m.set(DIGITS[i], String.fromCodePoint(def.digit + i));
  return m;
}

function buildRangeMap(chars, start, skip = '') {
  const m = new Map();
  for (let i = 0; i < chars.length; i++) if (!skip.includes(chars[i])) m.set(chars[i], String.fromCodePoint(start + i));
  return m;
}

function mergeMaps(...maps) {
  const out = new Map();
  for (const m of maps) for (const [k, v] of m) out.set(k, v);
  return out;
}

const SMALL_CAPS = {
  a: 0x1D00, b: 0x0299, c: 0x1D04, d: 0x1D05, e: 0x1D07, f: 0xA730, g: 0x0262, h: 0x029C, i: 0x026A,
  j: 0x1D0A, k: 0x1D0B, l: 0x029F, m: 0x1D0D, n: 0x0274, o: 0x1D0F, p: 0x1D18, q: 0xA7AF, r: 0x0280,
  s: 0xA731, t: 0x1D1B, u: 0x1D1C, v: 0x1D20, w: 0x1D21, y: 0x028F, z: 0x1D22, // x — капітелі в Unicode немає
};

function buildFullwidth() {
  const m = new Map();
  for (let cp = 0x21; cp <= 0x7E; cp++) m.set(String.fromCharCode(cp), String.fromCodePoint(cp + 0xFEE0));
  return m;
}

function buildCircled() {
  const m = mergeMaps(buildRangeMap(UPPER, 0x24B6), buildRangeMap(LOWER, 0x24D0));
  m.set('0', '\u24EA');
  for (let i = 1; i <= 9; i++) m.set(String(i), String.fromCodePoint(0x2460 + i - 1));
  return m;
}

function buildSquared() {
  // Квадратних малих літер і цифр у Unicode немає: малі літери стають квадратними великими, цифри не змінюються.
  const up = buildRangeMap(UPPER, 0x1F130);
  const m = new Map(up);
  for (let i = 0; i < 26; i++) m.set(LOWER[i], up.get(UPPER[i]));
  return m;
}

function buildParenthesized() {
  const m = mergeMaps(buildRangeMap(UPPER, 0x1F110), buildRangeMap(LOWER, 0x249C));
  for (let i = 1; i <= 9; i++) m.set(String(i), String.fromCodePoint(0x2474 + i - 1)); // ⑴…⑼; для 0 аналога немає
  return m;
}

/** Опис стилів: kind 'map' — заміна символів; kind 'mark' — комбінуючий знак після кожної графеми. */
export const STYLES = [
  { id: 'bold', label: 'Жирний', group: 'math', map: buildMathMap(MATH.bold) },
  { id: 'italic', label: 'Курсив', group: 'math', map: buildMathMap(MATH.italic) },
  { id: 'boldItalic', label: 'Жирний курсив', group: 'math', map: buildMathMap(MATH.boldItalic) },
  { id: 'script', label: 'Рукописний (Script)', group: 'math', map: buildMathMap(MATH.script) },
  { id: 'boldScript', label: 'Жирний рукописний', group: 'math', map: buildMathMap(MATH.boldScript) },
  { id: 'fraktur', label: 'Готичний (Fraktur)', group: 'math', map: buildMathMap(MATH.fraktur) },
  { id: 'boldFraktur', label: 'Жирний готичний', group: 'math', map: buildMathMap(MATH.boldFraktur) },
  { id: 'doubleStruck', label: 'Контурний (Double-struck)', group: 'math', map: buildMathMap(MATH.doubleStruck) },
  { id: 'sans', label: 'Без засічок (Sans)', group: 'math', map: buildMathMap(MATH.sans) },
  { id: 'sansBold', label: 'Sans жирний', group: 'math', map: buildMathMap(MATH.sansBold) },
  { id: 'sansItalic', label: 'Sans курсив', group: 'math', map: buildMathMap(MATH.sansItalic) },
  { id: 'sansBoldItalic', label: 'Sans жирний курсив', group: 'math', map: buildMathMap(MATH.sansBoldItalic) },
  { id: 'monospace', label: 'Моноширинний', group: 'math', map: buildMathMap(MATH.monospace) },
  { id: 'fullwidth', label: 'Повноширинний', group: 'other', map: buildFullwidth() },
  { id: 'smallCaps', label: 'Капітель (small caps)', group: 'other', map: new Map(Object.entries(SMALL_CAPS).map(([k, v]) => [k, String.fromCodePoint(v)])) },
  { id: 'circled', label: 'У колі', group: 'other', map: buildCircled() },
  { id: 'squared', label: 'У квадраті', group: 'other', map: buildSquared() },
  { id: 'parenthesized', label: 'У дужках', group: 'other', map: buildParenthesized() },
  { id: 'underline', label: 'Підкреслений', group: 'mark', mark: '\u0332' },
  { id: 'strike', label: 'Закреслений', group: 'mark', mark: '\u0336' },
];
export const STYLE_BY_ID = Object.fromEntries(STYLES.map((s) => [s.id, s]));

// Зворотна таблиця «декоративний символ → звичайний».
const REVERSE = new Map();
for (const st of STYLES) {
  if (!st.map) continue;
  for (const [plain, styled] of st.map) {
    if (st.id === 'squared' && plain >= 'a' && plain <= 'z') continue; // квадратні — лише великі
    if (!REVERSE.has(styled)) REVERSE.set(styled, plain);
  }
}
// Інші стилі, які трапляються в «шрифтах для соцмереж» (застосовувати не пропонуємо, але скидаємо):
for (let i = 0; i < 26; i++) {
  REVERSE.set(String.fromCodePoint(0x1F150 + i), UPPER[i]); // негативні в колі 🅐
  REVERSE.set(String.fromCodePoint(0x1F170 + i), UPPER[i]); // негативні в квадраті 🅰
}
for (let i = 0; i < 4; i++) REVERSE.delete(String.fromCodePoint(0x1F170 + [0, 1, 14, 15][i])); // 🅰🅱🅾🅿 — це емодзі, не чіпаємо
const DECOR_MARKS_RE = /[\u0305\u0332\u0333\u0334\u0335\u0336\u0337\u0338\u20E5]/gu;
const DECOR_SPLIT_RE = new RegExp(`[${[...REVERSE.keys()].join('').replace(/[\\\]^-]/g, '\\$&')}]`, 'gu');

export function isDecorated(s) {
  DECOR_SPLIT_RE.lastIndex = 0;
  DECOR_MARKS_RE.lastIndex = 0;
  return DECOR_SPLIT_RE.test(s) || DECOR_MARKS_RE.test(s);
}

/** Скидає декоративні стилі (математичні, повноширинні, капітель, у колі/квадраті/дужках, підкреслення/закреслення). */
export function resetDecor(s) {
  if (!s) return '';
  return s.replace(DECOR_SPLIT_RE, (c) => REVERSE.get(c) || c).replace(DECOR_MARKS_RE, '');
}

const EMOJI_CLUSTER_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;
export function isEmojiCluster(g) { return EMOJI_CLUSTER_RE.test(g); }

/** Застосовує стиль. Для стилів-замін спершу скидає інші декоративні літери (стилі не накладаються один на одного). */
export function applyStyle(text, styleId) {
  const st = STYLE_BY_ID[styleId];
  if (!st || !text) return text || '';
  if (st.map) {
    let out = '';
    for (const ch of text) {
      const plain = REVERSE.get(ch) || ch;
      out += st.map.get(plain) || plain;
    }
    return out;
  }
  // Комбінуючий знак після кожної графеми (крім переносів рядка й емодзі); попередні такі ж знаки прибираємо.
  const clean = text.split(st.mark).join('');
  let out = '';
  for (const { segment } of segmentGraphemes(clean)) {
    if (/^[\r\n\u2028\u2029\t]+$/.test(segment) || isEmojiCluster(segment)) out += segment;
    else out += segment + st.mark;
  }
  return out;
}

/** Чи є в тексті символи, які стиль не змінить (кирилиця тощо). */
export function styleCoverage(text, styleId) {
  const st = STYLE_BY_ID[styleId];
  const res = { cyrillic: /\p{Script=Cyrillic}/u.test(text || ''), unchangedLetters: 0 };
  if (!st || !st.map) return res;
  for (const ch of text || '') {
    if (/\p{L}|\p{N}/u.test(ch) && !st.map.has(REVERSE.get(ch) || ch) && !st.map.has(ch)) res.unchangedLetters++;
  }
  return res;
}

// ---------------------------------------------------------------------------
// Нормалізація з порівнянням
// ---------------------------------------------------------------------------
export const NORMAL_FORMS = ['NFC', 'NFD', 'NFKC', 'NFKD'];

export function normalizeDiff(text, form) {
  text = text || '';
  const out = text.normalize(form);
  const units = segmentGraphemes(text).map((g) => {
    const to = g.segment.normalize(form);
    return { from: g.segment, to, changed: to !== g.segment };
  });
  const changes = units.filter((u) => u.changed);
  return { form, out, changed: out !== text, units, changes, cpBefore: Array.from(text).length, cpAfter: Array.from(out).length };
}

export function cpList(s) {
  return Array.from(s || '', (c) => cpHex(c.codePointAt(0))).join(' ');
}

// ---------------------------------------------------------------------------
// Невидимі та службові символи
// ---------------------------------------------------------------------------
// [скорочення, опис українською, вид]
const INVISIBLE_INFO = new Map([
  [0x00AD, ['SHY', 'М’який перенос', 'shy']],
  [0x034F, ['CGJ', 'Комбінуючий з’єднувач графем', 'format']],
  [0x061C, ['ALM', 'Арабська мітка напрямку', 'bidi']],
  [0x115F, ['HCF', 'Порожній заповнювач хангиль', 'filler']],
  [0x1160, ['HJF', 'Порожній заповнювач хангиль', 'filler']],
  [0x17B4, ['KIV', 'Невидимий кхмерський голосний', 'format']],
  [0x17B5, ['KIV', 'Невидимий кхмерський голосний', 'format']],
  [0x180E, ['MVS', 'Монгольський розділювач голосних', 'format']],
  [0x200B, ['ZWSP', 'Пробіл нульової ширини', 'zw']],
  [0x200C, ['ZWNJ', 'Роз’єднувач нульової ширини', 'zw']],
  [0x200D, ['ZWJ', 'З’єднувач нульової ширини', 'zw']],
  [0x200E, ['LRM', 'Мітка «зліва направо»', 'bidi']],
  [0x200F, ['RLM', 'Мітка «справа наліво»', 'bidi']],
  [0x2028, ['LSEP', 'Розділювач рядків', 'sep']],
  [0x2029, ['PSEP', 'Розділювач абзаців', 'sep']],
  [0x202A, ['LRE', 'Вбудовування «зліва направо»', 'bidi']],
  [0x202B, ['RLE', 'Вбудовування «справа наліво»', 'bidi']],
  [0x202C, ['PDF', 'Кінець напрямного форматування', 'bidi']],
  [0x202D, ['LRO', 'Примусовий напрямок «зліва направо»', 'bidi']],
  [0x202E, ['RLO', 'Примусовий напрямок «справа наліво» (перевертає текст)', 'bidi']],
  [0x2060, ['WJ', 'З’єднувач слів', 'zw']],
  [0x2061, ['FA', 'Невидимий оператор', 'format']],
  [0x2062, ['IT', 'Невидиме множення', 'format']],
  [0x2063, ['IS', 'Невидимий розділювач', 'format']],
  [0x2064, ['IP', 'Невидимий плюс', 'format']],
  [0x2066, ['LRI', 'Ізоляція «зліва направо»', 'bidi']],
  [0x2067, ['RLI', 'Ізоляція «справа наліво»', 'bidi']],
  [0x2068, ['FSI', 'Ізоляція за першим сильним символом', 'bidi']],
  [0x2069, ['PDI', 'Кінець ізоляції напрямку', 'bidi']],
  [0x2800, ['BRL', 'Порожній символ Брайля', 'filler']],
  [0x3164, ['HF', 'Порожній заповнювач хангиль', 'filler']],
  [0xFEFF, ['BOM', 'BOM / нерозривний пробіл нульової ширини', 'zw']],
  [0xFFA0, ['HWHF', 'Порожній заповнювач хангиль', 'filler']],
  [0xFFF9, ['IAA', 'Службовий символ анотації', 'format']],
  [0xFFFA, ['IAS', 'Службовий символ анотації', 'format']],
  [0xFFFB, ['IAT', 'Службовий символ анотації', 'format']],
  [0xFFFC, ['OBJ', 'Символ заміни об’єкта', 'format']],
]);

const UNUSUAL_SPACES = new Map([
  [0x00A0, ['NBSP', 'Нерозривний пробіл']],
  [0x1680, ['OGSP', 'Пробіл огам']],
  [0x2000, ['NQSP', 'Пробіл En quad']],
  [0x2001, ['MQSP', 'Пробіл Em quad']],
  [0x2002, ['ENSP', 'Пробіл ширини «n»']],
  [0x2003, ['EMSP', 'Пробіл ширини «m»']],
  [0x2004, ['3MSP', 'Пробіл ⅓ em']],
  [0x2005, ['4MSP', 'Пробіл ¼ em']],
  [0x2006, ['6MSP', 'Пробіл ⅙ em']],
  [0x2007, ['FSP', 'Цифровий пробіл']],
  [0x2008, ['PSP', 'Пунктуаційний пробіл']],
  [0x2009, ['THSP', 'Тонкий пробіл']],
  [0x200A, ['HSP', 'Волосяний пробіл']],
  [0x202F, ['NNBSP', 'Вузький нерозривний пробіл']],
  [0x205F, ['MMSP', 'Середній математичний пробіл']],
  [0x3000, ['IDSP', 'Ідеографічний пробіл']],
]);

export const INVISIBLE_KINDS = {
  zw: 'Нульової ширини',
  bidi: 'Керування напрямком',
  format: 'Форматувальний',
  control: 'Керуючий',
  vs: 'Селектор варіанта',
  tag: 'Тег-символ',
  filler: 'Порожній заповнювач',
  shy: 'М’який перенос',
  sep: 'Розділювач рядків',
  space: 'Незвичний пробіл',
};

const RTL_RE = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const JOINING_SCRIPTS_RE = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Mongolian}]/u;
const EXT_PICT_RE = /^\p{Extended_Pictographic}$/u;
const EMOJI_RE = /^\p{Emoji}$/u;

/** Інформація про потенційно невидимий/службовий символ або null. */
export function invisibleInfo(cp) {
  if (INVISIBLE_INFO.has(cp)) {
    const [code, ua, kind] = INVISIBLE_INFO.get(cp);
    return { code, ua, kind };
  }
  if (UNUSUAL_SPACES.has(cp)) {
    const [code, ua] = UNUSUAL_SPACES.get(cp);
    return { code, ua, kind: 'space' };
  }
  if (cp >= 0xFE00 && cp <= 0xFE0F) return { code: `VS${cp - 0xFE00 + 1}`, ua: 'Селектор варіанта', kind: 'vs' };
  if (cp >= 0xE0100 && cp <= 0xE01EF) return { code: `VS${cp - 0xE0100 + 17}`, ua: 'Селектор варіанта', kind: 'vs' };
  if (cp >= 0xE0000 && cp <= 0xE007F) return { code: 'TAG', ua: 'Тег-символ', kind: 'tag' };
  const ch = String.fromCodePoint(cp);
  if (cp === 0x09 || cp === 0x0A || cp === 0x0D) return null;
  if (/\p{Cc}/u.test(ch)) return { code: 'CTRL', ua: 'Керуючий символ', kind: 'control' };
  if (/\p{Cf}/u.test(ch)) return { code: 'CF', ua: 'Форматувальний символ', kind: 'format' };
  if (/\p{Zs}/u.test(ch) && cp !== 0x20) return { code: 'SP', ua: 'Незвичний пробіл', kind: 'space' };
  return null;
}

/**
 * Шукає невидимі/службові символи. Легітимні (ZWJ і VS16 в емодзі-послідовностях, теги прапорів,
 * ZWJ/ZWNJ у писемностях, де вони потрібні, мітки напрямку в RTL-тексті) позначаються legit: true.
 */
export function scanInvisibles(text) {
  text = text || '';
  const items = [];
  const hasRtl = RTL_RE.test(text);
  let line = 1, col = 0, gi = 0;
  for (const { segment: g, index } of segmentGraphemes(text)) {
    col++;
    const cps = Array.from(g);
    const emoji = isEmojiCluster(g);
    let off = index;
    for (let k = 0; k < cps.length; k++) {
      const cp = cps[k].codePointAt(0);
      const info = invisibleInfo(cp);
      if (info) {
        let legit = false, reason = '';
        const prev = cps[k - 1], next = cps[k + 1];
        if (cp === 0x200D) {
          if (emoji && prev && next && EXT_PICT_RE.test(next)) { legit = true; reason = 'частина емодзі-послідовності'; }
          else if (prev && JOINING_SCRIPTS_RE.test(prev)) { legit = true; reason = 'потрібен для цієї писемності'; }
        } else if (cp === 0x200C) {
          const before = text.slice(0, off).match(/\p{L}\p{M}*$/u);
          if ((before && JOINING_SCRIPTS_RE.test(before[0])) || (prev && JOINING_SCRIPTS_RE.test(prev))) { legit = true; reason = 'потрібен для цієї писемності'; }
        } else if (cp === 0xFE0F || cp === 0xFE0E) {
          if (emoji && prev && EMOJI_RE.test(prev)) { legit = true; reason = 'стиль відображення емодзі'; }
        } else if (info.kind === 'tag') {
          if (cps[0] && cps[0].codePointAt(0) === 0x1F3F4 && cps[cps.length - 1].codePointAt(0) === 0xE007F) { legit = true; reason = 'частина прапора-емодзі'; }
        } else if (hasRtl && [0x200E, 0x200F, 0x061C, 0x2066, 0x2067, 0x2068, 0x2069].includes(cp)) {
          legit = true; reason = 'текст містить письмо справа наліво';
        }
        items.push({ cp, hex: cpHex(cp), ...info, legit, reason, offset: off, grapheme: gi, line, col });
      }
      off += cps[k].length;
    }
    if (/^(?:\r\n|[\n\r\u2028\u2029])$/.test(g)) { line++; col = 0; }
    gi++;
  }
  return items;
}

/** Прибирає небажані невидимі символи. Легітимні емодзі-послідовності не чіпає. */
export function cleanInvisibles(text, { normalizeSpaces = true } = {}) {
  text = text || '';
  const items = scanInvisibles(text);
  if (!items.length) return { text, removed: 0, replaced: 0 };
  let out = '', last = 0, removed = 0, replaced = 0;
  for (const it of items) {
    if (it.legit) continue;
    const len = it.cp > 0xFFFF ? 2 : 1;
    let rep = null;
    if (it.kind === 'space') { if (!normalizeSpaces) continue; rep = ' '; replaced++; }
    else if (it.kind === 'sep') { rep = '\n'; replaced++; }
    else { rep = ''; removed++; }
    out += text.slice(last, it.offset) + rep;
    last = it.offset + len;
  }
  out += text.slice(last);
  return { text: out, removed, replaced };
}

// ---------------------------------------------------------------------------
// Писемності (скрипти) та змішані слова
// ---------------------------------------------------------------------------
export const SCRIPT_LABELS = {
  Latin: 'Латиниця', Cyrillic: 'Кирилиця', Greek: 'Грецька', Armenian: 'Вірменська', Georgian: 'Грузинська',
  Hebrew: 'Іврит', Arabic: 'Арабська', Syriac: 'Сирійська', Thaana: 'Тана', Devanagari: 'Деванагарі', Bengali: 'Бенгальська',
  Gurmukhi: 'Гурмукхі', Gujarati: 'Гуджараті', Tamil: 'Тамільська', Telugu: 'Телугу', Kannada: 'Каннада', Malayalam: 'Малаялам',
  Sinhala: 'Сингальська', Thai: 'Тайська', Lao: 'Лаоська', Tibetan: 'Тибетська', Myanmar: 'Мʼянманська', Khmer: 'Кхмерська',
  Ethiopic: 'Ефіопська', Cherokee: 'Черокі', Hangul: 'Хангиль', Hiragana: 'Хірагана', Katakana: 'Катакана', Han: 'Ієрогліфи',
  Mongolian: 'Монгольська', Coptic: 'Коптська', Runic: 'Руни', Ogham: 'Огам', Braille: 'Брайль', Common: 'Спільні',
  Inherited: 'Успадковані', Unknown: 'Невідома',
};
const SCRIPT_ORDER = Object.keys(SCRIPT_LABELS).filter((s) => s !== 'Unknown');
const SCRIPT_RES = SCRIPT_ORDER.map((s) => [s, new RegExp(`\\p{Script=${s}}`, 'u')]);

export function scriptOf(ch) {
  const cp = ch.codePointAt(0);
  if (cp < 0x80) return /[A-Za-z]/.test(ch) ? 'Latin' : 'Common';
  for (const [name, re] of SCRIPT_RES) if (re.test(ch)) return name;
  return 'Unknown';
}

// Групи писемностей, змішування яких у слові — норма (японська, корейська).
const SCRIPT_GROUP = { Hiragana: 'Japanese', Katakana: 'Japanese', Han: 'Japanese', Hangul: 'Korean' };

// Схожі літери (confusables) — лише для ОЧИЩЕННЯ: переводимо «чужі» літери в писемність, що домінує в слові.
const CYR_TO_LAT = {
  'а': 'a', 'в': 'B', 'е': 'e', 'ё': 'ë', 'і': 'i', 'ї': 'ï', 'ј': 'j', 'к': 'k', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x',
  'ѕ': 's', 'һ': 'h', 'ԁ': 'd', 'ԛ': 'q', 'ԝ': 'w', 'ү': 'y',
  'А': 'A', 'В': 'B', 'Е': 'E', 'Ё': 'Ë', 'І': 'I', 'Ї': 'Ï', 'Ј': 'J', 'К': 'K', 'М': 'M', 'Н': 'H', 'О': 'O', 'Р': 'P', 'С': 'C',
  'Т': 'T', 'У': 'Y', 'Х': 'X', 'Ѕ': 'S', 'Ԛ': 'Q', 'Ԝ': 'W', 'Ү': 'Y',
};
const GRK_TO_LAT = {
  'Α': 'A', 'Β': 'B', 'Ε': 'E', 'Ζ': 'Z', 'Η': 'H', 'Ι': 'I', 'Κ': 'K', 'Μ': 'M', 'Ν': 'N', 'Ο': 'O', 'Ρ': 'P', 'Τ': 'T', 'Υ': 'Y', 'Χ': 'X',
  'α': 'a', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'υ': 'u', 'ϲ': 'c', 'ϳ': 'j',
};
const LAT_TO_CYR = {
  'a': 'а', 'c': 'с', 'e': 'е', 'i': 'і', 'ï': 'ї', 'k': 'к', 'o': 'о', 'p': 'р', 'x': 'х', 'y': 'у', 'ë': 'ё',
  'A': 'А', 'B': 'В', 'C': 'С', 'E': 'Е', 'H': 'Н', 'I': 'І', 'Ï': 'Ї', 'K': 'К', 'M': 'М', 'O': 'О', 'P': 'Р', 'T': 'Т', 'X': 'Х', 'Y': 'У', 'Ë': 'Ё',
};
const GRK_TO_CYR = {
  'Α': 'А', 'Β': 'В', 'Ε': 'Е', 'Η': 'Н', 'Ι': 'І', 'Κ': 'К', 'Μ': 'М', 'Ο': 'О', 'Ρ': 'Р', 'Τ': 'Т', 'Χ': 'Х',
  'α': 'а', 'ι': 'і', 'κ': 'к', 'ο': 'о', 'ρ': 'р',
};
const LAT_TO_GRK = {
  'A': 'Α', 'B': 'Β', 'E': 'Ε', 'Z': 'Ζ', 'H': 'Η', 'I': 'Ι', 'K': 'Κ', 'M': 'Μ', 'N': 'Ν', 'O': 'Ο', 'P': 'Ρ', 'T': 'Τ', 'Y': 'Υ', 'X': 'Χ',
  'o': 'ο', 'v': 'ν', 'i': 'ι', 'k': 'κ', 'p': 'ρ', 'u': 'υ',
};
const CYR_TO_GRK = {
  'А': 'Α', 'В': 'Β', 'Е': 'Ε', 'Н': 'Η', 'І': 'Ι', 'К': 'Κ', 'М': 'Μ', 'О': 'Ο', 'Р': 'Ρ', 'Т': 'Τ', 'Х': 'Χ',
  'о': 'ο', 'і': 'ι', 'к': 'κ', 'р': 'ρ',
};
const TO_SCRIPT = {
  Latin: { Cyrillic: CYR_TO_LAT, Greek: GRK_TO_LAT },
  Cyrillic: { Latin: LAT_TO_CYR, Greek: GRK_TO_CYR },
  Greek: { Latin: LAT_TO_GRK, Cyrillic: CYR_TO_GRK },
};

/** Підрахунок літер за писемностями для всього тексту. */
export function scriptStats(text) {
  const counts = {};
  for (const ch of text || '') {
    if (!/\p{L}/u.test(ch)) continue;
    const s = scriptOf(ch);
    counts[s] = (counts[s] || 0) + 1;
  }
  return counts;
}

function dominantOf(counts, fallbackOrder) {
  let best = null, bestN = -1;
  for (const [s, n] of Object.entries(counts)) {
    if (n > bestN || (n === bestN && fallbackOrder.indexOf(s) < fallbackOrder.indexOf(best))) { best = s; bestN = n; }
  }
  return best;
}

/** Знаходить слова, у яких змішано кілька писемностей (напр. латиниця + кирилиця). */
export function analyzeMixed(text) {
  text = text || '';
  const total = scriptStats(text);
  const textOrder = Object.entries(total).sort((a, b) => b[1] - a[1]).map(([s]) => s);
  const words = [];
  for (const w of segmentWords(text)) {
    if (!w.isWordLike) continue;
    const counts = {};
    const chars = [];
    for (const ch of w.segment) {
      const isLetter = /\p{L}/u.test(ch);
      const s = isLetter ? scriptOf(ch) : null;
      chars.push({ ch, script: s });
      if (s && s !== 'Common' && s !== 'Inherited') counts[s] = (counts[s] || 0) + 1;
    }
    const groups = new Set(Object.keys(counts).map((s) => SCRIPT_GROUP[s] || s));
    if (groups.size < 2) continue;
    const dominant = dominantOf(counts, textOrder);
    const map = TO_SCRIPT[dominant] || {};
    let fixed = '', unresolved = 0;
    for (const c of chars) {
      if (c.script && c.script !== dominant && c.script !== 'Common' && c.script !== 'Inherited') {
        const rep = map[c.script] && map[c.script][c.ch];
        c.foreign = true;
        if (rep) { c.fix = rep; fixed += rep; } else { unresolved++; fixed += c.ch; }
      } else fixed += c.ch;
    }
    words.push({ word: w.segment, index: w.index, length: w.segment.length, counts, dominant, chars, fixed, fixable: fixed !== w.segment, unresolved });
  }
  return { words, total };
}

/** Виправляє змішані слова (усі або вибрані за індексами в масиві words). */
export function fixMixed(text, only = null) {
  const { words } = analyzeMixed(text);
  let out = text, n = 0;
  const list = words.filter((w, i) => w.fixable && (!only || only.includes(i))).sort((a, b) => b.index - a.index);
  for (const w of list) {
    out = out.slice(0, w.index) + w.fixed + out.slice(w.index + w.length);
    n++;
  }
  return { text: out, fixed: n };
}

// ---------------------------------------------------------------------------
// Компактний режим
// ---------------------------------------------------------------------------
const B = '(?<![\\p{L}\\p{N}\'’ʼ])';
const E = '(?![\\p{L}\\p{N}\'’ʼ])';
function wordRe(phrase) {
  const esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`${B}${esc}${E}`, 'giu');
}

/** Переносить регістр першої літери/усього слова зі зразка на заміну. */
export function matchCase(sample, rep) {
  if (!rep) return rep;
  const letters = sample.replace(/[^\p{L}]/gu, '');
  if (letters.length > 1 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) return rep.toUpperCase();
  const first = sample.match(/\p{L}/u);
  if (first && first.index === 0 && first[0] === first[0].toUpperCase() && first[0] !== first[0].toLowerCase()) {
    return rep.replace(/^\p{L}/u, (c) => c.toUpperCase());
  }
  return rep;
}

const SHORTEN = [
  // українська
  ['для того, щоб', 'щоб'], ['для того щоб', 'щоб'], ['у зв’язку з тим, що', 'бо'], ["у зв'язку з тим, що", 'бо'], ['у зв’язку з тим що', 'бо'],
  ['тому що', 'бо'], ['оскільки', 'бо'], ['на даний момент', 'зараз'], ['в даний момент', 'зараз'], ['у даний момент', 'зараз'],
  ['на сьогоднішній день', 'сьогодні'], ['в даний час', 'зараз'], ['у даний час', 'зараз'], ['в тому числі', 'зокрема'], ['у тому числі', 'зокрема'],
  ['і так далі', 'тощо'], ['та інше', 'тощо'], ['та інші', 'тощо'], ['у разі якщо', 'якщо'], ['в разі якщо', 'якщо'], ['у випадку, якщо', 'якщо'],
  ['у випадку якщо', 'якщо'], ['наприклад', 'напр.'], ['гривень', 'грн'], ['гривні', 'грн'], ['гривня', 'грн'], ['хвилин', 'хв'], ['годин', 'год'],
  ['тисяч', 'тис.'], ['мільйонів', 'млн'], ['безкоштовна доставка', 'безкоштовна доставка'], ['будь ласка', 'будь ласка'],
  ['максимально швидко', 'швидко'], ['абсолютно безкоштовно', 'безкоштовно'], ['абсолютно безплатно', 'безплатно'],
  // English
  ['in order to', 'to'], ['due to the fact that', 'because'], ['at this point in time', 'now'], ['at the present time', 'now'],
  ['at the moment', 'now'], ['for example', 'e.g.'], ['and so on', 'etc.'], ['as soon as possible', 'ASAP'], ['free of charge', 'free'],
  ['completely free', 'free'], ['in the event that', 'if'], ['a large number of', 'many'], ['the majority of', 'most'],
  ['information', 'info'], ['percent', '%'], ['minutes', 'min'], ['hours', 'hrs'],
].filter(([a, b]) => a !== b).map(([from, to]) => [wordRe(from), to]);

const UA_MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const UA_DATE_RE = new RegExp(`(?<![\\p{N}])(\\d{1,2})\\s+(${UA_MONTHS.join('|')})(?:\\s+(\\d{4})(?:\\s*(?:року|р\\.))?)?${E}`, 'giu');
const EN_MONTHS = ['January', 'February', 'March', 'April', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EN_MONTH_RE = new RegExp(`${B}(${EN_MONTHS.join('|')})${E}`, 'gu');

/** Скорочує дати: «30 листопада» → «30.11», «December 31» → «Dec 31». */
export function shortenDates(s) {
  return s
    .replace(UA_DATE_RE, (m, d, mon, y) => `${d.padStart(2, '0')}.${String(UA_MONTHS.indexOf(mon.toLowerCase()) + 1).padStart(2, '0')}${y ? '.' + y : ''}`)
    .replace(EN_MONTH_RE, (m) => (m === 'September' ? 'Sept' : m.slice(0, 3)));
}

const FILLERS = ['дуже', 'справді', 'абсолютно', 'буквально', 'фактично', 'really', 'very', 'actually', 'basically', 'literally', 'truly'];
const FILLER_RES = FILLERS.map((w) => new RegExp(`${B}${w}\\s+`, 'giu'));

const DECOR_SYMBOLS_RE = /[★☆✦✧✩✪✫✬✭✮✯✰❖◆◇◈■□▪▫●○◉◎►▻▶▸▹➤➜➔➙➛➝➞➟➠⟶⇒→⟹·•⁃∙‣❯❱]/gu;
const EMOJI_SEQ_RE = /(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)(?:[\u{E0020}-\u{E007F}]+)?/gu;

export function stripEmoji(text) {
  return text.replace(EMOJI_SEQ_RE, '').replace(/[ \t]{2,}/g, ' ').replace(/^[ \t]+|[ \t]+$/gm, '');
}

/** Залишає лише перше емодзі в тексті. */
export function keepFirstEmoji(text) {
  let seen = false;
  return text.replace(EMOJI_SEQ_RE, (m) => (seen ? '' : ((seen = true), m))).replace(/[ \t]{2,}/g, ' ').replace(/^[ \t]+|[ \t]+$/gm, '');
}

export function tidySpacing(text) {
  return text
    .replace(/[ \t]+/g, (m) => (m.includes('\t') && m.length === 1 ? '\t' : ' '))
    .replace(/ +([,.;:!?…%)\]»”])/g, '$1')
    .replace(/([(\[«„]) +/g, '$1')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Компактний режим. Повертає { text, saved, steps[] }.
 * opts: collapseSpaces, removeBlankLines, joinLines, shorten, removeFillers, dedupePunct, removeDecor, removeEmoji, joinSeparator
 */
export function compactText(text, opts = {}) {
  const o = { collapseSpaces: true, removeBlankLines: true, joinLines: false, shorten: true, removeFillers: false, dedupePunct: true, removeDecor: false, removeEmoji: false, joinSeparator: ' ', ...opts };
  const before = graphemeCount(text || '');
  let t = text || '';
  const steps = [];
  const step = (name, fn) => { const n = fn(t); if (n !== t) { steps.push(name); t = n; } };
  if (o.removeDecor) step('скинуто оформлення', (s) => resetDecor(s).replace(DECOR_SYMBOLS_RE, '').replace(/^[ \t]+/gm, ''));
  if (o.removeEmoji) step('прибрано емодзі', stripEmoji);
  if (o.shorten) step('скорочено фрази', (s) => SHORTEN.reduce((acc, [re, to]) => acc.replace(re, (m) => matchCase(m, to)), s).replace(/(\d)\s*(?:відсотк(?:ів|и|а)|%)/giu, '$1%'));
  if (o.shorten) step('скорочено дати', shortenDates);
  if (o.removeFillers) step('прибрано слова-паразити', (s) => FILLER_RES.reduce((acc, re) => acc.replace(re, ''), s));
  if (o.dedupePunct) {
    step('прибрано повтори знаків', (s) => s
      .replace(/([!?])\1+/g, '$1')
      .replace(/\.{3,}/g, '…')
      .replace(/,{2,}/g, ',')
      .replace(/(\p{Extended_Pictographic}\uFE0F?)(?:\s*\1)+/gu, (m, e) => (/^[\u2B50\u2605\u{1F31F}]/u.test(e) ? m : e))); // \u0440\u0435\u0439\u0442\u0438\u043D\u0433 \u2B50\u2B50\u2B50\u2B50\u2B50 \u043D\u0435 \u0447\u0456\u043F\u0430\u0454\u043C\u043E
  }
  if (o.removeBlankLines) step('прибрано порожні рядки', (s) => s.replace(/\n[ \t]*(?:\n[ \t]*)+/g, '\n'));
  if (o.joinLines) step('рядки об’єднано', (s) => s.split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l, i, arr) => (i < arr.length - 1 && /[\p{L}\p{N}]$/u.test(l) && o.joinSeparator === ' ' ? l + '.' : l)).join(o.joinSeparator));
  if (o.collapseSpaces) step('стиснуто пробіли', tidySpacing);
  const after = graphemeCount(t);
  return { text: t, before, after, saved: before - after, steps };
}

// ---------------------------------------------------------------------------
// CSV (RFC 4180)
// ---------------------------------------------------------------------------
export function csvCell(v) {
  if (v == null) return '';
  const s = String(v);
  return /[",\r\n]|^\s|\s$/.test(s) || s === '' ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(rows) {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  text = (text || '').replace(/^\uFEFF/, '');
  const delim = (() => {
    const first = text.split(/\r?\n/, 1)[0] || '';
    const c = (first.match(/,/g) || []).length, s = (first.match(/;/g) || []).length, t = (first.match(/\t/g) || []).length;
    return t > c && t > s ? '\t' : s > c ? ';' : ',';
  })();
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Тексти з CSV: колонка з найдовшими значеннями; рядок заголовка пропускається. */
export function textsFromCSV(text) {
  const rows = parseCSV(text);
  if (!rows.length) return [];
  const cols = Math.max(...rows.map((r) => r.length));
  let best = 0, bestLen = -1;
  for (let c = 0; c < cols; c++) {
    const len = rows.reduce((a, r) => a + (r[c] || '').length, 0);
    if (len > bestLen) { best = c; bestLen = len; }
  }
  let vals = rows.map((r) => r[best] || '');
  if (/^(text|texts|текст|тексти|primary( text)?|headline|description|заголовок|опис|content)$/i.test(vals[0].trim())) vals = vals.slice(1);
  return vals.filter((v) => v.trim() !== '');
}
