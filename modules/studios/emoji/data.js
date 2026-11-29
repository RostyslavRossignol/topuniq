// Emoji Studio — каталог емодзі (emojibase-data, MIT), пошук українською та англійською, довідка за версіями Emoji.
// Дані завантажуються лише при першому відкритті розділу.

export const DATA_URL = new URL('../../data/emoji/emoji-uk-en-18.0.0.json', import.meta.url);

/** Групи UTS #51 у порядку emojibase (2 — «компоненти» — у каталозі не показуємо). */
export const GROUPS = [
  { id: 0, name: 'Смайлики та емоції', short: 'Смайлики', icon: 'smile' },
  { id: 1, name: 'Люди та тіло', short: 'Люди', icon: 'hand' },
  { id: 3, name: 'Тварини та природа', short: 'Природа', icon: 'paw-print' },
  { id: 4, name: 'Їжа та напої', short: 'Їжа', icon: 'utensils' },
  { id: 5, name: 'Подорожі та місця', short: 'Подорожі', icon: 'plane' },
  { id: 6, name: 'Активності', short: 'Активності', icon: 'trophy' },
  { id: 7, name: "Об'єкти", short: "Об'єкти", icon: 'lightbulb' },
  { id: 8, name: 'Символи', short: 'Символи', icon: 'shapes' },
  { id: 9, name: 'Прапори', short: 'Прапори', icon: 'flag' },
];

// Природніші назви підгруп там, де переклад у даних невдалий або в іншому числі
const SUBGROUP_NAMES = {
  'face-smiling': 'усмішки',
  'face-affection': 'закохані',
  'face-hand': 'обличчя з руками',
  'face-sleepy': 'сонні',
  'face-unwell': 'нездужають',
  'face-hat': 'у капелюхах',
  'face-negative': 'негативні',
  'face-costume': 'маски й персонажі',
  'hand-fingers-open': 'відкриті долоні',
  'hand-fingers-partial': 'жести пальцями',
  'hand-single-finger': 'вказівні пальці',
  'hand-fingers-closed': 'стиснуті пальці',
  'hand-prop': 'руки з предметами',
  'person-role': 'професії та ролі',
  'person-symbol': 'символи людей',
  'food-sweet': 'солодощі',
  'transport-ground': 'наземний транспорт',
  'transport-air': 'повітряний транспорт',
  'light-video': 'світло та відео',
  medical: 'медицина',
  'av-symbol': 'аудіо та відео',
  'subdivision-flag': 'прапори регіонів',
};

export const TONES = [
  { id: 0, name: 'Без тону (жовтий)', color: '#FFC83D' },
  { id: 1, name: 'Світлий тон шкіри', color: '#F7DECE' },
  { id: 2, name: 'Помірно світлий тон шкіри', color: '#F3D2A2' },
  { id: 3, name: 'Помірний тон шкіри', color: '#D5AB88' },
  { id: 4, name: 'Помірно темний тон шкіри', color: '#AF7E57' },
  { id: 5, name: 'Темний тон шкіри', color: '#7C533E' },
];

// Рік виходу версії Emoji (UTS #51). 0.6 / 0.7 — емодзі з Unicode 6.0 / 7.0.
const VERSION_YEAR = { 0.6: 2010, 0.7: 2014, 1: 2015, 2: 2015, 3: 2016, 4: 2016, 5: 2017, 11: 2018, 12: 2019, 12.1: 2019, 13: 2020, 13.1: 2020, 14: 2021, 15: 2022, 15.1: 2023, 16: 2024, 17: 2025, 18: 2026 };

export function versionLabel(v) {
  if (!v) return 'компонент';
  const year = VERSION_YEAR[v];
  const name = v < 1 ? `Unicode ${(v * 10).toFixed(1)}` : `Emoji ${Number(v).toFixed(1)}`;
  return year ? `${name} · ${year}` : name;
}

/**
 * Наскільки широко підтримується версія Emoji.
 * level: ok | info | warn | err (для бейджа), text — пояснення українською.
 */
export function compatInfo(v) {
  if (!v) return { level: 'info', short: 'літера-індикатор', text: 'Регіональний індикатор — половинка прапора. Окремо показується як літера в рамці, поруч з іншим індикатором може злитися у прапор.' };
  if (v < 13) return { level: 'ok', short: 'широка підтримка', text: 'Підтримується всіма сучасними iOS, Android, Windows і macOS.' };
  if (v < 14) return { level: 'info', short: 'Windows 10 — частково', text: 'Emoji 13 (2020): на Windows 10 і Android до 11 частина символів може не показатися.' };
  if (v < 15) return { level: 'warn', short: 'старі пристрої — ні', text: 'Emoji 14 (2021): старі Android (до 12L) і Windows 10 покажуть квадратик ☐ або розкладуть на частини.' };
  if (v < 16) return { level: 'warn', short: 'потрібні нові ОС', text: 'Emoji 15 (2022–2023): потрібні iOS 16.4+ / Android 14+; Windows 10 і старіші Android — квадратик ☐.' };
  if (v < 17) return { level: 'err', short: 'дуже новий', text: 'Emoji 16 (2024): лише свіжі iOS (18.4+) та Android; Windows і більшість старших пристроїв покажуть квадратик ☐.' };
  return { level: 'err', short: 'найновіший', text: `Emoji ${Number(v).toFixed(1)} (${VERSION_YEAR[v] || '2025+'}): більшість пристроїв ще не має цих символів — ймовірно квадратик ☐.` };
}

