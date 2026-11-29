// Emoji Studio — оформлення тексту стандартними емодзі (чисті функції, без DOM).
// Усі емодзі в списках нижче — повністю кваліфіковані RGI-послідовності; selfCheck() звіряє їх із каталогом.

// ---------- Детермінований генератор випадкових чисел (щоб шаблон відтворював той самий вигляд) ----------
export function mulberry32(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
export function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const newSeed = () => (Math.floor(Math.random() * 0xffffffff) ^ (Date.now() & 0xffff)) >>> 0;

// ---------- Цифри: клавіші-емодзі ----------
const VS16 = '\u{FE0F}';
const KEYCAP_MARK = '\u{20E3}';
export const keycap = (d) => `${d}${VS16}${KEYCAP_MARK}`; // цифра + U+FE0F + U+20E3
export const KEYCAP_TEN = '\u{1F51F}'; // 🔟
export const KEYCAPS = ['#', '*', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map(keycap).concat(KEYCAP_TEN);

/** Число → клавіші: 1–9 → 1️⃣, 10 → 🔟, далі — кожна цифра окремою клавішею. */
export function keycapNumber(n) {
  if (n === 10) return KEYCAP_TEN;
  return String(n).split('').map(keycap).join('');
}

const isDigit = (c) => c >= '0' && c <= '9';

/**
 * Замінює цифри в тексті на клавіші-емодзі. Наявні клавіші (у т. ч. без U+FE0F) не дублюються,
 * а доводяться до повної форми. Окреме «10» за бажанням стає 🔟.
 */
export function digitsToKeycaps(text, { ten = true } = {}) {
  const cps = [...String(text)];
  const out = [];
  let converted = 0;
  const startsKeycap = (j) => cps[j + 1] === KEYCAP_MARK || (cps[j + 1] === VS16 && cps[j + 2] === KEYCAP_MARK);
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i];
    if (!isDigit(c)) { out.push(c); continue; }
    if (startsKeycap(i)) { // уже клавіша
      out.push(keycap(c));
      i += cps[i + 1] === VS16 ? 2 : 1;
      continue;
    }
    let j = i;
    while (j < cps.length && isDigit(cps[j]) && !startsKeycap(j)) j++;
    const run = cps.slice(i, j).join('');
    const prev = out.length ? out[out.length - 1] : '';
    const next = cps[j] || '';
    const standalone = !/[.,:/\d]/.test(prev) && !(/[.,:/]/.test(next) && isDigit(cps[j + 1] || ''));
    if (ten && run === '10' && standalone) out.push(KEYCAP_TEN);
    else out.push(run.split('').map(keycap).join(''));
    converted += run.length;
    i = j - 1;
  }
  return { text: out.join(''), converted };
}

