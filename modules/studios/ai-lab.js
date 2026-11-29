// TopUniq 2.0 — розділ «AI Лаб»: локальні нейромережі (OCR, фон, сегментація, апскейл, аналіз, відновлення, переклад, перефразування).
// Бібліотеки й моделі НЕ завантажуються під час відкриття вкладки — лише після натискання «Запустити» в конкретному інструменті.
import { h, STYLE, fmtMB } from './ai-lab/widgets.js';
import { createImageTool } from './ai-lab/image-tools.js';
import { createTextTool } from './ai-lab/text-tools.js';

export const TOOLS = [
  { id: 'bg', kind: 'image', icon: 'eraser', title: 'Видалення фону', short: 'PNG без фону, колір або розмите тло',
    desc: 'Нейромережа відокремлює об\'єкт від тла. Результат — прозорий PNG, об\'єкт на суцільному кольорі або на розмитому оригінальному фоні.' },
  { id: 'upscale', kind: 'image', icon: 'maximize-2', title: 'Апскейл ×2 / ×4', short: 'Збільшення роздільності без «мила»',
    desc: 'Збільшує зображення у 2 або 4 рази нейромережею Swin2SR: дорисовує деталі замість простого розтягування пікселів.' },
  { id: 'restore', kind: 'image', icon: 'sparkles', title: 'Відновлення якості', short: 'Прибирає артефакти JPEG і шум',
    desc: 'Прибирає «квадратики» JPEG-стиснення, шум і ореоли навколо контурів. Розмір результату — як оригінал або більший.' },
  { id: 'segment', kind: 'image', icon: 'shapes', title: 'Сегментація об\'єктів', short: 'Маски людей, авто, тварин, фону…',
    desc: 'Знаходить на зображенні об\'єкти та ділянки (133 класи COCO: люди, транспорт, тварини, меблі, небо, дорога…) і створює маску для кожного.' },
  { id: 'describe', kind: 'image', icon: 'scan-eye', title: 'Аналіз вмісту', short: 'Опис зображення та мітки',
    desc: 'Визначає, що зображено: мітки категорій з імовірністю та короткий опис-речення (англійською, з можливістю локального перекладу).' },
  { id: 'ocr', kind: 'image', icon: 'scan-text', title: 'Розпізнавання тексту', short: 'OCR: українська, англійська та ін.',
    desc: 'Витягує текст із зображень (скріншоти, банери, документи). Підтримує кілька мов одночасно, показує впевненість і рамки слів.' },
  { id: 'translate', kind: 'text', icon: 'languages', title: 'Переклад тексту', short: 'uk ↔ en, ru, pl, de, es, fr',
    desc: 'Перекладає текст нейромережами OPUS-MT прямо в браузері. Для пар без прямої моделі переклад іде через англійську.' },
  { id: 'paraphrase', kind: 'text', icon: 'repeat-2', title: 'Перефразування', short: 'Кілька варіантів формулювання',
    desc: 'Генерує кілька варіантів того самого тексту іншими словами — для унікальних підписів і описів до креативів.' },
];

const DEFAULT_OPTS = {
  bg: { model: 'portrait', background: 'transparent', color: '#ffffff', blur: 18 },
  upscale: { scale: 2 },
  restore: { scale: 1 },
  segment: { threshold: 0.5 },
  describe: { caption: true, topK: 5 },
  ocr: { langs: 'ukr+eng', psm: 3 },
  translate: { from: 'uk', to: 'en' },
  paraphrase: { lang: 'uk', count: 3 },
};

let instance = null;

