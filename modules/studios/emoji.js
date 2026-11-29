// TopUniq 2.0 — Emoji Studio: оформлення тексту стандартними емодзі.
// Каталог (emojibase-data, MIT) підвантажується лише при відкритті вкладки. Усе працює в браузері, нічого не надсилається.
import { loadEmojiData, GROUPS, TONES, versionLabel, compatInfo, codePoints, isRegional } from './emoji/data.js';
import * as deco from './emoji/decorate.js';
import * as chk from './emoji/check.js';

const KEY = {
  fav: 'emoji:favorites',
  recent: 'emoji:recent',
  templates: 'emoji:templates',
  settings: 'emoji:settings',
  draft: 'emoji:draft',
};
const RECENT_MAX = 36;
const COPY_ALL_SEP = '\n\n— — —\n\n';
const DATA_LABEL = 'Emoji 18.0';

const SAMPLE = `Чорна пʼятниця в нашому магазині
Знижки до 50% на всі товари
Безкоштовна доставка по Україні

Подарунок до кожного замовлення
Пиши нам у Direct, щоб замовити`;

const LIMIT_PRESETS = [
  { id: 'custom', name: 'Свій ліміт', limit: null },
  { id: 'gads-h', name: 'Google Ads — заголовок', limit: 30 },
  { id: 'fb-h', name: 'Facebook Ads — заголовок', limit: 40 },
  { id: 'gads-d', name: 'Google Ads — опис', limit: 90 },
  { id: 'fb-p', name: 'Facebook Ads — текст до «Ще»', limit: 125 },
  { id: 'x', name: 'X (Twitter) — допис', limit: 280 },
  { id: 'tg-c', name: 'Telegram — підпис до медіа', limit: 1024 },
  { id: 'ig', name: 'Instagram — підпис', limit: 2200 },
  { id: 'tt', name: 'TikTok — опис', limit: 4000 },
  { id: 'tg', name: 'Telegram — повідомлення', limit: 4096 },
];

const FONTS = [
  { id: 'system', name: 'Системний', cls: 'v2-font-system' },
  { id: 'apple', name: 'iOS / macOS', cls: 'v2-font-apple' },
  { id: 'android', name: 'Android', cls: 'v2-font-android' },
  { id: 'windows', name: 'Windows', cls: 'v2-font-windows' },
];

const DEFAULT_SETTINGS = {
  tone: 0,
  compact: false,
  font: 'system',
  preset: 'x',
  limit: 280,
  unit: 'graphemes',
  letterStyle: 'regional',
  sep: 'space',
  words: true,
  ten: true,
};

const STYLE_CSS = `
.emj-root .emj-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); gap: 2px; }
.emj-root .emj-grid--keys { grid-template-columns: repeat(auto-fill, minmax(34px, 1fr)); }
.emj-root .emj-cell { height: 40px; font-size: 24px; line-height: 1; display: flex; align-items: center; justify-content: center; border-radius: 10px; cursor: pointer; user-select: none; transition: background-color .15s, transform .15s, opacity .2s; }
.emj-root .emj-grid--keys .emj-cell { height: 36px; font-size: 21px; }
.emj-root .emj-cell:hover { background: #f1f5f9; transform: scale(1.15); }
.dark .emj-root .emj-cell:hover { background: rgba(139, 92, 246, .14); }
.emj-root .emj-cell:focus-visible, .emj-root .emj-tab:focus-visible, .emj-root .emj-tone:focus-visible { outline: 2px solid #8b5cf6; outline-offset: 1px; }
.emj-root .emj-cell.is-sel { background: #ede9fe; box-shadow: inset 0 0 0 1.5px #8b5cf6; }
.dark .emj-root .emj-cell.is-sel { background: rgba(139, 92, 246, .2); }
.emj-root .emj-cell.is-na { opacity: .35; }
.emj-root .emj-scroll { height: 336px; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
.emj-root .emj-sub { position: sticky; top: 0; z-index: 1; padding: 8px 4px 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #94a3b8; background: #fff; }
.dark .emj-root .emj-sub { background: #18181b; color: #71717a; }
.emj-root .emj-tab { display: flex; align-items: center; justify-content: center; height: 34px; border-radius: 10px; color: #64748b; transition: background-color .2s, color .2s, box-shadow .2s; }
.emj-root .emj-tab:hover { background: #f1f5f9; color: #7c3aed; }
.dark .emj-root .emj-tab { color: #a1a1aa; }
.dark .emj-root .emj-tab:hover { background: rgba(139, 92, 246, .1); color: #c4b5fd; }
.emj-root .emj-tab[aria-selected="true"] { background: linear-gradient(135deg, #7c3aed, #db2777); color: #fff; box-shadow: 0 6px 16px -8px rgba(139, 92, 246, .8); }
.emj-root .emj-tab svg { width: 16px; height: 16px; }
.emj-root .emj-tone { width: 20px; height: 20px; border-radius: 999px; border: 2px solid transparent; box-shadow: inset 0 0 0 1px rgba(15, 23, 42, .15); transition: transform .15s, border-color .15s; }
.emj-root .emj-tone:hover { transform: scale(1.12); }
.emj-root .emj-tone[aria-pressed="true"] { border-color: #8b5cf6; box-shadow: 0 0 0 2px rgba(139, 92, 246, .25), inset 0 0 0 1px rgba(15, 23, 42, .15); }
.emj-root .emj-preview { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }
.emj-root .emj-over { background: rgba(239, 68, 68, .16); color: #b91c1c; border-radius: 3px; }
.dark .emj-root .emj-over { background: rgba(239, 68, 68, .22); color: #fca5a5; }
.emj-root .emj-seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: 12px; background: #f1f5f9; border: 1px solid #e2e8f0; }
.dark .emj-root .emj-seg { background: rgba(39, 39, 42, .6); border-color: #3f3f46; }
.emj-root .emj-seg button { padding: 5px 10px; border-radius: 9px; font-size: 11px; font-weight: 700; color: #64748b; white-space: nowrap; transition: background-color .15s, color .15s; }
.dark .emj-root .emj-seg button { color: #a1a1aa; }
.emj-root .emj-seg button[aria-pressed="true"] { background: #fff; color: #7c3aed; box-shadow: 0 1px 3px rgba(15, 23, 42, .12); }
.dark .emj-root .emj-seg button[aria-pressed="true"] { background: #3f3f46; color: #e9d5ff; }
.emj-root .emj-big { font-size: 40px; line-height: 1; }
@media (max-width: 1023px) { .emj-root .emj-scroll { height: 300px; } }
`;

let S = null;
const $ = (sel, el) => (el || S.root).querySelector(sel);
const $$ = (sel, el) => Array.from((el || S.root).querySelectorAll(sel));

function debounce(fn, ms) {
  let t = null;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 120 }) : setTimeout(fn, 16));
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function detectPlatform() {
  const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'Android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'iOS';
  if (/win/i.test(p)) return 'Windows';
  if (/mac/i.test(p)) return 'macOS';
  if (/cros/i.test(ua)) return 'ChromeOS';
  if (/linux/i.test(p)) return 'Linux';
  return 'ця система';
}

function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
const fmt = (n) => Number(n).toLocaleString('uk-UA');
const capitalize = (s) => (s ? s.charAt(0).toLocaleUpperCase('uk') + s.slice(1) : s);

