// TopUniq 2.0 — Rebus Studio: фраза → візуальний ребус із піктограм Lucide та емодзі.
// П'ять композицій, ручний редактор на canvas (виділення, перетягування, масштаб, шари, undo/redo),
// експорт PNG (з фоном і прозорий), накладання на фото в оригінальній роздільності, проєкти JSON.
// Усе працює локально в браузері: жодних запитів до серверів.
import { tokenize, conceptCount, searchConcepts, concept, norm } from './rebus/lexicon.js';
import { allIcons, iconSvg, iconExists, setIconReadyCallback } from './rebus/icons.js';
import * as E from './rebus/engine.js';
import { EMOJI_GROUPS } from '../data/rebus/emoji.js';
import { EXAMPLES } from '../data/rebus/dictionary.js';

const MAX_PHRASE = 80;
const STORE_PREFIX = 'rebus:project:';
const HISTORY_LIMIT = 120;
const CATALOG_PAGE = 96;
const TYPE_NAMES = { text: 'Текст', icon: 'Піктограма', emoji: 'Емодзі', shape: 'Фігура', badge: 'Бейдж' };
const TYPE_ICONS = { text: 'type', icon: 'shapes', emoji: 'smile', shape: 'square', badge: 'tag' };

let ui, store, cls, root;
const st = {
  project: null,
  scene: null,
  selected: null,
  history: [],
  hIndex: -1,
  assets: new Map(), // id → { dataUrl, img }
  catalog: { tab: 'icons', query: '', limit: CATALOG_PAGE, target: null },
  overlay: null,
  drag: null,
  guides: null,
  stage: { W: 0, H: 0, dpr: 1, cssW: 0 },
  phraseDirty: false,
};

const $ = (sel) => root.querySelector(sel);
const $$ = (sel) => [...root.querySelectorAll(sel)];
const esc = (s) => ui.escapeHtml(s);
const P = () => st.project;

// ———————————————————— Розмітка ————————————————————
const STYLE = `
.rbs-seg{display:flex;gap:2px;padding:3px;border-radius:12px;background:#f1f5f9;border:1px solid #e2e8f0}
.dark .rbs-seg{background:#27272a;border-color:#3f3f46}
.rbs-seg button{flex:1 1 0;min-width:0;padding:6px 6px;border-radius:9px;font-size:12px;line-height:1.2;font-weight:700;color:#64748b;display:flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background-color .15s,color .15s,box-shadow .15s}
.rbs-seg button:hover{color:#7c3aed}
.dark .rbs-seg button{color:#a1a1aa}
.dark .rbs-seg button:hover{color:#c4b5fd}
.rbs-seg button[aria-pressed="true"]{background:#fff;color:#7c3aed;box-shadow:0 1px 3px rgba(15,23,42,.14)}
.dark .rbs-seg button[aria-pressed="true"]{background:#3f3f46;color:#e9d5ff;box-shadow:0 1px 3px rgba(0,0,0,.4)}
.rbs-seg button svg{width:14px;height:14px;flex-shrink:0}
.rbs-color{-webkit-appearance:none;appearance:none;width:38px;height:38px;flex-shrink:0;border-radius:12px;border:1px solid #cbd5e1;padding:0;background:transparent;cursor:pointer}
.dark .rbs-color{border-color:#3f3f46}
.rbs-color::-webkit-color-swatch-wrapper{padding:3px}
.rbs-color::-webkit-color-swatch{border:none;border-radius:9px}
.rbs-color::-moz-color-swatch{border:none;border-radius:9px}
.rbs-sw{width:22px;height:22px;border-radius:999px;border:2px solid rgba(15,23,42,.12);flex-shrink:0;transition:transform .12s}
.dark .rbs-sw{border-color:rgba(255,255,255,.16)}
.rbs-sw:hover{transform:scale(1.15)}
.rbs-pal{display:flex;flex-direction:column;gap:6px;align-items:stretch;padding:6px;border-radius:14px;border:1px solid #e2e8f0;background:#fff;transition:border-color .15s,box-shadow .15s;min-width:0}
.dark .rbs-pal{border-color:#3f3f46;background:#27272a}
.rbs-pal:hover{border-color:#a78bfa}
.rbs-pal[aria-pressed="true"]{border-color:#8b5cf6;box-shadow:0 0 0 2px rgba(139,92,246,.35)}
.rbs-pal .rbs-pal-prev{height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center;gap:4px;font-weight:800;font-size:13px}
.rbs-pal .rbs-pal-name{font-size:10px;font-weight:700;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
.dark .rbs-pal .rbs-pal-name{color:#a1a1aa}
.rbs-variant{display:block;width:100%;text-align:left;border-radius:16px;border:1px solid #e2e8f0;background:#f8fafc;padding:6px;transition:border-color .15s,box-shadow .15s,transform .15s;min-width:0}
.dark .rbs-variant{border-color:#3f3f46;background:rgba(39,39,42,.5)}
.rbs-variant:hover{border-color:#a78bfa;transform:translateY(-1px)}
.rbs-variant[aria-pressed="true"]{border-color:#8b5cf6;box-shadow:0 0 0 2px rgba(139,92,246,.45),0 8px 20px -8px rgba(139,92,246,.5)}
.rbs-variant canvas{display:block;width:100%;height:auto;border-radius:11px}
.rbs-stage canvas{display:block;max-width:100%;height:auto;touch-action:none;border-radius:6px;box-shadow:0 10px 30px -12px rgba(15,23,42,.45)}
.rbs-stage canvas:focus{outline:none}
.rbs-stage canvas:focus-visible{outline:2px solid #8b5cf6;outline-offset:3px}
.rbs-cat{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:6px;max-height:320px;overflow-y:auto;overscroll-behavior:contain;padding:2px}
.rbs-cat button{aspect-ratio:1/1;display:flex;align-items:center;justify-content:center;border-radius:12px;border:1px solid #e2e8f0;background:#fff;color:#334155;transition:border-color .12s,background-color .12s,color .12s,transform .12s;min-width:0}
.dark .rbs-cat button{border-color:#3f3f46;background:#27272a;color:#e4e4e7}
.rbs-cat button:hover{border-color:#8b5cf6;color:#7c3aed;background:#f5f3ff;transform:translateY(-1px)}
.dark .rbs-cat button:hover{color:#c4b5fd;background:rgba(139,92,246,.12)}
.rbs-cat button svg{width:22px;height:22px}
.rbs-cat .rbs-emo{font-size:24px;line-height:1;font-family:'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif}
.rbs-cat h4{grid-column:1/-1;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#64748b;margin:6px 2px 0}
.dark .rbs-cat h4{color:#a1a1aa}
.rbs-ov canvas{display:block;max-width:100%;height:auto;touch-action:none;cursor:grab;border-radius:6px}
.rbs-ov canvas.rbs-grabbing{cursor:grabbing}
@media (max-width:640px){.rbs-tb{gap:0}.rbs-tb>button{padding:6px}.rbs-tb>.rbs-tb-sep{display:none}}
.rbs-proj img{width:44px;height:44px;object-fit:contain;border-radius:10px;flex-shrink:0}
.rbs-sym-prev{width:56px;height:56px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:30px;flex-shrink:0}
.rbs-sym-prev svg{width:30px;height:30px}
`;

function seg(role, items, extraCls = '') {
  return `<div class="rbs-seg ${extraCls}" data-rbs="${role}" role="group">${items.map(([v, label, icon]) => `<button type="button" data-v="${v}" aria-pressed="false" title="${esc(label)}">${icon ? `<i data-lucide="${icon}"></i>` : ''}<span class="truncate">${esc(label)}</span></button>`).join('')}</div>`;
}

function rangeRow(role, label, min, max, step) {
  return `<div>
    <div class="flex items-center justify-between mb-1.5"><label class="${cls.labelInline} mb-0" for="rbs-${role}">${esc(label)}</label><span data-rbs-val="${role}" class="text-xs font-bold text-violet-500 tabular-nums"></span></div>
    <input id="rbs-${role}" type="range" data-rbs="${role}" min="${min}" max="${max}" step="${step}" class="${cls.range} h-1.5 bg-slate-200 dark:bg-zinc-700 rounded-lg appearance-none">
  </div>`;
}

function colorRow(role, label) {
  return `<div class="flex items-center gap-3">
    <input type="color" data-rbs="${role}" class="rbs-color" aria-label="${esc(label)}">
    <div class="min-w-0 flex-1">
      <div class="text-xs font-semibold text-slate-600 dark:text-zinc-300 mb-1">${esc(label)}</div>
      <div class="flex flex-wrap gap-1.5" data-rbs-sw="${role}">${E.SWATCHES.map((c) => `<button type="button" class="rbs-sw" style="background:${c}" data-c="${c}" title="${c}" aria-label="${c}"></button>`).join('')}</div>
    </div>
  </div>`;
}

