// Unicode Studio — варіативність формулювань і генерація 5 варіантів тексту.
// Усе на шаблонах і словниках (без мережі): синоніми для поширених маркетингових слів (UA/EN),
// шаблони фраз, варіанти пунктуації/емодзі, структурування рядками.
import {
  graphemeCount, splitSentences, wordCount, mulberry32, hashString, applyStyle, resetDecor, cleanInvisibles,
  fixMixed, tidySpacing, compactText, stripEmoji, keepFirstEmoji, matchCase, STYLE_BY_ID, scanInvisibles, analyzeMixed,
} from './core.js';

const B = '(?<![\\p{L}\\p{N}\'’ʼ])';
const E = '(?![\\p{L}\\p{N}\'’ʼ])';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function detectLang(text) {
  const cyr = (String(text).match(/\p{Script=Cyrillic}/gu) || []).length;
  const lat = (String(text).match(/[A-Za-z]/g) || []).length;
  return lat > cyr ? 'en' : 'uk';
}

// ---------------------------------------------------------------------------
// Синоніми. Кожна група — взаємозамінні слова/фрази В ОДНІЙ граматичній формі.
// ---------------------------------------------------------------------------
const UA_GROUPS = [
  ['купуй', 'замовляй', 'обирай'],
  ['купуйте', 'замовляйте', 'обирайте'],
  ['купити', 'замовити', 'придбати'],
  ['отримай', 'забирай'],
  ['отримайте', 'забирайте'],
  ['переходь', 'заходь'],
  ['переходьте', 'заходьте'],
  ['реєструйся', 'записуйся'],
  ['реєструйтеся', 'записуйтеся'],
  ['поспішай', 'встигни'],
  ['поспішайте', 'встигніть'],
  ['спробуй', 'випробуй'],
  ['спробуйте', 'випробуйте'],
  ['не пропусти', 'не проґав'],
  ['не пропустіть', 'не проґавте'],
  ['встигніть до', 'лише до', 'тільки до'],
  ['швидко', 'оперативно', 'миттєво'],
  ['дуже', 'надзвичайно'],
  ['лише', 'тільки'],
  ['зараз', 'прямо зараз', 'вже зараз'],
  ['детальніше', 'докладніше', 'більше інформації'],
  ['безкоштовно', 'без жодної оплати'],
  ['кількість обмежена', 'пропозиція обмежена', 'кількість товару обмежена'],
  ['акція', 'спецпропозиція'], ['акцію', 'спецпропозицію'],
  ['клієнти', 'покупці'], ['клієнтів', 'покупців'], ['клієнтам', 'покупцям'],
  ['товари', 'продукти'], ['товарів', 'продуктів'],
  ['ціною', 'вартістю'],
  ['доставка', 'відправка'], ['доставку', 'відправку'], ['доставкою', 'відправкою'],
  ['оформіть замовлення', 'зробіть замовлення'], ['оформи замовлення', 'зроби замовлення'],
  // всі/усі, в/у навмисно не чергуємо: це залежить від милозвучності (попереднього слова).
];
// Прикметники твердої групи: однакові закінчення в усіх формах, тому міняємо лише основу.
const UA_ADJ_STEMS = [
  ['якісн', 'надійн'],
  ['вигідн', 'приваблив'],
  ['ексклюзивн', 'унікальн'],
  ['стильн', 'модн'],
  ['зручн', 'комфортн'],
  ['популярн', 'затребуван'],
  ['найкращ', 'топов'],
  ['швидк', 'оперативн'],
  ['чудов', 'прекрасн'],
  ['ідеальн', 'бездоганн'],
  ['спеціальн', 'особлив'],
];
const UA_ADJ_ENDINGS = ['ими', 'ого', 'ому', 'ою', 'ої', 'ій', 'им', 'их', 'ий', 'а', 'е', 'і', 'у'];

