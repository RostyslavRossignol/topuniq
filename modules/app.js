// TopUniq 2.0 — навігація між розділами та ліниве підключення інструментів.
// Розділ «Креативи» — це існуючий інтерфейс, він не змінюється і відкритий за замовчуванням.
import * as ui from './shared/ui.js';
import * as store from './shared/store.js';
import * as lazy from './shared/lazy.js';

const SECTIONS = {
  creatives: { load: null },
  unicode: { load: () => import('./studios/unicode.js') },
  emoji: { load: () => import('./studios/emoji.js') },
  rebus: { load: () => import('./studios/rebus.js') },
  diagnostics: { load: () => import('./studios/diagnostics.js') },
  ai: { load: () => import('./studios/ai-lab.js') },
};

const ctx = {
  ui,
  store,
  lazy,
  ai: () => import('./ai/engine.js'),
  metadata: () => import('./core/metadata.js'),
  activate: (name) => activate(name),
};

const mounted = new Map(); // name -> Promise
let current = 'creatives';

function panelOf(name) { return document.querySelector(`[data-v2-panel="${name}"]`); }
function tabOf(name) { return document.querySelector(`[data-v2-tab="${name}"]`); }

function renderLoading(panel) {
  panel.innerHTML = `
    <div class="${ui.cls.card} flex items-center justify-center gap-3 min-h-[240px] text-slate-500 dark:text-zinc-400 text-sm font-semibold">
      <i data-lucide="loader-2" class="w-5 h-5 animate-spin text-violet-500"></i> Завантажуємо інструмент…
    </div>`;
  ui.refreshIcons();
}

function renderError(panel, name, err) {
  panel.innerHTML = `
    <div class="${ui.cls.card} flex flex-col items-center justify-center gap-3 min-h-[240px] text-center">
      <i data-lucide="alert-triangle" class="w-8 h-8 text-orange-500"></i>
      <p class="text-sm font-semibold text-slate-700 dark:text-zinc-300">Не вдалося відкрити інструмент.</p>
      <p class="${ui.cls.muted} max-w-md">${ui.escapeHtml(err && err.message ? err.message : String(err))}</p>
      <button data-role="retry" class="${ui.cls.btnSecondary}"><i data-lucide="rotate-ccw" class="w-4 h-4"></i> Спробувати ще раз</button>
    </div>`;
  panel.querySelector('[data-role=retry]').addEventListener('click', () => { mounted.delete(name); activate(name); });
  ui.refreshIcons();
}

async function ensureMounted(name) {
  const section = SECTIONS[name];
  if (!section || !section.load) return;
  if (!mounted.has(name)) {
    const panel = panelOf(name);
    renderLoading(panel);
    const p = (async () => {
      const mod = await section.load();
      panel.innerHTML = '';
      await mod.mount(panel, ctx);
      ui.refreshIcons();
      return mod;
    })();
    mounted.set(name, p);
    p.catch((err) => {
      console.error(`[TopUniq 2.0] Помилка розділу ${name}:`, err);
      renderError(panelOf(name), name, err);
    });
  }
  const mod = await mounted.get(name).catch(() => null);
  if (mod && typeof mod.onShow === 'function') {
    try { mod.onShow(); } catch (e) { console.error(e); }
  }
}

export async function activate(name, { updateHash = true } = {}) {
  if (!SECTIONS[name]) name = 'creatives';
  current = name;
  for (const key of Object.keys(SECTIONS)) {
    const panel = panelOf(key);
    const tab = tabOf(key);
    const on = key === name;
    if (panel) panel.classList.toggle('hidden', !on);
    if (tab) { tab.setAttribute('aria-selected', on ? 'true' : 'false'); tab.tabIndex = on ? 0 : -1; }
  }
  if (updateHash) {
    const hash = name === 'creatives' ? '' : `#${name}`;
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
  }
  const nav = document.getElementById('v2Tabs');
  if (nav && nav.getBoundingClientRect().top < 0) nav.scrollIntoView({ block: 'start', behavior: 'smooth' });
  await ensureMounted(name);
}

function init() {
  const nav = document.getElementById('v2Tabs');
  if (!nav) return;
  nav.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-v2-tab]');
    if (btn) activate(btn.dataset.v2Tab);
  });
  // Навігація стрілками (доступність)
  nav.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const names = Object.keys(SECTIONS);
    const i = names.indexOf(current);
    const next = names[(i + (e.key === 'ArrowRight' ? 1 : names.length - 1)) % names.length];
    activate(next).then(() => tabOf(next)?.focus());
    e.preventDefault();
  });
  window.addEventListener('hashchange', () => activate(location.hash.slice(1) || 'creatives', { updateHash: false }));
  const initial = location.hash.slice(1);
  if (initial && SECTIONS[initial]) activate(initial, { updateHash: false });
}

window.TopUniqV2 = { activate, ctx, get current() { return current; }, mounted };

// Automatic Core Engine (STEP 6–7): маленький модуль, потрібен існуючій кнопці обробки одразу.
// processImage() чекає на цей проміс; якщо модуль не завантажиться — працює шлях v1.
window.TopUniqCoreReady = import('./core/engine.js')
  .then((m) => (window.TopUniqCore = m))
  .catch((e) => { console.warn('[TopUniq 2.0] Core Engine недоступний, працює режим v1:', e); return null; });

// «Корекція 2.0» (STEP 8): картка в розділі «Креативи». Важкі операції — у Web Worker лише під час обробки.
window.TopUniqAdjustReady = Promise.all([import('./core/adjust.js'), import('./core/adjust-ui.js')])
  .then(([adjustMod, adjustUi]) => {
    window.TopUniqAdjust = adjustMod;
    window.TopUniqAdjustUI = adjustUi;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => adjustUi.mount());
    else adjustUi.mount();
    return adjustMod;
  })
  .catch((e) => { console.warn('[TopUniq 2.0] Корекція 2.0 недоступна:', e); return null; });

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