export const isRegional = (cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff;

/** Ключ для пошуку без урахування селекторів варіанта (FE0E/FE0F). */
export function normKey(s) {
  return String(s).replace(/[\u{FE0E}\u{FE0F}]/gu, '');
}

export function codePoints(s) {
  return [...String(s)].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' ');
}

const POPULAR = new Set(['❤️', '😂', '👍', '🔥', '✨', '✅', '🙏', '😍', '🥰', '🎉', '💯', '😊', '👉', '⭐', '🎁', '💪', '😎', '🚀', '💸', '🙌', '👋', '😉', '🤩', '💰']);
const normText = (s) => String(s).toLowerCase().replace(/[’'ʼ`]/g, "'").replace(/ё/g, 'е');
const splitTags = (s) => (s ? String(s).split('|') : []);

let cache = null;

/** Завантажує та індексує каталог (один раз). */
export function loadEmojiData() {
  if (cache) return cache;
  cache = (async () => {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error(`Каталог емодзі не завантажився (HTTP ${res.status})`);
    const raw = await res.json();
    return buildDb(raw);
  })();
  cache.catch(() => { cache = null; });
  return cache;
}

export function buildDb(raw) {
  const list = [];
  const byGroup = new Map(GROUPS.map((g) => [g.id, []]));
  const lookup = new Map(); // normKey → { emoji, entry, tone, version }
  const regional = [];
  raw.emoji.forEach((row, idx) => {
    const [e, uk, ukTags, en, enTags, g, s, v, skins, emoticons] = row;
    const entry = {
      e, uk, en, g, s, v, idx,
      ukTags: splitTags(ukTags),
      enTags: splitTags(enTags),
      emoticons: splitTags(emoticons || ''),
      skins: (skins || []).map(([se, tone, sv]) => ({ e: se, tone, v: sv ?? v })),
    };
    // Повнотекстовий індекс: окремі слова з міток і тегів обома мовами
    const phrases = [uk, en, ...entry.ukTags, ...entry.enTags].map(normText);
    entry.labels = [normText(uk), normText(en)];
    entry.labelWords = entry.labels.flatMap((l) => l.split(/[\s,:;«»"“”()/-]+/).filter(Boolean));
    // Короткі назви та найуживаніші емодзі — вище в результатах при однаковій релевантності
    entry.rankBonus = (POPULAR.has(e) ? 5 : 0) - Math.min(...entry.labels.map((l) => l.split(' ').length));
    entry.tags = phrases;
    entry.words = [...new Set(phrases.flatMap((p) => p.split(/[\s,:;«»"“”()/-]+/).filter(Boolean)))];
    entry.hay = phrases.join('|');
    lookup.set(normKey(e), { emoji: e, entry, tone: 0, version: v });
    for (const sk of entry.skins) lookup.set(normKey(sk.e), { emoji: sk.e, entry, tone: sk.tone, version: sk.v });
    if (g === -1) { regional.push(entry); return; }
    list.push(entry);
    if (byGroup.has(g)) byGroup.get(g).push(entry);
  });
  const subgroups = raw.subgroups.map(([key, name]) => ({ key, name: SUBGROUP_NAMES[key] || name }));
  const db = {
    version: raw.v,
    emojiVersion: raw.emojiVersion,
    source: raw.source,
    list,
    byGroup,
    subgroups,
    regional,
    lookup,
    /** Повний запис для послідовності (з урахуванням тонів) або null. */
    find(seq) { return lookup.get(normKey(seq)) || null; },
    /** Чи є рядок повністю кваліфікованим стандартним емодзі (RGI). */
    isFullyQualified(seq) { const f = lookup.get(normKey(seq)); return !!f && f.emoji === seq; },
    toneOf(entry, tone) {
      if (!tone || !entry.skins.length) return entry.e;
      const sk = entry.skins.find((x) => x.tone === tone);
      return sk ? sk.e : entry.e;
    },
    search: (q, limit = 400) => search(db, q, limit),
  };
  return db;
}

const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u{20E3}/u;

function search(db, query, limit) {
  const q = normText(query).trim();
  if (!q) return [];
  const out = [];
  const seen = new Set();
  // Якщо в запиті є самі емодзі — показуємо їх першими
  if (EMOJI_RE.test(q) && typeof Intl !== 'undefined' && Intl.Segmenter) {
    for (const { segment } of new Intl.Segmenter('uk', { granularity: 'grapheme' }).segment(query)) {
      const f = EMOJI_RE.test(segment) && db.find(segment);
      if (f && !seen.has(f.entry)) { seen.add(f.entry); out.push({ entry: f.entry, score: 1e6 }); }
    }
  }
  const terms = q.split(/\s+/).filter((t) => t && !EMOJI_RE.test(t));
  if (terms.length) {
    for (const entry of db.list) {
      if (seen.has(entry)) continue;
      let total = 0;
      for (const t of terms) {
        let best = 0;
        if (entry.labels.includes(t)) best = 100;
        else if (entry.labelWords.includes(t)) best = 80;
        else if (entry.emoticons.some((x) => x.toLowerCase() === t)) best = 95;
        else if (entry.labels.some((l) => l.startsWith(t))) best = 70;
        else if (entry.tags.includes(t)) best = 60;
        else if (entry.words.includes(t)) best = 50;
        else if (entry.words.some((w) => w.startsWith(t))) best = 30;
        else if (t.length >= 3 && entry.hay.includes(t)) best = 10;
        if (!best) { total = 0; break; }
        total += best;
      }
      if (total) out.push({ entry, score: total * 10 + entry.rankBonus });
    }
  }
  out.sort((a, b) => b.score - a.score || a.entry.idx - b.entry.idx);
  return out.slice(0, limit).map((x) => x.entry);
}
