// Rebus Studio — розбір фрази: нормалізація, простий стемер (укр/англ), пошук у словнику.
import { CONCEPTS, STOP_WORDS } from '../../data/rebus/dictionary.js';

// Закінчення, які стемер може відкинути (від довших до коротших).
const UK_ENDINGS = [
  'ування', 'ювання', 'ання', 'яння', 'ення', 'іння',
  'ються', 'аться', 'яться', 'иться', 'іться', 'ється', 'ться',
  'ами', 'ями', 'ові', 'еві', 'єві', 'ого', 'ому', 'ими', 'іми', 'ути', 'юти',
  'уть', 'ють', 'ать', 'ять', 'ить', 'іть', 'ємо', 'имо', 'емо', 'ете', 'єте', 'ите',
  'ати', 'яти', 'ити', 'іти', 'ися', 'ась', 'ось', 'ись',
  'ою', 'ею', 'єю', 'ах', 'ях', 'ам', 'ям', 'ів', 'їв', 'ей', 'ий', 'ій', 'ої', 'им', 'ім', 'их', 'іх', 'ом', 'ем', 'єм',
  'еш', 'єш', 'иш', 'їш', 'ла', 'ло', 'ли', 'ти', 'ть', 'ся', 'сь',
  'а', 'я', 'у', 'ю', 'і', 'ї', 'и', 'е', 'є', 'о', 'й', 'ь',
];
const EN_ENDINGS = ['ing', 'ies', 'ied', 'es', 'ed', 's', 'e', 'y', 'd'];
const MIN_STEM = 3;