// ---------- Латинські літери ----------
export const regionalLetter = (ch) => String.fromCodePoint(0x1f1e6 + ch.toUpperCase().charCodeAt(0) - 65);
export const REGIONAL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(regionalLetter);
export const isRegionalCp = (cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff;
const isRegionalChar = (ch) => !!ch && isRegionalCp(ch.codePointAt(0));

/** Літери, що мають власну «кнопку» в стандарті. */
export const BUTTON_LETTERS = { A: '🅰️', B: '🅱️', O: '🅾️', P: '🅿️', M: 'Ⓜ️', I: 'ℹ️' };
/** Слова, для яких є готова кнопка-емодзі. */
export const WORD_BUTTONS = {
  SOS: '🆘', OK: '🆗', NEW: '🆕', FREE: '🆓', COOL: '🆒', UP: '🆙', VS: '🆚', ID: '🆔',
  TOP: '🔝', END: '🔚', BACK: '🔙', SOON: '🔜', ATM: '🏧', WC: '🚾', ABC: '🔤', ABCD: '🔠',
};
/** Палітра літерних емодзі для вставки. */
export const LETTER_SYMBOLS = ['🅰️', '🅱️', '🆎', '🆑', '🅾️', '🅿️', 'Ⓜ️', 'ℹ️', '🆒', '🆓', '🆔', '🆕', '🆖', '🆗', '🆘', '🆙', '🆚', '🔠', '🔡', '🔤', '❌', '⭕', '❎', '🔝'];

export const SEPARATORS = [
  { id: 'space', value: ' ', name: 'пробіл' },
  { id: 'dot', value: '·', name: 'крапка ·' },
  { id: 'dash', value: '-', name: 'дефіс -' },
  { id: 'square', value: '▫️', name: 'квадратик ▫️' },
];

/**
 * Латиниця → емодзі-літери. Регіональні індикатори завжди розділяються видимим розділювачем,
 * бо сусідні пари зливаються в прапор (S+A = 🇸🇦). Невидимі символи не вставляються.
 * Кирилиця (і будь-що інше) лишається без змін.
 */
export function lettersToEmoji(text, { style = 'regional', sep = ' ', words = true } = {}) {
  const src = String(text);
  const out = [];
  let converted = 0;
  let last = 0;
  const lastChar = () => { const s = out.join(''); return s ? [...s].pop() : ''; };
  const re = /[A-Za-z]+/g;
  let m;
  let prevRunEnd = -1;
  while ((m = re.exec(src))) {
    let gap = src.slice(last, m.index);
    // Між двома перетвореними словами пробіл розширюємо, щоб межа слова лишалась помітною
    if (prevRunEnd === last && /^[ \t]+$/.test(gap) && sep === ' ') gap = '   ';
    out.push(gap);
    const word = m[0];
    let rep;
    if (words && WORD_BUTTONS[word.toUpperCase()]) rep = WORD_BUTTONS[word.toUpperCase()];
    else rep = word.split('').map((ch) => (style === 'buttons' && BUTTON_LETTERS[ch.toUpperCase()]) || regionalLetter(ch)).join(sep);
    converted += word.length;
    // Не дати злитися з індикаторами, що стоять поруч у вихідному тексті
    if (isRegionalChar([...rep][0]) && isRegionalChar(lastChar())) rep = (sep.trim() ? sep : ' ') + rep;
    const after = [...src.slice(m.index + word.length)][0];
    if (isRegionalChar([...rep].pop()) && isRegionalChar(after)) rep += sep.trim() ? sep : ' ';
    out.push(rep);
    last = m.index + word.length;
    prevRunEnd = last;
  }
  out.push(src.slice(last));
  const cyrillic = (src.match(/\p{Script=Cyrillic}/gu) || []).length;
  return { text: out.join(''), converted, cyrillic };
}

// ---------- Словник акцентів: ключові слова → емодзі ----------
// [основи слів (укр/англ), емодзі, тема]. Основа ≥ 4 символів збігається з початком слова, коротша — лише точно.
const ACCENTS = [
  [['знижк', 'discount', 'sale', 'знижен'], '💸', 'sale'],
  [['розпрод', 'акці', 'promo', 'промо'], '🔥', 'sale'],
  [['безкоштов', 'безплат', 'free', 'даром'], '🆓', 'sale'],
  [['новин', 'нові', 'новий', 'нове', 'нова', 'new'], '🆕', null],
  [['подару', 'gift', 'бонус', 'bonus', 'сюрприз'], '🎁', 'gift'],
  [['доставк', 'delivery', 'shipping', 'відправк'], '🚚', 'sale'],
  [['швидк', 'fast', 'quick', 'миттєв', 'instant'], '⚡', null],
  [['гаранті', 'guarantee', 'warranty', 'надійн', 'безпеч', 'secure', 'safe'], '🛡️', null],
  [['якіс', 'quality', 'преміум', 'premium', 'ексклюзив', 'exclusive'], '💎', 'beauty'],
  [['найкращ', 'best', 'топов', 'лідер', 'winner', 'переможц', 'перемог'], '🏆', 'sport'],
  [['ціна', 'ціни', 'ціну', 'price', 'вартіст'], '🏷️', 'sale'],
  [['гроші', 'грошей', 'money', 'заробі', 'дохід', 'прибут', 'profit', 'income'], '💰', 'money'],
  [['кешбек', 'cashback', 'оплат', 'payment', 'картк', 'card'], '💳', 'money'],
  [['телефон', 'дзвон', 'call', 'phone'], '📞', null],
  [['напиш', 'пишіть', 'пиши', 'direct', 'message', 'повідомлен', 'чат', 'chat'], '💬', null],
  [['посилан', 'link', 'лінк'], '🔗', null],
  [['сайт', 'website', 'онлайн', 'online'], '🌐', 'tech'],
  [['сьогодн', 'today', 'дата', 'календар'], '📅', null],
  [['обмежен', 'limited', 'останн', 'встигн', 'поспіш', 'hurry'], '⏳', 'sale'],
  [['годин', 'хвилин', 'time', 'час'], '⏰', null],
  [['увага', 'attention', 'важлив', 'important'], '❗', null],
  [['успіх', 'success', 'результат', 'result'], '🎯', null],
  [['ціль', 'цілі', 'goal', 'target'], '🎯', null],
  [['зрост', 'growth', 'ріст', 'рост'], '📈', 'money'],
  [['ідея', 'ідеї', 'idea', 'порад', 'лайфхак', 'tip'], '💡', 'edu'],
  [['любов', 'кохан', 'love', 'серц'], '❤️', 'love'],
  [['дяку', 'thank', 'вдячн'], '🙏', null],
  [['привіт', 'hello', 'вітаю', 'вітаєм'], '👋', null],
  [['кава', 'каву', 'кави', 'coffee', 'кав\'ярн'], '☕', 'food'],
  [['піца', 'піцу', 'піци', 'піцер', 'pizza'], '🍕', 'food'],
  [['смачн', 'їжа', 'їжу', 'food', 'обід', 'вечер', 'сніданок', 'ресторан', 'restaurant'], '😋', 'food'],
  [['торт', 'десерт', 'cake', 'dessert'], '🍰', 'food'],
  [['подорож', 'travel', 'тур', 'tour', 'відпуст', 'vacation', 'flight', 'авіа'], '✈️', 'travel'],
  [['море', 'моря', 'пляж', 'beach', 'sea'], '🏖️', 'travel'],
  [['гірськ', 'mountain', 'карпат'], '⛰️', 'travel'],
  [['сонц', 'sun', 'літо', 'літом', 'літні', 'літній', 'summer'], '☀️', 'travel'],
  [['зима', 'зимов', 'winter', 'сніг', 'snow'], '❄️', 'holiday'],
  [['весна', 'весни', 'весн', 'spring', 'квіт', 'flower'], '🌸', 'beauty'],
  [['осін', 'осен', 'autumn'], '🍂', null],
  [['свят', 'holiday', 'celebrat', 'вечірк', 'party'], '🎉', 'holiday'],
  [['день народж', 'birthday', 'народжен'], '🎂', 'holiday'],
  [['різдв', 'christmas', 'новоріч', 'new year', 'ялин'], '🎄', 'holiday'],
  [['магазин', 'shop', 'store', 'шопінг', 'покупк'], '🛍️', 'sale'],
  [['купи', 'купуй', 'buy', 'замов', 'order', 'кошик', 'cart'], '🛒', 'sale'],
  [['смартфон', 'smartphone', 'айфон', 'iphone', 'гаджет', 'gadget'], '📱', 'tech'],
  [['комп\'ютер', 'ноутбук', 'laptop', 'computer', 'програм', 'software', 'code', 'код'], '💻', 'tech'],
  [['запуск', 'launch', 'старт', 'start', 'стартап', 'startup'], '🚀', 'tech'],
  [['штучн', 'нейромереж', 'robot'], '🤖', 'tech'],
  [['навчан', 'курс', 'course', 'learn', 'урок', 'lesson', 'школ', 'school', 'вебінар', 'webinar'], '📚', 'edu'],
  [['книг', 'book', 'читан'], '📖', 'edu'],
  [['диплом', 'сертифікат', 'certificate', 'випуск', 'graduat'], '🎓', 'edu'],
  [['музик', 'music', 'пісн', 'song', 'концерт', 'concert'], '🎵', null],
  [['відео', 'video', 'фільм', 'movie', 'кіно'], '🎬', null],
  [['фото', 'photo', 'знімк'], '📸', null],
  [['спорт', 'sport', 'трену', 'workout', 'фітнес', 'fitness', 'зал', 'gym'], '💪', 'sport'],
  [['футбол', 'football', 'soccer', 'матч', 'match'], '⚽', 'sport'],
  [['здоров', 'health', 'вітамін', 'vitamin'], '🍏', 'eco'],
  [['краса', 'красу', 'beauty', 'макіяж', 'makeup', 'косметик', 'cosmetic'], '💄', 'beauty'],
  [['манікюр', 'нігт', 'nails', 'manicure'], '💅', 'beauty'],
  [['одяг', 'fashion', 'clothes', 'сукн', 'dress', 'стиль', 'style'], '👗', 'beauty'],
  [['дім', 'дому', 'домі', 'home', 'house', 'квартир', 'apartment', 'нерухом'], '🏠', null],
  [['автомоб', 'автівк', 'машин', 'car'], '🚗', null],
  [['робот', 'вакансі', 'job', 'кар\'єр', 'career', 'бізнес', 'business', 'офіс', 'office'], '💼', 'money'],
  [['клієнт', 'client', 'customer', 'партнер', 'partner', 'команд', 'team', 'співпрац'], '🤝', null],
  [['еко', 'eco', 'природ', 'nature', 'органік', 'organic', 'зелен', 'green'], '🌿', 'eco'],
  [['вода', 'воду', 'water'], '💧', 'eco'],
  [['гаряч', 'hot', 'вогон', 'fire', 'хіт', 'hit'], '🔥', 'sale'],
  [['зірк', 'star', 'відгук', 'review', 'рейтинг', 'rating'], '⭐', null],
  [['vip', 'люкс', 'luxury', 'корол', 'king', 'queen'], '👑', 'beauty'],
  [['україн', 'ukrain'], '🇺🇦', null],
  [['реєстрац', 'register', 'запис', 'запиш', 'анкет', 'sign up'], '📝', 'edu'],
  [['безлім', 'unlimited', 'нескінчен'], '♾️', null],
  [['пошт', 'email', 'e-mail'], '📧', null],
  [['локаці', 'адрес', 'address', 'location', 'місто', 'city'], '📍', 'travel'],
  [['чорна п\'ятниц', 'чорну п\'ятниц', 'чорної п\'ятниц', 'black friday'], '🖤', 'sale'],
  [['діти', 'дітей', 'дитяч', 'kids', 'children'], '🧸', 'gift'],
  [['тварин', 'pet', 'кіт', 'кота', 'котик', 'cat', 'собак', 'dog', 'песик'], '🐾', 'eco'],
];

// Теми оформлення (емодзі для заголовків, маркерів, «крил» і рамок).
export const THEMES = {
  default: { name: 'універсальна', hero: ['✨', '⭐', '🌟', '💫', '📣'], bullets: ['✅', '👉', '🔹', '▪️', '✨', '📌', '➡️', '🔸'], wings: [['✨', '✨'], ['⭐', '⭐'], ['👉', '👈'], ['📣', '📣'], ['💫', '💫']], borders: ['✨', '➖', '〰️', '🔹', '▫️', '⭐'] },
  sale: { name: 'розпродаж', hero: ['🔥', '💥', '⚡', '🛍️', '💸', '🚨'], bullets: ['🔥', '✅', '💥', '👉', '🏷️', '💸'], wings: [['🔥', '🔥'], ['💥', '💥'], ['⚡', '⚡'], ['🚨', '🚨'], ['👉', '👈']], borders: ['🔥', '➖', '💥', '🔻', '⚡'] },
  gift: { name: 'подарунки', hero: ['🎁', '🎀', '🥳', '🎉', '💝'], bullets: ['🎁', '✅', '🎀', '👉', '💝'], wings: [['🎁', '🎁'], ['🎀', '🎀'], ['🎉', '🎉']], borders: ['🎀', '➖', '🎁', '✨'] },
  money: { name: 'гроші й бізнес', hero: ['💰', '📈', '💼', '🚀', '💵'], bullets: ['✅', '💰', '📈', '👉', '🔹'], wings: [['💰', '💰'], ['📈', '📈'], ['💸', '💸']], borders: ['💰', '➖', '🔹', '💵'] },
  tech: { name: 'технології', hero: ['🚀', '💻', '⚙️', '📱', '🤖'], bullets: ['✅', '🔹', '⚙️', '👉', '💡'], wings: [['🚀', '🚀'], ['⚡', '⚡'], ['💻', '💻']], borders: ['🔹', '➖', '⚡', '▫️'] },
  food: { name: 'їжа', hero: ['😋', '🍽️', '🍕', '🥗', '☕'], bullets: ['🍴', '✅', '👉', '🔸', '😋'], wings: [['😋', '😋'], ['🍽️', '🍽️'], ['🔥', '🔥']], borders: ['🍴', '➖', '🔸', '〰️'] },
  travel: { name: 'подорожі', hero: ['✈️', '🌍', '🧳', '🏝️', '🗺️', '☀️'], bullets: ['📍', '✅', '🌴', '👉', '🔹'], wings: [['✈️', '✈️'], ['🌴', '🌴'], ['☀️', '☀️']], borders: ['〰️', '🌊', '➖', '🌴'] },
  beauty: { name: 'краса', hero: ['💄', '💅', '🌸', '✨', '💖', '💎'], bullets: ['🌸', '✨', '💖', '👉', '🔸'], wings: [['🌸', '🌸'], ['✨', '✨'], ['💖', '💖'], ['💎', '💎']], borders: ['🌸', '✨', '〰️', '💖'] },
  love: { name: 'любов', hero: ['❤️', '💖', '💕', '🥰', '💌'], bullets: ['❤️', '💕', '✅', '👉', '💖'], wings: [['❤️', '❤️'], ['💕', '💕'], ['💖', '💖']], borders: ['💕', '❤️', '〰️', '➖'] },
  holiday: { name: 'свята', hero: ['🎉', '🎄', '🥳', '🎊', '🎁', '❄️'], bullets: ['🎉', '✅', '🎁', '👉', '⭐'], wings: [['🎉', '🎉'], ['🎄', '🎄'], ['🎊', '🎊'], ['❄️', '❄️']], borders: ['🎉', '❄️', '➖', '⭐'] },
  eco: { name: 'природа', hero: ['🌿', '🌱', '🍃', '🌍', '💚'], bullets: ['🌿', '✅', '🌱', '👉', '💚'], wings: [['🌿', '🌿'], ['🍃', '🍃'], ['💚', '💚']], borders: ['🌿', '🍃', '〰️', '➖'] },
  edu: { name: 'навчання', hero: ['📚', '🎓', '💡', '🧠', '✏️'], bullets: ['✅', '📌', '💡', '👉', '🔹'], wings: [['📚', '📚'], ['💡', '💡'], ['🎓', '🎓']], borders: ['📚', '➖', '🔹', '✏️'] },
  sport: { name: 'спорт', hero: ['💪', '🏆', '⚡', '🔥', '🏅'], bullets: ['💪', '✅', '🔥', '👉', '⚡'], wings: [['💪', '💪'], ['🏆', '🏆'], ['⚡', '⚡'], ['🔥', '🔥']], borders: ['⚡', '➖', '🔥', '🏅'] },
};

const CHECKS = ['✅', '✔️', '☑️'];
const LIST_HEADS = ['📋', '📝', '🗒️', '📌'];
const ARROWS = ['➡️', '▶️', '👉', '🔸', '🔹'];
const CTA_WINGS = [['👉', '👈'], ['👇', '👇'], ['➡️', '⬅️']];
const SEPARATOR_LINES = [['➖', 5], ['〰️', 5], ['▫️', 6], ['🔹', 5], ['✨', 3], ['▪️', 6]];
const MINI_BULLETS = ['▫️', '▪️', '🔸', '🔹'];
const CTA_RE = /(пиш|напиш|дзвон|замов|купу|купи|переход|тисн|натис|реєстр|запиш|записуй|приєдн|підпис|дізна|отрима|забира|встигн|order|buy|call|click|join|sign|link|shop now|get )/i;

/** Усі емодзі, які використовують декоратори (для перевірки на стандартність). */
export function allDecorEmoji() {
  const set = new Set([...KEYCAPS, ...Object.values(BUTTON_LETTERS), ...Object.values(WORD_BUTTONS), ...LETTER_SYMBOLS, ...CHECKS, ...LIST_HEADS, ...ARROWS, ...MINI_BULLETS]);
  CTA_WINGS.flat().forEach((e) => set.add(e));
  SEPARATOR_LINES.forEach(([e]) => set.add(e));
  SEPARATORS.forEach((s) => { if (/\p{Extended_Pictographic}/u.test(s.value)) set.add(s.value); });
  ACCENTS.forEach(([, e]) => set.add(e));
  for (const t of Object.values(THEMES)) [...t.hero, ...t.bullets, ...t.borders, ...t.wings.flat()].forEach((e) => set.add(e));
  return [...set];
}

/** Перевіряє, що кожен емодзі декораторів є повністю кваліфікованим RGI-емодзі каталогу. */
export function selfCheck(db) {
  return allDecorEmoji().filter((e) => !db.isFullyQualified(e));
}

// ---------- Аналіз тексту ----------
const normWord = (w) => w.toLowerCase().replace(/[’'ʼ`]/g, "'");
// Слово разом зі складними словами через дефіс («онлайн-уроки»), щоб акцент ставився після всього слова
const WORD_RE = /[\p{L}\p{M}'’ʼ]+(?:-[\p{L}\p{M}'’ʼ]+)*/gu;
const LINE_BORDERS = new Set(['➖', '〰️', '▫️', '▪️', '🔹', '🔸']);
const LEAD_EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\u{FE0F}?\u{20E3})/u;
const TRAIL_EMOJI_RE = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\u{20E3})\u{FE0F}?$/u;
const LIST_MARK_RE = /^\s*(?:[-–—•*·▪●◦►>]|\d{1,2}[.)]|[0-9]\u{FE0F}?\u{20E3})\s+/u;