const EN_GROUPS = [
  ['shop now', 'buy now', 'order now'],
  ['learn more', 'find out more', 'see details'],
  ['sign up', 'register'],
  ['discover', 'explore'],
  ['amazing', 'incredible', 'stunning'],
  ['great', 'excellent', 'fantastic'],
  ['best', 'top'],
  ['latest', 'newest'],
  ['huge', 'massive'],
  ['fast', 'quick'],
  ['quickly', 'rapidly'],
  ['easy', 'simple', 'effortless'],
  ['exclusive', 'special'],
  ['deal', 'offer'], ['deals', 'offers'],
  ['hurry up', 'don’t wait', 'act fast'], ['hurry', 'act fast'],
  ['customers', 'clients'],
  ['high-quality', 'premium'],
  ['free shipping', 'free delivery'],
  ['limited offer', 'limited-time offer'],
  ['perfect', 'ideal'],
  ['beautiful', 'gorgeous'],
  ['affordable', 'budget-friendly'],
  ['don’t miss out', 'don’t miss it'], ["don't miss out", "don't miss it"],
];

function buildMatcher(groups, stems, endings) {
  const index = new Map();
  for (const g of groups) for (const p of g) index.set(p.toLowerCase(), g);
  const phrases = [...index.keys()].sort((a, b) => b.length - a.length).map((p) => esc(p).replace(/ /g, '\\s+'));
  const stemIndex = new Map();
  for (const g of stems || []) for (const s of g) stemIndex.set(s, g);
  const stemAlt = stems && stems.length ? `|(${[...stemIndex.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})(${endings.join('|')})` : '';
  const re = new RegExp(`${B}(?:(${phrases.join('|')})${stemAlt})${E}`, 'giu');
  return { re, index, stemIndex };
}

const MATCHERS = {
  uk: buildMatcher(UA_GROUPS, UA_ADJ_STEMS, UA_ADJ_ENDINGS),
  en: buildMatcher(EN_GROUPS),
};

/** Замінює слова синонімами. p — ймовірність заміни кожного входження. Повертає { text, count }. */
export function applySynonyms(text, rng, lang, p = 0.75) {
  const m = MATCHERS[lang] || MATCHERS.uk;
  let count = 0;
  const out = text.replace(m.re, (match, phrase, stem, ending) => {
    if (rng() > p) return match;
    if (phrase) {
      const g = m.index.get(phrase.toLowerCase().replace(/\s+/g, ' '));
      if (!g) return match;
      const alts = g.filter((x) => x.toLowerCase() !== phrase.toLowerCase().replace(/\s+/g, ' '));
      if (!alts.length) return match;
      count++;
      return matchCase(match, rng.pick(alts));
    }
    const g = m.stemIndex.get(stem.toLowerCase());
    if (!g) return match;
    const alts = g.filter((x) => x !== stem.toLowerCase());
    count++;
    return matchCase(match, rng.pick(alts) + ending.toLowerCase());
  });
  return { text: out, count };
}

// Шаблони фраз (змінюють конструкцію, зберігаючи зміст)
const PATTERNS = {
  uk: [
    {
      re: new RegExp(`${B}(?:знижка\\s+|мінус\\s+|[-−–])(\\d{1,3})\\s?%\\s+на${E}`, 'giu'),
      alts: (m, n) => [`знижка ${n}% на`, `-${n}% на`, `мінус ${n}% на`],
    },
  ],
  en: [
    {
      re: new RegExp(`${B}(?:(?:get|take|enjoy)\\s+(\\d{1,3})%\\s+off|save\\s+(\\d{1,3})%\\s+on)${E}`, 'giu'),
      alts: (m, a, b) => [`get ${a || b}% off`, `save ${a || b}% on`, `enjoy ${a || b}% off`],
    },
  ],
};

const SENTENCE_START_RE = /(?:^|[.!?…]\s+|\n)\s*(?:\p{Extended_Pictographic}️?\s*)*$/u;