const CYR = /[Ѐ-ӿ]/;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const CORE_RE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** Нижній регістр, уніфікація апострофів. */
export function norm(word) {
  return String(word || '').normalize('NFC').toLowerCase().replace(/[’ʼ`´‘]/g, "'").replace(/ё/g, 'е');
}

/** Можливі основи слова (без закінчень), від найдовшої до найкоротшої. */
export function stems(word) {
  const w = norm(word);
  const list = CYR.test(w) ? UK_ENDINGS : EN_ENDINGS;
  const out = [];
  for (const e of list) {
    if (w.length - e.length >= MIN_STEM && w.endsWith(e)) {
      const s = w.slice(0, -e.length);
      if (!out.includes(s)) out.push(s);
    }
  }
  // Варіант без апострофа (кав'ярня / кавярня)
  if (w.includes("'")) out.push(w.replace(/'/g, ''));
  return out.sort((a, b) => b.length - a.length);
}

function primaryStem(word) {
  const s = stems(word);
  return s.length ? s[s.length - 1] : norm(word);
}

// ——— Індекс словника ———
const exact = new Map();
const byStem = new Map();
const multi = new Map(); // 'стем1 стем2' → concept
const allForms = []; // [form, conceptIndex] для пошуку за префіксом

CONCEPTS.forEach((c, idx) => {
  const forms = `${c[2]} ${c[3]}`.split(/\s+/).filter(Boolean);
  for (const raw of forms) {
    const f = norm(raw);
    allForms.push([f.replace(/_/g, ' '), idx]);
    if (f.includes('_')) {
      const parts = f.split('_');
      const k1 = parts.join(' ');
      const k2 = parts.map(primaryStem).join(' ');
      if (!multi.has(k1)) multi.set(k1, idx);
      if (!multi.has(k2)) multi.set(k2, idx);
      continue;
    }
    if (!exact.has(f)) exact.set(f, idx);
    const noApos = f.replace(/'/g, '');
    if (noApos !== f && !exact.has(noApos)) exact.set(noApos, idx);
  }
});
// Основи — другим проходом, щоб точні форми мали пріоритет
CONCEPTS.forEach((c, idx) => {
  const forms = `${c[2]} ${c[3]}`.split(/\s+/).filter((f) => f && !f.includes('_'));
  for (const raw of forms) {
    for (const s of stems(raw)) if (!byStem.has(s) && !exact.has(s)) byStem.set(s, idx);
  }
});

/** Індекс поняття для одного слова або null. */
export function lookupWord(word) {
  const w = norm(word);
  if (!w) return null;
  if (exact.has(w)) return exact.get(w);
  const nw = w.replace(/'/g, '');
  if (exact.has(nw)) return exact.get(nw);
  for (const s of stems(w)) {
    if (exact.has(s)) return exact.get(s);
    if (byStem.has(s)) return byStem.get(s);
  }
  if (byStem.has(w)) return byStem.get(w);
  return null;
}

function lookupMulti(words) {
  const k1 = words.map(norm).join(' ');
  if (multi.has(k1)) return multi.get(k1);
  const k2 = words.map(primaryStem).join(' ');
  if (multi.has(k2)) return multi.get(k2);
  return null;
}

export function concept(idx) {
  const c = CONCEPTS[idx];
  return c ? { icon: c[0], emoji: c[1], uk: c[2], en: c[3] } : null;
}

export const conceptCount = CONCEPTS.length;

export function coreOf(text) { return String(text || '').replace(CORE_RE, ''); }

function isEmojiOnly(s) {
  const t = String(s || '').replace(/[\s️‍]/g, '');
  return !!t && EMOJI_RE.test(t) && !/[\p{L}\p{N}]/u.test(t);
}

/**
 * Розбиває фразу на токени: { text, core, kind: 'word'|'punct'|'emoji', concept, stop, pick }.
 * Багатослівні вирази (новий рік, день народження) зливаються в один токен.
 */
export function tokenize(phrase) {
  const raw = String(phrase || '').trim().split(/\s+/).filter(Boolean).slice(0, 40);
  const tokens = [];
  for (let i = 0; i < raw.length;) {
    let used = 0;
    for (let n = 3; n >= 2 && !used; n--) {
      if (i + n > raw.length) continue;
      const cores = raw.slice(i, i + n).map(coreOf);
      if (cores.some((c) => !c)) continue;
      const c = lookupMulti(cores);
      if (c != null) {
        const text = raw.slice(i, i + n).join(' ');
        tokens.push({ text, core: coreOf(text), kind: 'word', concept: c, stop: false, pick: null });
        used = n;
      }
    }
    if (used) { i += used; continue; }
    const text = raw[i];
    if (isEmojiOnly(text)) {
      tokens.push({ text, core: '', kind: 'emoji', concept: null, stop: false, pick: null });
    } else {
      const core = coreOf(text);
      if (!core) tokens.push({ text, core: '', kind: 'punct', concept: null, stop: true, pick: null });
      else {
        const c = lookupWord(core);
        tokens.push({ text, core, kind: 'word', concept: c, stop: c == null && STOP_WORDS.has(norm(core)), pick: null });
      }
    }
    i++;
  }
  // Якщо користувач сам поставив емодзі поруч зі словом («каву ☕»), слово лишається словом —
  // інакше символ дублювався б.
  tokens.forEach((t, k) => {
    if (t.kind !== 'word' || t.concept == null) return;
    const next = tokens[k + 1];
    if (next && next.kind === 'emoji') { t.concept = null; t.nearEmoji = true; }
  });
  return tokens;
}

/** Пошук понять за запитом (префікс словоформи або збіг через стемер). Повертає індекси. */
export function searchConcepts(query, limit = 60) {
  const q = norm(query).trim();
  if (!q) return [];
  const out = [];
  const seen = new Set();
  const add = (i) => { if (!seen.has(i)) { seen.add(i); out.push(i); } };
  const direct = lookupWord(q);
  if (direct != null) add(direct);
  for (const [f, i] of allForms) {
    if (out.length >= limit) break;
    if (f.startsWith(q)) add(i);
  }
  if (q.length >= 3) {
    for (const [f, i] of allForms) {
      if (out.length >= limit) break;
      if (f.includes(q)) add(i);
    }
  }
  return out;
}