// =====================================================================================
export async function mount(root, ctx) {
  const { ui, store } = ctx;
  S = {
    ctx, ui, store, root,
    db: null,
    keywordIndex: null,
    group: 0,
    query: '',
    selected: null,
    favorites: [],
    recent: [],
    templates: [],
    settings: { ...DEFAULT_SETTINGS },
    variants: [],
    checkSource: 'input',
    probe: null,
    probeToken: 0,
    platform: detectPlatform(),
  };
  const [fav, recent, templates, settings, draft] = await Promise.all([
    store.get(KEY.fav, []), store.get(KEY.recent, []), store.get(KEY.templates, []), store.get(KEY.settings, null), store.get(KEY.draft, null),
  ]);
  S.favorites = Array.isArray(fav) ? fav.filter((x) => typeof x === 'string') : [];
  S.recent = Array.isArray(recent) ? recent.filter((x) => typeof x === 'string') : [];
  S.templates = Array.isArray(templates) ? templates.filter((t) => t && t.id && t.recipe) : [];
  if (settings && typeof settings === 'object') S.settings = { ...DEFAULT_SETTINGS, ...settings };
  S.group = S.recent.length ? 'recent' : 0;

  root.innerHTML = renderShell();
  S.el = {
    input: $('[data-role="input"]'),
    grid: $('[data-role="grid"]'),
    search: $('[data-role="search"]'),
    variants: $('[data-role="variants"]'),
  };
  S.el.input.value = typeof draft === 'string' ? draft : SAMPLE;
  bindEvents();
  applySettingsToControls();
  renderTabs();
  renderFavorites();
  renderTemplates();
  updateInputStats();
  ui.refreshIcons();

  try {
    S.db = await loadEmojiData();
  } catch (err) {
    S.el.grid.innerHTML = `<div class="h-full flex flex-col items-center justify-center gap-3 text-center p-4">
      <i data-lucide="triangle-alert" class="w-7 h-7 text-orange-500"></i>
      <p class="text-sm font-semibold text-slate-700 dark:text-zinc-300">Каталог емодзі не завантажився</p>
      <p class="${ui.cls.muted}">${ui.escapeHtml(err.message || String(err))}</p>
      <button type="button" data-act="retry-data" class="${ui.cls.btnSecondary}"><i data-lucide="rotate-ccw" class="w-4 h-4"></i> Спробувати ще раз</button></div>`;
    ui.refreshIcons();
    return;
  }
  onDataReady();
}

function onDataReady() {
  const { db } = S;
  S.keywordIndex = deco.buildKeywordIndex(db);
  const catalog = $('[data-emj="catalog"]');
  catalog.dataset.total = String(db.list.length);
  catalog.dataset.version = db.version;
  $('[data-role="total"]').textContent = `${fmt(db.list.length)} емодзі`;
  // Перевірка, що всі емодзі декораторів — стандартні (лише попередження в консолі для розробника)
  const bad = deco.selfCheck(db);
  if (bad.length) console.warn('[Emoji Studio] Нестандартні емодзі в декораторах:', bad);
  renderGrid();
  renderFavorites();
  if (S.el.input.value.trim()) generate({ fresh: true, silent: true });
  updateChecks();
}