function applyPatterns(text, rng, lang) {
  let count = 0;
  let out = text;
  for (const pt of PATTERNS[lang] || []) {
    out = out.replace(pt.re, (...args) => {
      const match = args[0];
      const offset = args[args.length - 2];
      const whole = args[args.length - 1];
      const alts = pt.alts(...args).filter((a) => a.toLowerCase() !== match.toLowerCase());
      if (!alts.length) return match;
      count++;
      let rep = matchCase(match, rng.pick(alts));
      // На початку речення/рядка — з великої літери
      if (SENTENCE_START_RE.test(whole.slice(0, offset))) rep = rep.replace(/^\p{L}/u, (c) => c.toUpperCase());
      return rep;
    });
  }
  return { text: out, count };
}

// ---------------------------------------------------------------------------
// Емодзі-акценти
// ---------------------------------------------------------------------------
export const TOPIC_EMOJI = [
  { id: 'sale', re: /знижк|акці|розпродаж|sale|discount|\d\s?%|deal|black friday|кешбек|cashback|промокод|promo|мінус|off\b/iu, emoji: ['🔥', '💥', '🏷️', '💸'] },
  { id: 'new', re: /новинк|нов(?:ий|а|е|і)\b|new\b|launch|запуск|старт|анонс|скоро|coming soon/iu, emoji: ['✨', '🆕', '🚀'] },
  { id: 'event', re: /запрошу|поді[яї]|захід|вебінар|конференц|event|webinar|invite|зустріч|meetup|концерт/iu, emoji: ['🎉', '📅', '🎟️'] },
  { id: 'job', re: /ваканс|шукаємо|hiring|job\b|career|резюме|\bcv\b/iu, emoji: ['💼', '🤝', '📢'] },
  { id: 'review', re: /відгук|review|рекоменд|testimonial|оцінк/iu, emoji: ['⭐', '💬', '❤️'] },
  { id: 'delivery', re: /доставк|delivery|shipping|відправк/iu, emoji: ['🚚', '📦'] },
  { id: 'gift', re: /подарун|gift|бонус|bonus|безкоштов|free\b/iu, emoji: ['🎁', '🎉'] },
  { id: 'time', re: /встигн|лише до|тільки до|до кінця|until|ends|last chance|останн|термін/iu, emoji: ['⏰', '⏳'] },
];
const DEFAULT_EMOJI = ['⚡', '✨', '💡', '👉'];

export function topicEmoji(text) {
  for (const t of TOPIC_EMOJI) if (t.re.test(text)) return t.emoji;
  return DEFAULT_EMOJI;
}

// Пули взаємозамінних емодзі (зірки рейтингу навмисно не чіпаємо)
const EMOJI_POOLS = [
  ['🔥', '💥', '⚡'], ['✨', '🆕', '🚀'], ['⏰', '⏳', '⌛'], ['🎉', '🎊', '🥳'], ['✅', '✔️', '☑️'], ['👉', '➡️', '👇'],
  ['💸', '💰', '🤑'], ['🚚', '📦'], ['💼', '👔'], ['📅', '🗓️'], ['📍', '📌'], ['❤️', '💜', '💖'], ['🎁', '🛍️'],
];
const POOL_OF = new Map();
for (const pool of EMOJI_POOLS) for (const e of pool) POOL_OF.set(e, pool);
const POOL_RE = new RegExp([...POOL_OF.keys()].sort((a, b) => b.length - a.length).map(esc).join('|'), 'gu');

function swapEmoji(text, rng) {
  const chosen = new Map();
  let count = 0;
  const out = text.replace(POOL_RE, (e) => {
    if (!chosen.has(e)) {
      const alts = POOL_OF.get(e).filter((x) => x !== e);
      chosen.set(e, rng() < 0.7 ? rng.pick(alts) : e);
    }
    const r = chosen.get(e);
    if (r !== e) count++;
    return r;
  });
  return { text: out, count };
}