function matchStem(word, stem) {
  if (stem.includes(' ')) return false; // фрази перевіряються окремо по рядку
  return stem.length >= 4 ? word.startsWith(stem) : word === stem;
}

/** Акцентне емодзі для слова: спершу словник, потім ключові слова каталогу. */
export function accentForWord(word, dbIndex) {
  const w = normWord(word);
  if (w.length < 3) return null;
  for (const [stems, emoji] of ACCENTS) if (stems.some((s) => matchStem(w, s))) return emoji;
  if (dbIndex) return dbIndex.get(stemUk(w)) || null;
  return null;
}

export function detectTheme(text) {
  const counts = {};
  const lower = normWord(text);
  for (const m of lower.matchAll(WORD_RE)) {
    for (const [stems, , theme] of ACCENTS) {
      if (theme && stems.some((s) => matchStem(m[0], s))) counts[theme] = (counts[theme] || 0) + 1;
    }
  }
  for (const [stems, , theme] of ACCENTS) {
    if (theme && stems.some((s) => s.includes(' ') && lower.includes(s))) counts[theme] = (counts[theme] || 0) + 2;
  }
  let best = 'default';
  let n = 0;
  for (const [k, v] of Object.entries(counts)) if (v > n) { best = k; n = v; }
  return best;
}