function template() {
  const sel = (role, opts) => `<select data-rbs="${role}" id="rbs-${role}" class="${cls.select}">${opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>`;
  return `
  <style>${STYLE}</style>
  ${ui.sectionHeader({ icon: 'puzzle', title: 'Rebus Studio', subtitle: 'Фраза → візуальний ребус з піктограм і емодзі: 5 композицій, редактор і експорт PNG', badge: `${conceptCount} понять` })}
  <div class="${cls.grid2}">
    <div class="${cls.colSide} min-w-0">

      <div class="${cls.card}">
        <h3 class="${cls.cardTitle}"><i data-lucide="text-cursor-input" class="${cls.cardTitleIcon}"></i> Фраза</h3>
        <div class="space-y-4">
          <div>
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <label for="rbs-phrase" class="${cls.labelInline} mb-0">Коротка фраза для ребуса</label>
              <span data-rbs="count" class="text-[11px] font-bold text-slate-400 dark:text-zinc-500 tabular-nums">0/${MAX_PHRASE}</span>
            </div>
            <textarea id="rbs-phrase" data-rbs="phrase" rows="2" maxlength="${MAX_PHRASE}" class="${cls.textarea}" placeholder="Напр.: Я люблю каву" spellcheck="false"></textarea>
            <div class="flex flex-wrap gap-1.5 mt-2">${EXAMPLES.map((x) => `<button type="button" data-rbs="example" class="${cls.chip} hover:border-violet-400 hover:text-violet-600 dark:hover:text-violet-300 transition-colors">${esc(x)}</button>`).join('')}</div>
          </div>
          <div>
            <span class="${cls.label}">Символи</span>
            ${seg('symmode', [['mix', 'Мікс', 'shuffle'], ['icon', 'Піктограми', 'shapes'], ['emoji', 'Емодзі', 'smile']])}
          </div>
          <label class="flex items-center justify-between gap-3 cursor-pointer">
            <span class="min-w-0"><span class="block text-sm font-semibold text-slate-700 dark:text-zinc-200">Підпис з оригінальною фразою</span><span class="${cls.muted}">Сенс ребуса завжди залишається зрозумілим</span></span>
            <input type="checkbox" data-rbs="caption" class="${cls.toggle}" checked>
          </label>
          <p data-rbs="cap-warn" class="hidden -mt-2 text-[11px] font-semibold text-orange-600 dark:text-orange-400">Без підпису сенс «Рядка» (символи замість слів) може бути незрозумілим — залиште слова в інших композиціях або додайте текст.</p>
          <button type="button" data-rbs="generate" class="${cls.btnGradient} w-full"><i data-lucide="sparkles" class="w-4 h-4"></i> Згенерувати 5 композицій</button>
          <p data-rbs="dirty" class="hidden text-[11px] font-semibold text-orange-600 dark:text-orange-400 -mt-2 text-center">Фразу змінено — натисніть «Згенерувати»</p>
          <div>
            <div class="flex items-center justify-between gap-2 mb-1.5"><span class="${cls.label} mb-0">Підстановки зі словника</span><span data-rbs="subs-count" class="${cls.badgeInfo}"></span></div>
            <div data-rbs="subs" class="flex flex-wrap gap-1.5"></div>
            <p class="${cls.muted} mt-2">Натисніть на слово, щоб обрати для нього інший символ у каталозі.</p>
          </div>
        </div>
      </div>

      <div class="${cls.card}">
        <h3 class="${cls.cardTitle}"><i data-lucide="palette" class="${cls.cardTitleIcon}"></i> Дизайн</h3>
        ${seg('dtabs', [['font', 'Шрифт'], ['color', 'Кольори'], ['bg', 'Фон'], ['layout', 'Макет']], 'mb-4')}
        <div data-rbs-pane="font" class="space-y-4">
          <div><label class="${cls.label}" for="rbs-font">Гарнітура</label>${sel('font', E.FONTS.map((f) => [f.id, f.name]))}</div>
          <div class="grid grid-cols-2 gap-3">
            <div class="min-w-0"><label class="${cls.label}" for="rbs-weight">Накреслення</label>${sel('weight', E.WEIGHTS.map(([v, t]) => [String(v), t]))}</div>
            <div class="min-w-0"><label class="${cls.label}" for="rbs-textCase">Регістр</label>${sel('textCase', [['auto', 'Авто'], ['asis', 'Як введено'], ['upper', 'ВЕЛИКІ']])}</div>
          </div>
          ${rangeRow('sizePct', 'Розмір шрифту', 50, 180, 1)}
          ${rangeRow('tracking', 'Міжлітерний інтервал', -60, 300, 5)}
          <p class="${cls.muted}">Розмір 100% — композиція автоматично заповнює полотно.</p>
        </div>
        <div data-rbs-pane="color" class="space-y-4 hidden">
          <div>
            <span class="${cls.label}">Готові палітри</span>
            <div data-rbs="palettes" class="grid grid-cols-4 gap-2">${E.PALETTES.map((p) => `<button type="button" class="rbs-pal" data-id="${p.id}" aria-pressed="false" title="${esc(p.name)}"><span class="rbs-pal-prev" style="background:${p.bg.type === 'gradient' ? `linear-gradient(${p.bg.angle + 90}deg, ${p.bg.c1}, ${p.bg.c2})` : p.bg.c1};color:${p.text}">Aa<span style="color:${p.accent}">●</span></span><span class="rbs-pal-name">${esc(p.name)}</span></button>`).join('')}</div>
          </div>
          ${colorRow('text', 'Текст')}
          ${colorRow('icon', 'Піктограми')}
          ${colorRow('accent', 'Акцент (бейджі, риски, підписи)')}
          ${rangeRow('stroke', 'Товщина ліній піктограм', 1, 3.5, 0.25)}
        </div>
        <div data-rbs-pane="bg" class="space-y-4 hidden">
          ${seg('bgtype', [['solid', 'Колір'], ['gradient', 'Градієнт'], ['transparent', 'Прозорий'], ['image', 'Фото']])}
          <div data-rbs-bg="c1">${colorRow('c1', 'Колір фону')}</div>
          <div data-rbs-bg="c2">${colorRow('c2', 'Другий колір градієнта')}</div>
          <div data-rbs-bg="angle">${rangeRow('angle', 'Кут градієнта', 0, 360, 5)}</div>
          <div data-rbs-bg="image" class="space-y-3">
            <label class="${cls.btnSecondary} w-full cursor-pointer"><i data-lucide="image-plus" class="w-4 h-4"></i> <span data-rbs="bgimg-label">Обрати фото для фону</span><input type="file" data-rbs="bgimg" accept="image/png,image/jpeg,image/webp" class="hidden"></label>
            ${rangeRow('dim', 'Затемнення фото кольором фону', 0, 85, 1)}
          </div>
          <p data-rbs-bg="transparent" class="${cls.muted}">Прозорий фон зберігається в PNG. Шахова сітка в редакторі показує прозорість.</p>
        </div>
        <div data-rbs-pane="layout" class="space-y-4 hidden">
          <div><label class="${cls.label}" for="rbs-preset">Розмір полотна</label>${sel('preset', E.SIZE_PRESETS.map((s) => [s.id, s.name]))}</div>
          <div data-rbs="custom-size" class="grid grid-cols-2 gap-3 hidden">
            <div><label class="${cls.label}" for="rbs-cw">Ширина, px</label><input id="rbs-cw" type="number" data-rbs="cw" min="${E.MIN_SIDE}" max="${E.MAX_SIDE}" step="1" class="${cls.input}"></div>
            <div><label class="${cls.label}" for="rbs-ch">Висота, px</label><input id="rbs-ch" type="number" data-rbs="ch" min="${E.MIN_SIDE}" max="${E.MAX_SIDE}" step="1" class="${cls.input}"></div>
          </div>
          ${rangeRow('padding', 'Поля', 0, 20, 1)}
          ${rangeRow('spacing', 'Інтервали між елементами', 50, 200, 5)}
          <div><span class="${cls.label}">Вирівнювання</span>${seg('align', [['left', 'Ліворуч', 'align-left'], ['center', 'Центр', 'align-center'], ['right', 'Праворуч', 'align-right']])}</div>
        </div>
      </div>

      <div class="${cls.card}">
        <h3 class="${cls.cardTitle}"><i data-lucide="folder-open" class="${cls.cardTitleIcon}"></i> Проєкти</h3>
        <div class="space-y-3">
          <div class="flex gap-2">
            <input type="text" data-rbs="pname" maxlength="60" placeholder="Назва проєкту" class="${cls.input} min-w-0 flex-1" aria-label="Назва проєкту">
            <button type="button" data-rbs="save" class="${cls.btnPrimary} !py-2 shrink-0" title="Зберегти в браузері"><i data-lucide="save" class="w-4 h-4"></i> Зберегти</button>
          </div>
          <div data-rbs="projects" class="space-y-2"></div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" data-rbs="json-down" class="${cls.btnSecondary}"><i data-lucide="file-down" class="w-4 h-4"></i> JSON</button>
            <label class="${cls.btnSecondary} cursor-pointer"><i data-lucide="file-up" class="w-4 h-4"></i> Відкрити JSON<input type="file" data-rbs="json-up" accept="application/json,.json" class="hidden"></label>
          </div>
          <p class="${cls.muted}">Проєкти зберігаються лише у цьому браузері (IndexedDB). JSON — щоб перенести на інший пристрій.</p>
        </div>
      </div>
    </div>

    <div class="${cls.colMain} min-w-0">
      <div class="${cls.card}">
        <div class="flex items-center justify-between gap-3 mb-4">
          <h3 class="${cls.cardTitle} !mb-0"><i data-lucide="layout-grid" class="${cls.cardTitleIcon}"></i> Композиції</h3>
          <span class="${cls.muted} text-right">Оберіть варіант для редагування</span>
        </div>
        <div data-rbs="variants" class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2 md:gap-3">
          ${E.LAYOUTS.map((l, i) => `<button type="button" class="rbs-variant" data-rbs="variant" data-i="${i}" aria-pressed="false" aria-label="Композиція ${i + 1}: ${esc(l.name)}">
              <div data-rbs="vbox" class="rounded-[11px] overflow-hidden"><canvas width="10" height="10"></canvas></div>
              <div class="flex items-center gap-1.5 mt-1.5 px-0.5 min-w-0"><span class="text-[10px] font-extrabold text-violet-500 tabular-nums">${i + 1}</span><span class="text-[11px] md:text-xs font-bold text-slate-700 dark:text-zinc-200 truncate">${esc(l.name)}</span></div>
              <div class="text-[10px] text-slate-400 dark:text-zinc-500 truncate px-0.5">${esc(l.hint)}</div>
            </button>`).join('')}
        </div>
      </div>

      <div class="${cls.card}">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 class="${cls.cardTitle} !mb-0"><i data-lucide="mouse-pointer-2" class="${cls.cardTitleIcon}"></i> Редактор <span data-rbs="ed-layout" class="${cls.badgeInfo} normal-case tracking-normal"></span></h3>
          <span data-rbs="ed-size" class="${cls.muted} tabular-nums"></span>
        </div>
        <div class="rbs-tb flex flex-wrap items-center gap-1 mb-3 p-1 rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200 dark:border-zinc-700/70" role="toolbar" aria-label="Інструменти редактора">
          <button type="button" data-rbs="undo" class="${cls.btnIcon}" title="Скасувати (Ctrl+Z)" aria-label="Скасувати"><i data-lucide="undo-2" class="w-4 h-4"></i></button>
          <button type="button" data-rbs="redo" class="${cls.btnIcon}" title="Повторити (Ctrl+Y)" aria-label="Повторити"><i data-lucide="redo-2" class="w-4 h-4"></i></button>
          <span class="rbs-tb-sep w-px h-5 bg-slate-200 dark:bg-zinc-700 mx-1"></span>
          <button type="button" data-rbs="add-text" class="${cls.btnGhost}" title="Додати текст"><i data-lucide="type" class="w-4 h-4"></i><span class="hidden sm:inline">Текст</span></button>
          <button type="button" data-rbs="add-sym" class="${cls.btnGhost}" title="Додати символ з каталогу"><i data-lucide="smile-plus" class="w-4 h-4"></i><span class="hidden sm:inline">Символ</span></button>
          <span class="rbs-tb-sep w-px h-5 bg-slate-200 dark:bg-zinc-700 mx-1"></span>
          <button type="button" data-rbs="dup" class="${cls.btnIcon}" title="Дублювати" aria-label="Дублювати"><i data-lucide="copy" class="w-4 h-4"></i></button>
          <button type="button" data-rbs="up" class="${cls.btnIcon}" title="Шар вище" aria-label="Шар вище"><i data-lucide="bring-to-front" class="w-4 h-4"></i></button>
          <button type="button" data-rbs="down" class="${cls.btnIcon}" title="Шар нижче" aria-label="Шар нижче"><i data-lucide="send-to-back" class="w-4 h-4"></i></button>
          <button type="button" data-rbs="del" class="${cls.btnIcon} hover:!text-red-500" title="Видалити (Delete)" aria-label="Видалити"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          <span class="flex-1"></span>
          <button type="button" data-rbs="reset-edits" class="${cls.btnGhost}" title="Скинути ручні правки цієї композиції"><i data-lucide="rotate-ccw" class="w-4 h-4"></i><span class="hidden sm:inline">Скинути</span></button>
        </div>
        <div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_240px] gap-4">
          <div data-rbs="stage-wrap" class="rbs-stage v2-checker rounded-2xl border border-slate-200 dark:border-zinc-700 p-2 md:p-4 flex items-center justify-center min-h-[220px] min-w-0 overflow-hidden">
            <canvas data-rbs="stage" tabindex="0" width="10" height="10" aria-label="Полотно ребуса: клацніть, щоб виділити елемент, перетягніть, щоб перемістити"></canvas>
          </div>
          <div data-rbs="inspector" class="${cls.panelInset} min-w-0 self-start"></div>
        </div>
        <p class="${cls.muted} mt-3">Перетягуйте елементи мишею або пальцем, кутові маркери змінюють розмір. Стрілки — зсув (Shift — ×10), Delete — видалити, Ctrl+Z / Ctrl+Y — скасувати / повторити.</p>
      </div>

      <div class="${cls.card}" data-rbs="catalog-card">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 class="${cls.cardTitle} !mb-0"><i data-lucide="shapes" class="${cls.cardTitleIcon}"></i> Каталог символів</h3>
          ${seg('cattab', [['icons', 'Піктограми', 'pen-tool'], ['emoji', 'Емодзі', 'smile']], 'w-full sm:w-64')}
        </div>
        <div data-rbs="cat-target" class="mb-3"></div>
        <div class="relative mb-3">
          <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
          <input type="text" data-rbs="cat-q" class="${cls.input} !pl-9" placeholder="Пошук українською або англійською: кава, heart, гроші…" aria-label="Пошук символу">
        </div>
        <div data-rbs="cat-grid" class="rbs-cat"></div>
        <div class="flex items-center justify-between gap-2 mt-3"><span data-rbs="cat-info" class="${cls.muted}"></span><button type="button" data-rbs="cat-more" class="${cls.btnGhost} hidden"><i data-lucide="chevrons-down" class="w-4 h-4"></i> Показати ще</button></div>
      </div>

      <div class="${cls.card}">
        <h3 class="${cls.cardTitle}"><i data-lucide="download" class="${cls.cardTitleIcon}"></i> Експорт</h3>
        <div class="flex flex-col sm:flex-row gap-2 sm:items-center">
          <button type="button" data-rbs="png" class="${cls.btnPrimary}"><i data-lucide="image-down" class="w-4 h-4"></i> PNG</button>
          <button type="button" data-rbs="png-t" class="${cls.btnSecondary} !py-3"><i data-lucide="layers" class="w-4 h-4"></i> PNG без фону</button>
          <span data-rbs="exp-info" class="${cls.muted} sm:ml-auto"></span>
        </div>
        <div class="border-t border-slate-100 dark:border-zinc-800 my-5"></div>
        <div class="flex items-center justify-between gap-2 mb-3">
          <span class="text-sm font-semibold text-slate-700 dark:text-zinc-200 flex items-center gap-2"><i data-lucide="image-plus" class="w-4 h-4 text-pink-500"></i> Накласти на зображення</span>
          <button type="button" data-rbs="ov-clear" class="${cls.btnGhost} hidden"><i data-lucide="x" class="w-4 h-4"></i> Прибрати фото</button>
        </div>
        <label data-rbs="ov-drop" class="${cls.dropZone} !p-5">
          <i data-lucide="upload" class="w-6 h-6 text-violet-500"></i>
          <span class="text-sm font-bold text-slate-700 dark:text-zinc-200">Оберіть або перетягніть JPG / PNG</span>
          <span class="${cls.muted}">Ребус розміститься поверх фото; експорт — в оригінальній роздільності</span>
          <input type="file" data-rbs="ov-file" accept="image/jpeg,image/png,image/webp" class="hidden">
        </label>
        <div data-rbs="ov-wrap" class="hidden space-y-4">
          <div class="rbs-ov v2-checker rounded-2xl border border-slate-200 dark:border-zinc-700 p-2 md:p-3 flex justify-center min-w-0 overflow-hidden"><canvas data-rbs="ov-canvas" width="10" height="10" aria-label="Перетягніть ребус на фото"></canvas></div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            ${rangeRow('ov-scale', 'Ширина ребуса', 5, 150, 1)}
            ${rangeRow('ov-opacity', 'Непрозорість', 10, 100, 1)}
          </div>
          <label class="flex items-center justify-between gap-3 cursor-pointer">
            <span class="min-w-0"><span class="block text-sm font-semibold text-slate-700 dark:text-zinc-200">Разом із фоном ребуса</span><span class="${cls.muted}">Вимкнено — лише символи й текст поверх фото</span></span>
            <input type="checkbox" data-rbs="ov-bg" class="${cls.toggle}">
          </label>
          <div class="flex flex-col sm:flex-row gap-2 sm:items-center">
            <button type="button" data-rbs="ov-png" class="${cls.btnPrimary}"><i data-lucide="image-down" class="w-4 h-4"></i> Експорт PNG</button>
            <button type="button" data-rbs="ov-jpg" class="${cls.btnSecondary} !py-3"><i data-lucide="file-image" class="w-4 h-4"></i> Експорт JPEG</button>
            <span data-rbs="ov-info" class="${cls.muted} sm:ml-auto"></span>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

// ———————————————————— Історія ————————————————————
function snapshot() { return JSON.stringify(st.project); }

function commit() {
  const snap = snapshot();
  if (st.history[st.hIndex] === snap) return;
  st.history = st.history.slice(0, st.hIndex + 1);
  st.history.push(snap);
  if (st.history.length > HISTORY_LIMIT) st.history.shift();
  st.hIndex = st.history.length - 1;
  updateUndo();
}

function resetHistory() { st.history = [snapshot()]; st.hIndex = 0; updateUndo(); }

function restore(i) {
  if (i < 0 || i >= st.history.length) return;
  st.hIndex = i;
  st.project = JSON.parse(st.history[i]);
  syncControls();
  renderSubs();
  if (st.selected && !findEl(st.selected, E.buildScene(st.project))) st.selected = null;
  requestRender({ previews: 'all', inspector: true });
  updateUndo();
}
const undo = () => restore(st.hIndex - 1);
const redo = () => restore(st.hIndex + 1);

function updateUndo() {
  const u = $('[data-rbs=undo]'), r = $('[data-rbs=redo]');
  if (u) u.disabled = st.hIndex <= 0;
  if (r) r.disabled = st.hIndex >= st.history.length - 1;
}

// ———————————————————— Правки елементів ————————————————————
function edits(li = P().layout) {
  const p = P();
  if (!p.edits[li]) p.edits[li] = { ov: {}, extras: [] };
  const ed = p.edits[li];
  ed.ov = ed.ov || {};
  ed.extras = ed.extras || [];
  return ed;
}
function ovOf(key) { const ed = edits(); if (!ed.ov[key]) ed.ov[key] = {}; return ed.ov[key]; }
function findEl(key, scene = st.scene) { return scene ? scene.elements.find((e) => e.key === key) || null : null; }
function selectedEl() { return st.selected ? findEl(st.selected) : null; }

function select(key) {
  st.selected = key;
  if (st.catalog.target && st.catalog.target.type === 'element') st.catalog.target = null;
  renderInspector();
  renderCatalogTarget();
  requestRender({ previews: 'none' });
}

function deleteSelected() {
  const e = selectedEl();
  if (!e) return;
  const ed = edits();
  if (e.extra) {
    ed.extras = ed.extras.filter((x) => 'x' + x.id !== e.key);
    delete ed.ov[e.key];
  } else ovOf(e.key).hidden = true;
  st.selected = null;
  commit();
  requestRender({ inspector: true });
}

function reorder(dir) {
  const e = selectedEl();
  if (!e) return;
  const list = st.scene.elements.slice();
  const i = list.indexOf(e);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((el, n) => { ovOf(el.key).z = (n + 1) * 10; });
  commit();
  requestRender({});
}

function newId() { return Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6); }

function addExtra(def) {
  const p = P();
  const s = Math.min(p.canvas.w, p.canvas.h);
  const maxZ = st.scene && st.scene.elements.length ? Math.max(...st.scene.elements.map((e) => e.z)) : 0;
  const x = { id: newId(), x: p.canvas.w / 2, y: p.canvas.h / 2, rot: 0, z: maxZ + 10, ...def };
  if (x.size == null) x.size = x.type === 'text' ? Math.round(s * 0.09) : Math.round(s * 0.2);
  edits().extras.push(x);
  commit();
  st.scene = E.buildScene(P());
  select('x' + x.id);
  requestRender({ inspector: true });
}

function duplicateSelected() {
  const e = selectedEl();
  if (!e) return;
  const s = Math.min(P().canvas.w, P().canvas.h);
  const off = s * 0.04;
  let def;
  if (e.type === 'text') def = { type: 'text', text: e.text, size: e.size, role: e.colorOv || e.role || 'text', weight: e.weight, align: e.align || 'center' };
  else if (e.type === 'icon') def = { type: 'icon', name: e.name, size: e.size, role: e.colorOv || e.role || 'icon' };
  else if (e.type === 'emoji') def = { type: 'emoji', char: e.char, size: e.size };
  else if (e.type === 'badge' && e.sym) def = e.sym.kind === 'icon' ? { type: 'icon', name: e.sym.value, size: e.h, role: 'icon' } : { type: 'emoji', char: e.sym.value, size: e.h };
  else { ui.toast('Цей елемент не можна дублювати', 'warning'); return; }
  addExtra({ ...def, x: e.x + off, y: e.y + off, rot: e.rot || 0 });
}

// ———————————————————— Рендер ————————————————————
const pending = { editor: false, previews: new Set(), inspector: false };
let raf = 0;
function requestRender({ previews = 'active', inspector = false, editor = true } = {}) {
  if (editor) pending.editor = true;
  if (inspector) pending.inspector = true;
  if (previews === 'all') E.LAYOUTS.forEach((_, i) => pending.previews.add(i));
  else if (previews === 'active') pending.previews.add(P().layout);
  if (!raf) raf = requestAnimationFrame(flush);
}
function flush() {
  raf = 0;
  try {
    if (pending.editor) { pending.editor = false; renderEditor(); }
    for (const i of pending.previews) renderPreview(i);
    pending.previews.clear();
    if (pending.inspector) { pending.inspector = false; renderInspector(); }
    if (st.overlay) renderOverlay();
  } catch (e) { console.error('[Rebus] render', e); }
}

function renderPreview(i) {
  const card = $(`[data-rbs=variant][data-i="${i}"]`);
  if (!card) return;
  const p = P();
  const c = card.querySelector('canvas');
  const bw = 360;
  const bh = Math.max(1, Math.round((bw * p.canvas.h) / p.canvas.w));
  if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, bw, bh);
  const scene = i === p.layout && st.scene ? st.scene : E.buildScene(p, i);
  E.drawScene(ctx, scene, { scale: bw / p.canvas.w, assets: st.assets });
  card.querySelector('[data-rbs=vbox]').classList.toggle('v2-checker', p.style.bg.type === 'transparent');
  card.setAttribute('aria-pressed', i === p.layout ? 'true' : 'false');
  card.dataset.elements = String(scene.elements.length);
}

function stageMetrics() {
  const p = P();
  const wrap = $('[data-rbs=stage-wrap]');
  const csx = getComputedStyle(wrap);
  const availW = Math.max(120, wrap.clientWidth - parseFloat(csx.paddingLeft) - parseFloat(csx.paddingRight));
  const maxH = Math.max(240, Math.min(window.innerHeight * 0.7, 760));
  const cssW = Math.max(60, Math.floor(Math.min(availW, (maxH * p.canvas.w) / p.canvas.h)));
  const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
  return { cssW, cssH: (cssW * p.canvas.h) / p.canvas.w, dpr };
}

function renderEditor() {
  const p = P();
  const canvas = $('[data-rbs=stage]');
  st.scene = E.buildScene(p, p.layout);
  const { cssW, cssH, dpr } = stageMetrics();
  const bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  canvas.style.width = `${cssW}px`;
  st.stage = { W: p.canvas.w, H: p.canvas.h, dpr, cssW };
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, bw, bh);
  const k = bw / p.canvas.w;
  E.drawScene(ctx, st.scene, { scale: k, assets: st.assets });
  // Напрямні прилипання
  if (st.guides) {
    ctx.save();
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 1 * dpr;
    ctx.setLineDash([5 * dpr, 4 * dpr]);
    if (st.guides.x != null) { ctx.beginPath(); ctx.moveTo(st.guides.x * k, 0); ctx.lineTo(st.guides.x * k, bh); ctx.stroke(); }
    if (st.guides.y != null) { ctx.beginPath(); ctx.moveTo(0, st.guides.y * k); ctx.lineTo(bw, st.guides.y * k); ctx.stroke(); }
    ctx.restore();
  }
  const e = selectedEl();
  if (e) {
    const pad = 6 / (k / dpr);
    const pts = E.corners(e, pad).map((q) => ({ x: q.x * k, y: q.y * k }));
    ctx.save();
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeStyle = '#8b5cf6';
    ctx.setLineDash([6 * dpr, 4 * dpr]);
    ctx.beginPath();
    pts.forEach((q, n) => (n ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    const hs = 9 * dpr;
    for (const q of pts) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(q.x - hs / 2, q.y - hs / 2, hs, hs, 2.5 * dpr); else ctx.rect(q.x - hs / 2, q.y - hs / 2, hs, hs);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
  $('[data-rbs=ed-layout]').textContent = `${p.layout + 1} · ${E.LAYOUTS[p.layout].name}`;
  $('[data-rbs=ed-size]').textContent = `${p.canvas.w} × ${p.canvas.h} px`;
  $('[data-rbs=exp-info]').textContent = `${p.canvas.w} × ${p.canvas.h} px · рендер у повній роздільності`;
  canvas.dataset.elements = String(st.scene.elements.length);
  if (e && st.drag) updateInspectorPosition(e);
}

// ———————————————————— Взаємодія з полотном ————————————————————
function stagePoint(ev) {
  const c = $('[data-rbs=stage]');
  const r = c.getBoundingClientRect();
  return { x: ((ev.clientX - r.left) / r.width) * st.stage.W, y: ((ev.clientY - r.top) / r.height) * st.stage.H, pxPerUnit: r.width / st.stage.W };
}

function handleAt(e, pt) {
  if (!e) return -1;
  const pad = 6 / pt.pxPerUnit;
  const pts = E.corners(e, pad);
  const tol = 12 / pt.pxPerUnit;
  return pts.findIndex((q) => Math.hypot(q.x - pt.x, q.y - pt.y) <= tol);
}

function onStageDown(ev) {
  if (ev.button !== undefined && ev.button !== 0) return;
  const c = $('[data-rbs=stage]');
  c.focus({ preventScroll: true });
  const pt = stagePoint(ev);
  const cur = selectedEl();
  const h = handleAt(cur, pt);
  if (h >= 0) {
    const ov = ovOf(cur.key);
    st.drag = { mode: 'resize', key: cur.key, cx: cur.x, cy: cur.y, d0: Math.max(1, Math.hypot(pt.x - cur.x, pt.y - cur.y)), k0: ov.k || 1, moved: false };
  } else {
    const hit = E.hitTest(st.scene, pt.x, pt.y, 4 / pt.pxPerUnit);
    if (!hit) { st.drag = null; if (st.selected) select(null); return; }
    if (hit.key !== st.selected) select(hit.key);
    const ov = ovOf(hit.key);
    st.drag = { mode: 'move', key: hit.key, x0: pt.x, y0: pt.y, dx0: ov.dx || 0, dy0: ov.dy || 0, bx: hit.bx, by: hit.by, moved: false };
  }
  c.setPointerCapture?.(ev.pointerId);
  ev.preventDefault();
}

function onStageMove(ev) {
  const c = $('[data-rbs=stage]');
  const pt = stagePoint(ev);
  if (!st.drag) {
    const cur = selectedEl();
    if (handleAt(cur, pt) >= 0) c.style.cursor = 'nwse-resize';
    else c.style.cursor = E.hitTest(st.scene, pt.x, pt.y, 4 / pt.pxPerUnit) ? 'move' : 'default';
    return;
  }
  const d = st.drag;
  const ov = ovOf(d.key);
  if (d.mode === 'move') {
    let dx = d.dx0 + (pt.x - d.x0);
    let dy = d.dy0 + (pt.y - d.y0);
    const snap = 7 / pt.pxPerUnit;
    st.guides = {};
    const cx = d.bx + dx, cy = d.by + dy;
    if (Math.abs(cx - st.stage.W / 2) < snap) { dx = st.stage.W / 2 - d.bx; st.guides.x = st.stage.W / 2; }
    if (Math.abs(cy - st.stage.H / 2) < snap) { dy = st.stage.H / 2 - d.by; st.guides.y = st.stage.H / 2; }
    ov.dx = Math.round(dx * 10) / 10;
    ov.dy = Math.round(dy * 10) / 10;
  } else {
    const dist = Math.hypot(pt.x - d.cx, pt.y - d.cy);
    ov.k = Math.round(E.clamp((d.k0 * dist) / d.d0, 0.1, 20) * 1000) / 1000;
  }
  d.moved = true;
  requestRender({ previews: 'none' });
}

function onStageUp() {
  const d = st.drag;
  st.drag = null;
  st.guides = null;
  if (d && d.moved) {
    commit();
    requestRender({ inspector: true });
  } else requestRender({ previews: 'none' });
}

function nudge(dx, dy) {
  const e = selectedEl();
  if (!e) return;
  const ov = ovOf(e.key);
  ov.dx = (ov.dx || 0) + dx;
  ov.dy = (ov.dy || 0) + dy;
  commit();
  requestRender({ inspector: true });
}

// ———————————————————— Інспектор ————————————————————
function symPreviewHtml(sym, color = 'currentColor') {
  if (!sym) return '<i data-lucide="circle-dashed" class="w-6 h-6 text-slate-400"></i>';
  if (sym.kind === 'icon') return iconSvg(sym.value, { size: 30, color, stroke: 2 }) || '?';
  return `<span style="font-family:${E.EMOJI_STACK}">${esc(sym.value)}</span>`;
}

function renderInspector() {
  const box = $('[data-rbs=inspector]');
  const e = selectedEl();
  if (!e) {
    box.innerHTML = `
      <div class="flex flex-col items-center text-center gap-2 py-4">
        <div class="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-500/15 flex items-center justify-center"><i data-lucide="mouse-pointer-click" class="w-5 h-5 text-violet-600 dark:text-violet-300"></i></div>
        <p class="text-sm font-semibold text-slate-700 dark:text-zinc-200">Оберіть елемент</p>
        <p class="${cls.muted}">Клацніть на слово чи символ на полотні. Тут з’являться текст, розмір, колір, поворот і шари.</p>
      </div>`;
    ui.refreshIcons();
    return;
  }
  const sym = e.type === 'icon' ? { kind: 'icon', value: e.name } : e.type === 'emoji' ? { kind: 'emoji', value: e.char } : e.type === 'badge' ? e.sym : null;
  const hasText = e.type === 'text' || e.type === 'badge';
  const hasSym = e.type === 'icon' || e.type === 'emoji' || e.type === 'badge';
  const hasColor = e.type !== 'emoji';
  const colorNow = e.colorOv || (e.type === 'text' ? e.color : e.type === 'icon' ? e.color : e.type === 'badge' ? (e.fillC || P().style.accent) : (e.fillC || e.lineC || '#888888'));
  const hex = E.isHex(colorNow) ? colorNow : P().style.text;
  const ov = (edits().ov[e.key]) || {};
  box.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center gap-2">
        <span class="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-500/15 flex items-center justify-center shrink-0"><i data-lucide="${TYPE_ICONS[e.type] || 'square'}" class="w-4 h-4 text-violet-600 dark:text-violet-300"></i></span>
        <div class="min-w-0 flex-1"><div class="text-sm font-bold text-slate-800 dark:text-zinc-100 truncate">${esc(TYPE_NAMES[e.type] || 'Елемент')}</div><div class="text-[10px] text-slate-400 dark:text-zinc-500 truncate">${e.extra ? 'доданий вручну' : 'з композиції'}</div></div>
        <button type="button" data-rbs="i-del" class="${cls.btnIcon} hover:!text-red-500" title="Видалити" aria-label="Видалити"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
      </div>
      ${hasText ? `<div><label class="${cls.label}" for="rbs-i-text">Текст</label><textarea id="rbs-i-text" data-rbs="i-text" rows="${e.type === 'badge' ? 1 : 2}" maxlength="300" class="${cls.textarea}">${esc(e.text)}</textarea></div>` : ''}
      ${hasSym ? `<div class="flex items-center gap-3">
          <div class="rbs-sym-prev bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200">${symPreviewHtml(sym)}</div>
          <div class="flex flex-col gap-1.5 min-w-0 flex-1">
            <button type="button" data-rbs="i-swap" class="${cls.btnSecondary} w-full"><i data-lucide="replace" class="w-4 h-4"></i> Замінити</button>
            ${e.type === 'badge' && sym ? `<button type="button" data-rbs="i-nosym" class="${cls.btnGhost} justify-center">Без символу</button>` : ''}
          </div>
        </div>` : ''}
      <div>
        <div class="flex items-center justify-between mb-1"><label class="${cls.labelInline} mb-0" for="rbs-i-size">Розмір</label><span data-rbs-val="i-size" class="text-xs font-bold text-violet-500 tabular-nums">${Math.round((ov.k || 1) * 100)}%</span></div>
        <input id="rbs-i-size" type="range" data-rbs="i-size" min="10" max="400" step="1" value="${Math.round((ov.k || 1) * 100)}" class="${cls.range}">
      </div>
      <div>
        <div class="flex items-center justify-between mb-1"><label class="${cls.labelInline} mb-0" for="rbs-i-rot">Поворот</label><span data-rbs-val="i-rot" class="text-xs font-bold text-violet-500 tabular-nums">${Math.round(e.rot || 0)}°</span></div>
        <input id="rbs-i-rot" type="range" data-rbs="i-rot" min="-180" max="180" step="1" value="${Math.round(e.rot || 0)}" class="${cls.range}">
      </div>
      ${hasColor ? `<div>
          <span class="${cls.label}">Колір</span>
          <div class="flex items-center gap-2">
            <input type="color" data-rbs="i-color" value="${hex}" class="rbs-color" aria-label="Колір елемента">
            <div class="flex flex-wrap gap-1 min-w-0 flex-1">${E.SWATCHES.slice(0, 8).map((c) => `<button type="button" class="rbs-sw !w-[18px] !h-[18px]" style="background:${c}" data-ic="${c}" aria-label="${c}"></button>`).join('')}</div>
          </div>
          <button type="button" data-rbs="i-color-reset" class="${cls.btnGhost} mt-1 ${ov.color ? '' : 'hidden'}"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Колір зі стилю</button>
        </div>` : ''}
      <div class="grid grid-cols-2 gap-2">
        <div><label class="${cls.label}" for="rbs-i-x">X, px</label><input id="rbs-i-x" type="number" step="1" data-rbs="i-x" value="${Math.round(e.x)}" class="${cls.input} !px-2 tabular-nums"></div>
        <div><label class="${cls.label}" for="rbs-i-y">Y, px</label><input id="rbs-i-y" type="number" step="1" data-rbs="i-y" value="${Math.round(e.y)}" class="${cls.input} !px-2 tabular-nums"></div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" data-rbs="i-up" class="${cls.btnSecondary}"><i data-lucide="arrow-up-to-line" class="w-4 h-4"></i> Вище</button>
        <button type="button" data-rbs="i-down" class="${cls.btnSecondary}"><i data-lucide="arrow-down-to-line" class="w-4 h-4"></i> Нижче</button>
      </div>
    </div>`;
  ui.refreshIcons();
}