// =====================================================================================
// Розмітка
function renderShell() {
  const { cls, escapeHtml: esc } = S.ui;
  const tones = TONES.map((t) => `<button type="button" class="emj-tone" data-tone="${t.id}" aria-pressed="false" title="${esc(t.name)}" aria-label="${esc(t.name)}" style="background:${t.color}"></button>`).join('');
  const keyCell = (e, title) => `<button type="button" class="emj-cell v2-font-system" data-insert="${esc(e)}" title="${esc(title)}" aria-label="${esc(title)}">${esc(e)}</button>`;
  const keycaps = deco.KEYCAPS.map((e) => keyCell(e, `Клавіша ${e === deco.KEYCAP_TEN ? '10' : [...e][0]}`)).join('');
  const regional = deco.REGIONAL_LETTERS.map((e, i) => keyCell(e, `Регіональний індикатор ${String.fromCharCode(65 + i)}`)).join('');
  const letterSyms = deco.LETTER_SYMBOLS.map((e) => keyCell(e, 'Літерний символ')).join('');
  const presets = LIMIT_PRESETS.map((p) => `<option value="${p.id}">${esc(p.name)}${p.limit ? ` · ${fmt(p.limit)}` : ''}</option>`).join('');
  const units = chk.UNITS.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('');
  const seps = deco.SEPARATORS.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  const fonts = FONTS.map((f) => `<button type="button" data-font="${f.id}" aria-pressed="false">${esc(f.name)}</button>`).join('');
  const stat = (id, name, hint) => `
    <div class="rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/50 p-3 min-w-0">
      <div class="text-lg md:text-xl font-bold text-slate-900 dark:text-zinc-100 tabular-nums" data-stat="${id}">0</div>
      <div class="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">${esc(name)}</div>
      <div class="text-[10px] leading-snug text-slate-400 dark:text-zinc-500 mt-0.5">${esc(hint)}</div>
    </div>`;

  return `
  <div class="emj-root">
    <style>${STYLE_CSS}</style>
    ${S.ui.sectionHeader({ icon: 'smile-plus', title: 'Emoji Studio', subtitle: 'Стандартні емодзі для текстів: каталог, цифри й літери, 5 готових варіантів оформлення, перевірка довжини та сумісності', badge: DATA_LABEL })}
    <div class="${cls.grid2}">
      <div class="${cls.colSide} max-lg:contents">

        <!-- Каталог -->
        <div class="${cls.card} order-2 lg:order-none min-w-0" data-emj="catalog">
          <h3 class="${cls.cardTitle}">
            <i data-lucide="smile-plus" class="${cls.cardTitleIcon}"></i> Каталог емодзі
            <span class="ml-auto normal-case tracking-normal ${cls.badgeInfo}" data-role="total">…</span>
          </h3>
          <div class="relative">
            <i data-lucide="search" class="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input type="text" data-role="search" class="${cls.input} pl-9 pr-9" placeholder="Пошук: серце, вогонь, heart, fire…" aria-label="Пошук емодзі українською або англійською" autocomplete="off" spellcheck="false">
            <button type="button" data-act="search-clear" class="hidden absolute right-1.5 top-1/2 -translate-y-1/2 ${cls.btnIcon} p-1.5" aria-label="Очистити пошук" title="Очистити пошук"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <div role="tablist" aria-label="Категорії емодзі" class="grid grid-cols-11 gap-0.5 mt-3" data-role="tabs"></div>
          <div class="flex items-center justify-between gap-2 mt-3">
            <span class="text-xs font-semibold text-slate-600 dark:text-zinc-300 truncate min-w-0" data-role="group-label" aria-live="polite">…</span>
            <div class="flex items-center gap-1 shrink-0" role="group" aria-label="Тон шкіри" data-role="tones">${tones}</div>
          </div>
          <div class="emj-scroll mt-2 -mx-1 px-1 rounded-xl" data-role="grid">
            <div class="h-full flex items-center justify-center gap-2 text-sm font-semibold text-slate-500 dark:text-zinc-400">
              <i data-lucide="loader-circle" class="w-5 h-5 animate-spin text-violet-500"></i> Завантажуємо каталог…
            </div>
          </div>
          <div class="${cls.panelInset} mt-3 flex items-center gap-3 min-h-[72px]" data-role="detail">
            <div class="w-12 h-12 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
              <i data-lucide="mouse-pointer-click" class="w-5 h-5 text-violet-500"></i>
            </div>
            <p class="${cls.muted} leading-snug">Натисніть емодзі — він вставиться в текст у позицію курсора, а тут з'явиться його опис, версія та зірочка «в обране».</p>
          </div>
        </div>

        <!-- Цифри та літери -->
        <div class="${cls.card} order-3 lg:order-none min-w-0" data-emj="keys">
          <h3 class="${cls.cardTitle}"><i data-lucide="hash" class="${cls.cardTitleIcon}"></i> Цифри та літери</h3>
          <label class="${cls.label}">Клавіші-цифри</label>
          <div class="emj-grid emj-grid--keys" data-role="keycaps">${keycaps}</div>
          <button type="button" data-act="keycaps" class="${cls.btnSecondary} w-full mt-3"><i data-lucide="binary" class="w-4 h-4"></i> Числа в тексті → 2️⃣0️⃣2️⃣5️⃣</button>
          <label class="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-zinc-400 mt-3 cursor-pointer select-none">
            <input type="checkbox" data-set="ten" class="${cls.checkbox}"> Окреме число «10» → 🔟 (інакше 1️⃣0️⃣)
          </label>

          <div class="border-t border-slate-100 dark:border-zinc-800/60 my-4"></div>

          <label class="${cls.label}">Літери (лише латиниця)</label>
          <div class="emj-grid emj-grid--keys" data-role="regional">${regional}</div>
          <div class="emj-grid emj-grid--keys mt-2" data-role="letter-symbols">${letterSyms}</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <div>
              <label class="${cls.label}">Стиль літер</label>
              <div class="emj-seg w-full" role="group" aria-label="Стиль літер" data-role="letter-style">
                <button type="button" class="flex-1" data-letter-style="regional" aria-pressed="false" title="Регіональні індикатори 🇦–🇿 для всіх літер">Індикатори</button>
                <button type="button" class="flex-1" data-letter-style="buttons" aria-pressed="false" title="🅰️ 🅱️ 🅾️ 🅿️ Ⓜ️ ℹ️ там, де є кнопка, решта — індикатори">Кнопки 🅰️🅱️</button>
              </div>
            </div>
            <div>
              <label class="${cls.label}" for="emjSep">Розділювач літер</label>
              <select id="emjSep" data-set="sep" class="${cls.select}">${seps}</select>
            </div>
          </div>
          <label class="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-zinc-400 mt-3 cursor-pointer select-none">
            <input type="checkbox" data-set="words" class="${cls.checkbox}"> Слова-кнопки: SOS → 🆘, NEW → 🆕, FREE → 🆓, OK → 🆗
          </label>
          <button type="button" data-act="letters" class="${cls.btnSecondary} w-full mt-3"><i data-lucide="case-upper" class="w-4 h-4"></i> Латиницю в тексті → 🇸 🇦 🇱 🇪</button>
          <div class="mt-3 flex gap-2 text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
            <i data-lucide="info" class="w-4 h-4 shrink-0 text-violet-500 mt-0.5"></i>
            <p>Сусідні літери-індикатори зливаються у прапор: S + A = 🇸🇦 (Саудівська Аравія). Тому між літерами завжди ставимо <b>видимий</b> розділювач — без невидимих символів (ZWSP/ZWJ), які ламають лічильники й насторожують модерацію. Кирилиця не має емодзі-літер у стандарті Unicode — такі літери лишаються як є. Діє на виділений фрагмент або на весь текст.</p>
          </div>
        </div>

        <!-- Обране -->
        <div class="${cls.card} order-6 lg:order-none min-w-0" data-emj="favorites">
          <h3 class="${cls.cardTitle}"><i data-lucide="star" class="${cls.cardTitleIcon}"></i> Обране та шаблони</h3>
          <label class="${cls.label}">Обрані емодзі</label>
          <div data-role="fav-list"></div>
          <div class="border-t border-slate-100 dark:border-zinc-800/60 my-4"></div>
          <label class="${cls.label}">Шаблони оформлення</label>
          <ul class="flex flex-col gap-2" data-role="tpl-list"></ul>
        </div>
      </div>

      <div class="${cls.colMain} max-lg:contents">

        <!-- Текст -->
        <div class="${cls.card} order-1 lg:order-none min-w-0" data-emj="input">
          <div class="flex items-center gap-2 mb-4 md:mb-5">
            <h3 class="${cls.cardTitle} !mb-0"><i data-lucide="type" class="${cls.cardTitleIcon}"></i> Текст</h3>
            <div class="ml-auto flex items-center gap-1">
              <button type="button" data-act="sample" class="${cls.btnGhost}"><i data-lucide="file-text" class="w-3.5 h-3.5"></i> Приклад</button>
              <button type="button" data-act="clear" class="${cls.btnGhost} hover:!text-red-500"><i data-lucide="eraser" class="w-3.5 h-3.5"></i> Очистити</button>
            </div>
          </div>
          <textarea data-role="input" rows="7" class="${cls.textarea} !text-base md:!text-[15px] v2-font-system" placeholder="Вставте або напишіть текст оголошення, допису чи опису. Перший рядок стане заголовком, решта — пунктами." aria-label="Текст для оформлення"></textarea>
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mt-2 ${cls.muted}">
            <span data-role="input-stats">0 символів</span>
            <span class="hidden sm:inline">Клік на емодзі в каталозі вставляє його в позицію курсора</span>
          </div>
          <div class="flex flex-wrap items-center gap-2 md:gap-3 mt-4">
            <button type="button" data-act="generate" class="${cls.btnGradient} flex-1 sm:flex-none"><i data-lucide="sparkles" class="w-4 h-4"></i> Згенерувати</button>
            <button type="button" data-act="regen" class="${cls.btnSecondary} !py-3 flex-1 sm:flex-none" disabled><i data-lucide="refresh-cw" class="w-4 h-4"></i> Згенерувати ще</button>
            <label class="sm:ml-auto flex items-center gap-2.5 cursor-pointer select-none w-full sm:w-auto">
              <input type="checkbox" data-set="compact" class="${cls.toggle}">
              <span class="flex flex-col leading-tight">
                <span class="text-sm font-semibold text-slate-700 dark:text-zinc-300">Компактно</span>
                <span class="text-[10px] text-slate-500 dark:text-zinc-500">менше емодзі, без порожніх рядків</span>
              </span>
            </label>
          </div>
        </div>

        <!-- Результат шаблону -->
        <div class="${cls.card} order-1 lg:order-none min-w-0 hidden" data-emj="tpl-result">
          <div class="flex items-center gap-2 mb-3">
            <i data-lucide="wand-sparkles" class="w-4 h-4 text-violet-500 shrink-0"></i>
            <h3 class="text-sm font-bold text-slate-800 dark:text-zinc-200 truncate" data-role="tpl-result-title">Шаблон</h3>
            <button type="button" data-act="tpl-result-close" class="ml-auto ${cls.btnIcon}" title="Закрити" aria-label="Закрити"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <div class="emj-preview text-[15px] leading-relaxed text-slate-800 dark:text-zinc-100 bg-slate-50 dark:bg-zinc-800/40 border border-slate-200 dark:border-zinc-700 rounded-xl p-3 md:p-4 max-h-72 overflow-auto" data-role="tpl-result-text"></div>
          <div class="flex flex-wrap justify-end gap-2 mt-3">
            <button type="button" data-act="tpl-result-to-input" class="${cls.btnSecondary}"><i data-lucide="arrow-up-to-line" class="w-4 h-4"></i> У поле тексту</button>
            <button type="button" data-act="tpl-result-copy" class="${cls.btnSecondary}"><i data-lucide="copy" class="w-4 h-4"></i> Копіювати</button>
          </div>
        </div>

        <!-- Варіанти -->
        <div class="${cls.card} order-4 lg:order-none min-w-0" data-emj="variants">
          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-100 dark:border-zinc-800/50">
            <div class="min-w-0">
              <h3 class="text-base md:text-lg font-bold text-slate-800 dark:text-zinc-200">5 готових варіантів</h3>
              <p class="${cls.muted} mt-1" data-role="variants-sub">Кожен варіант — окремий стиль оформлення</p>
            </div>
            <button type="button" data-act="copy-all" class="${cls.btnSecondary} shrink-0" disabled><i data-lucide="clipboard-copy" class="w-4 h-4"></i> Копіювати все</button>
          </div>
          <div class="flex flex-wrap items-center gap-2 mt-4">
            <span class="text-xs font-semibold text-slate-500 dark:text-zinc-400">Перегляд як:</span>
            <div class="emj-seg max-w-full overflow-x-auto" role="group" aria-label="Шрифт попереднього перегляду" data-role="fonts">${fonts}</div>
          </div>
          <div class="mt-3 flex gap-2 text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
            <i data-lucide="monitor-smartphone" class="w-4 h-4 shrink-0 text-violet-500 mt-0.5"></i>
            <p>Емодзі малює шрифт операційної системи, тому на iPhone, Android і Windows один і той самий символ виглядає по-різному, а нові емодзі на старих пристроях стають квадратиком ☐. Перемикач підставляє шрифт платформи, лише якщо він є на вашому пристрої (зараз: ${esc(S.platform)}).</p>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4" data-role="variants">
            ${emptyVariantsHtml()}
          </div>
        </div>

        <!-- Перевірка -->
        <div class="${cls.card} order-5 lg:order-none min-w-0" data-emj="checks">
          <h3 class="${cls.cardTitle}"><i data-lucide="scan-search" class="${cls.cardTitleIcon}"></i> Перевірка тексту</h3>
          <div class="flex flex-wrap items-center gap-2 mb-4">
            <span class="text-xs font-semibold text-slate-500 dark:text-zinc-400">Аналізуємо:</span>
            <span class="${cls.chipActive}" data-role="check-src">Текст у полі</span>
            <button type="button" data-act="check-src-input" class="${cls.btnGhost} hidden"><i data-lucide="arrow-left" class="w-3.5 h-3.5"></i> До тексту в полі</button>
          </div>

          <label class="${cls.label}">Довжина</label>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2" data-role="stats">
            ${stat('graphemes', 'Графеми', 'символи, які бачить людина')}
            ${stat('codepoints', 'Кодові точки', 'символи Unicode')}
            ${stat('utf16', 'UTF-16', 'так рахують JS і Telegram')}
            ${stat('bytes', 'Байти UTF-8', 'розмір у базах і SMS-шлюзах')}
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_110px_150px] gap-2 mt-3">
            <select data-set="preset" class="${cls.select} col-span-2 sm:col-span-1" aria-label="Ліміт платформи">${presets}</select>
            <input type="number" data-set="limit" min="1" max="100000" step="1" class="${cls.input}" aria-label="Ліміт символів">
            <select data-set="unit" class="${cls.select}" aria-label="Одиниці ліміту">${units}</select>
          </div>
          <div class="mt-3">
            <div class="w-full bg-slate-200 dark:bg-zinc-800 rounded-full h-1.5 overflow-hidden">
              <div data-role="limit-bar" class="h-full rounded-full transition-all duration-300 bg-gradient-to-r from-violet-500 to-pink-500" style="width:0%"></div>
            </div>
            <div class="flex items-center justify-between gap-2 mt-1.5">
              <span class="text-xs font-semibold text-slate-600 dark:text-zinc-300" data-role="limit-text">—</span>
              <span data-role="limit-badge"></span>
            </div>
          </div>
          <div class="${cls.panelInset} emj-preview v2-font-system text-sm leading-relaxed text-slate-700 dark:text-zinc-300 mt-3 max-h-56 overflow-auto hidden" data-role="overflow"></div>

          <div class="border-t border-slate-100 dark:border-zinc-800/60 my-5"></div>

          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label class="${cls.label} !mb-0">Сумісність емодзі</label>
            <button type="button" data-act="fix-fe0f" class="${cls.btnGhost} hidden"><i data-lucide="wrench" class="w-3.5 h-3.5"></i> Виправити FE0F</button>
          </div>
          <p class="text-xs font-semibold text-slate-600 dark:text-zinc-300" data-role="compat-summary">—</p>
          <div class="mt-2" data-role="compat-list"></div>
          <p class="${cls.muted} mt-3 leading-relaxed">Версія та підтримка — за стандартом Unicode (${esc(DATA_LABEL)}). Колонка «у цьому браузері» перевіряється малюванням на canvas і стосується лише вашого пристрою (${esc(S.platform)}).</p>
        </div>
      </div>
    </div>
  </div>`;
}