const LEADING_EMOJI_RE = /^(?:\p{Extended_Pictographic}️?(?:‍\p{Extended_Pictographic}️?)*)\s*/u;
const BULLET_RE = /^\s*(?:(?:[•·▪▫◦‣⁃∙➤➜►▶→]|✅|✔️?|☑️?|🔹|🔸|👉|➡️?|▪️)\s*|[-–—*]\s+)/u;

function stripBullet(line) { return line.replace(BULLET_RE, ''); }
function capFirst(s) { return s.replace(/\p{L}/u, (c) => c.toUpperCase()); }

const CTA_RE = /^(?:\p{Extended_Pictographic}️?\s*)?(?:купуй|замовля|обира|отрима|забира|переход|заход|реєстру|записуй|дізна|спробуй|випробуй|пиш|телефону|дзвон|підпису|натисн|тисн|клікай|поспіша|встигн|придба|бронюй|shop|buy|order|get|grab|sign up|register|join|learn|discover|try|subscribe|call|click|book|start|download|install|visit)/iu;
export function isCTA(line) { return CTA_RE.test(line.trim()); }

// ---------------------------------------------------------------------------
// П'ять варіантів
// ---------------------------------------------------------------------------
export const VARIANT_TYPES = [
  { id: 'clean', title: 'Чистий', desc: 'NFC-нормалізація, без невидимих символів, змішаних скриптів, декоративних літер і зайвих пробілів' },
  { id: 'accent', title: 'Акцентний', desc: 'Декоративний стиль для латиниці й цифр у заголовку та ключових числах + емодзі-акцент' },
  { id: 'compact', title: 'Компактний', desc: 'Один абзац, стиснуті пробіли, скорочені довгі фрази та повтори' },
  { id: 'structured', title: 'Структурований', desc: 'Заголовок, маркований список і заклик до дії окремими рядками' },
  { id: 'paraphrase', title: 'Перефразований', desc: 'Синоніми, шаблони фраз, варіації пунктуації та емодзі' },
];

export const ACCENT_STYLES = ['bold', 'sansBold', 'boldItalic', 'sansBoldItalic'];
export const BULLETS = ['✅', '•', '—', '▪️', '🔹', '✔️', '➤'];
export const CTA_ARROWS = ['👉', '➡️', '→'];

/** «Чистий» текст: NFC + без небажаних невидимих символів + без змішаних скриптів + без декоративних літер + охайні пробіли. */
export function cleanText(text, { normalizeSpaces = true } = {}) {
  const notes = [];
  let t = String(text || '').normalize('NFC');
  const inv = cleanInvisibles(t, { normalizeSpaces });
  if (inv.removed) notes.push(`прибрано невидимих: ${inv.removed}`);
  if (inv.replaced) notes.push(`замінено пробілів: ${inv.replaced}`);
  t = inv.text;
  const mx = fixMixed(t);
  if (mx.fixed) notes.push(`виправлено змішаних слів: ${mx.fixed}`);
  t = mx.text;
  const plain = resetDecor(t);
  if (plain !== t) notes.push('скинуто декоративні літери');
  t = tidySpacing(plain);
  return { text: t, notes };
}

function splitHead(base) {
  const lines = base.split('\n');
  const firstIdx = lines.findIndex((l) => l.trim());
  if (firstIdx < 0) return { head: '', rest: '' };
  const nonEmpty = lines.filter((l) => l.trim()).length;
  if (nonEmpty > 1) return { head: lines[firstIdx], rest: lines.slice(firstIdx + 1).join('\n'), sep: '\n' };
  const sents = splitSentences(lines[firstIdx]);
  if (sents.length > 1) return { head: sents[0].replace(/\s+$/, ''), rest: sents.slice(1).join(''), sep: ' ' };
  return { head: lines[firstIdx], rest: '', sep: '' };
}