function updateInspectorPosition(e) {
  const x = $('[data-rbs=i-x]'), y = $('[data-rbs=i-y]');
  if (x && document.activeElement !== x) x.value = Math.round(e.x);
  if (y && document.activeElement !== y) y.value = Math.round(e.y);
  const s = $('[data-rbs=i-size]');
  const ov = edits().ov[e.key] || {};
  if (s) { s.value = Math.round((ov.k || 1) * 100); const v = $('[data-rbs-val=i-size]'); if (v) v.textContent = `${s.value}%`; }
}

function bindInspector() {
  const box = $('[data-rbs=inspector]');
  box.addEventListener('input', (ev) => {
    const t = ev.target;
    const e = selectedEl();
    if (!e) return;
    const role = t.dataset.rbs;
    if (role === 'i-text') { ovOf(e.key).text = t.value; requestRender({}); }
    else if (role === 'i-size') { ovOf(e.key).k = +t.value / 100; $('[data-rbs-val=i-size]').textContent = `${t.value}%`; requestRender({}); }
    else if (role === 'i-rot') { ovOf(e.key).rot = +t.value; $('[data-rbs-val=i-rot]').textContent = `${t.value}°`; requestRender({}); }
    else if (role === 'i-color') { ovOf(e.key).color = t.value; requestRender({}); }
    else if (role === 'i-x' || role === 'i-y') {
      const v = parseFloat(t.value);
      if (!Number.isFinite(v)) return;
      const ov = ovOf(e.key);
      if (role === 'i-x') ov.dx = v - e.bx; else ov.dy = v - e.by;
      requestRender({});
    }
  });
  box.addEventListener('change', (ev) => {
    const role = ev.target.dataset.rbs;
    if (['i-text', 'i-size', 'i-rot', 'i-color', 'i-x', 'i-y'].includes(role)) {
      commit();
      if (role === 'i-color') requestRender({ inspector: true });
    }
  });
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const e = selectedEl();
    if (!e) return;
    if (b.dataset.ic) { ovOf(e.key).color = b.dataset.ic; commit(); requestRender({ inspector: true }); return; }
    switch (b.dataset.rbs) {
      case 'i-del': deleteSelected(); break;
      case 'i-up': reorder(1); break;
      case 'i-down': reorder(-1); break;
      case 'i-color-reset': delete ovOf(e.key).color; commit(); requestRender({ inspector: true }); break;
      case 'i-nosym': ovOf(e.key).sym = { kind: 'none', value: '' }; commit(); requestRender({ inspector: true }); break;
      case 'i-swap':
        st.catalog.target = { type: 'element', key: e.key };
        renderCatalogTarget();
        $('[data-rbs=catalog-card]').scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => $('[data-rbs=cat-q]').focus({ preventScroll: true }), 350);
        break;
      default: break;
    }
  });
}