function emptyVariantsHtml() {
  return `<div class="md:col-span-2 flex flex-col items-center justify-center text-center gap-2 py-10 rounded-2xl border-2 border-dashed border-slate-200 dark:border-zinc-800">
    <div class="w-12 h-12 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center"><i data-lucide="sparkles" class="w-6 h-6 text-slate-400 dark:text-zinc-500"></i></div>
    <p class="text-sm font-semibold text-slate-700 dark:text-zinc-300">Тут з'являться 5 варіантів оформлення</p>
    <p class="text-xs text-slate-500 dark:text-zinc-500 max-w-xs">Введіть текст і натисніть «Згенерувати»</p>
  </div>`;
}

// =====================================================================================
// Події
function bindEvents() {
  const { root } = S;
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);

  const onSearch = debounce(() => {
    S.query = S.el.search.value.trim();
    $('[data-act="search-clear"]').classList.toggle('hidden', !S.el.search.value);
    renderTabs();
    renderGrid();
  }, 120);
  S.el.search.addEventListener('input', onSearch);
  S.el.search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.el.search.value) { S.el.search.value = ''; onSearch(); e.preventDefault(); }
  });
  // Стрілки ←/→ між категоріями (як у вкладках застосунку)
  $('[data-role="tabs"]').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const tabs = $$('[data-role="tabs"] [data-group]');
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    const g = next.dataset.group;
    next.click();
    const again = $(`[data-role="tabs"] [data-group="${g}"]`);
    if (again) again.focus();
    e.preventDefault();
  });

  const saveDraft = debounce(() => S.store.set(KEY.draft, S.el.input.value), 400);
  const liveVariants = debounce(() => { if (S.variants.length) rerenderVariants(); }, 300);
  const liveChecks = debounce(() => { if (S.checkSource === 'input') updateChecks(); }, 200);
  S.el.input.addEventListener('input', () => {
    updateInputStats();
    saveDraft();
    liveVariants();
    liveChecks();
  });

  $('[data-set="limit"]').addEventListener('input', debounce(() => {
    const v = parseInt($('[data-set="limit"]').value, 10);
    if (v > 0) {
      S.settings.limit = v;
      const preset = LIMIT_PRESETS.find((p) => p.limit === v);
      S.settings.preset = preset ? preset.id : 'custom';
      $('[data-set="preset"]').value = S.settings.preset;
      saveSettings();
      updateChecks();
      rerenderVariantBadges();
    }
  }, 250));
}

function onClick(e) {
  const t = e.target.closest('button, [data-e]');
  if (!t || !S.root.contains(t)) return;

  if (t.dataset.e) return onEmojiClick(t.dataset.e, t);
  if (t.dataset.insert) { insertAtCursor(t.dataset.insert); pushRecent(t.dataset.insert); return; }
  if (t.dataset.group !== undefined) {
    S.group = t.dataset.group === 'recent' || t.dataset.group === 'fav' ? t.dataset.group : Number(t.dataset.group);
    if (S.query) { S.query = ''; S.el.search.value = ''; $('[data-act="search-clear"]').classList.add('hidden'); }
    renderTabs();
    renderGrid();
    return;
  }
  if (t.dataset.tone !== undefined) {
    S.settings.tone = Number(t.dataset.tone);
    saveSettings();
    renderTones();
    renderGrid();
    return;
  }
  if (t.dataset.font) {
    S.settings.font = t.dataset.font;
    saveSettings();
    renderFontSeg();
    applyPreviewFont();
    return;
  }
  if (t.dataset.letterStyle) {
    S.settings.letterStyle = t.dataset.letterStyle;
    saveSettings();
    renderLetterStyle();
    return;
  }
  const act = t.dataset.act;
  if (!act) return;
  const card = t.closest('[data-variant]');
  const tplItem = t.closest('[data-tpl]');
  switch (act) {
    case 'retry-data': S.el.grid.innerHTML = ''; loadEmojiData().then((db) => { S.db = db; onDataReady(); }).catch((err) => S.ui.toast(err.message, 'error')); break;
    case 'search-clear': S.el.search.value = ''; S.query = ''; t.classList.add('hidden'); renderTabs(); renderGrid(); S.el.search.focus(); break;
    case 'sample': setInput(SAMPLE); break;
    case 'clear': setInput(''); S.el.input.focus(); break;
    case 'generate': generate({ fresh: true }); break;
    case 'regen': generate({ fresh: false }); break;
    case 'copy': if (card) copyWithFeedback(S.variants[Number(card.dataset.variant)].text, t); break;
    case 'copy-all': copyWithFeedback(S.variants.map((v) => v.text).join(COPY_ALL_SEP), t, 'Усі 5 варіантів скопійовано'); break;
    case 'save': if (card) saveTemplate(Number(card.dataset.variant)); break;
    case 'check': if (card) { S.checkSource = Number(card.dataset.variant); updateChecks(); $('[data-emj="checks"]').scrollIntoView({ behavior: 'smooth', block: 'start' }); } break;
    case 'check-src-input': S.checkSource = 'input'; updateChecks(); break;
    case 'keycaps': convertKeycaps(); break;
    case 'letters': convertLetters(); break;
    case 'fix-fe0f': fixFe0f(); break;
    case 'detail-fav': toggleFavorite(t.dataset.emoji); break;
    case 'detail-copy': copyWithFeedback(t.dataset.emoji, t, 'Емодзі скопійовано'); break;
    case 'tpl-apply': if (tplItem) applyTemplate(tplItem.dataset.tpl); break;
    case 'tpl-copy': if (tplItem) { const tp = S.templates.find((x) => x.id === tplItem.dataset.tpl); if (tp) copyWithFeedback(tp.text, t); } break;
    case 'tpl-rename': if (tplItem) startRename(tplItem); break;
    case 'tpl-delete': if (tplItem) deleteTemplate(tplItem.dataset.tpl); break;
    case 'tpl-result-close': $('[data-emj="tpl-result"]').classList.add('hidden'); break;
    case 'tpl-result-copy': copyWithFeedback(S.tplResult || '', t); break;
    case 'tpl-result-to-input': setInput(S.tplResult || ''); $('[data-emj="tpl-result"]').classList.add('hidden'); S.el.input.scrollIntoView({ behavior: 'smooth', block: 'center' }); break;
    default: break;
  }
}