// Проста «основа» слова для зіставлення з ключовими словами каталогу (без морфології, лише закінчення).
const ENDINGS = ['ами', 'ями', 'ові', 'еві', 'ою', 'ею', 'ам', 'ям', 'ах', 'ях', 'ом', 'ем', 'ів', 'їв', 'ей', 'ий', 'ій', 'ої', 'ее', 'es', 'а', 'я', 'у', 'ю', 'і', 'и', 'е', 'о', 'ь', 'ї', 's'];
export function stemUk(w) {
  for (const e of ENDINGS) if (w.endsWith(e) && w.length - e.length >= 4) return w.slice(0, -e.length);
  return w;
}

/**
 * Індекс «слово → емодзі» з ключових слів каталогу (лише предметні групи: природа, їжа, подорожі,
 * активності, об'єкти; лише однозначні теги, щоб акценти були доречними).
 */
export function buildKeywordIndex(db) {
  const GROUPS_OK = new Set([3, 4, 5, 6, 7]);
  const tagCount = new Map();
  const entries = db.list.filter((e) => GROUPS_OK.has(e.g) && !e.e.includes('\u{200D}'));
  for (const e of entries) for (const t of new Set(e.tags)) tagCount.set(t, (tagCount.get(t) || 0) + 1);
  const idx = new Map();
  // Загальновживані слова з тегів каталогу дають безглузді акценти («Перший 🍲 урок» — 🍲 має тег «перша (страва)»).
  const STOP = new Set(['перш', 'друг', 'трет', 'нов', 'стар', 'велик', 'мал', 'добр', 'наш', 'ваш', 'всі', 'весь', 'один', 'дв', 'час', 'день', 'робот',
    'first', 'second', 'new', 'old', 'big', 'small', 'good', 'great', 'time', 'day', 'work', 'free', 'best']);
  const add = (word, emoji) => {
    if (!word || word.includes(' ') || word.length < 4) return;
    const k = stemUk(normWord(word));
    if (STOP.has(k) || [...STOP].some((s) => s.length >= 4 && k.startsWith(s) && k.length - s.length <= 2)) return;
    if (!idx.has(k)) idx.set(k, emoji);
  };
  for (const e of entries) e.labels.forEach((l) => add(l, e.e)); // однослівні мітки — найнадійніші
  for (const e of entries) e.tags.forEach((t) => { if (tagCount.get(t) <= 2) add(t, e.e); });
  return idx;
}