// ———————————————————— Підстановки ————————————————————
function renderSubs() {
  const p = P();
  const wrap = $('[data-rbs=subs]');
  const pref = E.LAYOUTS[p.layout].pref;
  let words = 0, found = 0;
  wrap.innerHTML = p.tokens.map((t, i) => {
    if (t.kind === 'punct') return '';
    words++;
    const sym = E.symbolFor(t, p.symbolMode, pref);
    if (sym) found++;
    const label = t.kind === 'emoji' ? 'емодзі' : t.core || t.text;
    const symHtml = sym ? (sym.kind === 'icon' ? iconSvg(sym.value, { size: 14, stroke: 2.25 }) : `<span class="text-[13px] leading-none" style="font-family:${E.EMOJI_STACK}">${esc(sym.value)}</span>`) : '<i data-lucide="plus" class="w-3 h-3"></i>';
    const active = st.catalog.target && st.catalog.target.type === 'token' && st.catalog.target.index === i;
    return `<button type="button" data-rbs="sub" data-i="${i}" ${sym ? `data-sym="${sym.kind}"` : ''} class="${sym ? cls.chipActive : cls.chip} ${active ? 'ring-2 ring-violet-500' : ''} hover:border-violet-400 transition-colors" title="${sym ? 'Змінити символ' : 'Додати символ'} для «${esc(label)}»">${symHtml}<span>${esc(label)}</span></button>`;
  }).join('') || `<span class="${cls.muted}">Немає слів</span>`;
  $('[data-rbs=subs-count]').textContent = `${found} з ${words}`;
  ui.refreshIcons();
}

