// TopUniq 2.0 — Unicode Studio.
// Повністю клієнтський інструмент для рекламних текстів: ліміти полів, 5 готових варіантів, прев'ю,
// інспектор Unicode, декоративні стилі, нормалізація, змішані скрипти, невидимі символи, шаблони,
// компактний режим, лічильники, масова обробка, експорт і (необов'язково) локальний AI.
// Текст користувача нікуди не надсилається: уся обробка — у браузері.
// Аналіз змішаних скриптів і невидимих символів — лише для виявлення та ОЧИЩЕННЯ.
import * as core from './unicode/core.js';
import { describeChar, displayGlyph } from './unicode/charinfo.js';
import { BUILTIN_TEMPLATES, placeholdersOf, fillTemplate, placeholderLabel } from './unicode/templates.js';
import { generateVariants, detectLang, ACCENT_STYLES, BULLETS } from './unicode/phrasing.js';

const FIELDS = {
  primary: { label: 'Primary Text', hint: 'Основний текст над креативом', rec: 125, max: 2200, rows: 6 },
  headline: { label: 'Headline', hint: 'Заголовок під креативом', rec: 40, max: 255, rows: 3 },
  description: { label: 'Description', hint: 'Опис під заголовком', rec: 30, max: 255, rows: 3 },
  custom: { label: 'Довільний текст', hint: 'Будь-який текст із власним лімітом', rec: 280, max: 5000, rows: 6 },
};
const FIELD_ORDER = Object.keys(FIELDS);

const SAMPLES = {
  primary: 'Black Friday у TopUniq: знижка 30% на всі тарифи! Встигніть до 30 листопада. Купуйте зараз — кількість обмежена.',
  headline: 'Знижка 30% на всі тарифи',
  description: 'Лише до 30 листопада',
  custom: 'Tеst​: цей рядок містить невидимий символ, змішане слово та 𝐝𝐞𝐜𝐨𝐫 стиль 👨‍👩‍👧',
};

const PLATFORMS = [
  { id: 'system', label: 'Системний', font: 'v2-font-system', css: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
  { id: 'apple', label: 'iOS', font: 'v2-font-apple', css: '-apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif' },
  { id: 'android', label: 'Android', font: 'v2-font-android', css: 'Roboto, "Noto Sans", Arial, sans-serif' },
  { id: 'windows', label: 'Windows', font: 'v2-font-windows', css: '"Segoe UI", "Segoe UI Emoji", Arial, sans-serif' },
];
const PLATFORM_BY_ID = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));

const TOOLS = [
  { id: 'format', label: 'Оформлення', icon: 'bold' },
  { id: 'inspect', label: 'Інспектор', icon: 'scan-text' },
  { id: 'normalize', label: 'Нормалізація', icon: 'git-compare' },
  { id: 'invisible', label: 'Невидимі', icon: 'eye-off' },
  { id: 'mixed', label: 'Змішані скрипти', icon: 'languages' },
  { id: 'compact', label: 'Компакт', icon: 'minimize-2' },
];

const NORM_INFO = {
  NFC: 'Канонічна композиція — стандарт для вебу: «e + ◌́» → «é». Безпечна завжди.',
  NFD: 'Канонічна декомпозиція: «é» → «e + ◌́». Розкладає й українські «й», «ї». Потрібна рідко.',
  NFKC: 'Сумісна композиція: прибирає декоративні літери (𝐀 → A), лігатури (ﬁ → fi), повноширинні символи. Працює як «Скинути оформлення».',
  NFKD: 'Сумісна декомпозиція: як NFKC, але ще й розкладає діакритику на окремі знаки.',
};

const COMPACT_OPTS = [
  ['collapseSpaces', 'Стиснути пробіли', true],
  ['removeBlankLines', 'Прибрати порожні рядки', true],
  ['joinLines', 'Об’єднати рядки в абзац', false],
  ['shorten', 'Скоротити довгі фрази й дати', true],
  ['removeFillers', 'Прибрати слова-паразити', false],
  ['dedupePunct', 'Прибрати повтори !!! … 🔥🔥', true],
  ['removeDecor', 'Прибрати декоративні символи', false],
  ['removeEmoji', 'Прибрати емодзі', false],
];

const STATE_KEY = 'unicode:state';
const TPL_PREFIX = 'unicode:templates:';
const INSPECT_LIMIT = 600;
const MASS_LIMIT = 5000;
const MASS_RENDER_LIMIT = 300;

let instance = null;

export async function mount(root, ctx) {
  instance = new UnicodeStudio(root, ctx);
  await instance.init();
}

export function onShow() {
  if (instance) instance.onShow();
}

// ---------------------------------------------------------------------------
// Допоміжне
// ---------------------------------------------------------------------------
let canvasCtx = null;
function measureCtx() {
  if (!canvasCtx) canvasCtx = document.createElement('canvas').getContext('2d');
  return canvasCtx;
}

/** Ширина найдовшого рядка та кількість рядків при переносі за шириною width (наближено, як у браузері). */
function measureText(text, fontCss, width, size = 14) {
  const c = measureCtx();
  c.font = `400 ${size}px ${fontCss}`;
  let maxW = 0, lines = 0;
  for (const para of String(text).split('\n')) {
    const full = c.measureText(para).width;
    if (full > maxW) maxW = full;
    if (!width) continue;
    if (!para.trim()) { lines++; continue; }
    let cur = 0, n = 1;
    for (const tok of para.split(/(\s+)/)) {
      if (!tok) continue;
      const w = c.measureText(tok).width;
      if (/^\s+$/.test(tok)) { cur += w; continue; }
      if (cur > 0 && cur + w > width) { n++; cur = 0; }
      if (w > width) { n += Math.ceil(w / width) - 1; cur = w % width; } else cur += w;
    }
    lines += n;
  }
  return { width: Math.round(maxW), lines };
}