export function parseText(text) {
  const raw = String(text).replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/u, ''));
  while (raw.length && !raw[0].trim()) raw.shift();
  while (raw.length && !raw[raw.length - 1].trim()) raw.pop();
  const lines = [];
  let gap = false;
  for (const l of raw) {
    if (!l.trim()) { gap = true; continue; }
    const marked = LIST_MARK_RE.test(l);
    const t = l.replace(LIST_MARK_RE, '').trim();
    lines.push({ text: t, gap, marked, lead: LEAD_EMOJI_RE.test(t) });
    gap = false;
  }
  let title = null;
  let body = lines;
  // Рекламний текст часто пишуть одним абзацом. Без розбиття стилі для списків («Маркери», «Чекліст»,
  // «Нумерація») лише додавали одне емодзі перед усім абзацом, а «крила» переводили весь абзац у ВЕРХНІЙ РЕГІСТР.
  // Тому абзац з кількох речень ділимо: перше речення — заголовок, решта — окремі пункти.
  if (lines.length === 1) {
    const sents = (lines[0].text.match(/[^.!?…]+(?:[.!?…]+["»”)']*|$)\s*/gu) || [lines[0].text]).map((s) => s.trim()).filter(Boolean);
    if (sents.length > 1 && sents[0].length <= 120) {
      return {
        title: { text: sents[0], gap: false, marked: false, lead: LEAD_EMOJI_RE.test(sents[0]) },
        body: sents.slice(1).map((s) => ({ text: s.replace(/\.$/, ''), gap: false, marked: false, lead: LEAD_EMOJI_RE.test(s) })),
        count: sents.length,
      };
    }
    title = lines[0]; body = [];
  }
  else if (lines.length > 1 && lines[0].text.length <= 90 && !lines[0].marked) { title = lines[0]; body = lines.slice(1); }
  return { title, body, count: lines.length };
}

// ---------- Стилі оформлення ----------
function addAccents(text, ctx, max) {
  if (max <= 0) return { text, used: 0 };
  let used = 0;
  const seen = ctx.usedAccents;
  // Фрази зі словника («чорна п'ятниця», «black friday») — емодзі після останнього слова фрази
  const lower = normWord(text);
  for (const [stems, emoji] of ACCENTS) {
    if (used >= max || seen.has(emoji)) continue;
    const phrase = stems.find((s) => s.includes(' ') && lower.includes(s));
    if (!phrase) continue;
    let end = lower.indexOf(phrase) + phrase.length;
    while (end < text.length && /[\p{L}\p{M}'’ʼ]/u.test(text[end])) end++;
    if (LEAD_EMOJI_RE.test(text.slice(end).trimStart())) continue;
    text = `${text.slice(0, end)} ${emoji}${text.slice(end)}`;
    seen.add(emoji);
    used++;
  }
  const out = text.replace(WORD_RE, (w, offset, full) => {
    if (used >= max) return w;
    const emoji = accentForWord(w, ctx.keywordIndex);
    if (!emoji || seen.has(emoji)) return w;
    const rest = full.slice(offset + w.length);
    if (LEAD_EMOJI_RE.test(rest.trimStart())) return w; // уже є емодзі поруч
    seen.add(emoji);
    used++;
    return `${w} ${emoji}`;
  });
  // Емодзі не ставимо між словом і розділовим знаком: «магазині 🛍️!» → «магазині! 🛍️»
  const fixed = out.replace(/(\S) ((?:\p{Extended_Pictographic}️?(?:‍\p{Extended_Pictographic}️?)*))([!?.,:;…]+)/gu, '$1$3 $2');
  return { text: fixed, used };
}

function bulletLine(line, bullet) {
  return line.lead ? line.text : `${bullet} ${line.text}`;
}

const STYLE_DEFS = {
  bullets: {
    name: 'Маркери',
    render(m, c) {
      const hero = pick(c.rng, c.theme.hero);
      const bullet = pick(c.rng, c.theme.bullets);
      const out = [];
      // Один рядок — це «пункт», а не заголовок
      if (m.title && !m.body.length) return [bulletLine(m.title, bullet)];
      if (m.title) out.push(m.title.lead ? m.title.text : `${hero} ${m.title.text}`);
      if (m.title && m.body.length) out.push('');
      m.body.forEach((l, i) => { if (l.gap && i) out.push(''); out.push(bulletLine(l, bullet)); });
      return out;
    },
  },
  checklist: {
    name: 'Чекліст',
    render(m, c) {
      const head = pick(c.rng, LIST_HEADS);
      const check = pick(c.rng, CHECKS);
      const out = [];
      if (m.title && !m.body.length) return [bulletLine(m.title, check)];
      if (m.title) out.push(`${head} ${m.title.text}`);
      if (m.title && m.body.length) out.push('');
      m.body.forEach((l) => out.push(bulletLine(l, check)));
      return out;
    },
  },
  numbered: {
    name: 'Нумерація 1️⃣',
    render(m, c) {
      const hero = pick(c.rng, c.theme.hero);
      const out = [];
      // Один рядок: числа в ньому стають клавішами (до 50% → 5️⃣0️⃣%)
      if (m.title && !m.body.length) return [`${hero} ${digitsToKeycaps(m.title.text, { ten: true }).text}`];
      if (m.title) out.push(`${hero} ${m.title.text}${c.compact ? '' : ` ${hero}`}`);
      if (m.title && m.body.length) out.push('');
      m.body.forEach((l, i) => out.push(`${keycapNumber(i + 1)} ${l.text}`));
      return out;
    },
  },
  wings: {
    name: 'Заголовок з крилами',
    render(m, c) {
      const [L, R] = pick(c.rng, c.theme.wings);
      const inner = pick(c.rng, c.theme.hero.filter((e) => e !== L)) || L;
      const mini = pick(c.rng, MINI_BULLETS);
      const out = [];
      if (m.title) {
        const t = m.title.text.toLocaleUpperCase('uk');
        out.push(c.compact ? `${L} ${t} ${R}` : `${L}${inner} ${t} ${inner}${R}`);
      }
      if (m.title && m.body.length) out.push('');
      m.body.forEach((l, i) => { if (l.gap && i && !c.compact) out.push(''); out.push(c.compact ? l.text : bulletLine(l, mini)); });
      return out;
    },
  },
  frame: {
    name: 'Рамка',
    render(m, c) {
      const border = pick(c.rng, c.theme.borders);
      const hero = pick(c.rng, c.theme.hero);
      const line = border.repeat(LINE_BORDERS.has(border) ? 8 : 5);
      const out = [];
      if (!c.compact) out.push(line);
      if (m.title) out.push(c.compact ? `${hero} ${m.title.text}` : `${hero} ${m.title.text} ${hero}`);
      if (!c.compact && m.title && m.body.length) out.push('');
      m.body.forEach((l, i) => { if (l.gap && i && !c.compact) out.push(''); out.push(l.text); });
      if (!c.compact) out.push(line);
      return out;
    },
  },
  separators: {
    name: 'Роздільники',
    render(m, c) {
      const [unit, n] = pick(c.rng, SEPARATOR_LINES);
      const sep = unit === '✨' ? (c.compact ? '✨' : '✨ ✨ ✨') : unit.repeat(c.compact ? 3 : n);
      const hero = pick(c.rng, c.theme.hero);
      const out = [];
      if (m.title) out.push(`${hero} ${m.title.text}`);
      if (m.body.length) {
        if (m.title) { if (!c.compact) out.push(''); out.push(sep); if (!c.compact) out.push(''); }
        // Абзаци (порожні рядки у вихідному тексті) розділяються лінією
        m.body.forEach((l, i) => {
          if (l.gap && i) { if (!c.compact) out.push(''); out.push(sep); if (!c.compact) out.push(''); }
          out.push(l.text);
        });
        if (!c.compact) out.push('', sep);
      } else if (!c.compact) out.push(sep);
      return out;
    },
  },
  accents: {
    name: 'Акценти',
    render(m, c) {
      const hero = pick(c.rng, c.theme.hero);
      let budget = c.compact ? 2 : 6;
      const out = [];
      if (m.title) {
        const r = addAccents(m.title.text, c, c.compact ? 1 : 2);
        budget -= r.used;
        out.push(r.used || c.compact ? r.text : `${r.text} ${hero}`);
      }
      if (m.title && m.body.length) out.push('');
      m.body.forEach((l, i) => {
        if (l.gap && i && !c.compact) out.push('');
        const r = addAccents(l.text, c, Math.min(budget, 1));
        budget -= r.used;
        out.push(r.text);
      });
      return out;
    },
  },
  arrows: {
    name: 'Стрілки та заклик',
    render(m, c) {
      const hero = pick(c.rng, c.theme.hero);
      const arrow = pick(c.rng, ARROWS);
      const [cl, cr] = pick(c.rng, CTA_WINGS);
      const out = [];
      if (m.title && !m.body.length) return [c.compact ? `${cl} ${m.title.text}` : `${cl} ${m.title.text} ${cr}`];
      if (m.title) out.push(`${hero} ${m.title.text}`);
      if (m.title && m.body.length) out.push('');
      const lastIdx = m.body.length - 1;
      const ctaIdx = m.body.findIndex((l, i) => i === lastIdx && CTA_RE.test(l.text));
      m.body.forEach((l, i) => {
        if (i === ctaIdx) { if (!c.compact) out.push(''); out.push(c.compact ? `${cl} ${l.text}` : `${cl} ${l.text} ${cr}`); }
        else out.push(bulletLine(l, arrow));
      });
      return out;
    },
  },
  emotional: {
    name: 'Емоційний',
    render(m, c) {
      const hero = pick(c.rng, c.theme.hero);
      const hero2 = pick(c.rng, c.theme.hero.filter((e) => e !== hero)) || hero;
      const out = [];
      if (m.title) out.push(c.compact ? `${m.title.text} ${hero}` : `${m.title.text} ${hero}${hero2}`);
      if (m.title && m.body.length) out.push('');
      m.body.forEach((l, i) => {
        if (l.gap && i && !c.compact) out.push('');
        let end = null;
        for (const w of l.text.match(WORD_RE) || []) {
          const e = accentForWord(w, c.keywordIndex);
          if (e && !c.usedAccents.has(e)) { end = e; c.usedAccents.add(e); break; }
        }
        if (!end && !c.compact && !l.lead) end = pick(c.rng, c.theme.hero);
        out.push(end && !TRAIL_EMOJI_RE.test(l.text) ? `${l.text} ${end}` : l.text);
      });
      return out;
    },
  },
  minimal: {
    name: 'Мінімалізм',
    render(m, c) {
      const hero = pick(c.rng, c.theme.hero);
      const mini = pick(c.rng, MINI_BULLETS);
      const out = [];
      if (m.title) out.push(`${hero} ${m.title.text}`);
      if (m.title && m.body.length && !c.compact) out.push('');
      m.body.forEach((l, i) => { if (l.gap && i && !c.compact) out.push(''); out.push(c.compact ? l.text : bulletLine(l, mini)); });
      return out;
    },
  },
};

export const STYLES = Object.entries(STYLE_DEFS).map(([id, s]) => ({ id, name: s.name }));
export const styleName = (id) => (STYLE_DEFS[id] ? STYLE_DEFS[id].name : id);

/** Оформлює текст за рецептом { style, seed, theme, compact }. */
export function decorate(text, recipe, { keywordIndex } = {}) {
  const def = STYLE_DEFS[recipe.style] || STYLE_DEFS.bullets;
  const model = parseText(text);
  if (!model.count) return '';
  const ctx = {
    rng: mulberry32(recipe.seed),
    theme: THEMES[recipe.theme] || THEMES.default,
    compact: !!recipe.compact,
    keywordIndex,
    usedAccents: new Set(),
  };
  let lines = def.render(model, ctx);
  if (ctx.compact) lines = lines.filter((l) => l.trim());
  // Без подвійних порожніх рядків і без порожніх рядків на краях
  const out = [];
  for (const l of lines) if (l.trim() || (out.length && out[out.length - 1].trim())) out.push(l);
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.join('\n');
}

/**
 * П'ять рецептів різних стилів для одного «кидка». exclude — стилі попереднього кидка:
 * «Згенерувати ще» спершу бере ті, яких щойно не було, щоб варіанти справді змінювались.
 */
export function makeRecipes(text, seed, compact, { exclude = [], count = 5 } = {}) {
  const rng = mulberry32(seed);
  const theme = detectTheme(text);
  const all = Object.keys(STYLE_DEFS);
  const fresh = shuffle(rng, all.filter((s) => !exclude.includes(s)));
  const reused = shuffle(rng, all.filter((s) => exclude.includes(s)));
  const styles = [...fresh, ...reused].slice(0, count);
  return styles.map((style) => ({ style, seed: Math.floor(rng() * 0xffffffff) >>> 0, theme, compact: !!compact }));
}

export const themeName = (id) => (THEMES[id] || THEMES.default).name;