// ———————————————————— Каталог ————————————————————
let featuredIcons = null;
function getFeaturedIcons() {
  if (featuredIcons) return featuredIcons;
  const seen = new Set();
  featuredIcons = [];
  for (let i = 0; i < conceptCount; i++) {
    const c = concept(i);
    if (c.icon && !seen.has(c.icon) && iconExists(c.icon)) { seen.add(c.icon); featuredIcons.push(c.icon); }
  }
  return featuredIcons;
}

function catalogResults() {
  const { tab, query } = st.catalog;
  const q = norm(query).trim();
  if (tab === 'icons') {
    if (!q) return { items: getFeaturedIcons().map((n) => ({ kind: 'icon', value: n })), label: 'Популярні піктограми зі словника' };
    const out = [];
    const seen = new Set();
    const add = (n) => { if (n && !seen.has(n) && iconExists(n)) { seen.add(n); out.push({ kind: 'icon', value: n }); } };
    for (const i of searchConcepts(q, 40)) add(concept(i).icon);
    const ql = q.replace(/\s+/g, '-');
    if (/^[a-z0-9-]+$/.test(ql)) {
      for (const ic of allIcons()) if (ic.aliases.some((a) => a.includes(ql))) add(ic.name);
    } else {
      // Українські запити: англійські відповідники зі словника → пошук за назвами іконок
      const en = new Set();
      for (const i of searchConcepts(q, 12)) concept(i).en.split(/\s+/).forEach((w) => w.length > 2 && en.add(w.replace(/_/g, '-')));
      for (const ic of allIcons()) if ([...en].some((w) => ic.aliases.some((a) => a.split('-').includes(w)))) add(ic.name);
    }
    return { items: out, label: out.length ? `Знайдено: ${out.length}` : 'Нічого не знайдено — спробуйте англійською (heart, car, star)' };
  }
  // Емодзі
  if (!q) return { groups: EMOJI_GROUPS };
  const out = [];
  const seen = new Set();
  const add = (ch) => { if (ch && !seen.has(ch)) { seen.add(ch); out.push({ kind: 'emoji', value: ch }); } };
  for (const i of searchConcepts(q, 40)) add(concept(i).emoji);
  for (const g of EMOJI_GROUPS) for (const [ch, kw] of g.items) if (norm(kw).split(/\s+/).some((w) => w.startsWith(q)) || (q.length > 2 && norm(kw).includes(q))) add(ch);
  return { items: out, label: out.length ? `Знайдено: ${out.length}` : 'Нічого не знайдено' };
}

function catBtn(item) {
  if (item.kind === 'icon') return `<button type="button" data-k="icon" data-v="${esc(item.value)}" title="${esc(item.value)}" aria-label="${esc(item.value)}">${iconSvg(item.value, { size: 22, stroke: 2 })}</button>`;
  return `<button type="button" data-k="emoji" data-v="${esc(item.value)}" title="${esc(item.value)}" aria-label="емодзі ${esc(item.value)}"><span class="rbs-emo">${esc(item.value)}</span></button>`;
}

function renderCatalog() {
  const grid = $('[data-rbs=cat-grid]');
  const res = catalogResults();
  const more = $('[data-rbs=cat-more]');
  const info = $('[data-rbs=cat-info]');
  if (res.groups) {
    grid.innerHTML = res.groups.map((g) => `<h4>${esc(g.name)}</h4>${g.items.map(([ch]) => catBtn({ kind: 'emoji', value: ch })).join('')}`).join('');
    info.textContent = `${res.groups.reduce((n, g) => n + g.items.length, 0)} емодзі · пошук за словом українською чи англійською`;
    more.classList.add('hidden');
  } else {
    const shown = res.items.slice(0, st.catalog.limit);
    grid.innerHTML = shown.map(catBtn).join('') || `<p class="${cls.muted} col-span-full py-6 text-center">${esc(res.label)}</p>`;
    info.textContent = res.items.length > shown.length ? `${res.label} · показано ${shown.length}` : st.catalog.tab === 'icons' && !st.catalog.query ? `${res.label} · усього ${allIcons().length} у пошуку` : res.label;
    more.classList.toggle('hidden', res.items.length <= shown.length);
  }
  $$('[data-rbs=cattab] button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === st.catalog.tab ? 'true' : 'false'));
}

function renderCatalogTarget() {
  const box = $('[data-rbs=cat-target]');
  const t = st.catalog.target;
  const e = selectedEl();
  let html;
  if (t && t.type === 'token') {
    const tok = P().tokens[t.index];
    html = `<div class="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/30 text-xs font-semibold text-violet-700 dark:text-violet-300">
      <i data-lucide="target" class="w-4 h-4 shrink-0"></i><span class="min-w-0 flex-1">Символ для слова «${esc(tok ? tok.core || tok.text : '')}» в усіх композиціях</span>
      <button type="button" data-rbs="t-none" class="${cls.btnGhost} !py-1">Без символу</button>
      <button type="button" data-rbs="t-auto" class="${cls.btnGhost} !py-1">Зі словника</button>
      <button type="button" data-rbs="t-cancel" class="${cls.btnGhost} !py-1"><i data-lucide="x" class="w-3.5 h-3.5"></i></button></div>`;
  } else if (e && (e.type === 'icon' || e.type === 'emoji' || e.type === 'badge')) {
    html = `<div class="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-600 dark:text-zinc-300"><i data-lucide="replace" class="w-4 h-4 text-violet-500 shrink-0"></i> Клацніть символ, щоб замінити виділений елемент</div>`;
  } else {
    html = `<div class="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-600 dark:text-zinc-300"><i data-lucide="plus-circle" class="w-4 h-4 text-violet-500 shrink-0"></i> Клацніть символ, щоб додати його на полотно</div>`;
  }
  box.innerHTML = html;
  ui.refreshIcons();
}

function pickSymbol(sym) {
  const t = st.catalog.target;
  if (t && t.type === 'token') {
    const tok = P().tokens[t.index];
    if (tok) tok.pick = sym;
    st.catalog.target = null;
    commit();
    renderSubs();
    renderCatalogTarget();
    requestRender({ previews: 'all', inspector: true });
    ui.toast(sym.kind === 'none' ? 'Символ прибрано' : 'Символ оновлено в усіх композиціях');
    return;
  }
  const e = selectedEl();
  if (e && (e.type === 'icon' || e.type === 'emoji' || e.type === 'badge')) {
    if (e.extra) {
      const x = edits().extras.find((q) => 'x' + q.id === e.key);
      if (x) {
        delete ovOf(e.key).sym;
        if (sym.kind === 'icon') { x.type = 'icon'; x.name = sym.value; delete x.char; x.role = x.role || 'icon'; } else { x.type = 'emoji'; x.char = sym.value; delete x.name; }
      }
    } else ovOf(e.key).sym = sym;
    commit();
    requestRender({ inspector: true });
    return;
  }
  addExtra(sym.kind === 'icon' ? { type: 'icon', name: sym.value, role: 'icon' } : { type: 'emoji', char: sym.value });
}

// ———————————————————— Керування стилем ————————————————————
function setSeg(role, value) {
  $$(`[data-rbs=${role}] button`).forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === value ? 'true' : 'false'));
}