const LINKISH_RE = /^(?:[#@]|https?:|www\.)|[\w-]\.[a-z]{2,}(?:[/?#]|$)|@[\w-]+\./i;

function styleLatinAndDigits(s, styleId) {
  // Стилізуємо лише латинські літери й цифри; кирилиця, посилання, e-mail, хештеги — без змін.
  return s.split(/(\s+)/).map((tok) => (/^\s+$/.test(tok) || LINKISH_RE.test(tok) ? tok : tok.replace(/[A-Za-z0-9]+/g, (m) => applyStyle(m, styleId)))).join('');
}

function styleKeyNumbers(s, styleId) {
  return s.replace(/[-−]?\d+(?:[.,]\d+)?\s?(?:%|₴|\$|€|грн|uah|usd)/giu, (m) => m.replace(/\d+/g, (d) => applyStyle(d, styleId)));
}

function accentVariant(base, rng, opts) {
  const notes = [];
  const { head, rest, sep } = splitHead(base);
  // Якщо є цифри — обираємо стилі, що мають декоративні цифри (у курсивних їх немає в Unicode).
  const pool = /\d/.test(head) ? ACCENT_STYLES.filter((s) => STYLE_BY_ID[s].map.has('1')) : ACCENT_STYLES;
  const styleId = opts.accentStyle && opts.accentStyle !== 'auto' ? opts.accentStyle : rng.pick(pool);
  let h = styleLatinAndDigits(head, styleId);
  const r = styleKeyNumbers(rest, styleId);
  const styled = h !== head || r !== rest;
  if (styled) notes.push(`стиль: ${STYLE_BY_ID[styleId].label.toLowerCase()}`);
  if (/\p{Script=Cyrillic}/u.test(head)) notes.push('кирилиця без змін — декоративні стилі є лише для латиниці й цифр');
  if (opts.emoji !== false) {
    const pool = topicEmoji(base);
    if (LEADING_EMOJI_RE.test(h)) {
      const sw = swapEmoji(h, rng);
      h = sw.text;
    } else {
      h = `${rng.pick(pool)} ${h}`;
    }
    notes.push('емодзі-акцент');
  } else if (!styled && graphemeCount(head) <= 60) {
    h = head.toLocaleUpperCase('uk');
    notes.push('заголовок великими літерами');
  }
  return { text: (h + (rest ? sep + r : '')).trim(), notes };
}

function compactVariant(base, rng, opts) {
  const mode = opts.emoji === false ? 1 : rng.int(3); // 0 — залишити емодзі, 1 — прибрати, 2 — лише перше
  const lines = base.split('\n').map((l) => stripBullet(l)).join('\n');
  let res = compactText(lines, { joinLines: true, removeFillers: true, shorten: true, dedupePunct: true, removeEmoji: mode === 1 });
  let t = res.text;
  if (mode === 2) t = tidySpacing(keepFirstEmoji(t));
  const notes = [...res.steps.filter((s) => s !== 'стиснуто пробіли')];
  if (mode === 2 && t !== res.text) notes.push('лише перше емодзі');
  const saved = graphemeCount(base) - graphemeCount(t);
  if (saved > 0) notes.unshift(`−${saved} графем`);
  else notes.push('текст уже компактний');
  return { text: t, notes };
}

function structuredVariant(base, rng, opts) {
  const bullet = opts.bullet && opts.bullet !== 'auto' ? opts.bullet : rng.pick(BULLETS);
  const arrow = opts.emoji === false ? '→' : rng.pick(CTA_ARROWS);
  const lines = base.split('\n').map((l) => l.trim()).filter(Boolean);
  let head = null, items = [];
  if (lines.length > 1) { head = lines[0]; items = lines.slice(1); }
  else {
    const sents = splitSentences(base).map((s) => s.trim()).filter(Boolean);
    if (sents.length > 1) { head = sents[0]; items = sents.slice(1); }
    else {
      const parts = base.split(/\s*;\s+|\s+[—–]\s+|:\s+/).map((s) => s.trim()).filter(Boolean);
      if (parts.length > 1 && parts.every((p) => wordCount(p) >= 2)) { head = parts[0].replace(/[,:;]$/, '') + ':'; items = parts.slice(1); }
      else items = [base.trim()];
    }
  }
  items = items.map((i) => capFirst(stripBullet(i)).replace(/\.$/, '')).filter(Boolean);
  let cta = null;
  if (items.length > 1 && isCTA(items[items.length - 1])) cta = items.pop();
  else if (!head && items.length === 1 && isCTA(items[0])) { cta = items.pop(); }
  let out = '';
  if (head) out += head + '\n\n';
  out += items.map((i) => `${bullet} ${i}`).join('\n');
  if (cta) out += (items.length ? '\n\n' : '') + `${arrow} ${capFirst(cta.replace(LEADING_EMOJI_RE, ''))}`;
  return { text: out.trim(), notes: [`маркер «${bullet}»`, ...(cta ? ['заклик до дії окремим рядком'] : [])] };
}

function paraphraseVariant(base, rng, lang, opts) {
  let t = base;
  let changes = 0;
  const pt = applyPatterns(t, rng, lang); t = pt.text; changes += pt.count;
  const sy = applySynonyms(t, rng, lang, 0.8); t = sy.text; changes += sy.count;
  if (changes === 0) { const s2 = applySynonyms(t, rng, lang, 1); t = s2.text; changes += s2.count; }
  if (opts.emoji !== false) { const em = swapEmoji(t, rng); t = em.text; }
  // Пунктуація в кінці
  const roll = rng();
  if (/[^.!?…]\.$/.test(t) && roll < 0.5) t = t.replace(/\.$/, '!');
  else if (/[^!]!$/.test(t) && roll < 0.25) t = t.replace(/!$/, '.');
  const notes = [];
  if (changes) notes.push(`замінено слів/фраз: ${changes}`);
  else notes.push('мало слів зі словника — змінено лише пунктуацію/емодзі');
  if (t === base) {
    if (/[^!?…]$/.test(t)) t = t.replace(/\.?$/, '!');
    else if (/!$/.test(t)) t = t.replace(/!$/, '.');
  }
  return { text: t, notes };
}

/**
 * Генерує рівно 5 варіантів. gen — номер генерації (кожне «Згенерувати ще» = +1), prev — тексти попереднього набору.
 * opts: { accentStyle: 'auto'|styleId, bullet: 'auto'|символ, emoji: boolean, lang: 'auto'|'uk'|'en' }
 */
export function generateVariants(source, { gen = 0, opts = {}, prev = null } = {}) {
  const lang = !opts.lang || opts.lang === 'auto' ? detectLang(source) : opts.lang;
  const clean = cleanText(source);
  const base = clean.text;
  const seed0 = (hashString(source) ^ Math.imul(gen + 1, 0x9E3779B1)) >>> 0;
  const make = {
    clean: () => ({ text: base, notes: clean.notes.length ? clean.notes : ['текст уже був чистим'] }),
    accent: (rng) => accentVariant(base, rng, opts),
    compact: (rng) => compactVariant(base, rng, opts),
    structured: (rng) => structuredVariant(base, rng, opts),
    paraphrase: (rng) => paraphraseVariant(base, rng, lang, opts),
  };
  return VARIANT_TYPES.map((vt, k) => {
    let res = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const rng = mulberry32(seed0 + (k + 1) * 7919 + attempt * 104729);
      res = make[vt.id](rng);
      if (!prev || vt.id === 'clean' || res.text !== prev[vt.id]) break;
    }
    return { id: vt.id, n: k + 1, title: vt.title, desc: vt.desc, text: res.text, notes: res.notes, lang };
  });
}

/** Підсумок для «Чистого» тексту (для інтерфейсу): скільки невидимих і змішаних слів знайдено. */
export function issuesSummary(text) {
  const inv = scanInvisibles(text).filter((i) => !i.legit);
  const mixed = analyzeMixed(text).words.length;
  return { invisibles: inv.length, mixed };
}

export { stripEmoji };