function debounce(fn, ms) {
  let t = null;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

function truncateGraphemes(text, n) {
  const gs = core.segmentGraphemes(text);
  if (gs.length <= n) return { head: text, tail: '' };
  const cut = gs[n].index;
  return { head: text.slice(0, cut), tail: text.slice(cut) };
}

const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

// ---------------------------------------------------------------------------
class UnicodeStudio {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.ui = ctx.ui;
    this.store = ctx.store;
    this.cls = ctx.ui.cls;
    this.h = ctx.ui.escapeHtml;
    this.state = {
      field: 'primary',
      texts: { primary: '', headline: '', description: '', custom: '' },
      limits: Object.fromEntries(FIELD_ORDER.map((f) => [f, { rec: FIELDS[f].rec, max: FIELDS[f].max }])),
      platform: 'system',
      tool: 'format',
      opts: { accentStyle: 'auto', bullet: 'auto', emoji: true, lang: 'auto' },
      compact: Object.fromEntries(COMPACT_OPTS.map(([k, , v]) => [k, v])),
    };
    this.gen = 0;
    this.variants = null;
    this.variantsSource = null;
    this.variantsField = null;
    this.undo = Object.fromEntries(FIELD_ORDER.map((f) => [f, []]));
    this.userTemplates = [];
    this.tplId = 'b-sale-uk';
    this.tplValues = {};
    this.mass = null;
    this.expanded = false;
    this.aiBusy = false;
    this.aiResults = [];
    this.inspOnly = false;
    this.invSpacesOpt = true;
    this.persist = debounce(() => this.saveState(), 500);
    this.liveUpdate = debounce(() => this.refreshLive(), 140);
  }

  $(sel) { return this.root.querySelector(sel); }
  $$(sel) { return Array.from(this.root.querySelectorAll(sel)); }
  get text() { return this.state.texts[this.state.field] || ''; }
  get limit() { return this.state.limits[this.state.field]; }

  // ---------------- Збереження ----------------
  async loadState() {
    try {
      const saved = await this.store.get(STATE_KEY, null);
      if (saved && typeof saved === 'object') {
        if (saved.texts) for (const f of FIELD_ORDER) if (typeof saved.texts[f] === 'string') this.state.texts[f] = saved.texts[f];
        if (saved.limits) for (const f of FIELD_ORDER) {
          const l = saved.limits[f];
          if (l && l.rec > 0 && l.max > 0) this.state.limits[f] = { rec: l.rec | 0, max: l.max | 0 };
        }
        if (FIELDS[saved.field]) this.state.field = saved.field;
        if (PLATFORM_BY_ID[saved.platform]) this.state.platform = saved.platform;
        if (TOOLS.some((t) => t.id === saved.tool)) this.state.tool = saved.tool;
        if (saved.opts) Object.assign(this.state.opts, saved.opts);
        if (saved.compact) Object.assign(this.state.compact, saved.compact);
      }
    } catch (e) { /* чернетка не критична */ }
  }

  saveState() {
    const { texts, limits, field, platform, tool, opts, compact } = this.state;
    this.store.set(STATE_KEY, { texts, limits, field, platform, tool, opts, compact }).catch(() => {});
  }

  async loadUserTemplates() {
    try {
      const keys = await this.store.keys(TPL_PREFIX);
      const items = await Promise.all(keys.map((k) => this.store.get(k, null)));
      this.userTemplates = items.filter((t) => t && t.id && typeof t.body === 'string').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    } catch (e) {
      this.userTemplates = [];
    }
  }

  // ---------------- Розмітка ----------------
  async init() {
    await Promise.all([this.loadState(), this.loadUserTemplates()]);
    this.renderShell();
    this.bind();
    this.renderTemplateSelect();
    this.selectTemplate(this.tplId);
    this.syncFieldUI();
    this.refreshLive();
    this.renderVariants();
    this.ui.refreshIcons();
  }

  onShow() {
    // Шрифти могли довантажитись — перерахувати ширини.
    this.renderPreview();
    this.renderCounters();
  }

  renderShell() {
    const { cls, h } = this;
    const S = this.state;
    const chipBtn = (attrs, label, active) => `<button type="button" ${attrs} class="${active ? cls.chipActive : cls.chip} transition-colors hover:border-violet-300 dark:hover:border-violet-500/40">${label}</button>`;
    const toggleRow = (id, title, sub, checked) => `
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0"><label for="${id}" class="text-sm font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer">${title}</label><p class="${cls.muted} mt-0.5">${sub}</p></div>
        <input type="checkbox" id="${id}" class="${cls.toggle} mt-0.5" ${checked ? 'checked' : ''}>
      </div>`;
    const styleOptions = core.STYLES.filter((s) => s.group === 'math').map((s) => `<option value="${s.id}">${h(s.label)}</option>`).join('');

    this.root.innerHTML = `
      <style>
        .uni-app .uni-wrap { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }
        .uni-app .uni-iso { unicode-bidi: isolate; }
        .uni-app .uni-tabs { scrollbar-width: none; }
        .uni-app .uni-tabs::-webkit-scrollbar { display: none; }
        .uni-app .uni-clamp1, .uni-app .uni-clamp2 { display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
        .uni-app .uni-clamp1 { -webkit-line-clamp: 1; }
        .uni-app .uni-clamp2 { -webkit-line-clamp: 2; }
        .uni-app mark.uni-over { background: rgba(239, 68, 68, .18); color: inherit; border-radius: 3px; box-shadow: inset 0 -2px 0 rgba(239, 68, 68, .55); }
        .uni-app mark.uni-chg { background: rgba(139, 92, 246, .16); color: inherit; border-radius: 3px; box-shadow: inset 0 -2px 0 rgba(139, 92, 246, .6); }
        .uni-app .uni-tok { display: inline-block; font: 700 9px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .02em; padding: 0 4px; margin: 0 1px; border-radius: 5px; vertical-align: 1px; white-space: nowrap;
          background: #fff7ed; color: #c2410c; border: 1px solid #fdba74; }
        .dark .uni-app .uni-tok { background: rgba(249, 115, 22, .12); color: #fdba74; border-color: rgba(249, 115, 22, .4); }
        .uni-app .uni-tok-space { background: #f0f9ff; color: #0369a1; border-color: #7dd3fc; }
        .dark .uni-app .uni-tok-space { background: rgba(14, 165, 233, .12); color: #7dd3fc; border-color: rgba(14, 165, 233, .4); }
        .uni-app .uni-foreign { background: rgba(239, 68, 68, .16); box-shadow: inset 0 -2px 0 rgba(239, 68, 68, .7); border-radius: 3px; }
        .uni-app .uni-sc-Latin { color: #0284c7; } .dark .uni-app .uni-sc-Latin { color: #38bdf8; }
        .uni-app .uni-sc-Cyrillic { color: #b45309; } .dark .uni-app .uni-sc-Cyrillic { color: #fbbf24; }
        .uni-app .uni-sc-Greek { color: #047857; } .dark .uni-app .uni-sc-Greek { color: #34d399; }
        .uni-app .uni-style-out { font-size: 15px; line-height: 1.55; max-height: 6.5rem; overflow-y: auto; }
        .uni-app input[type="number"] { -moz-appearance: textfield; }
        .uni-app table td, .uni-app table th { vertical-align: top; }
      </style>
      <div class="uni-app">
        ${this.ui.sectionHeader({ icon: 'type', title: 'Unicode Studio', subtitle: 'Ліміти полів, 5 варіантів тексту, оформлення, аналіз і очищення Unicode — усе локально у браузері', badge: 'локально' })}
        <div class="${cls.grid2}">
          <!-- Ліва колонка: введення й налаштування -->
          <div class="${cls.colSide} min-w-0">
            <div class="${cls.card}">
              <h3 class="${cls.cardTitle}"><i data-lucide="pen-line" class="${cls.cardTitleIcon}"></i> Текст оголошення</h3>
              <div class="flex flex-wrap gap-1.5 mb-4" role="tablist" aria-label="Поле оголошення" data-role="field-tabs">
                ${FIELD_ORDER.map((f) => `<button type="button" role="tab" data-field="${f}" aria-selected="${f === S.field}" class="${f === S.field ? cls.chipActive : cls.chip} transition-colors"><span>${h(FIELDS[f].label)}</span><span data-role="chip-count" class="tabular-nums opacity-70"></span></button>`).join('')}
              </div>
              <div class="flex items-end justify-between gap-2 mb-1.5">
                <label for="uniInput" class="${cls.labelInline} mb-0 min-w-0"><span data-role="field-label" class="truncate">${h(FIELDS[S.field].label)}</span>
                  <span class="tooltip-container"><i data-lucide="circle-help" class="w-3.5 h-3.5 text-slate-400 hover:text-violet-500 transition-colors"></i><span class="tooltip-text whitespace-normal w-56" data-role="field-hint">${h(FIELDS[S.field].hint)}</span></span>
                </label>
                <span data-role="counter" class="${cls.badgeOk} tabular-nums shrink-0">0 / 0</span>
              </div>
              <textarea id="uniInput" rows="${FIELDS[S.field].rows}" class="${cls.textarea} uni-iso min-h-[88px]" spellcheck="true" autocomplete="off" placeholder="Введіть або вставте текст…"></textarea>
              <div class="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden"><div data-role="meter" class="h-full rounded-full transition-all duration-300" style="width:0%"></div></div>
              <div class="flex items-center justify-between gap-2 mt-1.5 min-h-[26px]">
                <p class="${cls.muted}" data-role="counter-hint"></p>
                <button type="button" data-action="undo" class="${cls.btnGhost} hidden shrink-0"><i data-lucide="undo-2" class="w-3.5 h-3.5"></i> Скасувати</button>
              </div>
              <div data-role="overflow" class="hidden"></div>
              <div class="grid grid-cols-2 gap-3 mt-3">
                <div class="min-w-0"><label class="${cls.label}" for="uniLimitRec">Рекомендовано</label><input id="uniLimitRec" type="number" inputmode="numeric" min="1" max="100000" class="${cls.input}"></div>
                <div class="min-w-0"><label class="${cls.label}" for="uniLimitMax">Максимум</label><input id="uniLimitMax" type="number" inputmode="numeric" min="1" max="100000" class="${cls.input}"></div>
              </div>
              <div class="flex flex-col gap-2 mt-4">
                <button type="button" id="uniGenerate" data-action="generate" class="${cls.btnGradient} w-full"><i data-lucide="sparkles" class="w-4 h-4"></i> Згенерувати варіанти</button>
                <div class="grid grid-cols-3 gap-2">
                  <button type="button" data-action="sample" class="${cls.btnSecondary}" title="Вставити приклад тексту"><i data-lucide="file-text" class="w-4 h-4"></i> Приклад</button>
                  <button type="button" data-action="copy-field" class="${cls.btnSecondary}" title="Копіювати текст поля"><i data-lucide="copy" class="w-4 h-4"></i> Копія</button>
                  <button type="button" data-action="clear-field" class="${cls.btnSecondary}" title="Очистити поле"><i data-lucide="eraser" class="w-4 h-4"></i> Очистити</button>
                </div>
              </div>
              <p class="${cls.muted} mt-3 flex items-center gap-1.5"><i data-lucide="shield-check" class="w-3.5 h-3.5 shrink-0 text-emerald-500"></i> Текст обробляється й зберігається лише у вашому браузері.</p>
            </div>

            <div class="${cls.card}">
              <h3 class="${cls.cardTitle}"><i data-lucide="sliders-horizontal" class="${cls.cardTitleIcon}"></i> Параметри варіантів</h3>
              <div class="space-y-4">
                <div>
                  <label class="${cls.label}" for="uniAccentStyle">Стиль акценту (латиниця й цифри)</label>
                  <select id="uniAccentStyle" class="${cls.select}">
                    <option value="auto">Автоматично (чергувати)</option>
                    ${styleOptions}
                  </select>
                </div>
                <div>
                  <span class="${cls.label}">Маркер списку</span>
                  <div class="flex flex-wrap gap-1.5" data-role="bullets">
                    ${['auto', ...BULLETS].map((b) => chipBtn(`data-bullet="${h(b)}"`, b === 'auto' ? 'Авто' : h(b), S.opts.bullet === b)).join('')}
                  </div>
                </div>
                <div>
                  <label class="${cls.label}" for="uniLang">Мова синонімів</label>
                  <select id="uniLang" class="${cls.select}">
                    <option value="auto">Визначити автоматично</option>
                    <option value="uk">Українська</option>
                    <option value="en">English</option>
                  </select>
                </div>
                ${toggleRow('uniEmoji', 'Емодзі-акценти', 'Додавати й варіювати емодзі у варіантах', S.opts.emoji)}
              </div>
            </div>

            <div class="${cls.card}">
              <h3 class="${cls.cardTitle}"><i data-lucide="layout-template" class="${cls.cardTitleIcon}"></i> Шаблони</h3>
              <div class="space-y-3">
                <div>
                  <label class="${cls.label}" for="uniTplSelect">Шаблон</label>
                  <select id="uniTplSelect" class="${cls.select}"></select>
                </div>
                <div>
                  <label class="${cls.label}" for="uniTplBody">Текст шаблону</label>
                  <textarea id="uniTplBody" rows="4" class="${cls.textarea} uni-iso"></textarea>
                  <p class="${cls.muted} mt-1">Плейсхолдери у фігурних дужках: <code class="font-mono">{product}</code>, <code class="font-mono">{discount}</code>, <code class="font-mono">{date}</code>…</p>
                </div>
                <div data-role="tpl-fields" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5"></div>
                <div>
                  <span class="${cls.label}">Результат</span>
                  <div data-role="tpl-preview" class="${cls.panelInset} uni-wrap uni-iso text-sm text-slate-800 dark:text-zinc-200 min-h-[48px]"></div>
                </div>
                <button type="button" data-action="tpl-insert" class="${cls.btnPrimary} w-full"><i data-lucide="corner-down-left" class="w-4 h-4"></i> Вставити в поле</button>
                <div class="pt-3 border-t border-slate-100 dark:border-zinc-800/60">
                  <label class="${cls.label}" for="uniTplName">Зберегти як мій шаблон</label>
                  <div class="flex gap-2">
                    <input id="uniTplName" type="text" maxlength="60" class="${cls.input} min-w-0" placeholder="Назва шаблону">
                    <button type="button" data-action="tpl-save" class="${cls.btnSecondary} shrink-0" title="Зберегти шаблон"><i data-lucide="bookmark-plus" class="w-4 h-4"></i> Зберегти</button>
                  </div>
                  <button type="button" data-action="tpl-delete" class="${cls.btnGhost} hidden mt-2 hover:!text-red-500"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Видалити цей шаблон</button>
                </div>
              </div>
            </div>

            <div class="${cls.card}" data-role="ai-card">
              <h3 class="${cls.cardTitle}"><i data-lucide="cpu" class="${cls.cardTitleIcon}"></i> Локальний AI <span class="${cls.badgeInfo} normal-case tracking-normal">необов’язково</span></h3>
              <div class="flex gap-2.5 ${cls.panelInset} text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                <i data-lucide="info" class="w-4 h-4 shrink-0 text-violet-500 mt-0.5"></i>
                <p>Моделі завантажуються <b class="text-slate-700 dark:text-zinc-300">один раз (сотні МБ)</b> і працюють на вашому пристрої. Текст нікуди не надсилається. Інші функції працюють і без AI.</p>
              </div>
              <div class="mt-3">
                <label class="${cls.label}" for="uniAiDir">Напрям перекладу</label>
                <select id="uniAiDir" class="${cls.select}">
                  <option value="uk-en">Українська → English</option>
                  <option value="en-uk">English → Українська</option>
                </select>
              </div>
              <div class="grid grid-cols-2 gap-2 mt-3">
                <button type="button" data-action="ai-translate" class="${cls.btnSecondary}"><i data-lucide="languages" class="w-4 h-4"></i> Перекласти</button>
                <button type="button" data-action="ai-paraphrase" class="${cls.btnSecondary}"><i data-lucide="wand-sparkles" class="w-4 h-4"></i> Перефразувати (AI)</button>
              </div>
              <div data-role="ai-progress" class="mt-3"></div>
              <button type="button" data-action="ai-cancel" class="${cls.btnGhost} hidden mt-2 mx-auto"><i data-lucide="x" class="w-3.5 h-3.5"></i> Скасувати</button>
              <div data-role="ai-status" class="hidden mt-3"></div>
              <div data-role="ai-results" class="flex flex-col gap-2 mt-3"></div>
            </div>
          </div>

          <!-- Права колонка: прев'ю, варіанти, інструменти -->
          <div class="${cls.colMain} min-w-0">
            <div class="${cls.card}">
              <div class="flex flex-wrap items-center justify-between gap-3 mb-4 md:mb-5">
                <h3 class="${cls.cardTitle} !mb-0"><i data-lucide="eye" class="${cls.cardTitleIcon}"></i> Прев’ю та лічильники</h3>
                <div class="flex flex-wrap gap-1.5" data-role="platforms" aria-label="Шрифт платформи">
                  ${PLATFORMS.map((p) => chipBtn(`data-platform="${p.id}"`, h(p.label), p.id === S.platform)).join('')}
                </div>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-5">
                <div class="md:col-span-7 min-w-0">
                  <div data-role="mock" class="${PLATFORM_BY_ID[S.platform].font} w-full max-w-[440px] mx-auto rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden shadow-sm">
                    <div class="flex items-center gap-2.5 p-3">
                      <div class="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 shrink-0 flex items-center justify-center text-white font-bold text-sm">T</div>
                      <div class="min-w-0 leading-tight">
                        <div class="text-[13px] font-semibold text-slate-900 dark:text-zinc-100 truncate">Ваша сторінка</div>
                        <div class="text-[11px] text-slate-500 dark:text-zinc-400 flex items-center gap-1">Реклама · <i data-lucide="globe" class="w-3 h-3"></i></div>
                      </div>
                    </div>
                    <div data-role="mock-primary" class="px-3 pb-3 text-[14px] leading-[1.4] text-slate-800 dark:text-zinc-200 uni-wrap uni-iso"></div>
                    <div data-role="mock-media" class="aspect-[1.91/1] bg-gradient-to-br from-violet-100 via-fuchsia-50 to-pink-100 dark:from-violet-500/20 dark:via-fuchsia-500/10 dark:to-pink-500/20 flex items-center justify-center">
                      <i data-lucide="image" class="w-10 h-10 text-violet-400/70 dark:text-violet-300/50"></i>
                    </div>
                    <div data-role="mock-footer" class="flex items-center gap-3 p-3 bg-slate-50 dark:bg-zinc-800/70 border-t border-slate-100 dark:border-zinc-800">
                      <div class="min-w-0 flex-1">
                        <div class="text-[11px] uppercase tracking-wide text-slate-500 dark:text-zinc-400 truncate">example.com</div>
                        <div data-role="mock-headline" class="text-[15px] font-semibold leading-snug text-slate-900 dark:text-zinc-100 uni-clamp2 uni-iso"></div>
                        <div data-role="mock-description" class="text-[13px] leading-snug text-slate-500 dark:text-zinc-400 uni-clamp1 uni-iso"></div>
                      </div>
                      <span class="shrink-0 px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-zinc-700 text-[13px] font-semibold text-slate-800 dark:text-zinc-100">Детальніше</span>
                    </div>
                  </div>
                  <p class="${cls.muted} mt-2 text-center">Наближене прев’ю: Primary Text згортається після рекомендованого ліміту.</p>
                </div>
                <div class="md:col-span-5 min-w-0">
                  <div class="flex items-center justify-between gap-2 mb-2"><span class="${cls.label} !mb-0">Лічильники · <span data-role="counters-field"></span></span></div>
                  <div class="grid grid-cols-2 gap-2" data-role="counters">
                    ${[['graphemes', 'Графеми', 'Символи, як їх бачить людина (Intl.Segmenter)'], ['codePoints', 'Кодові точки', 'Кількість кодових точок Unicode'], ['utf16', 'UTF-16', 'Довжина в JavaScript (String.length)'], ['utf8', 'UTF-8 байт', 'Розмір у байтах (TextEncoder)'], ['words', 'Слова', 'Слова за правилами Intl.Segmenter'], ['lines', 'Рядки', 'Кількість рядків']]
                      .map(([k, l, t]) => `<div class="${cls.panelInset} !py-2 min-w-0" title="${h(t)}"><div class="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 truncate">${l}</div><div class="text-base md:text-lg font-bold text-slate-800 dark:text-zinc-100 tabular-nums" data-count="${k}">0</div></div>`).join('')}
                  </div>
                  <div class="mt-3">
                    <span class="${cls.label}">Візуальна ширина (Canvas, 14 px)</span>
                    <div data-role="widths" class="rounded-xl border border-slate-200 dark:border-zinc-700 divide-y divide-slate-100 dark:divide-zinc-800 overflow-hidden"></div>
                    <p class="${cls.muted} mt-1.5" data-role="lines-note"></p>
                  </div>
                </div>
              </div>
            </div>

            <div class="${cls.card}" data-role="variants-card">
              <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
                <div class="min-w-0">
                  <h3 class="${cls.cardTitle} !mb-1"><i data-lucide="layers" class="${cls.cardTitleIcon}"></i> 5 варіантів</h3>
                  <p class="${cls.muted}" data-role="variants-meta">Введіть текст і натисніть «Згенерувати варіанти».</p>
                </div>
                <div class="flex flex-wrap gap-2 shrink-0">
                  <button type="button" id="uniRegenerate" data-action="regenerate" class="${cls.btnSecondary}" disabled><i data-lucide="refresh-cw" class="w-4 h-4"></i> Згенерувати ще</button>
                  <button type="button" id="uniCopyAll" data-action="copy-all" class="${cls.btnSecondary}" disabled><i data-lucide="clipboard-copy" class="w-4 h-4"></i> Копіювати все</button>
                </div>
              </div>
              <div data-role="variants-stale" class="hidden mb-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold bg-violet-50 dark:bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-500/20">
                <i data-lucide="info" class="w-4 h-4 shrink-0"></i><span class="min-w-0">Текст змінився — натисніть «Згенерувати варіанти», щоб оновити.</span>
              </div>
              <div data-role="variants" class="flex flex-col gap-3"></div>
              <div data-role="variants-export" class="hidden mt-4 pt-4 border-t border-slate-100 dark:border-zinc-800/60 flex flex-wrap items-center gap-2">
                <span class="${cls.label} !mb-0 mr-1">Експорт</span>
                <button type="button" data-action="export-variants" data-format="txt" class="${cls.btnSecondary}"><i data-lucide="file-text" class="w-4 h-4"></i> TXT</button>
                <button type="button" data-action="export-variants" data-format="csv" class="${cls.btnSecondary}"><i data-lucide="file-spreadsheet" class="w-4 h-4"></i> CSV</button>
                <button type="button" data-action="export-variants" data-format="json" class="${cls.btnSecondary}"><i data-lucide="braces" class="w-4 h-4"></i> JSON</button>
              </div>
            </div>

            <div class="${cls.card}">
              <h3 class="${cls.cardTitle} flex-wrap"><i data-lucide="wrench" class="${cls.cardTitleIcon}"></i> Інструменти Unicode <span class="normal-case tracking-normal font-medium text-slate-400 dark:text-zinc-500 text-xs" data-role="tools-field"></span></h3>
              <div class="uni-tabs flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1 mb-4" role="tablist" aria-label="Інструменти" data-role="tool-tabs">
                ${TOOLS.map((t) => `<button type="button" role="tab" data-tool="${t.id}" aria-selected="${t.id === S.tool}" class="${t.id === S.tool ? cls.chipActive : cls.chip} shrink-0 !py-1.5 transition-colors"><i data-lucide="${t.icon}" class="w-3.5 h-3.5"></i>${h(t.label)}<span data-role="tool-badge"></span></button>`).join('')}
              </div>
              <div data-role="tool-body" class="min-w-0"></div>
            </div>

            <div class="${cls.card}">
              <h3 class="${cls.cardTitle}"><i data-lucide="list-checks" class="${cls.cardTitleIcon}"></i> Масова обробка</h3>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                <div class="min-w-0">
                  <label class="${cls.label}" for="uniMassInput">Тексти</label>
                  <textarea id="uniMassInput" rows="8" class="${cls.textarea} uni-iso" placeholder="Один текст на рядок (або розділяйте порожнім рядком)…"></textarea>
                  <div class="flex flex-wrap items-center gap-2 mt-2">
                    <select id="uniMassSplit" class="${cls.select} !w-auto min-w-0 !py-1.5 text-xs">
                      <option value="line">Кожен рядок — окремий текст</option>
                      <option value="blank">Розділені порожнім рядком</option>
                    </select>
                    <label class="${cls.btnSecondary} cursor-pointer !py-1.5"><i data-lucide="upload" class="w-4 h-4"></i> .txt / .csv<input type="file" id="uniMassFile" accept=".txt,.csv,text/plain,text/csv" class="hidden"></label>
                    <span class="${cls.muted}" data-role="mass-count">0 текстів</span>
                  </div>
                </div>
                <div class="min-w-0">
                  <span class="${cls.label}">Операції</span>
                  <div class="space-y-2.5">
                    <div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2.5">
                      <label for="uniMassNorm" class="text-xs font-semibold text-slate-600 dark:text-zinc-400">Нормалізація</label>
                      <select id="uniMassNorm" class="${cls.select} !py-1.5 text-xs min-w-0">
                        <option value="NFC">NFC (рекомендовано)</option>
                        <option value="NFKC">NFKC — скинути оформлення</option>
                        <option value="none">Без нормалізації</option>
                      </select>
                      <label for="uniMassStyle" class="text-xs font-semibold text-slate-600 dark:text-zinc-400">Оформлення</label>
                      <select id="uniMassStyle" class="${cls.select} !py-1.5 text-xs min-w-0">
                        <option value="none">Без змін</option>
                        ${core.STYLES.map((s) => `<option value="${s.id}">${h(s.label)}</option>`).join('')}
                      </select>
                    </div>
                    ${[['uniMassInv', 'Очистити невидимі символи', true], ['uniMassSpaces', 'Незвичні пробіли → звичайні', true], ['uniMassMixed', 'Виправити змішані скрипти', true], ['uniMassCompact', 'Компактний режим', false]]
                      .map(([id, l, c]) => `<label class="flex items-center gap-2.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 cursor-pointer"><input type="checkbox" id="${id}" class="${cls.checkbox}" ${c ? 'checked' : ''}> ${l}</label>`).join('')}
                    <div class="flex items-center gap-2.5">
                      <label class="flex items-center gap-2.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 cursor-pointer shrink-0"><input type="checkbox" id="uniMassLimitOn" class="${cls.checkbox}" checked> Перевірка ліміту</label>
                      <input type="number" id="uniMassLimit" min="1" max="100000" value="${this.state.limits.primary.rec}" class="${cls.input} !py-1 !w-24 text-xs" aria-label="Ліміт графем">
                    </div>
                    <button type="button" id="uniMassRun" data-action="mass-run" class="${cls.btnPrimary} w-full"><i data-lucide="play" class="w-4 h-4"></i> Обробити все</button>
                  </div>
                </div>
              </div>
              <div data-role="mass-results" class="hidden mt-5"></div>
            </div>
          </div>
        </div>
      </div>`;

    this.input = this.$('#uniInput');
    this.input.value = this.text;
    this.$('#uniAccentStyle').value = S.opts.accentStyle;
    this.$('#uniLang').value = S.opts.lang;
    this.aiProgress = this.ui.createProgress();
    this.$('[data-role=ai-progress]').appendChild(this.aiProgress.el);
  }

  // ---------------- Події ----------------
  bind() {
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.input.addEventListener('input', () => {
      this.state.texts[this.state.field] = this.input.value;
      this.expanded = false;
      this.updateFieldMeta();
      this.liveUpdate();
      this.persist();
    });
    const selUpdate = () => { if (this.state.tool === 'format') this.updateSelectionHint(); };
    ['select', 'keyup', 'mouseup'].forEach((ev) => this.input.addEventListener(ev, selUpdate));

    const onLimit = () => {
      const rec = parseInt(this.$('#uniLimitRec').value, 10);
      const max = parseInt(this.$('#uniLimitMax').value, 10);
      const l = this.limit;
      if (rec > 0) l.rec = Math.min(rec, 100000);
      if (max > 0) l.max = Math.min(max, 100000);
      this.updateFieldMeta();
      this.renderPreview();
      this.renderVariantsMetrics();
      this.persist();
    };
    this.$('#uniLimitRec').addEventListener('input', onLimit);
    this.$('#uniLimitMax').addEventListener('input', onLimit);
    ['#uniLimitRec', '#uniLimitMax'].forEach((s) => this.$(s).addEventListener('blur', () => {
      const l = this.limit;
      if (l.max < l.rec) l.max = l.rec;
      this.syncLimitInputs();
      this.updateFieldMeta();
      this.persist();
    }));

    this.$('#uniAccentStyle').addEventListener('change', (e) => { this.state.opts.accentStyle = e.target.value; this.persist(); });
    this.$('#uniLang').addEventListener('change', (e) => { this.state.opts.lang = e.target.value; this.persist(); });
    this.$('#uniEmoji').addEventListener('change', (e) => { this.state.opts.emoji = e.target.checked; this.persist(); });

    // Шаблони
    this.$('#uniTplSelect').addEventListener('change', (e) => this.selectTemplate(e.target.value));
    this.$('#uniTplBody').addEventListener('input', () => this.renderTemplateFields());
    this.$('[data-role=tpl-fields]').addEventListener('input', (e) => {
      const el = e.target.closest('[data-ph]');
      if (!el) return;
      this.tplValues[el.dataset.ph] = el.value;
      this.renderTemplatePreview();
    });

    // Інструменти: делеговані зміни (чекбокси/селекти всередині вкладок)
    this.$('[data-role=tool-body]').addEventListener('change', (e) => {
      const t = e.target;
      if (t.matches('[data-cmp]')) { this.state.compact[t.dataset.cmp] = t.checked; this.persist(); this.renderTool(); }
      if (t.id === 'uniInspOnly') { this.inspOnly = t.checked; this.renderTool(); }
      if (t.id === 'uniInvSpaces') { this.invSpacesOpt = t.checked; this.renderTool(); }
    });

    // Масова обробка
    const massCount = () => { this.$('[data-role=mass-count]').textContent = this.massCountLabel(); };
    this.$('#uniMassInput').addEventListener('input', massCount);
    this.$('#uniMassSplit').addEventListener('change', massCount);
    this.$('#uniMassFile').addEventListener('change', (e) => this.loadMassFile(e.target.files && e.target.files[0]).finally(() => { e.target.value = ''; }));
  }

  onClick(e) {
    const fieldBtn = e.target.closest('[data-field]');
    if (fieldBtn && this.root.contains(fieldBtn)) return this.switchField(fieldBtn.dataset.field);
    const toolBtn = e.target.closest('[data-tool]');
    if (toolBtn) return this.switchTool(toolBtn.dataset.tool);
    const platBtn = e.target.closest('[data-platform]');
    if (platBtn) return this.switchPlatform(platBtn.dataset.platform);
    const bulletBtn = e.target.closest('[data-bullet]');
    if (bulletBtn) {
      this.state.opts.bullet = bulletBtn.dataset.bullet;
      this.$$('[data-bullet]').forEach((b) => { b.className = `${b === bulletBtn ? this.cls.chipActive : this.cls.chip} transition-colors hover:border-violet-300 dark:hover:border-violet-500/40`; });
      this.persist();
      return;
    }
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const a = btn.dataset.action;
    const handlers = {
      generate: () => this.generate(false),
      regenerate: () => this.generate(true),
      'copy-all': () => this.copyAll(btn),
      'copy-variant': () => this.copyVariant(btn),
      'use-variant': () => this.useVariant(btn),
      'export-variants': () => this.exportVariants(btn.dataset.format),
      sample: () => this.setFieldText(SAMPLES[this.state.field], 'приклад'),
      'copy-field': () => this.copyWithFeedback(btn, this.text),
      'clear-field': () => this.setFieldText('', 'очищення'),
      undo: () => this.undoField(),
      'more-toggle': () => { this.expanded = !this.expanded; this.renderPreview(); },
      'copy-style': () => this.copyWithFeedback(btn, this.styled(btn.dataset.style)),
      'apply-style': () => this.applyStyleToField(btn.dataset.style),
      'reset-decor': () => this.applyTransform((t) => core.resetDecor(t), 'скидання оформлення', 'Декоративного оформлення не знайдено.'),
      'copy-norm': () => this.copyWithFeedback(btn, this.text.normalize(btn.dataset.form)),
      'apply-norm': () => this.applyTransform((t) => t.normalize(btn.dataset.form), btn.dataset.form, `Текст уже в формі ${btn.dataset.form}.`),
      'inv-clean': () => this.applyTransform((t) => core.cleanInvisibles(t, { normalizeSpaces: this.invSpaces() }).text, 'очищення невидимих', 'Небажаних невидимих символів не знайдено.'),
      'inv-copy': () => this.copyWithFeedback(btn, core.cleanInvisibles(this.text, { normalizeSpaces: this.invSpaces() }).text),
      'mixed-fix': () => this.applyTransform((t) => core.fixMixed(t, [Number(btn.dataset.i)]).text, 'виправлення скрипту'),
      'mixed-fix-all': () => this.applyTransform((t) => core.fixMixed(t).text, 'виправлення скриптів', 'Немає слів, які можна виправити автоматично.'),
      'cmp-copy': () => this.copyWithFeedback(btn, core.compactText(this.text, this.state.compact).text),
      'cmp-apply': () => this.applyTransform((t) => core.compactText(t, this.state.compact).text, 'компактний режим', 'Текст уже компактний.'),
      'tpl-insert': () => this.insertTemplate(),
      'tpl-save': () => this.saveTemplate(),
      'tpl-delete': () => this.deleteTemplate(),
      'mass-run': () => this.runMass(),
      'mass-copy': () => this.copyWithFeedback(btn, (this.mass && this.mass.items[Number(btn.dataset.i)] || {}).output || ''),
      'mass-copy-all': () => this.copyWithFeedback(btn, this.massJoined()),
      'export-mass': () => this.exportMass(btn.dataset.format),
      'ai-translate': () => this.runAI('translate'),
      'ai-cancel': () => { if (this.aiAbort) this.aiAbort.abort(); },
      'ai-paraphrase': () => this.runAI('paraphrase'),
      'ai-copy': () => this.copyWithFeedback(btn, this.aiResults[Number(btn.dataset.i)] || ''),
      'ai-use': () => this.setFieldText(this.aiResults[Number(btn.dataset.i)] || '', 'AI'),
    };
    if (handlers[a]) handlers[a]();
  }

  // ---------------- Поля ----------------
  switchField(f) {
    if (!FIELDS[f] || f === this.state.field) return;
    this.state.field = f;
    this.expanded = false;
    this.input.value = this.text;
    this.input.rows = FIELDS[f].rows;
    this.syncFieldUI();
    this.refreshLive();
    this.persist();
  }

  syncFieldUI() {
    const f = this.state.field;
    this.$$('[data-field]').forEach((b) => {
      const on = b.dataset.field === f;
      b.className = `${on ? this.cls.chipActive : this.cls.chip} transition-colors`;
      b.setAttribute('aria-selected', String(on));
    });
    this.$('[data-role=field-label]').textContent = FIELDS[f].label;
    this.$('[data-role=field-hint]').textContent = FIELDS[f].hint;
    this.input.rows = FIELDS[f].rows;
    this.syncLimitInputs();
    this.updateFieldMeta();
    this.updateUndoBtn();
  }

  syncLimitInputs() {
    this.$('#uniLimitRec').value = this.limit.rec;
    this.$('#uniLimitMax').value = this.limit.max;
  }

  /** Лічильник поля, індикатор, підсвітка перевищення. Викликається на кожен ввід (дешево). */
  updateFieldMeta() {
    const { cls, h } = this;
    const n = core.graphemeCount(this.text);
    const { rec, max } = this.limit;
    const state = n > max ? 'err' : n > rec ? 'warn' : 'ok';
    const counter = this.$('[data-role=counter]');
    counter.className = `${state === 'err' ? cls.badgeErr : state === 'warn' ? cls.badgeWarn : cls.badgeOk} tabular-nums shrink-0`;
    counter.textContent = `${n} / ${rec}`;
    const meter = this.$('[data-role=meter]');
    meter.style.width = `${Math.min(100, rec ? (n / rec) * 100 : 0)}%`;
    meter.style.background = state === 'err' ? '#ef4444' : state === 'warn' ? '#f97316' : 'linear-gradient(90deg,#8b5cf6,#ec4899)';
    this.input.style.borderColor = state === 'err' ? '#ef4444' : state === 'warn' ? '#f97316' : '';
    const hint = this.$('[data-role=counter-hint]');
    hint.textContent = state === 'ok'
      ? (n ? `Залишилось ${rec - n} ${plural(rec - n, 'графема', 'графеми', 'графем')} до рекомендованого · макс. ${max}` : `Рекомендовано до ${rec}, максимум ${max} графем`)
      : state === 'warn' ? `Понад рекомендований ліміт на ${n - rec} · макс. ${max}` : `Перевищено максимум на ${n - max}!`;
    hint.className = `${cls.muted} ${state === 'err' ? '!text-red-500' : state === 'warn' ? '!text-orange-500' : ''}`;

    // Підсвітка частини, що виходить за ліміт
    const ov = this.$('[data-role=overflow]');
    if (state === 'ok') { ov.className = 'hidden'; ov.innerHTML = ''; }
    else {
      const lim = state === 'err' ? max : rec;
      const { head, tail } = truncateGraphemes(this.text, lim);
      const ctx = core.graphemes(head).slice(-48).join('');
      const tone = state === 'err'
        ? 'border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 text-red-800 dark:text-red-300'
        : 'border-orange-200 dark:border-orange-500/30 bg-orange-50 dark:bg-orange-500/10 text-orange-800 dark:text-orange-300';
      ov.className = `mt-2 rounded-xl border p-3 text-xs ${tone}`;
      ov.innerHTML = `<p class="font-semibold">${state === 'err'
        ? `Текст довший за максимум (${max}) — платформа його не прийме. Зайве виділено:`
        : `Після ${rec}-ї графеми текст у стрічці згорнеться («… ще»). Прихована частина:`}</p>
        <div class="uni-wrap uni-iso mt-1.5 text-slate-700 dark:text-zinc-300 max-h-28 overflow-y-auto">${ctx.length < head.length ? '…' : ''}${h(ctx)}<mark class="uni-over">${h(tail)}</mark></div>`;
    }

    // Лічильники на вкладках полів
    this.$$('[data-field]').forEach((b) => {
      const f = b.dataset.field;
      const c = core.graphemeCount(this.state.texts[f] || '');
      const l = this.state.limits[f];
      const el = b.querySelector('[data-role=chip-count]');
      el.textContent = c ? ` ${c}/${l.rec}` : '';
      el.style.color = c > l.max ? '#ef4444' : c > l.rec ? '#f97316' : '';
    });
    this.updateStaleHint();
  }

  setFieldText(text, label = 'зміна', { field = this.state.field } = {}) {
    const prev = this.state.texts[field] || '';
    if (prev === text) return false;
    const stack = this.undo[field];
    stack.push({ text: prev, label });
    if (stack.length > 30) stack.shift();
    this.state.texts[field] = text;
    if (field === this.state.field) {
      this.input.value = text;
      this.expanded = false;
      this.updateFieldMeta();
      this.refreshLive();
    }
    this.updateUndoBtn();
    this.persist();
    return true;
  }

  undoField() {
    const stack = this.undo[this.state.field];
    const last = stack.pop();
    if (!last) return;
    this.state.texts[this.state.field] = last.text;
    this.input.value = last.text;
    this.updateFieldMeta();
    this.refreshLive();
    this.updateUndoBtn();
    this.persist();
  }

  updateUndoBtn() {
    const btn = this.$('[data-action=undo]');
    const last = this.undo[this.state.field].slice(-1)[0];
    btn.classList.toggle('hidden', !last);
    if (last) btn.title = `Скасувати: ${last.label}`;
  }

  /** Застосовує перетворення до тексту поля (з можливістю скасування). */
  applyTransform(fn, label, noChangeMsg) {
    const before = this.text;
    if (!before) { this.ui.toast('Поле порожнє — спершу введіть текст.', 'warning'); return; }
    let after;
    try { after = fn(before); } catch (e) { this.ui.toast(`Не вдалося обробити текст: ${e.message || e}`, 'warning'); return; }
    if (after === before) { if (noChangeMsg) this.ui.toast(noChangeMsg, 'info'); return; }
    this.setFieldText(after, label);
  }

  // ---------------- Живе оновлення ----------------
  refreshLive() {
    this.renderPreview();
    this.renderCounters();
    this.renderTool();
    this.renderToolBadges();
    this.updateStaleHint();
  }

  switchPlatform(id) {
    if (!PLATFORM_BY_ID[id]) return;
    this.state.platform = id;
    this.$$('[data-platform]').forEach((b) => { b.className = `${b.dataset.platform === id ? this.cls.chipActive : this.cls.chip} transition-colors hover:border-violet-300 dark:hover:border-violet-500/40`; });
    const mock = this.$('[data-role=mock]');
    PLATFORMS.forEach((p) => mock.classList.remove(p.font));
    mock.classList.add(PLATFORM_BY_ID[id].font);
    this.$$('[data-role=variant-text]').forEach((el) => { PLATFORMS.forEach((p) => el.classList.remove(p.font)); el.classList.add(PLATFORM_BY_ID[id].font); });
    this.renderPreview();
    this.renderCounters();
    this.persist();
  }

  renderPreview() {
    const { h } = this;
    const S = this.state;
    const isCustom = S.field === 'custom';
    const primaryEl = this.$('[data-role=mock-primary]');
    const footer = this.$('[data-role=mock-footer]');
    const media = this.$('[data-role=mock-media]');
    footer.classList.toggle('hidden', isCustom);
    media.classList.toggle('hidden', isCustom);
    const body = isCustom ? S.texts.custom : S.texts.primary;
    const rec = (isCustom ? S.limits.custom : S.limits.primary).rec;
    if (!body) {
      primaryEl.innerHTML = `<span class="text-slate-400 dark:text-zinc-500">${isCustom ? 'Тут буде ваш текст…' : 'Тут буде Primary Text…'}</span>`;
    } else {
      const { head, tail } = truncateGraphemes(body, rec);
      if (!tail || this.expanded) {
        primaryEl.innerHTML = `${h(body)}${tail ? ` <button type="button" data-action="more-toggle" class="font-semibold text-slate-500 dark:text-zinc-400 hover:underline">згорнути</button>` : ''}`;
      } else {
        const cut = (head.replace(/\s+\S*$/u, '') || head).replace(/[\s.,;:!?…—–-]+$/u, '');
        primaryEl.innerHTML = `${h(cut)}… <button type="button" data-action="more-toggle" class="font-semibold text-slate-500 dark:text-zinc-400 hover:underline">ще</button>`;
      }
    }
    if (!isCustom) {
      this.$('[data-role=mock-headline]').textContent = S.texts.headline || 'Headline — заголовок';
      this.$('[data-role=mock-headline]').classList.toggle('opacity-40', !S.texts.headline);
      this.$('[data-role=mock-description]').textContent = S.texts.description || 'Description — опис';
      this.$('[data-role=mock-description]').classList.toggle('opacity-40', !S.texts.description);
    }
  }

  renderCounters() {
    const { h } = this;
    const text = this.text;
    const st = core.countStats(text);
    for (const [k, v] of Object.entries(st)) {
      const el = this.$(`[data-count="${k}"]`);
      if (el) el.textContent = v.toLocaleString('uk-UA');
    }
    this.$('[data-role=counters-field]').textContent = FIELDS[this.state.field].label;
    this.$('[data-role=tools-field]').textContent = `· поле «${FIELDS[this.state.field].label}»`;
    // Ширина прев'ю: реальна ширина блоку тексту в макеті (або типова мобільна стрічка).
    const el = this.$('[data-role=mock-primary]');
    let width = 0;
    if (el && el.clientWidth) {
      const cs = getComputedStyle(el);
      width = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    }
    if (!width || width < 120) width = 343;
    width = Math.round(width);
    const rows = PLATFORMS.map((p) => {
      const m = measureText(text, p.css, width);
      const on = p.id === this.state.platform;
      return `<div data-font-width="${p.id}" class="flex items-center justify-between gap-2 px-3 py-1.5 text-xs ${on ? 'bg-violet-50 dark:bg-violet-500/10' : 'bg-white/60 dark:bg-zinc-900/30'}">
        <span class="font-semibold ${on ? 'text-violet-700 dark:text-violet-300' : 'text-slate-600 dark:text-zinc-400'} truncate">${h(p.label)}</span>
        <span class="tabular-nums text-slate-700 dark:text-zinc-300 shrink-0"><b data-role="px">${m.width}</b> px · ~<b data-role="lines">${text ? m.lines : 0}</b> ${plural(m.lines, 'рядок', 'рядки', 'рядків')}</span>
      </div>`;
    }).join('');
    this.$('[data-role=widths]').innerHTML = rows;
    this.$('[data-role=lines-note]').textContent = `Ширина — найдовший рядок; «~рядків» — перенесення в прев’ю шириною ${width} px.`;
  }

  updateStaleHint() {
    const stale = !!(this.variants && (this.variantsField !== this.state.field || this.variantsSource !== this.text));
    const el = this.$('[data-role=variants-stale]');
    if (el) el.classList.toggle('hidden', !stale);
  }

  // ---------------- Варіанти ----------------
  generate(again) {
    const text = this.text;
    if (!text.trim()) {
      this.ui.toast(`Введіть текст у поле «${FIELDS[this.state.field].label}», щоб згенерувати варіанти.`, 'warning');
      this.input.focus();
      return;
    }
    const same = this.variants && this.variantsSource === text && this.variantsField === this.state.field;
    let prev = null;
    if (again && same) { this.gen++; prev = Object.fromEntries(this.variants.map((v) => [v.id, v.text])); }
    else if (!same) this.gen = 0;
    else { this.gen++; prev = Object.fromEntries(this.variants.map((v) => [v.id, v.text])); }
    try {
      this.variants = generateVariants(text, { gen: this.gen, opts: this.state.opts, prev });
    } catch (e) {
      console.error(e);
      this.ui.toast(`Не вдалося згенерувати варіанти: ${e.message || e}`, 'warning');
      return;
    }
    this.variantsSource = text;
    this.variantsField = this.state.field;
    this.renderVariants();
    this.updateStaleHint();
    // На мобільному — показати результат
    const card = this.$('[data-role=variants-card]');
    if (card && window.innerWidth < 1024) {
      const r = card.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.6 || r.bottom < 0) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  variantLimit() { return this.state.limits[this.variantsField || this.state.field]; }

  renderVariants() {
    const { cls, h } = this;
    const box = this.$('[data-role=variants]');
    const has = !!(this.variants && this.variants.length);
    this.$('#uniRegenerate').disabled = !has;
    this.$('#uniCopyAll').disabled = !has;
    this.$('[data-role=variants-export]').classList.toggle('hidden', !has);
    if (!has) {
      box.innerHTML = `
        <div class="flex flex-col items-center justify-center text-center gap-2 py-8 md:py-10 rounded-2xl border-2 border-dashed border-slate-200 dark:border-zinc-800">
          <div class="w-12 h-12 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center"><i data-lucide="sparkles" class="w-6 h-6 text-violet-500"></i></div>
          <p class="text-sm font-semibold text-slate-700 dark:text-zinc-300">Тут з’являться 5 готових варіантів</p>
          <p class="${cls.muted} max-w-sm">Чистий · Акцентний · Компактний · Структурований · Перефразований — кожен з кнопкою «Копіювати» та метриками.</p>
        </div>`;
      this.$('[data-role=variants-meta]').textContent = 'Введіть текст і натисніть «Згенерувати варіанти».';
      this.ui.refreshIcons();
      return;
    }
    const font = PLATFORM_BY_ID[this.state.platform].font;
    box.innerHTML = this.variants.map((v) => `
      <article data-uni-variant="${v.n}" data-variant-id="${v.id}" class="rounded-2xl border border-slate-200 dark:border-zinc-700/80 bg-slate-50/70 dark:bg-zinc-800/40 p-3.5 md:p-4 min-w-0">
        <div class="flex items-start justify-between gap-3 mb-2.5">
          <div class="min-w-0">
            <div class="flex items-center gap-2"><span class="w-6 h-6 rounded-lg bg-gradient-to-br from-violet-500 to-pink-500 text-white text-xs font-bold flex items-center justify-center shrink-0">${v.n}</span><h4 class="text-sm font-bold text-slate-800 dark:text-zinc-100">${h(v.title)}</h4></div>
            <p class="${cls.muted} mt-1">${h(v.desc)}</p>
          </div>
          <button type="button" data-action="copy-variant" data-n="${v.n}" class="${cls.btnSecondary} shrink-0"><i data-lucide="copy" class="w-4 h-4"></i><span>Копіювати</span></button>
        </div>
        <div data-role="variant-text" class="uni-wrap uni-iso ${font} text-[14px] leading-relaxed text-slate-800 dark:text-zinc-100 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-xl p-3"></div>
        <div class="flex flex-wrap items-center gap-1.5 mt-2.5">
          <span data-role="variant-metrics" class="contents"></span>
          ${v.notes.map((n) => `<span class="${cls.chip} !font-medium">${h(n)}</span>`).join('')}
          <button type="button" data-action="use-variant" data-n="${v.n}" class="${cls.btnGhost} ml-auto"><i data-lucide="corner-down-left" class="w-3.5 h-3.5"></i> У поле</button>
        </div>
      </article>`).join('');
    // Текст вставляємо через textContent — точна копія без HTML-перетворень.
    this.variants.forEach((v) => { box.querySelector(`[data-uni-variant="${v.n}"] [data-role=variant-text]`).textContent = v.text; });
    this.renderVariantsMetrics();
    const lang = this.variants[0].lang === 'en' ? 'англійська' : 'українська';
    this.$('[data-role=variants-meta]').textContent = `Поле «${FIELDS[this.variantsField].label}» · набір №${this.gen + 1} · мова синонімів: ${lang}`;
    this.ui.refreshIcons();
  }

  renderVariantsMetrics() {
    if (!this.variants) return;
    const { cls } = this;
    const lim = this.variantLimit();
    for (const v of this.variants) {
      const el = this.$(`[data-uni-variant="${v.n}"] [data-role=variant-metrics]`);
      if (!el) continue;
      const st = core.countStats(v.text);
      const tone = st.graphemes > lim.max ? cls.badgeErr : st.graphemes > lim.rec ? cls.badgeWarn : cls.badgeOk;
      el.innerHTML = `<span class="${tone} tabular-nums" title="Графеми / рекомендований ліміт">${st.graphemes} / ${lim.rec}</span>
        <span class="${cls.chip} !font-medium tabular-nums" title="Кодові точки · UTF-16 · UTF-8">${st.codePoints} cp · ${st.utf16} UTF-16 · ${st.utf8} B</span>`;
    }
  }

  async copyWithFeedback(btn, text) {
    if (!text) { this.ui.toast('Немає тексту для копіювання.', 'warning'); return false; }
    const ok = await this.ui.copyText(text);
    if (!ok) { this.ui.toast('Не вдалося скопіювати — дозвольте доступ до буфера обміну.', 'warning'); return false; }
    if (btn) {
      if (!btn.dataset.orig) btn.dataset.orig = btn.innerHTML;
      const span = btn.querySelector('span');
      const label = span ? `<span class="${span.className}">Скопійовано</span>` : btn.textContent.trim() ? '<span>Скопійовано</span>' : '';
      btn.innerHTML = `<i data-lucide="check" class="w-4 h-4 text-emerald-500"></i>${label}`;
      this.ui.refreshIcons();
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.innerHTML = btn.dataset.orig; delete btn.dataset.orig; this.ui.refreshIcons(); }, 1400);
    }
    return true;
  }

  copyVariant(btn) {
    const v = this.variants && this.variants.find((x) => x.n === Number(btn.dataset.n));
    if (v) this.copyWithFeedback(btn, v.text);
  }

  useVariant(btn) {
    const v = this.variants && this.variants.find((x) => x.n === Number(btn.dataset.n));
    if (!v) return;
    if (this.variantsField !== this.state.field) this.switchField(this.variantsField);
    this.setFieldText(v.text, `варіант «${v.title}»`);
  }

  allVariantsText() {
    return this.variants.map((v) => `#${v.n} · ${v.title}\n${v.text}`).join('\n\n');
  }

  copyAll(btn) {
    if (this.variants) this.copyWithFeedback(btn, this.allVariantsText());
  }

  exportVariants(format) {
    if (!this.variants) return;
    const lim = this.variantLimit();
    const field = FIELDS[this.variantsField].label;
    const rows = this.variants.map((v) => {
      const st = core.countStats(v.text);
      const status = st.graphemes > lim.max ? 'понад максимум' : st.graphemes > lim.rec ? 'понад рекомендований' : 'OK';
      return { v, st, status };
    });
    const ts = this.ui.timestamp();
    try {
      if (format === 'txt') {
        const txt = `Unicode Studio — 5 варіантів (${field}, рекомендовано ${lim.rec}, максимум ${lim.max})\n\n${this.allVariantsText()}\n`;
        this.ui.downloadText(txt, `unicode-variants_${ts}.txt`, 'text/plain;charset=utf-8');
      } else if (format === 'csv') {
        const csv = core.toCSV([
          ['№', 'Тип', 'Текст', 'Графем', 'Кодових точок', 'UTF-16', 'UTF-8 байт', 'Рекомендовано', 'Максимум', 'Статус'],
          ...rows.map(({ v, st, status }) => [v.n, v.title, v.text, st.graphemes, st.codePoints, st.utf16, st.utf8, lim.rec, lim.max, status]),
        ]);
        this.ui.downloadText(csv, `unicode-variants_${ts}.csv`, 'text/csv;charset=utf-8');
      } else {
        const json = {
          tool: 'TopUniq Unicode Studio',
          generatedAt: new Date().toISOString(),
          field: this.variantsField,
          fieldLabel: field,
          limit: { recommended: lim.rec, max: lim.max },
          source: this.variantsSource,
          set: this.gen + 1,
          variants: rows.map(({ v, st, status }) => ({
            n: v.n, id: v.id, title: v.title, text: v.text, graphemes: st.graphemes, codePoints: st.codePoints, utf16: st.utf16, utf8Bytes: st.utf8,
            withinRecommended: st.graphemes <= lim.rec, withinMax: st.graphemes <= lim.max, status, notes: v.notes,
          })),
        };
        this.ui.downloadText(JSON.stringify(json, null, 2), `unicode-variants_${ts}.json`, 'application/json;charset=utf-8');
      }
    } catch (e) {
      this.ui.toast(`Не вдалося експортувати: ${e.message || e}`, 'warning');
    }
  }

  // ---------------- Інструменти ----------------
  switchTool(id) {
    if (!TOOLS.some((t) => t.id === id)) return;
    this.state.tool = id;
    this.$$('[data-tool]').forEach((b) => {
      const on = b.dataset.tool === id;
      b.className = `${on ? this.cls.chipActive : this.cls.chip} shrink-0 !py-1.5 transition-colors`;
      b.setAttribute('aria-selected', String(on));
    });
    this.renderTool();
    this.persist();
  }

  renderToolBadges() {
    const text = this.text;
    const inv = core.scanInvisibles(text).filter((i) => !i.legit).length;
    const mixed = core.analyzeMixed(text).words.length;
    const set = (id, n) => {
      const el = this.$(`[data-tool="${id}"] [data-role=tool-badge]`);
      if (!el) return;
      el.className = n ? 'ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-red-500 text-white tabular-nums' : '';
      el.textContent = n ? String(n) : '';
    };
    set('invisible', inv);
    set('mixed', mixed);
  }

  renderTool() {
    const body = this.$('[data-role=tool-body]');
    if (!body) return;
    const render = {
      format: () => this.toolFormat(),
      inspect: () => this.toolInspect(this.inspOnly),
      normalize: () => this.toolNormalize(),
      invisible: () => this.toolInvisible(this.invSpacesOpt),
      mixed: () => this.toolMixed(),
      compact: () => this.toolCompact(),
    }[this.state.tool];
    try {
      body.innerHTML = render();
    } catch (e) {
      console.error('[Unicode Studio]', e);
      body.innerHTML = this.emptyTool(`Не вдалося проаналізувати текст: ${e.message || e}`);
    }
    if (this.state.tool === 'format') this.fillStyleOutputs();
    this.ui.refreshIcons();
  }

  emptyTool(msg) {
    return `<div class="flex flex-col items-center justify-center gap-2 text-center py-8 text-sm text-slate-500 dark:text-zinc-400"><i data-lucide="text-cursor-input" class="w-6 h-6 text-slate-300 dark:text-zinc-600"></i>${this.h(msg)}</div>`;
  }

  // ---- Оформлення
  styled(styleId) {
    const t = this.text || 'Unicode Studio 2025';
    return core.applyStyle(t, styleId);
  }

  toolFormat() {
    const { cls, h } = this;
    const text = this.text;
    const cyr = /\p{Script=Cyrillic}/u.test(text);
    const group = (title, list) => `
      <div class="mb-1.5 mt-4 first:mt-0 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">${title}</div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        ${list.map((s) => `
          <div data-style="${s.id}" class="${cls.panelInset} !p-2.5 flex flex-col gap-1.5 min-w-0">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold text-slate-500 dark:text-zinc-400 truncate">${h(s.label)}</span>
              <div class="flex items-center shrink-0 -my-1 -mr-1">
                <button type="button" data-action="copy-style" data-style="${s.id}" class="${cls.btnIcon} !p-1.5" title="Копіювати"><i data-lucide="copy" class="w-3.5 h-3.5"></i></button>
                <button type="button" data-action="apply-style" data-style="${s.id}" class="${cls.btnIcon} !p-1.5" title="Застосувати до поля / виділення"><i data-lucide="check" class="w-3.5 h-3.5"></i></button>
              </div>
            </div>
            <div data-role="style-out" class="uni-style-out uni-wrap uni-iso text-slate-800 dark:text-zinc-100 ${text ? '' : 'opacity-60'}"></div>
          </div>`).join('')}
      </div>`;
    return `
      <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
        <p class="${cls.muted} min-w-0" data-role="sel-hint"></p>
        <button type="button" data-action="reset-decor" class="${cls.btnSecondary} shrink-0"><i data-lucide="eraser" class="w-4 h-4"></i> Скинути оформлення</button>
      </div>
      ${cyr ? `<div data-role="cyr-note" class="mb-3 flex gap-2.5 rounded-xl px-3 py-2.5 text-xs leading-relaxed bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/20">
          <i data-lucide="info" class="w-4 h-4 shrink-0 mt-0.5"></i><span>Кирилиця не має декоративних аналогів у Unicode, тому українські літери залишаються без змін. Стилі застосовуються лише до латиниці та цифр (підкреслення й закреслення — до всіх символів).</span></div>` : ''}
      ${!text ? `<p class="${cls.muted} mb-2">Приклад на тексті «Unicode Studio 2025» — введіть свій текст у поле зліва.</p>` : ''}
      ${group('Математичні стилі (Latin)', core.STYLES.filter((s) => s.group === 'math'))}
      ${group('Інші', core.STYLES.filter((s) => s.group !== 'math'))}
      <p class="${cls.muted} mt-3 flex gap-1.5"><i data-lucide="accessibility" class="w-3.5 h-3.5 shrink-0 mt-px"></i><span>Декоративні символи гірше читаються скрінрідерами й не знаходяться пошуком — використовуйте їх точково (заголовок, 1–2 слова).</span></p>`;
  }

  fillStyleOutputs() {
    for (const el of this.$$('[data-style] [data-role=style-out]')) {
      el.textContent = this.styled(el.closest('[data-style]').dataset.style);
    }
    this.updateSelectionHint();
  }

  selection() {
    const ta = this.input;
    const s = ta.selectionStart, e = ta.selectionEnd;
    if (typeof s === 'number' && e > s && ta.value === this.text) return { s, e, text: ta.value.slice(s, e) };
    return null;
  }

  updateSelectionHint() {
    const el = this.$('[data-role=sel-hint]');
    if (!el) return;
    const sel = this.selection();
    if (sel) {
      const n = core.graphemeCount(sel.text);
      const snippet = core.graphemes(sel.text).slice(0, 24).join('');
      el.innerHTML = `Застосується до <b class="text-violet-600 dark:text-violet-400">виділеного фрагмента</b> (${n} ${plural(n, 'графема', 'графеми', 'графем')}): «${this.h(snippet)}${n > 24 ? '…' : ''}»`;
    } else {
      el.textContent = 'Кнопка ✓ застосовує стиль до всього поля або до виділеного в полі фрагмента.';
    }
  }

  applyStyleToField(styleId) {
    if (!this.text) { this.ui.toast('Поле порожнє — спершу введіть текст.', 'warning'); return; }
    const sel = this.selection();
    const label = `стиль «${core.STYLE_BY_ID[styleId].label}»`;
    if (sel) {
      const styled = core.applyStyle(sel.text, styleId);
      const next = this.text.slice(0, sel.s) + styled + this.text.slice(sel.e);
      if (this.setFieldText(next, label)) this.input.setSelectionRange(sel.s, sel.s + styled.length);
    } else {
      const next = core.applyStyle(this.text, styleId);
      if (next === this.text) this.ui.toast('Стиль нічого не змінив: у тексті немає латиниці чи цифр.', 'warning');
      else this.setFieldText(next, label);
    }
    this.updateSelectionHint();
  }

  // ---- Інспектор
  toolInspect(onlySpecial = false) {
    const { cls, h } = this;
    const text = this.text;
    if (!text) return this.emptyTool('Введіть текст, щоб побачити кожну графему й кодову точку.');
    const st = core.countStats(text);
    const scripts = core.scriptStats(text);
    const invItems = core.scanInvisibles(text);
    const legitAt = new Set(invItems.filter((i) => i.legit).map((i) => i.offset));
    let rows = '', shown = 0, gi = 0, combining = 0, invisible = 0, decor = 0;
    for (const { segment, index } of core.segmentGraphemes(text)) {
      const cps = Array.from(segment);
      let off = index;
      const infos = cps.map((c) => { const inf = describeChar(c, { legit: legitAt.has(off) }); off += c.length; return inf; });
      infos.forEach((i) => { if (i.flag === 'combining') combining++; if ((i.flag === 'invisible' || i.flag === 'control' || i.flag === 'space') && !i.legit) invisible++; if (i.flag === 'decor') decor++; });
      const special = infos.some((i) => ['invisible', 'control', 'combining', 'space', 'decor'].includes(i.flag));
      if ((!onlySpecial || special) && shown < INSPECT_LIMIT) {
        infos.forEach((inf, k) => {
          if (shown >= INSPECT_LIMIT) return;
          shown++;
          const g = displayGlyph(cps[k], inf);
          const tone = inf.legit ? 'bg-emerald-50/70 dark:bg-emerald-500/5'
            : inf.flag === 'invisible' || inf.flag === 'control' ? 'bg-red-50 dark:bg-red-500/10'
              : inf.flag === 'space' ? 'bg-sky-50 dark:bg-sky-500/10'
                : inf.flag === 'combining' ? 'bg-violet-50 dark:bg-violet-500/10'
                  : inf.flag === 'decor' ? 'bg-amber-50/70 dark:bg-amber-500/5' : '';
          const flagBadge = inf.legit ? `<span class="${cls.badgeOk}">легітимний</span>`
            : inf.flag === 'invisible' ? `<span class="${cls.badgeErr}">невидимий</span>`
              : inf.flag === 'control' ? `<span class="${cls.badgeErr}">керуючий</span>`
                : inf.flag === 'space' ? `<span class="${cls.badgeInfo}">незвичний пробіл</span>`
                  : inf.flag === 'combining' ? `<span class="${cls.badgeInfo}">комбінуючий</span>`
                    : inf.flag === 'decor' ? `<span class="${cls.badgeWarn}">декоративний</span>`
                      : inf.flag === 'emoji' ? `<span class="${cls.chip} !py-0 !px-1.5 !text-[10px]">емодзі</span>` : '';
          const glyph = k === 0 && cps.length > 1 && !g.marker
            ? `<span class="text-lg leading-none">${h(segment)}</span>`
            : g.marker ? `<span class="uni-tok ${inf.flag === 'space' ? 'uni-tok-space' : ''}">${h(g.text)}</span>` : `<span class="text-lg leading-none">${h(g.text)}</span>`;
          rows += `<tr data-insp-row data-flag="${inf.flag || ''}" class="border-t border-slate-100 dark:border-zinc-800 ${tone}">
            <td class="px-2 py-1.5 text-slate-400 dark:text-zinc-500 tabular-nums">${k === 0 ? gi + 1 : ''}</td>
            <td class="px-2 py-1.5 ${k > 0 ? 'pl-4' : ''}">${glyph}</td>
            <td class="px-2 py-1.5 font-mono text-[11px] whitespace-nowrap text-slate-700 dark:text-zinc-300">${inf.hex}</td>
            <td class="px-2 py-1.5 min-w-0">
              <div class="font-mono text-[10px] md:text-[11px] text-slate-700 dark:text-zinc-300 break-words">${h(inf.name || (inf.invisible ? inf.invisible.ua : '—'))}</div>
              <div class="flex flex-wrap items-center gap-1 mt-1">
                <span class="text-[10px] text-slate-500 dark:text-zinc-400">${h(inf.gcLabel)} (${inf.gc}) · ${h(inf.scriptLabel)}</span>${flagBadge}
              </div>
            </td>
          </tr>`;
        });
      }
      gi++;
    }
    const scriptChips = Object.entries(scripts).sort((a, b) => b[1] - a[1]).map(([s, n]) => `<span class="${cls.chip}">${h(core.SCRIPT_LABELS[s] || s)}: ${n}</span>`).join('');
    return `
      <div class="flex flex-wrap gap-1.5 mb-3">
        <span class="${cls.chipActive}">${st.graphemes} ${plural(st.graphemes, 'графема', 'графеми', 'графем')}</span>
        <span class="${cls.chip}">${st.codePoints} кодових точок</span>
        <span class="${invisible ? cls.badgeErr : cls.badgeOk} !text-[11px] !py-1">${invisible} невидимих/керуючих</span>
        <span class="${cls.chip}">${combining} комбінуючих</span>
        ${decor ? `<span class="${cls.chip}">${decor} декоративних</span>` : ''}
        ${scriptChips}
      </div>
      <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-zinc-400 cursor-pointer mb-3"><input type="checkbox" id="uniInspOnly" class="${cls.checkbox}" ${onlySpecial ? 'checked' : ''}> Лише особливі символи (невидимі, керуючі, комбінуючі, декоративні)</label>
      <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-zinc-700 max-h-[480px] overflow-y-auto">
        <table class="w-full text-xs text-left">
          <thead class="sticky top-0 bg-slate-50 dark:bg-zinc-800 text-[10px] uppercase tracking-wide text-slate-500 dark:text-zinc-400 z-[1]">
            <tr><th class="px-2 py-2 w-8 font-semibold">#</th><th class="px-2 py-2 w-14 font-semibold">Символ</th><th class="px-2 py-2 w-20 font-semibold">Код</th><th class="px-2 py-2 font-semibold">Назва · категорія · писемність</th></tr>
          </thead>
          <tbody>${rows || `<tr><td colspan="4" class="px-3 py-6 text-center text-slate-500 dark:text-zinc-400">Особливих символів не знайдено ✓</td></tr>`}</tbody>
        </table>
      </div>
      ${shown >= INSPECT_LIMIT ? `<p class="${cls.muted} mt-2">Показано перші ${INSPECT_LIMIT} кодових точок.</p>` : ''}`;
  }

  // ---- Нормалізація
  toolNormalize() {
    const { cls, h } = this;
    const text = this.text;
    if (!text) return this.emptyTool('Введіть текст, щоб порівняти форми нормалізації NFC / NFD / NFKC / NFKD.');
    const cards = core.NORMAL_FORMS.map((form) => {
      const d = core.normalizeDiff(text, form);
      const diffHtml = d.units.map((u) => (u.changed ? `<mark class="uni-chg" title="${h(`${core.cpList(u.from)} → ${core.cpList(u.to)}`)}">${h(u.to)}</mark>` : h(u.to))).join('');
      const list = d.changes.slice(0, 8).map((c) => `<li class="flex flex-wrap items-center gap-x-1.5 min-w-0"><span class="text-sm">${h(c.from)}</span><span class="text-slate-400">${core.cpList(c.from)}</span><span class="text-violet-500">→</span><span class="text-sm">${h(c.to)}</span><span class="text-slate-400 break-all">${core.cpList(c.to)}</span></li>`).join('');
      return `
        <div data-form="${form}" class="${cls.panelInset} min-w-0 flex flex-col">
          <div class="flex items-center justify-between gap-2 mb-1">
            <span class="text-sm font-bold text-slate-800 dark:text-zinc-100">${form}</span>
            <span class="${d.changed ? cls.badgeWarn : cls.badgeOk}">${d.changed ? `змін: ${d.changes.length}` : 'без змін'}</span>
          </div>
          <p class="${cls.muted}">${h(NORM_INFO[form])}</p>
          <p class="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mt-1.5 tabular-nums">Кодові точки: ${d.cpBefore} → ${d.cpAfter}</p>
          <div data-role="norm-out" class="uni-wrap uni-iso text-sm text-slate-800 dark:text-zinc-100 mt-2 max-h-32 overflow-y-auto">${diffHtml}</div>
          ${list ? `<ul class="mt-2 space-y-1 text-[10px] font-mono text-slate-500 dark:text-zinc-400">${list}${d.changes.length > 8 ? `<li>… ще ${d.changes.length - 8}</li>` : ''}</ul>` : ''}
          <div class="flex flex-wrap gap-2 mt-auto pt-3">
            <button type="button" data-action="copy-norm" data-form="${form}" class="${cls.btnSecondary} !py-1.5"><i data-lucide="copy" class="w-3.5 h-3.5"></i> Копіювати</button>
            <button type="button" data-action="apply-norm" data-form="${form}" class="${cls.btnSecondary} !py-1.5" ${d.changed ? '' : 'disabled'}><i data-lucide="check" class="w-3.5 h-3.5"></i> Застосувати</button>
          </div>
        </div>`;
    }).join('');
    return `<div class="grid grid-cols-1 md:grid-cols-2 gap-3">${cards}</div>
      <p class="${cls.muted} mt-3">Змінені графеми підсвічено. Наведіть курсор, щоб побачити кодові точки «до → після».</p>`;
  }

  // ---- Невидимі символи
  invSpaces() {
    return this.invSpacesOpt;
  }

  toolInvisible(normalizeSpaces = true) {
    const { cls, h } = this;
    const text = this.text;
    if (!text) return this.emptyTool('Введіть текст, щоб знайти невидимі символи, керування напрямком і незвичні пробіли.');
    const items = core.scanInvisibles(text);
    const bad = items.filter((i) => !i.legit && (normalizeSpaces || i.kind !== 'space'));
    const legit = items.filter((i) => i.legit);
    const spaces = items.filter((i) => !i.legit && i.kind === 'space');
    // Візуалізація: небажані символи — маркерами (RLO тощо не потрапляють у DOM і не перевертають текст)
    const byOffset = new Map(items.filter((i) => !i.legit).map((i) => [i.offset, i]));
    let vis = '';
    for (let i = 0; i < text.length;) {
      const cp = text.codePointAt(i);
      const len = cp > 0xFFFF ? 2 : 1;
      const it = byOffset.get(i);
      if (it) vis += `<span class="uni-tok ${it.kind === 'space' ? 'uni-tok-space' : ''}" title="${h(`${it.hex} — ${it.ua}`)}">${h(it.code)}</span>`;
      else vis += h(text.slice(i, i + len));
      i += len;
    }
    const rows = items.map((it, idx) => `
      <tr data-inv-row data-legit="${it.legit}" class="border-t border-slate-100 dark:border-zinc-800 ${it.legit ? 'bg-emerald-50/60 dark:bg-emerald-500/5' : it.kind === 'space' ? 'bg-sky-50/60 dark:bg-sky-500/5' : ''}">
        <td class="px-2 py-1.5 tabular-nums text-slate-500 dark:text-zinc-400 whitespace-nowrap">${it.line}:${it.col}</td>
        <td class="px-2 py-1.5"><span class="uni-tok ${it.kind === 'space' ? 'uni-tok-space' : ''}">${h(it.code)}</span></td>
        <td class="px-2 py-1.5 font-mono text-[11px] whitespace-nowrap hidden sm:table-cell">${it.hex}</td>
        <td class="px-2 py-1.5 min-w-0"><div class="text-slate-700 dark:text-zinc-300">${h(it.ua)}</div><div class="text-[10px] text-slate-500 dark:text-zinc-500"><span class="font-mono sm:hidden">${it.hex} · </span>${h(core.INVISIBLE_KINDS[it.kind] || '')}${it.legit ? ` · ${h(it.reason)}` : ''}</div></td>
        <td class="px-2 py-1.5 whitespace-nowrap">${it.legit ? `<span class="${cls.badgeOk}">залишити</span>` : it.kind === 'space' ? (normalizeSpaces ? `<span class="${cls.badgeInfo}">→ пробіл</span>` : `<span class="${cls.chip} !py-0">залишити</span>`) : it.kind === 'sep' ? `<span class="${cls.badgeInfo}">→ новий рядок</span>` : `<span class="${cls.badgeErr}">видалити</span>`}</td>
      </tr>`).join('');
    return `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div class="flex flex-wrap gap-1.5" data-role="inv-summary">
          <span class="${bad.length ? cls.badgeErr : cls.badgeOk} !text-[11px] !py-1" data-role="inv-count" data-n="${bad.length}">${bad.length ? `Знайдено: ${bad.length}` : 'Небажаних символів немає'}</span>
          ${spaces.length ? `<span class="${cls.badgeInfo} !text-[11px] !py-1">незвичних пробілів: ${spaces.length}</span>` : ''}
          ${legit.length ? `<span class="${cls.badgeOk} !text-[11px] !py-1" data-role="inv-legit">легітимних (емодзі тощо): ${legit.length}</span>` : ''}
        </div>
        <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-zinc-400 cursor-pointer"><input type="checkbox" id="uniInvSpaces" class="${cls.checkbox}" ${normalizeSpaces ? 'checked' : ''}> Незвичні пробіли → звичайні</label>
      </div>
      <span class="${cls.label}">Текст із позначеними символами</span>
      <div data-role="inv-visual" class="${cls.panelInset} uni-wrap text-sm text-slate-800 dark:text-zinc-100 max-h-40 overflow-y-auto">${vis}</div>
      ${items.length ? `
      <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-zinc-700 mt-3 max-h-[320px] overflow-y-auto">
        <table class="w-full text-xs text-left">
          <thead class="sticky top-0 bg-slate-50 dark:bg-zinc-800 text-[10px] uppercase tracking-wide text-slate-500 dark:text-zinc-400"><tr><th class="px-2 py-2 font-semibold" title="Рядок:позиція (у графемах)">Позиція</th><th class="px-2 py-2 font-semibold">Символ</th><th class="px-2 py-2 font-semibold hidden sm:table-cell">Код</th><th class="px-2 py-2 font-semibold">Опис</th><th class="px-2 py-2 font-semibold">Дія</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>` : ''}
      <div class="flex flex-wrap gap-2 mt-3">
        <button type="button" id="uniInvClean" data-action="inv-clean" class="${cls.btnPrimary} !py-2.5" ${bad.length ? '' : 'disabled'}><i data-lucide="eraser" class="w-4 h-4"></i> Очистити</button>
        <button type="button" data-action="inv-copy" class="${cls.btnSecondary}"><i data-lucide="copy" class="w-4 h-4"></i> Копіювати очищений</button>
      </div>
      <p class="${cls.muted} mt-3">Легітимні послідовності (ZWJ і VS16 в емодзі 👨‍👩‍👧 ❤️, теги прапорів, ZWJ/ZWNJ у писемностях, де вони потрібні) не видаляються.</p>`;
  }

  // ---- Змішані скрипти
  toolMixed() {
    const { cls, h } = this;
    const text = this.text;
    if (!text) return this.emptyTool('Введіть текст, щоб знайти слова зі змішаними писемностями (напр. латиниця + кирилиця).');
    const { words, total } = core.analyzeMixed(text);
    const chips = Object.entries(total).sort((a, b) => b[1] - a[1]).map(([s, n]) => `<span class="${cls.chip}"><span class="uni-sc-${s}">●</span> ${h(core.SCRIPT_LABELS[s] || s)}: ${n}</span>`).join('');
    const list = words.map((w, i) => {
      const colored = w.chars.map((c) => `<span class="${c.script ? `uni-sc-${c.script}` : ''} ${c.foreign ? 'uni-foreign' : ''}" title="${h(c.script ? core.SCRIPT_LABELS[c.script] || c.script : '')}">${h(c.ch)}</span>`).join('');
      const foreign = Object.entries(w.counts).filter(([s]) => s !== w.dominant).map(([s, n]) => `${core.SCRIPT_LABELS[s] || s} ×${n}`).join(', ');
      return `
        <div data-mixed="${i}" class="${cls.panelInset} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
          <div class="min-w-0">
            <div class="text-base font-semibold uni-wrap">${colored}</div>
            <div class="${cls.muted} mt-0.5">Домінує: <b>${h(core.SCRIPT_LABELS[w.dominant] || w.dominant)}</b> · чужі: ${h(foreign)}${w.fixable ? ` · після виправлення: <b class="text-slate-700 dark:text-zinc-300" data-role="mixed-fixed">${h(w.fixed)}</b>` : ''}${w.unresolved ? ` · <span class="text-orange-500">без автоматичної заміни: ${w.unresolved}</span>` : ''}</div>
          </div>
          <button type="button" data-action="mixed-fix" data-i="${i}" class="${cls.btnSecondary} shrink-0" ${w.fixable ? '' : 'disabled'}><i data-lucide="wand-sparkles" class="w-4 h-4"></i> Виправити</button>
        </div>`;
    }).join('');
    return `
      <div class="flex flex-wrap gap-1.5 mb-3">${chips || `<span class="${cls.chip}">Літер немає</span>`}</div>
      ${words.length ? `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span class="${cls.badgeErr} !text-[11px] !py-1" data-role="mixed-count" data-n="${words.length}">Змішаних слів: ${words.length}</span>
          <button type="button" data-action="mixed-fix-all" class="${cls.btnPrimary} !py-2"><i data-lucide="wand-sparkles" class="w-4 h-4"></i> Виправити всі</button>
        </div>
        <div class="flex flex-col gap-2">${list}</div>`
        : `<div data-role="mixed-count" data-n="0" class="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20"><i data-lucide="check-circle-2" class="w-4 h-4"></i> Змішаних слів не знайдено</div>`}
      <p class="${cls.muted} mt-3">Лише очищення: схожі «чужі» літери (напр. кирилична «е» у слові «Tеst») замінюються на літери писемності, що домінує в слові. Кольори: <span class="uni-sc-Latin font-semibold">латиниця</span>, <span class="uni-sc-Cyrillic font-semibold">кирилиця</span>, <span class="uni-sc-Greek font-semibold">грецька</span>.</p>`;
  }

  // ---- Компактний режим
  toolCompact() {
    const { cls, h } = this;
    const text = this.text;
    const opts = this.state.compact;
    const checks = COMPACT_OPTS.map(([k, l]) => `<label class="flex items-center gap-2.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 cursor-pointer"><input type="checkbox" data-cmp="${k}" class="${cls.checkbox}" ${opts[k] ? 'checked' : ''}> ${h(l)}</label>`).join('');
    if (!text) return `<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 mb-3">${checks}</div>${this.emptyTool('Введіть текст, щоб стиснути його без втрати змісту.')}`;
    const r = core.compactText(text, opts);
    const lim = this.limit;
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 mb-4">${checks}</div>
      <div class="flex flex-wrap items-center gap-1.5 mb-2">
        <span class="${r.saved > 0 ? cls.badgeOk : cls.chip} !text-[11px] !py-1" data-role="cmp-saved" data-n="${r.saved}">${r.saved > 0 ? `Зекономлено ${r.saved} ${plural(r.saved, 'графему', 'графеми', 'графем')}` : 'Нічого скорочувати'}</span>
        <span class="${r.after > lim.max ? cls.badgeErr : r.after > lim.rec ? cls.badgeWarn : cls.badgeOk} tabular-nums">${r.before} → ${r.after} / ${lim.rec}</span>
        ${r.steps.map((s) => `<span class="${cls.chip} !font-medium">${h(s)}</span>`).join('')}
      </div>
      <div data-role="cmp-out" class="${cls.panelInset} uni-wrap uni-iso text-sm text-slate-800 dark:text-zinc-100 max-h-48 overflow-y-auto">${h(r.text)}</div>
      <div class="flex flex-wrap gap-2 mt-3">
        <button type="button" data-action="cmp-apply" class="${cls.btnPrimary} !py-2.5" ${r.text === text ? 'disabled' : ''}><i data-lucide="check" class="w-4 h-4"></i> Застосувати</button>
        <button type="button" data-action="cmp-copy" class="${cls.btnSecondary}"><i data-lucide="copy" class="w-4 h-4"></i> Копіювати</button>
      </div>`;
  }

  // ---------------- Шаблони ----------------
  allTemplates() {
    return [...BUILTIN_TEMPLATES, ...this.userTemplates];
  }

  renderTemplateSelect() {
    const { h } = this;
    const sel = this.$('#uniTplSelect');
    const opt = (t) => `<option value="${h(t.id)}">${h(t.name)}</option>`;
    sel.innerHTML = `
      <optgroup label="Вбудовані — українською">${BUILTIN_TEMPLATES.filter((t) => t.lang === 'uk').map(opt).join('')}</optgroup>
      <optgroup label="Вбудовані — English">${BUILTIN_TEMPLATES.filter((t) => t.lang === 'en').map(opt).join('')}</optgroup>
      ${this.userTemplates.length ? `<optgroup label="Мої шаблони">${this.userTemplates.map(opt).join('')}</optgroup>` : ''}`;
    if (this.allTemplates().some((t) => t.id === this.tplId)) sel.value = this.tplId;
  }

  selectTemplate(id) {
    const t = this.allTemplates().find((x) => x.id === id) || BUILTIN_TEMPLATES[0];
    this.tplId = t.id;
    this.$('#uniTplSelect').value = t.id;
    this.$('#uniTplBody').value = t.body;
    this.tplValues = { ...(t.defaults || {}) };
    this.$('[data-action=tpl-delete]').classList.toggle('hidden', !t.user);
    this.renderTemplateFields(true);
  }

  renderTemplateFields(force = false) {
    const { cls, h } = this;
    const body = this.$('#uniTplBody').value;
    const keys = placeholdersOf(body);
    const box = this.$('[data-role=tpl-fields]');
    const current = Array.from(box.querySelectorAll('[data-ph]')).map((el) => el.dataset.ph);
    if (force || keys.join('|') !== current.join('|')) {
      box.innerHTML = keys.length ? keys.map((k) => `
        <div class="min-w-0">
          <label class="${cls.label}" for="uniPh_${h(k)}">${h(placeholderLabel(k))} <span class="normal-case font-mono text-slate-400 dark:text-zinc-500">{${h(k)}}</span></label>
          <input type="text" id="uniPh_${h(k)}" data-ph="${h(k)}" class="${cls.input}" value="${h(this.tplValues[k] || '')}">
        </div>`).join('') : `<p class="${cls.muted}">У шаблоні немає плейсхолдерів — він вставиться як є.</p>`;
    }
    this.renderTemplatePreview();
  }

  renderTemplatePreview() {
    const { h } = this;
    const body = this.$('#uniTplBody').value;
    const out = fillTemplate(body, this.tplValues);
    // Незаповнені плейсхолдери підсвічуємо
    const html = h(out).replace(/\{([\p{L}\p{N}_]{1,40})\}/gu, '<mark class="uni-over">{$1}</mark>');
    this.$('[data-role=tpl-preview]').innerHTML = html || '<span class="text-slate-400">—</span>';
  }

  insertTemplate() {
    const body = this.$('#uniTplBody').value;
    if (!body.trim()) { this.ui.toast('Шаблон порожній.', 'warning'); return; }
    const out = fillTemplate(body, this.tplValues);
    const missing = placeholdersOf(out);
    this.setFieldText(out, 'шаблон');
    if (missing.length) this.ui.toast(`Не заповнено: ${missing.map((k) => `{${k}}`).join(', ')}`, 'warning');
  }

  async saveTemplate() {
    const body = this.$('#uniTplBody').value;
    const nameEl = this.$('#uniTplName');
    const name = nameEl.value.trim();
    if (!body.trim()) { this.ui.toast('Шаблон порожній — нема чого зберігати.', 'warning'); return; }
    if (!name) { this.ui.toast('Вкажіть назву шаблону.', 'warning'); nameEl.focus(); return; }
    const existing = this.userTemplates.find((t) => t.name.toLowerCase() === name.toLowerCase());
    const tpl = {
      id: existing ? existing.id : `u-${Date.now().toString(36)}${Math.floor(performance.now() % 1000).toString(36)}`,
      name, body, lang: detectLang(body), user: true,
      defaults: Object.fromEntries(placeholdersOf(body).map((k) => [k, this.tplValues[k] || ''])),
      createdAt: existing ? existing.createdAt : Date.now(),
    };
    const ok = await this.store.set(TPL_PREFIX + tpl.id, tpl);
    if (!ok) { this.ui.toast('Не вдалося зберегти шаблон у браузері.', 'warning'); return; }
    if (existing) Object.assign(existing, tpl); else this.userTemplates.push(tpl);
    this.tplId = tpl.id;
    this.renderTemplateSelect();
    this.selectTemplate(tpl.id);
    nameEl.value = '';
    this.ui.toast(`Шаблон «${name}» збережено.`, 'info');
  }

  async deleteTemplate() {
    const t = this.userTemplates.find((x) => x.id === this.tplId);
    if (!t) return;
    await this.store.del(TPL_PREFIX + t.id);
    this.userTemplates = this.userTemplates.filter((x) => x.id !== t.id);
    this.tplId = BUILTIN_TEMPLATES[0].id;
    this.renderTemplateSelect();
    this.selectTemplate(this.tplId);
    this.ui.toast(`Шаблон «${t.name}» видалено.`, 'info');
  }

  // ---------------- Масова обробка ----------------
  massTexts() {
    const raw = this.$('#uniMassInput').value.replace(/\r\n?/g, '\n');
    const mode = this.$('#uniMassSplit').value;
    const list = mode === 'blank' ? raw.split(/\n[ \t]*\n/) : raw.split('\n');
    return list.map((s) => s.trim()).filter(Boolean);
  }

  massCountLabel() {
    const n = this.massTexts().length;
    return `${n} ${plural(n, 'текст', 'тексти', 'текстів')}`;
  }

  async loadMassFile(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { this.ui.toast('Файл завеликий (понад 5 МБ).', 'warning'); return; }
    try {
      const text = await file.text();
      let list;
      if (/\.csv$/i.test(file.name) || /csv/.test(file.type)) list = core.textsFromCSV(text);
      else list = null;
      const ta = this.$('#uniMassInput');
      if (list) {
        const multi = list.some((s) => /\n/.test(s));
        this.$('#uniMassSplit').value = multi ? 'blank' : 'line';
        ta.value = list.join(multi ? '\n\n' : '\n');
      } else {
        ta.value = text.replace(/^﻿/, '');
        this.$('#uniMassSplit').value = /\n[ \t]*\n/.test(ta.value) && ta.value.split('\n').length > 2 * ta.value.split(/\n[ \t]*\n/).length ? 'blank' : 'line';
      }
      this.$('[data-role=mass-count]').textContent = this.massCountLabel();
      this.ui.toast(`Завантажено: ${this.massCountLabel()}.`, 'info');
    } catch (e) {
      this.ui.toast(`Не вдалося прочитати файл: ${e.message || e}`, 'warning');
    }
  }

  massOps() {
    return {
      norm: this.$('#uniMassNorm').value,
      invisibles: this.$('#uniMassInv').checked,
      spaces: this.$('#uniMassSpaces').checked,
      mixed: this.$('#uniMassMixed').checked,
      compact: this.$('#uniMassCompact').checked,
      style: this.$('#uniMassStyle').value,
      limitOn: this.$('#uniMassLimitOn').checked,
      limit: Math.max(1, parseInt(this.$('#uniMassLimit').value, 10) || this.state.limits.primary.rec),
    };
  }

  processOne(input, ops) {
    let t = input;
    const changes = [];
    const track = (label, next) => { if (next !== t) { changes.push(label); t = next; } };
    if (ops.norm !== 'none') track(ops.norm, t.normalize(ops.norm));
    if (ops.invisibles) {
      const r = core.cleanInvisibles(t, { normalizeSpaces: ops.spaces });
      track(`невидимі −${r.removed}${r.replaced ? `, пробіли ${r.replaced}` : ''}`, r.text);
    } else if (ops.spaces) {
      // Лише незвичні пробіли → звичайні (інші невидимі символи не чіпаємо)
      track('пробіли', Array.from(t, (c) => (core.invisibleInfo(c.codePointAt(0))?.kind === 'space' ? ' ' : c)).join(''));
    }
    if (ops.mixed) { const r = core.fixMixed(t); track(`змішані: ${r.fixed}`, r.text); }
    if (ops.compact) { const r = core.compactText(t, this.state.compact); track(`компакт −${Math.max(0, r.saved)}`, r.text); }
    if (ops.style !== 'none') track(`стиль: ${core.STYLE_BY_ID[ops.style].label.toLowerCase()}`, core.applyStyle(t, ops.style));
    const st = core.countStats(t);
    return { input, output: t, changes, graphemes: st.graphemes, within: !ops.limitOn || st.graphemes <= ops.limit };
  }

  runMass() {
    const { cls, h } = this;
    let texts = this.massTexts();
    if (!texts.length) { this.ui.toast('Додайте тексти для масової обробки (один на рядок) або завантажте .txt / .csv.', 'warning'); return; }
    if (texts.length > MASS_LIMIT) { this.ui.toast(`Оброблено перші ${MASS_LIMIT} текстів із ${texts.length}.`, 'warning'); texts = texts.slice(0, MASS_LIMIT); }
    const ops = this.massOps();
    let items;
    try { items = texts.map((t) => this.processOne(t, ops)); } catch (e) { this.ui.toast(`Помилка обробки: ${e.message || e}`, 'warning'); return; }
    this.mass = { items, ops, split: this.$('#uniMassSplit').value };
    const over = items.filter((i) => !i.within).length;
    const changed = items.filter((i) => i.output !== i.input).length;
    const rows = items.slice(0, MASS_RENDER_LIMIT).map((it, i) => `
      <tr data-mass-row="${i}" class="border-t border-slate-100 dark:border-zinc-800 ${it.within ? '' : 'bg-red-50/60 dark:bg-red-500/5'}">
        <td class="px-2 py-2 text-slate-400 dark:text-zinc-500 tabular-nums">${i + 1}</td>
        <td class="px-2 py-2 min-w-0">
          <div data-role="mass-out" class="uni-wrap uni-iso text-[13px] text-slate-800 dark:text-zinc-100">${h(it.output)}</div>
          ${it.changes.length ? `<div class="flex flex-wrap gap-1 mt-1">${it.changes.map((c) => `<span class="${cls.chip} !py-0 !px-1.5 !text-[10px] !font-medium">${h(c)}</span>`).join('')}</div>` : `<div class="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5">без змін</div>`}
        </td>
        <td class="px-2 py-2 whitespace-nowrap"><span class="${!it.within ? cls.badgeErr : cls.badgeOk} tabular-nums">${it.graphemes}${ops.limitOn ? ` / ${ops.limit}` : ''}</span></td>
        <td class="px-1 py-1.5 text-right"><button type="button" data-action="mass-copy" data-i="${i}" class="${cls.btnIcon}" title="Копіювати"><i data-lucide="copy" class="w-3.5 h-3.5"></i></button></td>
      </tr>`).join('');
    const box = this.$('[data-role=mass-results]');
    box.className = 'mt-5';
    box.innerHTML = `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
        <div class="flex flex-wrap gap-1.5" data-role="mass-summary">
          <span class="${cls.chipActive}">${items.length} ${plural(items.length, 'текст', 'тексти', 'текстів')}</span>
          <span class="${cls.chip}">змінено: ${changed}</span>
          ${ops.limitOn ? `<span class="${over ? cls.badgeErr : cls.badgeOk} !text-[11px] !py-1">понад ліміт: ${over}</span>` : ''}
        </div>
        <div class="grid grid-cols-4 sm:flex sm:flex-wrap gap-2">
          <button type="button" data-action="mass-copy-all" class="${cls.btnSecondary}" title="Копіювати всі результати"><i data-lucide="clipboard-copy" class="w-4 h-4"></i><span class="hidden sm:inline">Копіювати</span></button>
          <button type="button" data-action="export-mass" data-format="txt" class="${cls.btnSecondary}"><i data-lucide="file-text" class="w-4 h-4"></i> TXT</button>
          <button type="button" data-action="export-mass" data-format="csv" class="${cls.btnSecondary}"><i data-lucide="file-spreadsheet" class="w-4 h-4"></i> CSV</button>
          <button type="button" data-action="export-mass" data-format="json" class="${cls.btnSecondary}"><i data-lucide="braces" class="w-4 h-4"></i> JSON</button>
        </div>
      </div>
      <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-zinc-700 max-h-[520px] overflow-y-auto">
        <table class="w-full text-xs text-left table-fixed">
          <colgroup><col class="w-8"><col><col class="w-[5.5rem]"><col class="w-10"></colgroup>
          <thead class="sticky top-0 bg-slate-50 dark:bg-zinc-800 text-[10px] uppercase tracking-wide text-slate-500 dark:text-zinc-400 z-[1]"><tr><th class="px-2 py-2 font-semibold">#</th><th class="px-2 py-2 font-semibold">Результат</th><th class="px-2 py-2 font-semibold">Довжина</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${items.length > MASS_RENDER_LIMIT ? `<p class="${cls.muted} mt-2">Показано перші ${MASS_RENDER_LIMIT} — експорт містить усі ${items.length}.</p>` : ''}`;
    this.ui.refreshIcons();
  }

  massJoined() {
    if (!this.mass) return '';
    const outs = this.mass.items.map((i) => i.output);
    const sep = this.mass.split === 'blank' || outs.some((o) => o.includes('\n')) ? '\n\n' : '\n';
    return outs.join(sep);
  }

  exportMass(format) {
    if (!this.mass) return;
    const { items, ops } = this.mass;
    const ts = this.ui.timestamp();
    const status = (i) => (!ops.limitOn ? '' : i.within ? 'OK' : 'понад ліміт');
    try {
      if (format === 'txt') this.ui.downloadText(this.massJoined() + '\n', `unicode-batch_${ts}.txt`, 'text/plain;charset=utf-8');
      else if (format === 'csv') {
        const csv = core.toCSV([
          ['№', 'Вихідний текст', 'Результат', 'Графем', 'Ліміт', 'Статус', 'Зміни'],
          ...items.map((i, n) => [n + 1, i.input, i.output, i.graphemes, ops.limitOn ? ops.limit : '', status(i), i.changes.join('; ')]),
        ]);
        this.ui.downloadText(csv, `unicode-batch_${ts}.csv`, 'text/csv;charset=utf-8');
      } else {
        const json = {
          tool: 'TopUniq Unicode Studio', generatedAt: new Date().toISOString(), operations: ops,
          items: items.map((i, n) => ({ n: n + 1, input: i.input, output: i.output, graphemes: i.graphemes, withinLimit: i.within, changes: i.changes })),
        };
        this.ui.downloadText(JSON.stringify(json, null, 2), `unicode-batch_${ts}.json`, 'application/json;charset=utf-8');
      }
    } catch (e) {
      this.ui.toast(`Не вдалося експортувати: ${e.message || e}`, 'warning');
    }
  }

  // ---------------- Локальний AI ----------------
  setAiBusy(busy) {
    this.aiBusy = busy;
    this.$$('[data-action^=ai-]').forEach((b) => { if (b.dataset.action === 'ai-translate' || b.dataset.action === 'ai-paraphrase') b.disabled = busy; });
    this.$('[data-action=ai-cancel]').classList.toggle('hidden', !busy);
    if (!busy) this.aiAbort = null;
  }

  aiStatus(html, tone = 'warn') {
    const el = this.$('[data-role=ai-status]');
    if (!html) { el.className = 'hidden'; el.innerHTML = ''; return; }
    const t = tone === 'warn'
      ? 'bg-orange-50 dark:bg-orange-500/10 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-500/20'
      : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/20';
    el.className = `mt-3 flex gap-2 rounded-xl px-3 py-2.5 text-xs leading-relaxed border ${t}`;
    el.innerHTML = html;
    this.ui.refreshIcons();
  }

  async runAI(kind) {
    if (this.aiBusy) return;
    const text = this.text.trim();
    if (!text) { this.ui.toast('Введіть текст у поле, щоб застосувати локальний AI.', 'warning'); return; }
    const unavailable = 'Локальний AI ще завантажується або недоступний на цьому пристрої. Інші функції Unicode Studio працюють без нього.';
    this.setAiBusy(true);
    this.aiStatus('');
    this.aiProgress.set(0.02, 'Підключаємо локальний AI…');
    let ai = null;
    try {
      ai = await this.ctx.ai();
    } catch (e) {
      ai = null;
    }
    const fn = ai && (kind === 'translate' ? ai.translate : ai.paraphrase);
    if (typeof fn !== 'function') {
      this.aiProgress.hide();
      this.setAiBusy(false);
      this.aiStatus(`<i data-lucide="alert-triangle" class="w-4 h-4 shrink-0 mt-px"></i><span>${this.h(unavailable)}</span>`);
      this.ui.toast(unavailable, 'warning');
      return;
    }
    const stageLabel = { download: 'Завантаження моделі (один раз)…', init: 'Ініціалізація моделі…', run: kind === 'translate' ? 'Перекладаємо…' : 'Перефразовуємо…' };
    const onProgress = (p) => {
      try {
        const frac = typeof p?.progress === 'number' ? p.progress : 0;
        this.aiProgress.set(frac, p?.message || stageLabel[p?.stage] || 'Працюємо…');
      } catch (e) { /* ignore */ }
    };
    this.aiAbort = typeof AbortController === 'function' ? new AbortController() : null;
    const signal = this.aiAbort ? this.aiAbort.signal : undefined;
    try {
      let results;
      if (kind === 'translate') {
        const [from, to] = this.$('#uniAiDir').value.split('-');
        const out = await fn.call(ai, this.text, { from, to, onProgress, signal });
        results = [String(out ?? '')];
      } else {
        const lang = detectLang(this.text);
        const outs = await fn.call(ai, this.text, { count: 3, lang, onProgress, signal });
        results = (Array.isArray(outs) ? outs : [outs]).map((x) => String(x ?? '')).filter((x) => x.trim());
      }
      results = results.filter((r) => r.trim());
      if (!results.length) throw new Error('модель повернула порожній результат');
      this.aiResults = results;
      this.renderAiResults(kind);
      this.aiProgress.set(1, 'Готово');
      setTimeout(() => this.aiProgress.hide(), 800);
    } catch (e) {
      this.aiProgress.hide();
      if ((signal && signal.aborted) || (e && e.name === 'AbortError')) {
        this.aiStatus('<i data-lucide="info" class="w-4 h-4 shrink-0 mt-px"></i><span>Обробку скасовано. Уже завантажені моделі залишаються в кеші браузера.</span>', 'ok');
        return;
      }
      console.error('[Unicode Studio] AI:', e);
      const msg = `Локальний AI не зміг обробити текст: ${e && e.message ? e.message : e}`;
      this.aiStatus(`<i data-lucide="alert-triangle" class="w-4 h-4 shrink-0 mt-px"></i><span>${this.h(msg)}</span>`);
      this.ui.toast(msg, 'warning');
    } finally {
      this.setAiBusy(false);
    }
  }

  renderAiResults(kind) {
    const { cls, h } = this;
    const box = this.$('[data-role=ai-results]');
    box.innerHTML = `<span class="${cls.label} !mb-0">${kind === 'translate' ? 'Переклад' : 'AI-варіанти'}</span>` + this.aiResults.map((r, i) => `
      <div class="${cls.panelInset} min-w-0">
        <div class="uni-wrap uni-iso text-sm text-slate-800 dark:text-zinc-100">${h(r)}</div>
        <div class="flex gap-1 mt-2 justify-end">
          <button type="button" data-action="ai-copy" data-i="${i}" class="${cls.btnGhost}"><i data-lucide="copy" class="w-3.5 h-3.5"></i> Копіювати</button>
          <button type="button" data-action="ai-use" data-i="${i}" class="${cls.btnGhost}"><i data-lucide="corner-down-left" class="w-3.5 h-3.5"></i> У поле</button>
        </div>
      </div>`).join('');
    this.ui.refreshIcons();
  }
}