function setRange(role, value, fmt) {
  const el = $(`[data-rbs=${role}]`);
  if (el) el.value = value;
  const v = $(`[data-rbs-val="${role}"]`);
  if (v) v.textContent = fmt ? fmt(value) : value;
}

const FMT = {
  sizePct: (v) => `${Math.round(v)}%`,
  tracking: (v) => `${(v / 1000).toFixed(2)} em`,
  stroke: (v) => `${(+v).toFixed(2)}`,
  angle: (v) => `${Math.round(v)}°`,
  dim: (v) => `${Math.round(v)}%`,
  padding: (v) => `${Math.round(v)}%`,
  spacing: (v) => `${Math.round(v)}%`,
  'ov-scale': (v) => `${Math.round(v)}%`,
  'ov-opacity': (v) => `${Math.round(v)}%`,
};

function syncControls() {
  const p = P();
  const s = p.style;
  $('[data-rbs=phrase]').value = p.phrase;
  updateCount();
  st.phraseDirty = false;
  $('[data-rbs=dirty]').classList.add('hidden');
  setSeg('symmode', p.symbolMode);
  $('[data-rbs=caption]').checked = !!p.caption;
  $('[data-rbs=cap-warn]').classList.toggle('hidden', !!p.caption);
  $('[data-rbs=font]').value = s.font;
  $('[data-rbs=weight]').value = String(s.weight);
  $('[data-rbs=weight]').disabled = !!E.fontById(s.font).fixedWeight;
  $('[data-rbs=textCase]').value = s.textCase;
  setRange('sizePct', s.sizePct, FMT.sizePct);
  setRange('tracking', s.tracking, FMT.tracking);
  for (const k of ['text', 'icon', 'accent']) $(`[data-rbs=${k}]`).value = s[k];
  setRange('stroke', s.stroke, FMT.stroke);
  $$('[data-rbs=palettes] .rbs-pal').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === s.palette ? 'true' : 'false'));
  setSeg('bgtype', s.bg.type);
  $('[data-rbs=c1]').value = s.bg.c1;
  $('[data-rbs=c2]').value = s.bg.c2;
  setRange('angle', s.bg.angle, FMT.angle);
  setRange('dim', s.bg.dim, FMT.dim);
  const t = s.bg.type;
  $('[data-rbs-bg=c1]').classList.toggle('hidden', t === 'transparent');
  $('[data-rbs-bg=c2]').classList.toggle('hidden', t !== 'gradient');
  $('[data-rbs-bg=angle]').classList.toggle('hidden', t !== 'gradient');
  $('[data-rbs-bg=image]').classList.toggle('hidden', t !== 'image');
  $('[data-rbs-bg=transparent]').classList.toggle('hidden', t !== 'transparent');
  $('[data-rbs=bgimg-label]').textContent = s.bg.image && st.assets.has(s.bg.image) ? 'Замінити фото фону' : 'Обрати фото для фону';
  $('[data-rbs=preset]').value = p.canvas.preset;
  $('[data-rbs=custom-size]').classList.toggle('hidden', p.canvas.preset !== 'custom');
  $('[data-rbs=cw]').value = p.canvas.w;
  $('[data-rbs=ch]').value = p.canvas.h;
  setRange('padding', s.padding, FMT.padding);
  setRange('spacing', s.spacing, FMT.spacing);
  setSeg('align', s.align);
  $('[data-rbs=pname]').value = p.name || '';
}

function updateCount() {
  const v = $('[data-rbs=phrase]').value;
  const n = [...v].length;
  const el = $('[data-rbs=count]');
  el.textContent = `${n}/${MAX_PHRASE}`;
  el.classList.toggle('text-orange-500', n >= MAX_PHRASE - 10);
}

/** Змінює розмір полотна, пропорційно переносячи ручні правки. */
function resizeCanvas(w, h, preset) {
  const p = P();
  w = Math.round(E.clamp(w, E.MIN_SIDE, E.MAX_SIDE));
  h = Math.round(E.clamp(h, E.MIN_SIDE, E.MAX_SIDE));
  const sx = w / p.canvas.w, sy = h / p.canvas.h;
  const ss = Math.min(w, h) / Math.min(p.canvas.w, p.canvas.h);
  for (const ed of Object.values(p.edits || {})) {
    for (const o of Object.values(ed.ov || {})) { if (o.dx) o.dx *= ss; if (o.dy) o.dy *= ss; }
    for (const x of ed.extras || []) { x.x *= sx; x.y *= sy; if (x.size) x.size *= ss; }
  }
  p.canvas = { preset, w, h };
}

function applyPalette(id) {
  const pal = E.PALETTES.find((x) => x.id === id);
  if (!pal) return;
  const s = P().style;
  Object.assign(s, { text: pal.text, icon: pal.icon, accent: pal.accent, palette: pal.id });
  s.bg.c1 = pal.bg.c1;
  s.bg.c2 = pal.bg.c2;
  s.bg.angle = pal.bg.angle;
  if (s.bg.type !== 'image' && s.bg.type !== 'transparent') s.bg.type = pal.bg.type;
}

async function addAsset(id, dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  st.assets.set(id, { dataUrl, img });
}

async function onBgImage(file) {
  if (!file) return;
  try {
    const bmp = await ui.loadImage(file);
    const max = 2400;
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const id = 'bg' + newId();
    await addAsset(id, c.toDataURL('image/jpeg', 0.9));
    const s = P().style;
    s.bg.image = id;
    s.bg.type = 'image';
    commit();
    syncControls();
    requestRender({ previews: 'all' });
  } catch (e) {
    console.error(e);
    ui.toast('Не вдалося відкрити зображення', 'warning');
  }
}

function bindStyle() {
  // Слайдери та селекти дизайну: input — живий перегляд, change — запис в історію.
  const liveStyle = {
    sizePct: (v) => { P().style.sizePct = +v; },
    tracking: (v) => { P().style.tracking = +v; },
    stroke: (v) => { P().style.stroke = +v; },
    angle: (v) => { P().style.bg.angle = +v; },
    dim: (v) => { P().style.bg.dim = +v; },
    padding: (v) => { P().style.padding = +v; },
    spacing: (v) => { P().style.spacing = +v; },
    text: (v) => { P().style.text = v; P().style.palette = null; },
    icon: (v) => { P().style.icon = v; P().style.palette = null; },
    accent: (v) => { P().style.accent = v; P().style.palette = null; },
    c1: (v) => { P().style.bg.c1 = v; P().style.palette = null; },
    c2: (v) => { P().style.bg.c2 = v; P().style.palette = null; },
  };
  const side = root;
  side.addEventListener('input', (ev) => {
    const role = ev.target.dataset && ev.target.dataset.rbs;
    if (!role || !liveStyle[role]) return;
    liveStyle[role](ev.target.value);
    if (FMT[role]) { const v = $(`[data-rbs-val="${role}"]`); if (v) v.textContent = FMT[role](ev.target.value); }
    requestRender({ previews: 'all' });
  });
  side.addEventListener('change', async (ev) => {
    const t = ev.target;
    const role = t.dataset && t.dataset.rbs;
    if (!role) return;
    const p = P();
    if (liveStyle[role]) { liveStyle[role](t.value); commit(); if (['text', 'icon', 'accent', 'c1', 'c2'].includes(role)) syncControls(); requestRender({ previews: 'all', inspector: true }); return; }
    switch (role) {
      case 'font':
        p.style.font = t.value;
        $('[data-rbs=weight]').disabled = !!E.fontById(t.value).fixedWeight;
        await E.ensureFonts(p);
        E.clearMeasureCache();
        commit(); requestRender({ previews: 'all', inspector: true });
        break;
      case 'weight':
        p.style.weight = +t.value;
        await E.ensureFonts(p);
        E.clearMeasureCache();
        commit(); requestRender({ previews: 'all', inspector: true });
        break;
      case 'textCase': p.style.textCase = t.value; commit(); requestRender({ previews: 'all', inspector: true }); break;
      case 'caption': p.caption = t.checked; $('[data-rbs=cap-warn]').classList.toggle('hidden', p.caption); commit(); requestRender({ previews: 'all', inspector: true }); break;
      case 'preset': {
        const pr = E.SIZE_PRESETS.find((x) => x.id === t.value);
        if (pr && pr.w) resizeCanvas(pr.w, pr.h, pr.id);
        else p.canvas.preset = 'custom';
        commit(); syncControls(); requestRender({ previews: 'all', inspector: true });
        break;
      }
      case 'cw': case 'ch': {
        const w = +$('[data-rbs=cw]').value || p.canvas.w;
        const h = +$('[data-rbs=ch]').value || p.canvas.h;
        resizeCanvas(w, h, 'custom');
        commit(); syncControls(); requestRender({ previews: 'all', inspector: true });
        break;
      }
      case 'bgimg': await onBgImage(t.files && t.files[0]); t.value = ''; break;
      case 'json-up': await onJsonUpload(t.files && t.files[0]); t.value = ''; break;
      case 'ov-file': await onOverlayFile(t.files && t.files[0]); t.value = ''; break;
      case 'ov-bg': if (st.overlay) { st.overlay.withBg = t.checked; renderOverlay(); } break;
      default: break;
    }
  });
  root.addEventListener('click', (ev) => {
    const sw = ev.target.closest('[data-rbs-sw] .rbs-sw');
    if (sw) {
      const role = sw.closest('[data-rbs-sw]').dataset.rbsSw;
      liveStyle[role](sw.dataset.c);
      commit(); syncControls(); requestRender({ previews: 'all', inspector: true });
      return;
    }
    const pal = ev.target.closest('[data-rbs=palettes] .rbs-pal');
    if (pal) { applyPalette(pal.dataset.id); commit(); syncControls(); requestRender({ previews: 'all', inspector: true }); return; }
    const b = ev.target.closest('[data-rbs] button[data-v]');
    if (!b) return;
    const group = b.closest('[data-rbs]').dataset.rbs;
    const v = b.dataset.v;
    const p = P();
    if (group === 'symmode') { p.symbolMode = v; setSeg('symmode', v); commit(); renderSubs(); requestRender({ previews: 'all', inspector: true }); }
    else if (group === 'align') { p.style.align = v; setSeg('align', v); commit(); requestRender({ previews: 'all', inspector: true }); }
    else if (group === 'bgtype') {
      p.style.bg.type = v;
      commit(); syncControls(); requestRender({ previews: 'all' });
      if (v === 'image' && !(p.style.bg.image && st.assets.has(p.style.bg.image))) $('[data-rbs=bgimg]').click();
    } else if (group === 'dtabs') {
      setSeg('dtabs', v);
      $$('[data-rbs-pane]').forEach((pane) => pane.classList.toggle('hidden', pane.dataset.rbsPane !== v));
    } else if (group === 'cattab') {
      st.catalog.tab = v; st.catalog.limit = CATALOG_PAGE; renderCatalog();
    }
  });
}

