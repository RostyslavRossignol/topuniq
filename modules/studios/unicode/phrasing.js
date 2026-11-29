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
  // Типові рекламні звороти (додано після ручної перевірки: на звичайних текстах раніше мінялося 1–2 слова)
  ['записуйтесь', 'реєструйтесь'], ['записуйся', 'реєструйся'],
  ['замовляйте зараз', 'замовляйте вже сьогодні', 'оформлюйте замовлення зараз'],
  ['перший урок', 'перше заняття'], ['першого уроку', 'першого заняття'],
  ['за посиланням', 'за лінком'],
  ['хочете', 'мрієте'], ['хочеш', 'мрієш'],
  ['допоможе', 'дозволить'],
  ['по всій Україні', 'по всій країні'], ['по Україні', 'по всій Україні'],
  ['знижки до', 'знижки аж до'],
  ['пропозиція обмежена', 'кількість місць обмежена'],
  // всі/усі, в/у навмисно не чергуємо: це залежить від милозвучності (попереднього слова).
];
// Прикметники твердої групи: однакові закінчення в усіх формах, тому міняємо лише основу.
const UA_ADJ_STEMS = [
  ['якісн', 'надійн'],
  ['вигідн', 'приваблив'],
  ['ексклюзивн', 'унікальн'],
  ['безкоштовн', 'безплатн'],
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
  ['while stocks last', 'while supplies last', 'before it’s gone'],
  ['on every order', 'on all orders'],
  ['book a free consultation', 'get a free consultation', 'schedule a free call'],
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

// Емодзі за змістом речення (замість одного емодзі на весь текст — ручна перевірка показала, що
// «Акцентний» для кириличного тексту майже не відрізнявся від оригіналу).
const SENTENCE_EMOJI = [
  [/доставк|відправк|shipping|delivery/iu, ['🚚', '📦']],
  [/безкоштовн|безплатн|подарун|бонус|\bfree\b|\bgift|\bbonus/iu, ['🎁']],
  [/знижк|розпродаж|акці|[-−]\d+\s?%|\d+\s?%|\bsale\b|\boff\b|discount/iu, ['💸', '🏷️']],
  [/обмежен|встигн|лише до|тільки до|сьогодні|\blimited|stocks last|\bhurry|\btoday/iu, ['⏳']],
  [/урок|курс|навчан|занятт|\blesson|\bcourse|\blearn/iu, ['📚', '🎓']],
  [/гарант|якіс|надійн|\bquality|guarantee/iu, ['✅']],
  [/телефон|дзвон|пишіть|директ|\bcall\b|\bmessage|\bdm\b/iu, ['📞', '💬']],
];
function sentenceEmoji(s, rng, used) {
  for (const [re, pool] of SENTENCE_EMOJI) {
    if (!re.test(s)) continue;
    const free = pool.filter((e) => !used.has(e));
    if (free.length) return rng.pick(free);
  }
  return null;
}
/** Додає емодзі на початок кожного речення/рядка за змістом; заклик до дії — зі стрілкою. Емодзі не повторюються. */
function accentSentences(text, rng, used = new Set()) {
  let added = 0;
  const one = (s) => {
    const t = s.trim();
    if (!t || LEADING_EMOJI_RE.test(t) || BULLET_RE.test(t)) return s;
    const e = isCTA(t) ? rng.pick(CTA_ARROWS.filter((a) => a !== '→')) : sentenceEmoji(t, rng, used);
    if (e) used.add(e);
    if (!e) return s;
    added++;
    return s.replace(t, `${e} ${t}`);
  };
  const out = text.split('\n').map((line) => (line.includes('. ') || line.includes('! ') || line.includes('? ')
    ? splitSentences(line).map(one).join('')
    : one(line))).join('\n');
  return { text: out, added };
}

function accentVariant(base, rng, opts) {
  const notes = [];
  const { head, rest, sep } = splitHead(base);
  // Якщо є цифри — обираємо стилі, що мають декоративні цифри (у курсивних їх немає в Unicode).
  const pool = /\d/.test(head) ? ACCENT_STYLES.filter((s) => STYLE_BY_ID[s].map.has('1')) : ACCENT_STYLES;
  const styleId = opts.accentStyle && opts.accentStyle !== 'auto' ? opts.accentStyle : rng.pick(pool);
  let h = styleLatinAndDigits(head, styleId);
  let r = styleKeyNumbers(rest, styleId);
  const styled = h !== head || r !== rest;
  if (styled) notes.push(`стиль: ${STYLE_BY_ID[styleId].label.toLowerCase()}`);
  if (/\p{Script=Cyrillic}/u.test(head)) notes.push('кирилиця без змін — декоративні стилі є лише для латиниці й цифр');
  if (opts.emoji !== false) {
    const pool = topicEmoji(base);
    const used = new Set();
    if (LEADING_EMOJI_RE.test(h)) {
      const sw = swapEmoji(h, rng);
      h = sw.text;
    } else {
      const e = rng.pick(pool);
      used.add(e);
      h = `${e} ${h}`;
    }
    notes.push('емодзі-акцент');
    if (r) {
      const acc = accentSentences(r, rng, used);
      if (acc.added) { r = acc.text; notes.push(`емодзі за змістом речень: ${acc.added}`); }
    }
  } else if (!styled && graphemeCount(head) <= 60) {
    h = head.toLocaleUpperCase('uk');
    notes.push('заголовок великими літерами');
  }
  return { text: (h + (rest ? sep + r : '')).trim(), notes };
}

const OFFER_RE = /\d+\s?%|[-−]\d|безкоштовн|безплатн|знижк|подарун|бонус|\d+\s?(?:грн|₴|\$|€)|\bfree\b|\boff\b|\bsale\b|\bdiscount|\bbonus/iu;
// Типові надлишкові звороти в рекламі (стиснення без втрати змісту)
const AD_TRIMS = [
  [/\s+(?:у|в)\s+нашому\s+(?:інтернет-)?магазині/giu, ''],
  [/\s+in\s+our\s+(?:online\s+)?(?:store|shop)/gi, ''],
  [/(доставк[аиуою]{1,2}|відправк[аиуою]{1,2})\s+по\s+(?:всій\s+)?Україні/giu, '$1'],
  [/\s+на\s+всі(?=\s+\p{L})/giu, ' на'],
];
/** Прибирає другорядні речення: лишаються перше (гачок), речення з вигодою та заклик до дії. */
function dropSecondary(text) {
  const sents = splitSentences(text).map((s) => s.trim()).filter(Boolean);
  if (sents.length < 3) return text;
  const keep = sents.filter((s, i) => i === 0 || isCTA(s) || OFFER_RE.test(s));
  return keep.length < sents.length ? keep.join(' ') : text;
}
/** Заклик до дії без хвоста («Замовляйте зараз — кількість обмежена» → «Замовляйте зараз!», «Shop now while stocks last!» → «Shop now!»). */
function trimCtaTail(text) {
  let t = text.replace(/((?:^|[.!?…]\s+)(?:\p{Extended_Pictographic}️?\s*)?)([^.!?…]+?)\s+[—–-]\s+[^.!?…]+([.!?…]?)\s*$/u, (m, pre, cta, end) => (isCTA(cta) ? `${pre}${cta}!` : m));
  t = t.replace(/((?:^|[.!?…]\s+)(?:\p{Extended_Pictographic}️?\s*)?)((?:shop|buy|order|book|get|grab)\s+(?:it\s+)?(?:now|today))\s+(?:while|before|until|and)\b[^.!?…]*[.!?…]?\s*$/iu, '$1$2!');
  return t;
}

function compactVariant(base, rng, opts) {
  const mode = opts.emoji === false ? 1 : rng.int(3); // 0 — залишити емодзі, 1 — прибрати, 2 — лише перше
  const lines = base.split('\n').map((l) => stripBullet(l)).join('\n');
  let res = compactText(lines, { joinLines: true, removeFillers: true, shorten: true, dedupePunct: true, removeEmoji: mode === 1 });
  let t = res.text;
  // Справжнє скорочення: другорядні речення, надлишкові звороти, хвіст заклику
  const t0 = t;
  t = dropSecondary(t);
  if (t !== t0) res.steps.push('прибрано другорядні речення');
  const t1 = t;
  t = AD_TRIMS.reduce((acc, [re, by]) => acc.replace(re, by), t);
  t = trimCtaTail(t);
  if (t !== t1) res.steps.push('прибрано надлишкові звороти');
  t = tidySpacing(t);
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
/** «Вигода першою»: речення з пропозицією (цифри, %, безкоштовно) — на початок, заклик до дії — у кінець. */
function offerFirstVariant(base) {
  const sents = splitSentences(base.replace(/\n+/g, ' ')).map((s) => s.trim()).filter(Boolean);
  // Якщо вигода вже в першому реченні — перебудовувати нічого (інакше наперед вилізе другорядна пропозиція)
  if (sents.length < 2 || OFFER_RE.test(sents[0])) return null;
  const idx = sents.findIndex((s, i) => i > 0 && !isCTA(s) && OFFER_RE.test(s));
  if (idx < 1) return null;
  const offer = sents[idx].replace(/\.$/, '!');
  const rest = sents.filter((_, i) => i !== idx);
  const cta = rest.length > 1 && isCTA(rest[rest.length - 1]) ? rest.pop() : null;
  return { text: [offer, ...rest, ...(cta ? [cta] : [])].join(' '), notes: ['вигоду винесено на початок', ...(cta ? ['заклик до дії — у кінці'] : [])] };
}

// Гачки-запитання на початок (якщо текст не можна перебудувати інакше)
const HOOKS = {
  uk: { sale: ['Шукаєте вигідну пропозицію?', 'Давно чекали на знижки?'], course: ['Давно хотіли почати?', 'Шукаєте, з чого почати?'], generic: ['Маємо для вас дещо особливе.', 'Ось що варто знати.'] },
  en: { sale: ['Looking for a great deal?', 'Been waiting for a sale?'], course: ['Ready to start?', 'Want to finally get started?'], generic: ['Here’s something special for you.', 'Here’s what you need to know.'] },
};
function hookVariant(base, rng, lang) {
  const h = HOOKS[lang] || HOOKS.uk;
  const topic = /знижк|розпродаж|акці|\d+\s?%|sale|off\b|discount|deal/iu.test(base) ? 'sale' : /курс|урок|навчан|course|lesson|learn/iu.test(base) ? 'course' : 'generic';
  return { text: `${rng.pick(h[topic])} ${base}`.trim(), notes: ['додано гачок-запитання на початок'] };
}

// Порівнюємо з урахуванням емодзі (для «Акцентного» емодзі — і є відмінність), без урахування пробілів і регістру
const sameText = (a, b) => String(a).replace(/\s+/g, ' ').trim().toLowerCase() === String(b).replace(/\s+/g, ' ').trim().toLowerCase();

export function generateVariants(source, { gen = 0, opts = {}, prev = null } = {}) {
  const lang = !opts.lang || opts.lang === 'auto' ? detectLang(source) : opts.lang;
  const clean = cleanText(source);
  const base = clean.text;
  const seed0 = (hashString(source) ^ Math.imul(gen + 1, 0x9E3779B1)) >>> 0;
  const make = {
    // Якщо очищати нічого — замість копії оригіналу даємо корисний варіант «Вигода першою» (або гачок)
    clean: (rng) => (clean.notes.length ? { text: base, notes: clean.notes }
      : (offerFirstVariant(base) ? { ...offerFirstVariant(base), title: 'Вигода першою', desc: 'Пропозиція з цифрами — на початку, заклик до дії — в кінці (текст уже був чистим)' }
        : { ...hookVariant(base, rng, lang), title: 'З гачком', desc: 'Запитання-гачок на початку (текст уже був чистим)' })),
    accent: (rng) => accentVariant(base, rng, opts),
    compact: (rng) => compactVariant(base, rng, opts),
    structured: (rng) => structuredVariant(base, rng, opts),
    paraphrase: (rng) => paraphraseVariant(base, rng, lang, opts),
  };
  const out = VARIANT_TYPES.map((vt, k) => {
    let res = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const rng = mulberry32(seed0 + (k + 1) * 7919 + attempt * 104729);
      res = make[vt.id](rng);
      if (!prev || res.text !== prev[vt.id]) break;
    }
    return { id: vt.id, n: k + 1, title: res.title || vt.title, desc: res.desc || vt.desc, text: res.text, notes: res.notes, lang };
  });
  // Жоден варіант не повинен збігатися з оригіналом чи з іншим варіантом (ручна перевірка: раніше 2 з 5 були копіями)
  out.forEach((v, k) => {
    const dup = (v.id !== 'clean' || !clean.notes.length) && (sameText(v.text, source) || out.some((o, j) => j < k && sameText(o.text, v.text)));
    if (!dup) return;
    if (v.id === 'compact') {
      // Компактний не може ставати довшим: лишаємо заголовок і заклик до дії
      const sents = splitSentences(v.text).map((s) => s.trim()).filter(Boolean);
      const cta = sents.length > 1 && isCTA(sents[sents.length - 1]) ? sents[sents.length - 1] : null;
      if (sents.length > 1) { v.text = [sents[0], ...(cta && cta !== sents[0] ? [cta] : [])].join(' '); v.notes = ['лише заголовок і заклик до дії']; }
      return;
    }
    const rng = mulberry32(seed0 + 777 * (k + 1));
    const alt = hookVariant(base, rng, lang);
    v.text = alt.text;
    v.notes = [...(v.notes || []), ...alt.notes];
  });
  return out;
}

/** Підсумок для «Чистого» тексту (для інтерфейсу): скільки невидимих і змішаних слів знайдено. */
export function issuesSummary(text) {
  const inv = scanInvisibles(text).filter((i) => !i.legit);
  const mixed = analyzeMixed(text).words.length;
  return { invisibles: inv.length, mixed };
}

export { stripEmoji };