function onChange(e) {
  const el = e.target;
  const key = el.dataset && el.dataset.set;
  if (!key) return;
  if (key === 'compact') {
    S.settings.compact = el.checked;
    saveSettings();
    if (S.variants.length) {
      S.variants.forEach((v) => { v.recipe = { ...v.recipe, compact: el.checked }; });
      rerenderVariants();
    }
  } else if (key === 'ten' || key === 'words') {
    S.settings[key] = el.checked;
    saveSettings();
  } else if (key === 'sep') {
    S.settings.sep = el.value;
    saveSettings();
  } else if (key === 'preset') {
    S.settings.preset = el.value;
    const p = LIMIT_PRESETS.find((x) => x.id === el.value);
    if (p && p.limit) { S.settings.limit = p.limit; $('[data-set="limit"]').value = p.limit; }
    else $('[data-set="limit"]').focus();
    saveSettings();
    updateChecks();
    rerenderVariantBadges();
  } else if (key === 'unit') {
    S.settings.unit = el.value;
    saveSettings();
    updateChecks();
    rerenderVariantBadges();
  }
}

function saveSettings() { S.store.set(KEY.settings, S.settings); }

function applySettingsToControls() {
  const st = S.settings;
  $('[data-set="compact"]').checked = !!st.compact;
  $('[data-set="ten"]').checked = !!st.ten;
  $('[data-set="words"]').checked = !!st.words;
  $('[data-set="sep"]').value = deco.SEPARATORS.some((s) => s.id === st.sep) ? st.sep : 'space';
  $('[data-set="preset"]').value = LIMIT_PRESETS.some((p) => p.id === st.preset) ? st.preset : 'custom';
  $('[data-set="limit"]').value = st.limit;
  $('[data-set="unit"]').value = chk.UNITS.some((u) => u.id === st.unit) ? st.unit : 'graphemes';
  renderTones();
  renderFontSeg();
  renderLetterStyle();
}