// ———————————————————— Генерація ————————————————————
async function generate() {
  const ta = $('[data-rbs=phrase]');
  const phrase = [...ta.value.replace(/\s+/g, ' ').trim()].slice(0, MAX_PHRASE).join('');
  if (!phrase) { ui.toast('Введіть коротку фразу', 'warning'); ta.focus(); return; }
  const p = P();
  p.phrase = phrase;
  p.tokens = tokenize(phrase);
  p.edits = {};
  st.selected = null;
  st.catalog.target = null;
  st.phraseDirty = false;
  $('[data-rbs=dirty]').classList.add('hidden');
  await E.ensureFonts(p);
  E.clearMeasureCache();
  commit();
  renderSubs();
  renderCatalogTarget();
  requestRender({ previews: 'all', inspector: true });
  const found = p.tokens.filter((t) => E.symbolFor(t, p.symbolMode, 'icon')).length;
  root.dataset.generated = String((+root.dataset.generated || 0) + 1);
  if (!found) ui.toast('Слів зі словника не знайдено — додайте символи з каталогу вручну', 'warning');
  const grid = $('[data-rbs=variants]');
  const r = grid.getBoundingClientRect();
  if (window.innerWidth < 1024 && (r.top > window.innerHeight || r.bottom < 0)) grid.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ———————————————————— Експорт ————————————————————
function slug() {
  const s = String(P().phrase || 'rebus').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  return s || 'rebus';
}

function renderFull(background) {
  const p = P();
  const c = document.createElement('canvas');
  c.width = p.canvas.w;
  c.height = p.canvas.h;
  const ctx = c.getContext('2d');
  E.drawScene(ctx, E.buildScene(p, p.layout), { scale: 1, background, assets: st.assets });
  return c;
}

async function exportPng(transparent) {
  const p = P();
  await E.ensureFonts(p);
  const c = renderFull(!transparent);
  const blob = await ui.canvasToBlob(c, 'image/png');
  ui.downloadBlob(blob, `rebus_${slug()}_${p.canvas.w}x${p.canvas.h}${transparent ? '_transparent' : ''}_${ui.timestamp()}.png`);
  ui.toast(transparent ? 'PNG з прозорим фоном збережено' : 'PNG збережено');
}

// ———————————————————— Накладання на фото ————————————————————
async function onOverlayFile(file) {
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) { ui.toast('Потрібен JPG або PNG', 'warning'); return; }
  try {
    const img = await ui.loadImage(file);
    const prev = st.overlay;
    st.overlay = {
      img, w: img.width, h: img.height, name: file.name.replace(/\.[^.]+$/, ''), type: file.type,
      cx: prev ? prev.cx : 0.5, cy: prev ? prev.cy : 0.5, scale: prev ? prev.scale : 0.6, opacity: prev ? prev.opacity : 1, withBg: prev ? prev.withBg : false,
    };
    $('[data-rbs=ov-drop]').classList.add('hidden');
    $('[data-rbs=ov-wrap]').classList.remove('hidden');
    $('[data-rbs=ov-clear]').classList.remove('hidden');
    $('[data-rbs=ov-bg]').checked = st.overlay.withBg;
    setRange('ov-scale', Math.round(st.overlay.scale * 100), FMT['ov-scale']);
    setRange('ov-opacity', Math.round(st.overlay.opacity * 100), FMT['ov-opacity']);
    $('[data-rbs=ov-info]').textContent = `Оригінал: ${img.width} × ${img.height} px`;
    renderOverlay();
  } catch (e) {
    console.error(e);
    ui.toast('Не вдалося відкрити зображення', 'warning');
  }
}

function overlayRegion(scene, withBg) {
  if (withBg) return { x: 0, y: 0, w: scene.W, h: scene.H };
  return E.contentBounds(scene, Math.min(scene.W, scene.H) * 0.02);
}

/** Малює фото + ребус. k — масштаб від пікселів фото до пікселів canvas. */
function drawComposite(ctx, k) {
  const o = st.overlay;
  const p = P();
  ctx.drawImage(o.img, 0, 0, o.w * k, o.h * k);
  const scene = E.buildScene(p, p.layout);
  const reg = overlayRegion(scene, o.withBg);
  const tw = o.scale * o.w; // ширина ребуса в пікселях фото
  const f = tw / reg.w;
  const th = reg.h * f;
  const left = o.cx * o.w - tw / 2, top = o.cy * o.h - th / 2;
  ctx.save();
  ctx.globalAlpha = o.opacity;
  ctx.beginPath();
  ctx.rect(left * k, top * k, tw * k, th * k);
  ctx.clip();
  E.drawScene(ctx, scene, { scale: f * k, ox: (left - reg.x * f) * k, oy: (top - reg.y * f) * k, background: o.withBg, assets: st.assets });
  ctx.restore();
  return { left, top, tw, th };
}

function renderOverlay() {
  const o = st.overlay;
  if (!o) return;
  const c = $('[data-rbs=ov-canvas]');
  const wrap = c.parentElement;
  const csx = getComputedStyle(wrap);
  const availW = Math.max(100, wrap.clientWidth - parseFloat(csx.paddingLeft) - parseFloat(csx.paddingRight));
  const maxH = Math.max(220, Math.min(window.innerHeight * 0.6, 640));
  const cssW = Math.floor(Math.min(availW, (maxH * o.w) / o.h));
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const bw = Math.round(cssW * dpr), bh = Math.round(((cssW * o.h) / o.w) * dpr);
  if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
  c.style.width = `${cssW}px`;
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, bw, bh);
  const k = bw / o.w;
  const r = drawComposite(ctx, k);
  ctx.save();
  ctx.strokeStyle = 'rgba(139,92,246,0.9)';
  ctx.lineWidth = 1.5 * dpr;
  ctx.setLineDash([6 * dpr, 4 * dpr]);
  ctx.strokeRect(r.left * k, r.top * k, r.tw * k, r.th * k);
  ctx.restore();
  o.rect = r;
}

function bindOverlay() {
  const c = $('[data-rbs=ov-canvas]');
  let drag = null;
  c.addEventListener('pointerdown', (ev) => {
    const o = st.overlay;
    if (!o) return;
    const r = c.getBoundingClientRect();
    drag = { x: ev.clientX, y: ev.clientY, cx: o.cx, cy: o.cy, w: r.width, h: r.height };
    c.setPointerCapture?.(ev.pointerId);
    c.classList.add('rbs-grabbing');
    ev.preventDefault();
  });
  c.addEventListener('pointermove', (ev) => {
    if (!drag || !st.overlay) return;
    st.overlay.cx = E.clamp(drag.cx + (ev.clientX - drag.x) / drag.w, -0.5, 1.5);
    st.overlay.cy = E.clamp(drag.cy + (ev.clientY - drag.y) / drag.h, -0.5, 1.5);
    renderOverlay();
  });
  const end = () => { drag = null; c.classList.remove('rbs-grabbing'); };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  root.addEventListener('input', (ev) => {
    const role = ev.target.dataset && ev.target.dataset.rbs;
    if (!st.overlay || (role !== 'ov-scale' && role !== 'ov-opacity')) return;
    if (role === 'ov-scale') st.overlay.scale = +ev.target.value / 100;
    else st.overlay.opacity = +ev.target.value / 100;
    $(`[data-rbs-val="${role}"]`).textContent = FMT[role](ev.target.value);
    renderOverlay();
  });
  const drop = $('[data-rbs=ov-drop]');
  drop.addEventListener('dragover', (ev) => { ev.preventDefault(); drop.classList.add('drag-active'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('drag-active'));
  drop.addEventListener('drop', (ev) => {
    ev.preventDefault();
    drop.classList.remove('drag-active');
    const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) onOverlayFile(f);
  });
}

async function exportOverlay(type) {
  const o = st.overlay;
  if (!o) return;
  await E.ensureFonts(P());
  const c = document.createElement('canvas');
  c.width = o.w;
  c.height = o.h;
  const ctx = c.getContext('2d');
  if (type === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, o.w, o.h); }
  drawComposite(ctx, 1);
  const blob = await ui.canvasToBlob(c, type, type === 'image/jpeg' ? 0.92 : undefined);
  const ext = type === 'image/jpeg' ? 'jpg' : 'png';
  ui.downloadBlob(blob, `${(o.name || 'photo').slice(0, 40)}_rebus_${o.w}x${o.h}.${ext}`);
  ui.toast(`Зображення ${o.w}×${o.h} збережено`);
}

function clearOverlay() {
  st.overlay = null;
  $('[data-rbs=ov-drop]').classList.remove('hidden');
  $('[data-rbs=ov-wrap]').classList.add('hidden');
  $('[data-rbs=ov-clear]').classList.add('hidden');
}

// ———————————————————— Проєкти ————————————————————
function serialize() {
  const p = JSON.parse(snapshot());
  const assets = {};
  const id = p.style.bg.image;
  if (id && st.assets.has(id)) assets[id] = st.assets.get(id).dataUrl;
  return { ...p, savedAt: new Date().toISOString(), assets };
}

function thumbnail() {
  const p = P();
  const tw = 120;
  const k = tw / Math.max(p.canvas.w, p.canvas.h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(p.canvas.w * k));
  c.height = Math.max(1, Math.round(p.canvas.h * k));
  E.drawScene(c.getContext('2d'), E.buildScene(p, p.layout), { scale: k, assets: st.assets });
  return c.toDataURL('image/png');
}

async function saveProject() {
  const p = P();
  const name = ($('[data-rbs=pname]').value || '').trim() || p.phrase || 'Ребус';
  p.name = name.slice(0, 60);
  if (!p.id) p.id = 'p' + newId();
  const rec = { id: p.id, name: p.name, savedAt: Date.now(), thumb: thumbnail(), data: serialize() };
  const ok = await store.set(STORE_PREFIX + p.id, rec);
  commit();
  if (ok === false) { ui.toast('Не вдалося зберегти (сховище браузера недоступне)', 'warning'); return; }
  await renderProjects();
  ui.toast(`Проєкт «${p.name}» збережено`);
}