export async function mount(root, ctx) {
  const { ui, store } = ctx;
  const { cls } = ui;
  const ai = await ctx.ai(); // локальний модуль рушія — без мережевих запитів до моделей

  const saved = (await store.get('ai-lab:state', null)) || {};
  const opts = {};
  for (const [k, v] of Object.entries(DEFAULT_OPTS)) opts[k] = { ...v, ...((saved.opts && saved.opts[k]) || {}) };
  const state = {
    tool: TOOLS.some((t) => t.id === saved.tool) ? saved.tool : 'bg',
    opts,
    busy: false,
  };
  const shared = { files: [], texts: {} }; // зображення спільні для всіх графічних інструментів
  let saveTimer = null;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => store.set('ai-lab:state', { tool: state.tool, opts: state.opts }), 250);
  };

  const wrap = h(`
    <div class="ail-root">
      <style>${STYLE}</style>
      ${ui.sectionHeader({ icon: 'cpu', title: 'AI Лаб', subtitle: 'Нейромережі працюють прямо у вашому браузері — без серверів і без передачі файлів', badge: 'локально' })}
      <div class="mb-4 md:mb-6 flex items-start gap-3 rounded-2xl p-4 border border-violet-200 dark:border-violet-500/20 bg-gradient-to-r from-violet-500/10 to-pink-500/10">
        <i data-lucide="shield-check" class="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5"></i>
        <p class="text-xs md:text-sm text-violet-900/80 dark:text-violet-200/80 leading-relaxed min-w-0">
          <strong class="text-violet-800 dark:text-violet-300">Усе обробляється локально.</strong>
          Зображення й тексти не залишають ваш пристрій і не надсилаються жодному AI-сервісу. З інтернету завантажуються лише відкриті ваги моделей
          (Hugging Face, jsDelivr) — один раз під час першого запуску інструмента, далі вони беруться з кешу браузера й працюють навіть офлайн.
        </p>
      </div>
      <div class="${cls.grid2}">
        <aside class="${cls.colSide}">
          <div class="${cls.card} order-2 lg:order-1" data-role="device"></div>
          <div class="${cls.card} order-1 lg:order-2" data-role="tools"></div>
        </aside>
        <div class="${cls.colMain} min-w-0" data-role="main"></div>
      </div>
    </div>`);
  root.appendChild(wrap);

  const deviceEl = wrap.querySelector('[data-role=device]');
  const toolsEl = wrap.querySelector('[data-role=tools]');
  const mainEl = wrap.querySelector('[data-role=main]');

  // ------------------------------------------------------------ Картка пристрою
  async function renderDevice() {
    const c = await ai.capabilities();
    const usage = await ai.cacheUsage();
    const tile = (icon, label, value, sub, tone = '') => `
      <div class="${cls.panelInset} !p-2.5 min-w-0">
        <div class="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400"><i data-lucide="${icon}" class="w-3.5 h-3.5 shrink-0"></i><span class="truncate">${label}</span></div>
        <div class="mt-1 text-sm font-bold ${tone || 'text-slate-800 dark:text-zinc-100'} truncate" data-role="v-${icon}">${value}</div>
        ${sub ? `<div class="text-[10px] text-slate-500 dark:text-zinc-500 truncate" title="${ui.escapeHtml(sub)}">${ui.escapeHtml(sub)}</div>` : ''}
      </div>`;
    const modeValue = c.device === 'webgpu' ? 'GPU · WebGPU' : 'CPU · WASM';
    const none = !c.webgpu && !c.wasm;
    deviceEl.innerHTML = `
      <h2 class="${cls.cardTitle}"><i data-lucide="cpu" class="${cls.cardTitleIcon}"></i> Ваш пристрій</h2>
      <div class="grid grid-cols-2 gap-2" data-role="caps">
        ${tile('gpu', 'WebGPU', c.webgpu ? 'Доступний' : 'Недоступний', c.webgpu ? (c.gpuName || 'відеокарта') : 'працюємо на процесорі', c.webgpu ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-400')}
        ${tile('zap', 'Режим', none ? 'Недоступно' : modeValue, c.wasm ? 'WASM SIMD: так' : 'WASM SIMD: ні')}
        ${tile('layers', 'Потоки CPU', String(c.threadsCount), c.threads ? 'багатопотоковість увімкнена' : 'без cross-origin isolation')}
        ${tile('memory-stick', 'Пам\'ять', c.memoryGB ? `≈ ${c.memoryGB} ГБ` : 'невідомо', c.cores ? `${c.cores} логічних ядер` : '')}
      </div>
      ${none ? `<p class="mt-3 text-xs font-semibold text-red-600 dark:text-red-400">Браузер не підтримує ні WebGPU, ні WebAssembly SIMD — локальні нейромережі недоступні. Оновіть браузер.</p>` : ''}
      ${!c.webgpu && !none ? `<p class="mt-3 ${cls.muted} leading-relaxed">WebGPU недоступний, тому моделі працюють на процесорі. Легкі інструменти працюють швидко, а важкі (апскейл ×4, відновлення якості) — повільно; для них діють менші ліміти розміру.</p>` : ''}
      <div class="mt-4">
        <label class="${cls.label}" for="ailDevicePref">Режим обчислень</label>
        <select id="ailDevicePref" class="${cls.select}" ${none ? 'disabled' : ''}>
          <option value="auto">Авто (рекомендовано)</option>
          <option value="webgpu" ${c.webgpu ? '' : 'disabled'}>Відеокарта (WebGPU)${c.webgpu ? '' : ' — недоступно'}</option>
          <option value="wasm">Процесор (WASM)</option>
        </select>
      </div>
      <div class="mt-3 flex items-center justify-between gap-2 flex-wrap">
        <span class="${cls.muted}" data-role="cache">Кеш моделей: <b class="text-slate-700 dark:text-zinc-300">${fmtMB(usage.modelsMB)}</b>${usage.quotaMB ? ` · доступно ~${fmtMB(Math.max(0, usage.quotaMB - (usage.usageMB || 0)))}` : ''}</span>
      </div>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <button type="button" data-act="release" class="${cls.btnSecondary} !text-xs whitespace-nowrap" title="Вивантажити моделі з пам'яті (GPU/WASM). Кеш завантажень лишається."><i data-lucide="memory-stick" class="w-4 h-4"></i>Звільнити пам'ять</button>
        <button type="button" data-act="clear-cache" class="${cls.btnSecondary} !text-xs whitespace-nowrap" title="Видалити завантажені ваги моделей з кешу браузера"><i data-lucide="trash-2" class="w-4 h-4"></i>Очистити кеш</button>
      </div>`;
    const sel = deviceEl.querySelector('#ailDevicePref');
    sel.value = c.preferred === 'webgpu' && !c.webgpu ? 'auto' : c.preferred;
    sel.addEventListener('change', async () => {
      if (state.busy) { sel.value = ai.getPreferredDevice(); ui.toast('Дочекайтеся завершення обробки', 'warning'); return; }
      await ai.setPreferredDevice(sel.value);
      ui.toast(sel.value === 'wasm' ? 'Моделі працюватимуть на процесорі (WASM)' : sel.value === 'webgpu' ? 'Моделі працюватимуть на відеокарті (WebGPU)' : 'Автоматичний вибір пристрою');
      await renderDevice();
      await refreshTool();
    });
    deviceEl.querySelector('[data-act=release]').addEventListener('click', async () => {
      if (state.busy) { ui.toast('Спочатку скасуйте поточну обробку', 'warning'); return; }
      await ai.release();
      ui.toast('Пам\'ять звільнено: моделі вивантажено');
    });
    deviceEl.querySelector('[data-act=clear-cache]').addEventListener('click', async () => {
      if (state.busy) { ui.toast('Спочатку скасуйте поточну обробку', 'warning'); return; }
      if (!window.confirm('Видалити всі завантажені моделі з кешу браузера? Під час наступного запуску їх доведеться завантажити знову.')) return;
      await ai.clearModelCache();
      ui.toast('Кеш моделей очищено');
      await renderDevice();
      await refreshTool();
    });
    ui.refreshIcons();
  }

  // ------------------------------------------------------------ Перелік інструментів
  function renderTools() {
    toolsEl.innerHTML = `
      <h2 class="${cls.cardTitle}"><i data-lucide="wand-sparkles" class="${cls.cardTitleIcon}"></i> Інструменти</h2>
      <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-1.5 md:gap-2" role="group" aria-label="Інструменти AI Лаб">
        ${TOOLS.map((t) => `
          <button type="button" class="ail-tool w-full min-w-0 text-left flex items-center gap-2 md:gap-2.5 p-2 md:p-2.5 rounded-xl border border-slate-200/70 dark:border-zinc-800 hover:border-violet-300 dark:hover:border-violet-500/40 hover:bg-slate-50 dark:hover:bg-zinc-800/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed" data-tool="${t.id}" aria-pressed="${t.id === state.tool}">
            <span class="ail-tool-icon w-8 h-8 md:w-9 md:h-9 rounded-lg flex items-center justify-center bg-slate-100 dark:bg-zinc-800 text-violet-600 dark:text-violet-400 shrink-0 transition-colors"><i data-lucide="${t.icon}" class="w-4 h-4"></i></span>
            <span class="min-w-0 flex-1">
              <span class="block text-[11px] sm:text-xs md:text-sm font-bold leading-tight text-slate-800 dark:text-zinc-100 hyphens-auto break-words lg:truncate" lang="uk">${ui.escapeHtml(t.title)}</span>
              <span class="hidden lg:block text-[11px] text-slate-500 dark:text-zinc-400 truncate">${ui.escapeHtml(t.short)}</span>
            </span>
            <span class="hidden lg:inline-flex shrink-0" data-role="tool-badge"></span>
          </button>`).join('')}
      </div>`;
    toolsEl.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => selectTool(b.dataset.tool)));
    ui.refreshIcons();
    updateToolBadges();
  }

  async function updateToolBadges() {
    for (const t of TOOLS) {
      const badge = toolsEl.querySelector(`[data-tool="${t.id}"] [data-role=tool-badge]`);
      if (!badge) continue;
      try {
        const info = await ai.toolInfo(t.id, state.opts[t.id]);
        badge.innerHTML = info.cached
          ? `<span class="${cls.badgeOk}" title="Модель у кеші"><i data-lucide="check" class="w-3 h-3"></i></span>`
          : `<span class="text-[10px] font-bold text-slate-400 dark:text-zinc-500" title="Розмір завантаження">${fmtMB(info.totalMB)}</span>`;
      } catch (e) { badge.innerHTML = ''; }
    }
    ui.refreshIcons();
  }

  function setBusy(b) {
    state.busy = b;
    toolsEl.querySelectorAll('[data-tool]').forEach((btn) => {
      btn.disabled = b && btn.dataset.tool !== state.tool;
      btn.title = btn.disabled ? 'Дочекайтеся завершення або скасуйте обробку' : '';
    });
    if (!b) { updateToolBadges(); renderDevice(); }
  }

  // ------------------------------------------------------------ Панель інструмента
  let controller = null;
  async function selectTool(id) {
    if (state.busy && id !== state.tool) { ui.toast('Дочекайтеся завершення або скасуйте обробку', 'warning'); return; }
    if (controller && id === state.tool) return;
    state.tool = id;
    save();
    toolsEl.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === id)));
    if (controller) { controller.destroy(); controller = null; }
    mainEl.innerHTML = '';
    const tool = TOOLS.find((t) => t.id === id);
    const common = {
      tool, mountEl: mainEl, ui, ai, lazy: ctx.lazy, shared,
      opts: state.opts[id],
      setOpts: (patch) => { Object.assign(state.opts[id], patch); save(); updateToolBadges(); },
      setBusy,
    };
    controller = tool.kind === 'image' ? createImageTool(common) : createTextTool(common);
    await controller.refresh();
  }

  async function refreshTool() { if (controller) await controller.refresh(); updateToolBadges(); }

  await renderDevice();
  renderTools();
  await selectTool(state.tool);

  instance = {
    onShow: () => { renderDevice(); refreshTool(); },
  };
}

export function onShow() {
  if (instance) instance.onShow();
}