function renderTones() {
  $$('[data-tone]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.tone) === S.settings.tone)));
}
function renderFontSeg() {
  $$('[data-font]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.font === S.settings.font)));
}
function renderLetterStyle() {
  $$('[data-letter-style]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.letterStyle === S.settings.letterStyle)));
}
const fontCls = () => (FONTS.find((f) => f.id === S.settings.font) || FONTS[0]).cls;
function applyPreviewFont() {
  const c = fontCls();
  $$('[data-role="variant-text"]').forEach((el) => {
    FONTS.forEach((f) => el.classList.remove(f.cls));
    el.classList.add(c);
  });
}

// =====================================================================================
// Каталог
function renderTabs() {
  const { escapeHtml: esc } = S.ui;
  const tabs = [
    { id: 'recent', name: 'Нещодавні', icon: 'history' },
    { id: 'fav', name: 'Обрані', icon: 'star' },
    ...GROUPS.map((g) => ({ id: g.id, name: g.name, icon: g.icon })),
  ];
  const box = $('[data-role="tabs"]');
  box.innerHTML = tabs.map((t) => {
    const on = !S.query && S.group === t.id;
    return `<button type="button" role="tab" class="emj-tab" data-group="${t.id}" aria-selected="${on}" title="${esc(t.name)}" aria-label="${esc(t.name)}"><i data-lucide="${t.icon}"></i></button>`;
  }).join('');
  S.ui.refreshIcons();
}

function itemFor(emoji) {
  const f = S.db && S.db.find(emoji);
  return { e: emoji, label: f ? capitalize(f.entry.uk) : emoji, v: f ? f.version : null };
}

function cellHtml(item) {
  const { escapeHtml: esc } = S.ui;
  const sel = S.selected && S.selected.e === item.e ? ' is-sel' : '';
  return `<button type="button" class="emj-cell v2-font-system${sel}" data-e="${esc(item.e)}" title="${esc(item.label)}" aria-label="${esc(item.label)}">${esc(item.e)}</button>`;
}

function emptyGrid(icon, title, text) {
  return `<div class="h-full flex flex-col items-center justify-center text-center gap-2 px-4">
    <div class="w-11 h-11 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center"><i data-lucide="${icon}" class="w-5 h-5 text-slate-400 dark:text-zinc-500"></i></div>
    <p class="text-sm font-semibold text-slate-700 dark:text-zinc-300">${title}</p>
    <p class="text-xs text-slate-500 dark:text-zinc-500 max-w-[240px]">${text}</p></div>`;
}

function renderGrid() {
  if (!S.db) return;
  const { db } = S;
  const { escapeHtml: esc } = S.ui;
  const tone = S.settings.tone;
  const label = $('[data-role="group-label"]');
  let html = '';
  if (S.query) {
    const found = db.search(S.query);
    label.textContent = found.length ? `Знайдено: ${fmt(found.length)}` : 'Нічого не знайдено';
    html = found.length
      ? `<div class="emj-grid pt-1">${found.map((en) => cellHtml({ e: db.toneOf(en, tone), label: capitalize(en.uk) })).join('')}</div>`
      : emptyGrid('search-x', 'Нічого не знайдено', 'Спробуйте інше слово українською чи англійською: «сонце», «sun», «подарунок», «gift».');
  } else if (S.group === 'recent' || S.group === 'fav') {
    const list = S.group === 'recent' ? S.recent : S.favorites;
    label.textContent = `${S.group === 'recent' ? 'Нещодавні' : 'Обрані'} · ${fmt(list.length)}`;
    html = list.length
      ? `<div class="emj-grid pt-1">${list.map((e) => cellHtml(itemFor(e))).join('')}</div>`
      : (S.group === 'recent'
        ? emptyGrid('history', 'Ще нічого не вставляли', 'Тут з’являться емодзі, які ви додавали в текст.')
        : emptyGrid('star', 'Обраних поки немає', 'Натисніть емодзі, а потім зірочку в панелі під каталогом.'));
  } else {
    const g = GROUPS.find((x) => x.id === S.group) || GROUPS[0];
    const entries = db.byGroup.get(g.id) || [];
    label.textContent = `${g.name} · ${fmt(entries.length)}`;
    let sub = null;
    let cells = [];
    const flush = () => {
      if (!cells.length) return;
      const name = db.subgroups[sub] ? db.subgroups[sub].name : '';
      html += `<div class="emj-sub">${esc(name)}</div><div class="emj-grid">${cells.join('')}</div>`;
      cells = [];
    };
    for (const en of entries) {
      if (en.s !== sub) { flush(); sub = en.s; }
      cells.push(cellHtml({ e: db.toneOf(en, tone), label: capitalize(en.uk) }));
    }
    flush();
    if (g.id === 9) html = `<div data-role="flag-note" class="hidden"></div>${html}`;
  }
  S.el.grid.innerHTML = html;
  S.el.grid.dataset.query = S.query;
  S.el.grid.dataset.group = String(S.group);
  S.el.grid.scrollTop = 0;
  S.ui.refreshIcons();
  scheduleProbe();
}

/** Позначає емодзі, які цей браузер не може намалювати (у фоні, порціями). */
function scheduleProbe() {
  const token = ++S.probeToken;
  const cells = $$('.emj-cell[data-e]', S.el.grid);
  if (!cells.length) return;
  if (!S.probe) S.probe = chk.createRenderProbe();
  if (!S.probe.available) return;
  let i = 0;
  let bad = 0;
  let flags = 0;
  const step = () => {
    if (token !== S.probeToken) return;
    const end = Math.min(cells.length, i + 48);
    for (; i < end; i++) {
      const c = cells[i];
      const res = S.probe.test(c.dataset.e);
      if (res === 'tofu' || res === 'split' || res === 'mono') {
        c.classList.add('is-na');
        c.title = `${c.getAttribute('aria-label')} — ${res === 'mono' ? 'у цьому браузері показується чорно-білим символом' : 'у цьому браузері не відображається'}`;
        bad++;
        if ([...c.dataset.e].every((ch) => isRegional(ch.codePointAt(0)))) flags++;
      }
    }
    if (i < cells.length) idle(step);
    else if (flags > 20) {
      const note = $('[data-role="flag-note"]', S.el.grid);
      if (note) {
        note.className = 'flex gap-2 text-[11px] leading-snug text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20 rounded-lg p-2 mt-1 mb-1';
        note.innerHTML = `<i data-lucide="flag-off" class="w-4 h-4 shrink-0"></i><span>${S.ui.escapeHtml(S.platform)} не має кольорових прапорів-емодзі: тут вони показуються двома літерами. На iOS, Android і macOS — справжні прапори.</span>`;
        S.ui.refreshIcons();
      }
    }
  };
  idle(step);
}

function onEmojiClick(emoji, cell) {
  insertAtCursor(emoji);
  pushRecent(emoji);
  selectEmoji(emoji);
  $$('.emj-cell.is-sel', S.root).forEach((c) => c.classList.remove('is-sel'));
  if (cell && cell.closest('[data-role="grid"]')) cell.classList.add('is-sel');
}

function selectEmoji(emoji) {
  const { escapeHtml: esc, cls } = S.ui;
  const f = S.db && S.db.find(emoji);
  S.selected = { e: emoji };
  const isFav = S.favorites.includes(emoji);
  const v = f ? f.version : null;
  const comp = f && f.entry.g !== -1 && v != null ? compatBadge(v) : '';
  const box = $('[data-role="detail"]');
  box.innerHTML = `
    <div class="w-12 h-12 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 flex items-center justify-center shrink-0 emj-big v2-font-system !text-[30px]" data-role="detail-emoji">${esc(emoji)}</div>
    <div class="min-w-0 flex-1">
      <div class="text-sm font-semibold text-slate-800 dark:text-zinc-200 truncate" data-role="detail-name">${esc(f ? capitalize(f.entry.uk) : 'Символ')}</div>
      <div class="text-[10px] md:text-xs text-slate-500 dark:text-zinc-500 truncate">${esc(f ? f.entry.en : '')}</div>
      <div class="flex flex-wrap items-center gap-1.5 mt-1">
        <span class="text-[10px] font-mono text-slate-400 dark:text-zinc-500 break-all">${esc(codePoints(emoji))}</span>
        ${v != null ? `<span class="${cls.badgeInfo} !text-[10px]">${esc(versionLabel(v))}</span>` : ''}${comp}
      </div>
    </div>
    <div class="flex flex-col gap-0.5 shrink-0">
      <button type="button" data-act="detail-fav" data-emoji="${esc(emoji)}" class="${cls.btnIcon} ${isFav ? '!text-amber-500' : ''}" title="${isFav ? 'Прибрати з обраного' : 'Додати в обране'}" aria-label="${isFav ? 'Прибрати з обраного' : 'Додати в обране'}" aria-pressed="${isFav}">
        <i data-lucide="star" class="w-4 h-4" ${isFav ? 'fill="currentColor"' : ''}></i></button>
      <button type="button" data-act="detail-copy" data-emoji="${esc(emoji)}" class="${cls.btnIcon}" title="Копіювати емодзі" aria-label="Копіювати емодзі"><i data-lucide="copy" class="w-4 h-4"></i></button>
    </div>`;
  S.ui.refreshIcons();
}

function compatBadge(v) {
  const { cls, escapeHtml: esc } = S.ui;
  const ci = compatInfo(v);
  const c = { ok: cls.badgeOk, info: cls.badgeInfo, warn: cls.badgeWarn, err: cls.badgeErr }[ci.level];
  return `<span class="${c} !text-[10px]" title="${esc(ci.text)}">${esc(ci.short)}</span>`;
}

function pushRecent(emoji) {
  S.recent = [emoji, ...S.recent.filter((x) => x !== emoji)].slice(0, RECENT_MAX);
  S.store.set(KEY.recent, S.recent);
  if (S.group === 'recent' && !S.query) $('[data-role="group-label"]').textContent = `Нещодавні · ${fmt(S.recent.length)}`;
}

async function toggleFavorite(emoji) {
  if (!emoji) return;
  const on = !S.favorites.includes(emoji);
  S.favorites = on ? [emoji, ...S.favorites] : S.favorites.filter((x) => x !== emoji);
  await S.store.set(KEY.fav, S.favorites);
  S.ui.toast(on ? `${emoji} додано в обране` : `${emoji} прибрано з обраного`, 'success');
  selectEmoji(emoji);
  renderFavorites();
  if (S.group === 'fav' && !S.query) renderGrid();
}

// =====================================================================================
// Текстове поле
function setInput(text) {
  S.el.input.value = text;
  S.el.input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Замінює діапазон у полі (з підтримкою Ctrl+Z на десктопі). */
function replaceRange(start, end, text, { select = false } = {}) {
  const ta = S.el.input;
  let ok = false;
  // На сенсорних пристроях не фокусуємо поле, щоб не вискакувала клавіатура
  if (!coarse()) {
    try {
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(start, end);
      ok = document.execCommand('insertText', false, text);
    } catch (e) { ok = false; }
  }
  if (!ok) {
    ta.setRangeText(text, start, end, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (select) ta.setSelectionRange(start, start + text.length);
}

function insertAtCursor(str) {
  const ta = S.el.input;
  const len = ta.value.length;
  const start = Math.min(ta.selectionStart ?? len, len);
  const end = Math.min(ta.selectionEnd ?? start, len);
  let s = str;
  // Регіональні індикатори не повинні випадково злитися у прапор із сусідніми
  const before = [...ta.value.slice(0, start)].pop();
  const after = [...ta.value.slice(end)][0];
  if (isRegional(s.codePointAt(0)) && before && isRegional(before.codePointAt(0))) s = ' ' + s;
  const last = [...s].pop();
  if (isRegional(last.codePointAt(0)) && after && isRegional(after.codePointAt(0))) s += ' ';
  replaceRange(start, end, s);
}

function updateInputStats() {
  const st = chk.textStats(S.el.input.value, S.db);
  $('[data-role="input-stats"]').textContent = `${fmt(st.graphemes)} ${plural(st.graphemes, 'символ', 'символи', 'символів')} · ${fmt(st.emoji)} емодзі`;
}

function targetRange() {
  const ta = S.el.input;
  const s = ta.selectionStart ?? 0;
  const e = ta.selectionEnd ?? 0;
  return s !== e ? { start: Math.min(s, e), end: Math.max(s, e), part: true } : { start: 0, end: ta.value.length, part: false };
}

function convertKeycaps() {
  const ta = S.el.input;
  const r = targetRange();
  const src = ta.value.slice(r.start, r.end);
  const res = deco.digitsToKeycaps(src, { ten: S.settings.ten });
  if (!res.converted) { S.ui.toast(r.part ? 'У виділеному фрагменті немає цифр' : 'У тексті немає цифр', 'warning'); return; }
  replaceRange(r.start, r.end, res.text, { select: r.part });
  S.ui.toast(`Цифри → клавіші: ${res.converted} ${plural(res.converted, 'цифра', 'цифри', 'цифр')}`, 'success');
}

function convertLetters() {
  const ta = S.el.input;
  const r = targetRange();
  const src = ta.value.slice(r.start, r.end);
  const sep = (deco.SEPARATORS.find((x) => x.id === S.settings.sep) || deco.SEPARATORS[0]).value;
  const res = deco.lettersToEmoji(src, { style: S.settings.letterStyle, sep, words: S.settings.words });
  if (!res.converted) {
    S.ui.toast(res.cyrillic ? 'Кирилиця не має емодзі-літер у стандарті — перетворюється лише латиниця' : 'Латинських літер не знайдено', 'warning');
    return;
  }
  replaceRange(r.start, r.end, res.text, { select: r.part });
  let msg = `Латиниця → емодзі: ${res.converted} ${plural(res.converted, 'літера', 'літери', 'літер')}`;
  if (res.cyrillic) msg += `. Кирилиця (${res.cyrillic}) лишилась без змін`;
  S.ui.toast(msg, 'success');
}

// =====================================================================================
// Варіанти
function generate({ fresh, silent = false }) {
  const text = S.el.input.value;
  if (!text.trim()) {
    if (!silent) { S.ui.toast('Спершу введіть текст', 'warning'); S.el.input.focus(); }
    return;
  }
  const prev = S.variants.map((v) => v.text).join('\u{1}');
  const exclude = fresh ? [] : S.variants.map((v) => v.recipe.style);
  let recipes = [];
  let texts = [];
  for (let tries = 0; tries < 12; tries++) {
    recipes = deco.makeRecipes(text, deco.newSeed(), S.settings.compact, { exclude });
    texts = recipes.map((r) => deco.decorate(text, r, { keywordIndex: S.keywordIndex }));
    if (texts.join('\u{1}') !== prev) break;
  }
  S.variants = recipes.map((recipe, i) => ({ recipe, text: texts[i] }));
  renderVariants();
  $('[data-act="regen"]').disabled = false;
  $('[data-act="copy-all"]').disabled = false;
  if (typeof S.checkSource === 'number') updateChecks();
}

function rerenderVariants() {
  const text = S.el.input.value;
  if (!text.trim()) return;
  // Стилі та «кидок» лишаються ті самі, а тема емодзі підлаштовується під новий зміст
  const theme = deco.detectTheme(text);
  S.variants.forEach((v) => {
    v.recipe = { ...v.recipe, theme };
    v.text = deco.decorate(text, v.recipe, { keywordIndex: S.keywordIndex });
  });
  renderVariants();
  if (typeof S.checkSource === 'number') updateChecks();
}

function lengthBadge(text) {
  const { cls } = S.ui;
  const unit = chk.UNITS.find((u) => u.id === S.settings.unit) || chk.UNITS[0];
  const n = chk.unitLength(text, unit.id);
  const limit = S.settings.limit;
  const over = limit > 0 && n > limit;
  const c = over ? cls.badgeErr : cls.badgeOk;
  return `<span class="${c}" data-role="variant-len" data-over="${over}" title="${unit.name}${limit ? `, ліміт ${fmt(limit)}` : ''}">${fmt(n)}${limit ? ` / ${fmt(limit)}` : ''} ${unit.id === 'graphemes' ? 'симв.' : unit.name}</span>`;
}

function renderVariants() {
  const { cls, escapeHtml: esc } = S.ui;
  const box = S.el.variants;
  if (!S.variants.length) { box.innerHTML = emptyVariantsHtml(); S.ui.refreshIcons(); return; }
  const theme = S.variants[0].recipe.theme;
  $('[data-role="variants-sub"]').textContent = `Тема емодзі: ${deco.themeName(theme)} · ${S.settings.compact ? 'компактний режим' : 'звичайний режим'} · кожен варіант — окремий стиль`;
  box.innerHTML = S.variants.map((v, i) => `
    <div class="${i === 0 ? 'md:col-span-2 ' : ''}rounded-2xl border border-slate-200 dark:border-zinc-700/80 bg-slate-50 dark:bg-zinc-800/40 p-3 md:p-4 flex flex-col gap-3 min-w-0" data-variant="${i}" data-style="${esc(v.recipe.style)}">
      <div class="flex items-center gap-2 min-w-0">
        <span class="w-6 h-6 rounded-lg bg-gradient-to-br from-violet-500 to-pink-500 text-white text-xs font-bold flex items-center justify-center shrink-0">${i + 1}</span>
        <span class="text-sm font-bold text-slate-800 dark:text-zinc-200 truncate">${esc(deco.styleName(v.recipe.style))}</span>
        <span class="ml-auto shrink-0">${lengthBadge(v.text)}</span>
      </div>
      <div class="emj-preview ${fontCls()} text-[15px] leading-relaxed text-slate-800 dark:text-zinc-100 bg-white dark:bg-dark-surface border border-slate-200 dark:border-zinc-700/70 rounded-xl p-3 max-h-72 overflow-auto flex-1" data-role="variant-text">${esc(v.text)}</div>
      <div class="flex items-center justify-end gap-1">
        <button type="button" data-act="check" class="${cls.btnIcon}" title="Перевірити довжину та сумісність" aria-label="Перевірити варіант ${i + 1}"><i data-lucide="scan-search" class="w-4 h-4"></i></button>
        <button type="button" data-act="save" class="${cls.btnIcon}" title="Зберегти як шаблон" aria-label="Зберегти варіант ${i + 1} як шаблон"><i data-lucide="bookmark-plus" class="w-4 h-4"></i></button>
        <button type="button" data-act="copy" class="${cls.btnSecondary} ml-1"><i data-lucide="copy" class="w-4 h-4"></i> Копіювати</button>
      </div>
    </div>`).join('');
  S.ui.refreshIcons();
}

function rerenderVariantBadges() {
  $$('[data-variant]', S.el.variants).forEach((card) => {
    const v = S.variants[Number(card.dataset.variant)];
    const b = $('[data-role="variant-len"]', card);
    if (v && b) b.outerHTML = lengthBadge(v.text);
  });
}

async function copyWithFeedback(text, btn, msg = 'Скопійовано') {
  const ok = await S.ui.copyText(text);
  S.ui.toast(ok ? msg : 'Не вдалося скопіювати — виділіть текст вручну', ok ? 'success' : 'warning');
  if (!ok || !btn) return;
  if (!btn.dataset.html) btn.dataset.html = btn.innerHTML;
  const hasLabel = btn.textContent.trim().length > 0;
  btn.innerHTML = `<i data-lucide="check" class="w-4 h-4 text-emerald-500"></i>${hasLabel ? ' Скопійовано' : ''}`;
  S.ui.refreshIcons();
  clearTimeout(btn._emjT);
  btn._emjT = setTimeout(() => { if (btn.isConnected && btn.dataset.html) { btn.innerHTML = btn.dataset.html; delete btn.dataset.html; S.ui.refreshIcons(); } }, 1600);
}

// =====================================================================================
// Перевірка
function currentCheckText() {
  if (typeof S.checkSource === 'number' && S.variants[S.checkSource]) return S.variants[S.checkSource].text;
  S.checkSource = 'input';
  return S.el.input.value;
}

function updateChecks() {
  const { cls, escapeHtml: esc } = S.ui;
  const text = currentCheckText();
  const isVariant = typeof S.checkSource === 'number';
  $('[data-role="check-src"]').textContent = isVariant ? `Варіант ${S.checkSource + 1} · ${deco.styleName(S.variants[S.checkSource].recipe.style)}` : 'Текст у полі';
  $('[data-act="check-src-input"]').classList.toggle('hidden', !isVariant);

  // Довжина
  const st = chk.textStats(text, S.db);
  for (const k of ['graphemes', 'codepoints', 'utf16', 'bytes']) $(`[data-stat="${k}"]`).textContent = fmt(st[k]);
  const unit = chk.UNITS.find((u) => u.id === S.settings.unit) || chk.UNITS[0];
  const limit = S.settings.limit;
  const n = st[unit.id];
  const bar = $('[data-role="limit-bar"]');
  const over = limit > 0 && n > limit;
  const pct = limit > 0 ? Math.min(100, (n / limit) * 100) : 0;
  bar.style.width = `${pct}%`;
  bar.className = `h-full rounded-full transition-all duration-300 ${over ? 'bg-red-500' : pct > 90 ? 'bg-orange-500' : 'bg-gradient-to-r from-violet-500 to-pink-500'}`;
  $('[data-role="limit-text"]').textContent = limit > 0 ? `${fmt(n)} / ${fmt(limit)} (${unit.name})` : `${fmt(n)} (${unit.name})`;
  const lb = $('[data-role="limit-badge"]');
  lb.innerHTML = !(limit > 0) ? '' : over
    ? `<span class="${cls.badgeErr}" data-over="true">Перевищено на ${fmt(n - limit)}</span>`
    : `<span class="${cls.badgeOk}" data-over="false">Залишилось ${fmt(limit - n)}</span>`;
  const ov = $('[data-role="overflow"]');
  const idx = over ? chk.overflowIndex(text, limit, unit.id) : -1;
  if (idx >= 0) {
    const g = chk.graphemes(text);
    ov.innerHTML = `<div class="text-[10px] font-semibold uppercase tracking-wide text-red-600 dark:text-red-400 mb-1.5 font-sans">Не вміститься (виділено червоним):</div>${esc(g.slice(0, idx).join(''))}<mark class="emj-over" data-role="over-part">${esc(g.slice(idx).join(''))}</mark>`;
    ov.classList.remove('hidden');
  } else {
    ov.classList.add('hidden');
    ov.innerHTML = '';
  }

  // Сумісність
  const list = $('[data-role="compat-list"]');
  const sum = $('[data-role="compat-summary"]');
  const fixBtn = $('[data-act="fix-fe0f"]');
  if (!S.db) { sum.textContent = 'Каталог ще завантажується…'; list.innerHTML = ''; return; }
  const rows = chk.analyzeEmoji(text, S.db);
  fixBtn.classList.toggle('hidden', isVariant || !rows.some((r) => r.issues.some((i) => /FE0F/.test(i.text) && i.level === 'warn')));
  if (!rows.length) {
    sum.textContent = 'У тексті немає емодзі.';
    list.innerHTML = '';
    return;
  }
  if (!S.probe) S.probe = chk.createRenderProbe();
  let warn = 0;
  let err = 0;
  const total = rows.reduce((a, r) => a + r.count, 0);
  const html = rows.map((r) => {
    const render = S.probe.available ? S.probe.test(r.seq) : 'unknown';
    const rt = chk.renderInfo(r.seq, render, r.known);
    const levels = [r.compat ? r.compat.level : 'err', ...r.issues.map((i) => i.level), rt.level];
    if (levels.includes('err')) err++;
    else if (levels.includes('warn')) warn++;
    const badge = (level, text, title, role) => {
      const c = { ok: cls.badgeOk, info: cls.badgeInfo, warn: cls.badgeWarn, err: cls.badgeErr }[level] || cls.badgeInfo;
      return `<span class="${c} !text-[10px]"${role ? ` data-role="${role}"` : ''}${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`;
    };
    const notes = [
      ...(r.compat && r.compat.level !== 'ok' ? [r.compat.text] : []),
      ...r.issues.map((i) => i.text),
      ...(render !== 'ok' && rt.text ? [rt.text] : []),
    ];
    return `<div class="flex items-start gap-3 py-2.5 border-b border-slate-100 dark:border-zinc-800/60 last:border-0" data-compat-row data-seq="${esc(r.seq)}" data-version="${r.version ?? ''}" data-level="${r.compat ? r.compat.level : 'err'}" data-known="${r.known}" data-rgi="${r.rgi}" data-render="${render}">
      <div class="min-w-[40px] max-w-[112px] shrink-0 text-center text-[28px] leading-none v2-font-system pt-0.5 break-all">${esc(r.seq)}</div>
      <div class="min-w-0 flex-1">
        <div class="flex items-baseline gap-2 flex-wrap">
          <span class="text-sm font-semibold text-slate-800 dark:text-zinc-200">${esc(capitalize(r.label))}</span>
          ${r.count > 1 ? `<span class="${cls.muted}">×${r.count}</span>` : ''}
        </div>
        <div class="text-[10px] font-mono text-slate-400 dark:text-zinc-500 break-all">${esc(r.codes)}</div>
        <div class="flex flex-wrap gap-1.5 mt-1.5">
          ${r.version != null && r.version > 0 ? badge('info', versionLabel(r.version), '', 'version') : ''}
          ${r.compat ? badge(r.compat.level, r.compat.short, r.compat.text, 'compat') : badge('err', 'не RGI', 'Не входить до стандартного переліку емодзі', 'compat')}
          ${badge(rt.level, `у цьому браузері: ${rt.short}`, rt.text, 'render')}
        </div>
        ${notes.length ? `<ul class="mt-1.5 space-y-0.5">${notes.map((t) => `<li class="text-[11px] leading-snug text-slate-500 dark:text-zinc-400">• ${esc(t)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>`;
  }).join('');
  list.innerHTML = html;
  sum.innerHTML = `${fmt(total)} емодзі · ${fmt(rows.length)} ${plural(rows.length, 'унікальний', 'унікальні', 'унікальних')}${warn ? ` · <span class="text-orange-600 dark:text-orange-400">${warn} з попередженням</span>` : ''}${err ? ` · <span class="text-red-600 dark:text-red-400">${err} з ризиком не відобразитись</span>` : ''}${!warn && !err ? ' · <span class="text-emerald-600 dark:text-emerald-400">усе гаразд</span>' : ''}`;
}

function fixFe0f() {
  const res = chk.fixQualification(S.el.input.value, S.db);
  if (!res.changed) { S.ui.toast('Усі емодзі вже в повній формі', 'success'); return; }
  replaceRange(0, S.el.input.value.length, res.text);
  S.ui.toast(`Додано U+FE0F до ${res.changed} ${plural(res.changed, 'емодзі', 'емодзі', 'емодзі')}`, 'success');
}

// =====================================================================================
// Обране та шаблони
function renderFavorites() {
  const box = $('[data-role="fav-list"]');
  if (!S.favorites.length) {
    box.innerHTML = `<p class="${S.ui.cls.muted} leading-relaxed">Позначте емодзі зірочкою ☆ у панелі під каталогом — обрані збережуться в цьому браузері й будуть під рукою.</p>`;
    return;
  }
  box.innerHTML = `<div class="emj-grid emj-grid--keys">${S.favorites.map((e) => cellHtml(itemFor(e))).join('')}</div>`;
}

function renderTemplates() {
  const { cls, escapeHtml: esc } = S.ui;
  const box = $('[data-role="tpl-list"]');
  if (!S.templates.length) {
    box.innerHTML = `<li class="${cls.muted} leading-relaxed">Збережіть вдалий варіант кнопкою <i data-lucide="bookmark-plus" class="w-3.5 h-3.5 inline -mt-0.5"></i> на картці — шаблон застосовується до нового тексту з тим самим оформленням.</li>`;
    S.ui.refreshIcons();
    return;
  }
  box.innerHTML = S.templates.map((t) => `
    <li class="rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/40 p-3 min-w-0" data-tpl="${esc(t.id)}">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-sm font-semibold text-slate-800 dark:text-zinc-200 truncate flex-1 min-w-0" data-role="tpl-name">${esc(t.name)}</span>
        <span class="${cls.badgeInfo} !text-[10px] shrink-0">${esc(deco.styleName(t.recipe.style))}</span>
      </div>
      <div class="emj-preview v2-font-system text-xs leading-relaxed text-slate-500 dark:text-zinc-400 mt-1.5 line-clamp-3">${esc(t.text)}</div>
      <div class="flex flex-wrap items-center gap-1 mt-2 -ml-1">
        <button type="button" data-act="tpl-apply" class="${cls.btnGhost}" title="Оформити поточний текст цим шаблоном"><i data-lucide="wand-sparkles" class="w-3.5 h-3.5"></i> Застосувати</button>
        <button type="button" data-act="tpl-copy" class="${cls.btnGhost}"><i data-lucide="copy" class="w-3.5 h-3.5"></i> Копіювати</button>
        <span class="ml-auto flex items-center">
          <button type="button" data-act="tpl-rename" class="${cls.btnIcon} p-1.5" title="Перейменувати" aria-label="Перейменувати шаблон"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
          <button type="button" data-act="tpl-delete" class="${cls.btnIcon} p-1.5 hover:!text-red-500" title="Видалити" aria-label="Видалити шаблон"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
        </span>
      </div>
    </li>`).join('');
  S.ui.refreshIcons();
}

function persistTemplates() { return S.store.set(KEY.templates, S.templates); }

async function saveTemplate(i) {
  const v = S.variants[i];
  if (!v) return;
  const title = (S.el.input.value.trim().split('\n')[0] || '').trim();
  const short = [...title].slice(0, 28).join('') + ([...title].length > 28 ? '…' : '');
  const t = {
    id: `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`,
    name: short || deco.styleName(v.recipe.style),
    recipe: { ...v.recipe },
    text: v.text,
    source: S.el.input.value,
    createdAt: Date.now(),
  };
  S.templates = [t, ...S.templates].slice(0, 50);
  await persistTemplates();
  renderTemplates();
  S.ui.toast('Шаблон збережено в «Обране та шаблони»', 'success');
}

function applyTemplate(id) {
  const t = S.templates.find((x) => x.id === id);
  if (!t) return;
  const text = S.el.input.value.trim() ? S.el.input.value : t.source || '';
  const out = text.trim() ? deco.decorate(text, t.recipe, { keywordIndex: S.keywordIndex }) : t.text;
  S.tplResult = out;
  $('[data-role="tpl-result-title"]').textContent = `Шаблон «${t.name}»`;
  $('[data-role="tpl-result-text"]').textContent = out;
  const card = $('[data-emj="tpl-result"]');
  card.classList.remove('hidden');
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function startRename(item) {
  const { cls } = S.ui;
  const t = S.templates.find((x) => x.id === item.dataset.tpl);
  const nameEl = $('[data-role="tpl-name"]', item);
  if (!t || !nameEl) return;
  const input = document.createElement('input');
  input.type = 'text';
  input.value = t.name;
  input.maxLength = 80;
  input.className = `${cls.input} !py-1 !text-sm flex-1 min-w-0`;
  input.setAttribute('aria-label', 'Нова назва шаблону');
  input.dataset.role = 'tpl-rename-input';
  nameEl.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    if (save && name && name !== t.name) {
      t.name = name;
      await persistTemplates();
      S.ui.toast('Шаблон перейменовано', 'success');
    }
    renderTemplates();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

async function deleteTemplate(id) {
  const t = S.templates.find((x) => x.id === id);
  if (!t) return;
  S.templates = S.templates.filter((x) => x.id !== id);
  await persistTemplates();
  renderTemplates();
  S.ui.toast(`Шаблон «${t.name}» видалено`, 'success');
}