async function renderProjects() {
  const box = $('[data-rbs=projects]');
  let recs = [];
  try {
    const keys = await store.keys(STORE_PREFIX);
    recs = (await Promise.all(keys.map((k) => store.get(k)))).filter((r) => r && r.id);
  } catch (e) { recs = []; }
  recs.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  if (!recs.length) { box.innerHTML = `<p class="${cls.muted} text-center py-2">Збережених проєктів ще немає</p>`; return; }
  box.innerHTML = recs.slice(0, 30).map((r) => `
    <div class="rbs-proj flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/60 min-w-0" data-rbs="proj" data-id="${esc(r.id)}">
      ${r.thumb && /^data:image\/png;base64,/.test(r.thumb) ? `<img src="${r.thumb}" alt="" class="bg-slate-100 dark:bg-zinc-900">` : ''}
      <div class="min-w-0 flex-1"><div class="text-xs font-bold text-slate-800 dark:text-zinc-100 truncate">${esc(r.name)}</div><div class="text-[10px] text-slate-400 dark:text-zinc-500">${esc(new Date(r.savedAt).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' }))}</div></div>
      <button type="button" data-rbs="proj-load" data-id="${esc(r.id)}" class="${cls.btnGhost}" title="Відкрити"><i data-lucide="folder-open" class="w-4 h-4"></i><span class="hidden sm:inline">Відкрити</span></button>
      <button type="button" data-rbs="proj-del" data-id="${esc(r.id)}" class="${cls.btnIcon} hover:!text-red-500" title="Видалити" aria-label="Видалити проєкт"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
    </div>`).join('');
  ui.refreshIcons();
}

async function loadData(raw) {
  const p = E.sanitizeProject(raw);
  if (raw.assets && typeof raw.assets === 'object') {
    for (const [id, url] of Object.entries(raw.assets).slice(0, 4)) {
      if (typeof url === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(url)) {
        try { await addAsset(String(id).slice(0, 60), url); } catch (e) { /* пошкоджене зображення ігноруємо */ }
      }
    }
  }
  if (p.style.bg.image && !st.assets.has(p.style.bg.image)) { p.style.bg.image = null; if (p.style.bg.type === 'image') p.style.bg.type = 'solid'; }
  st.project = p;
  st.selected = null;
  st.catalog.target = null;
  await E.ensureFonts(p);
  E.clearMeasureCache();
  resetHistory();
  syncControls();
  renderSubs();
  renderCatalogTarget();
  requestRender({ previews: 'all', inspector: true });
}

async function onJsonUpload(file) {
  if (!file) return;
  try {
    if (file.size > 30 * 1024 * 1024) throw new Error('Файл завеликий');
    const raw = JSON.parse(await file.text());
    await loadData(raw);
    ui.toast('Проєкт відкрито');
  } catch (e) {
    ui.toast(`Не вдалося відкрити JSON: ${e.message || e}`, 'warning');
  }
}

// ———————————————————— Прив'язка подій ————————————————————
function bindMain() {
  const ta = $('[data-rbs=phrase]');
  ta.addEventListener('input', () => {
    updateCount();
    const dirty = ta.value.replace(/\s+/g, ' ').trim() !== P().phrase;
    st.phraseDirty = dirty;
    $('[data-rbs=dirty]').classList.toggle('hidden', !dirty);
  });
  ta.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); generate(); } });
  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || !root.contains(b)) return;
    const role = b.dataset.rbs;
    switch (role) {
      case 'example': ta.value = b.textContent.trim(); updateCount(); generate(); break;
      case 'generate': generate(); break;
      case 'variant': {
        const i = +b.dataset.i;
        if (P().layout !== i) { P().layout = i; st.selected = null; commit(); renderSubs(); }
        requestRender({ previews: 'all', inspector: true });
        renderCatalogTarget();
        if (window.innerWidth < 1024) $('[data-rbs=stage-wrap]').scrollIntoView({ behavior: 'smooth', block: 'center' });
        break;
      }
      case 'sub': {
        const i = +b.dataset.i;
        st.catalog.target = { type: 'token', index: i };
        const tok = P().tokens[i];
        const sym = tok && E.symbolFor(tok, P().symbolMode, E.LAYOUTS[P().layout].pref);
        if (sym) { st.catalog.tab = sym.kind === 'emoji' ? 'emoji' : 'icons'; }
        st.catalog.query = tok ? tok.core : '';
        st.catalog.limit = CATALOG_PAGE;
        $('[data-rbs=cat-q]').value = st.catalog.query;
        renderSubs();
        renderCatalog();
        renderCatalogTarget();
        $('[data-rbs=catalog-card]').scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
      case 't-none': pickSymbol({ kind: 'none', value: '' }); break;
      case 't-auto': {
        const t = st.catalog.target;
        const tok = t && P().tokens[t.index];
        if (tok) { tok.pick = null; st.catalog.target = null; commit(); renderSubs(); renderCatalogTarget(); requestRender({ previews: 'all', inspector: true }); }
        break;
      }
      case 't-cancel': st.catalog.target = null; renderSubs(); renderCatalogTarget(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'add-text': addExtra({ type: 'text', text: 'Ваш текст', role: 'text', align: 'center' }); break;
      case 'add-sym':
        select(null);
        st.catalog.target = null;
        renderCatalogTarget();
        $('[data-rbs=catalog-card]').scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      case 'dup': duplicateSelected(); break;
      case 'del': deleteSelected(); break;
      case 'up': reorder(1); break;
      case 'down': reorder(-1); break;
      case 'reset-edits':
        delete P().edits[P().layout];
        st.selected = null;
        commit();
        requestRender({ inspector: true });
        break;
      case 'cat-more': st.catalog.limit += CATALOG_PAGE; renderCatalog(); break;
      case 'png': exportPng(false); break;
      case 'png-t': exportPng(true); break;
      case 'ov-png': exportOverlay('image/png'); break;
      case 'ov-jpg': exportOverlay('image/jpeg'); break;
      case 'ov-clear': clearOverlay(); break;
      case 'save': saveProject(); break;
      case 'json-down': ui.downloadText(JSON.stringify(serialize(), null, 2), `rebus_${slug()}.json`, 'application/json'); break;
      case 'proj-load': (async () => {
        const rec = await store.get(STORE_PREFIX + b.dataset.id);
        if (!rec || !rec.data) { ui.toast('Проєкт не знайдено', 'warning'); return; }
        try { await loadData(rec.data); ui.toast(`Відкрито «${rec.name}»`); } catch (e) { ui.toast(`Не вдалося відкрити: ${e.message}`, 'warning'); }
      })(); break;
      case 'proj-del': (async () => {
        if (!window.confirm('Видалити цей проєкт з браузера?')) return;
        await store.del(STORE_PREFIX + b.dataset.id);
        if (P().id === b.dataset.id) P().id = null;
        renderProjects();
      })(); break;
      default: break;
    }
  });
  // Каталог
  const grid = $('[data-rbs=cat-grid]');
  grid.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-k]');
    if (b) pickSymbol({ kind: b.dataset.k, value: b.dataset.v });
  });
  let qTimer = 0;
  $('[data-rbs=cat-q]').addEventListener('input', (ev) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { st.catalog.query = ev.target.value; st.catalog.limit = CATALOG_PAGE; renderCatalog(); }, 120);
  });
  // Полотно
  const c = $('[data-rbs=stage]');
  c.addEventListener('pointerdown', onStageDown);
  c.addEventListener('pointermove', onStageMove);
  c.addEventListener('pointerup', onStageUp);
  c.addEventListener('pointercancel', onStageUp);
  c.addEventListener('lostpointercapture', () => { if (st.drag) onStageUp(); });
  c.addEventListener('keydown', (ev) => {
    const step = ev.shiftKey ? 10 : 1;
    const map = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (map[ev.key] && st.selected) { nudge(...map[ev.key]); ev.preventDefault(); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && st.selected) { deleteSelected(); ev.preventDefault(); }
    else if (ev.key === 'Escape') select(null);
  });
  // Глобальні Ctrl+Z / Ctrl+Y, коли розділ відкрито і фокус не в полі введення
  document.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented || root.classList.contains('hidden') || root.closest('.hidden')) return;
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
    // Delete після кліку по кнопці панелі (фокус не на полотні), але лише в межах розділу
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && st.selected && (!a || a === document.body || root.contains(a))) { deleteSelected(); ev.preventDefault(); return; }
    if (!(ev.ctrlKey || ev.metaKey)) return;
    const k = ev.key.toLowerCase();
    if (k === 'z' && !ev.shiftKey) { undo(); ev.preventDefault(); }
    else if (k === 'y' || (k === 'z' && ev.shiftKey)) { redo(); ev.preventDefault(); }
  });
  // Розміри
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => requestRender({ previews: 'none' }));
    ro.observe($('[data-rbs=stage-wrap]'));
  } else window.addEventListener('resize', () => requestRender({ previews: 'none' }));
  // Пізнє завантаження шрифтів → перерахувати метрики
  if (document.fonts && document.fonts.addEventListener) {
    document.fonts.addEventListener('loadingdone', () => { E.clearMeasureCache(); requestRender({ previews: 'all' }); });
  }
  setIconReadyCallback(() => requestRender({ previews: 'all' }));
}

// ———————————————————— Публічний контракт ————————————————————
export async function mount(rootEl, ctx) {
  root = rootEl;
  ui = ctx.ui;
  store = ctx.store;
  cls = ui.cls;
  st.project = E.newProject('Час — гроші');
  root.innerHTML = template();
  bindMain();
  bindStyle();
  bindInspector();
  bindOverlay();
  setSeg('dtabs', 'font');
  try { if (document.fonts) await document.fonts.ready; } catch (e) { /* шрифти не критичні */ }
  await E.ensureFonts(st.project);
  E.clearMeasureCache();
  syncControls();
  resetHistory();
  renderSubs();
  renderCatalog();
  renderCatalogTarget();
  renderInspector();
  ui.refreshIcons();
  renderEditor();
  E.LAYOUTS.forEach((_, i) => renderPreview(i));
  renderProjects();
  root.dataset.ready = '1';
}

export function onShow() {
  if (root && st.project) requestRender({ previews: 'all' });
}

/** Діагностика для QA-тестів: геометрія елементів активної композиції в координатах екрана. */
export function qa() {
  const c = root && root.querySelector('[data-rbs=stage]');
  if (!c || !st.scene) return null;
  const r = c.getBoundingClientRect();
  const k = r.width / st.scene.W;
  return {
    layout: P().layout,
    selected: st.selected,
    canvas: { ...P().canvas },
    history: { index: st.hIndex, length: st.history.length },
    elements: st.scene.elements.map((e) => ({ key: e.key, type: e.type, x: e.x, y: e.y, sx: r.left + e.x * k, sy: r.top + e.y * k, w: e.box.w * k, h: e.box.h * k, text: e.text || null })),
  };
}
