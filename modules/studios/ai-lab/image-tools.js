// AI Лаб — графічні інструменти: черга зображень, параметри, запуск по одному файлу, результати, ZIP.
import { h, compareSlider, modelInfoHtml, fmtMB, fmtMs, baseName, urlBag } from './widgets.js';

const MAX_FILES = 50;
const MAX_FILE_MB = 60;

const OCR_LANGS = [
  ['ukr', 'Українська'], ['eng', 'English'], ['rus', 'Русский'], ['pol', 'Polski'], ['deu', 'Deutsch'],
];

const SWATCHES = ['#ffffff', '#000000', '#f1f5f9', '#7c3aed', '#ec4899', '#22c55e', '#facc15'];

let uid = 0;

export function createImageTool({ tool, mountEl, ui, ai, lazy, shared, opts, setOpts, setBusy }) {
  const { cls } = ui;
  const esc = ui.escapeHtml;
  const resultUrls = urlBag();
  const thumbUrls = urlBag();
  const thumbOf = new Map(); // id -> url
  let abort = null;
  let running = false;
  let destroyed = false;
  let results = []; // [{ id, files: [{ name, blob | () => Promise<Blob> }] }]
  let info = null;
  const progress = ui.createProgress();

  const panel = h(`
    <div class="${cls.card}">
      <div class="flex items-start gap-3 mb-4 md:mb-5">
        <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white flex items-center justify-center shrink-0 shadow-glow"><i data-lucide="${tool.icon}" class="w-5 h-5"></i></div>
        <div class="min-w-0">
          <h3 class="text-base md:text-lg font-bold text-slate-900 dark:text-zinc-100">${esc(tool.title)}</h3>
          <p class="${cls.text} !text-xs md:!text-sm text-slate-500 dark:text-zinc-400 leading-relaxed">${esc(tool.desc)}</p>
        </div>
      </div>
      <div data-role="info" class="flex flex-col gap-2"></div>
      <div data-role="options" class="mt-4"></div>
      <div class="mt-4">
        <div data-role="drop" class="${cls.dropZone} !p-5 md:!p-6" tabindex="0" role="button" aria-label="Додати зображення">
          <i data-lucide="image-plus" class="w-7 h-7 text-violet-500"></i>
          <p class="text-sm font-semibold text-slate-700 dark:text-zinc-300">Перетягніть зображення або натисніть, щоб вибрати</p>
          <p class="${cls.muted}">JPG, PNG, WEBP, GIF · до ${MAX_FILES} файлів · обробка по черзі · також Ctrl+V</p>
          <input type="file" accept="image/*" multiple class="hidden" data-role="file">
        </div>
      </div>
      <div data-role="files" class="mt-3 hidden">
        <div class="flex items-center justify-between gap-2 mb-2">
          <span class="${cls.muted} font-semibold" data-role="count"></span>
          <button type="button" data-act="clear-files" class="${cls.btnGhost}"><i data-lucide="x" class="w-3.5 h-3.5"></i>Прибрати всі</button>
        </div>
        <div data-role="thumbs" class="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2"></div>
      </div>
      <div class="mt-4 flex flex-col sm:flex-row gap-2">
        <button type="button" data-act="run" class="${cls.btnGradient} sm:flex-1"><i data-lucide="play" class="w-4 h-4"></i><span data-role="run-label">Запустити</span></button>
        <button type="button" data-act="cancel" class="${cls.btnSecondary} hidden !py-3"><i data-lucide="square" class="w-4 h-4"></i>Скасувати</button>
      </div>
      <div data-role="progress" class="mt-3"></div>
    </div>`);
  const resultsCard = h(`
    <div class="${cls.card} hidden">
      <div class="flex items-center justify-between gap-2 flex-wrap mb-4">
        <h2 class="${cls.cardTitle} !mb-0"><i data-lucide="gallery-horizontal-end" class="${cls.cardTitleIcon}"></i> Результати <span data-role="res-count" class="${cls.chip}"></span></h2>
        <div class="flex gap-2">
          <button type="button" data-act="zip" class="${cls.btnSecondary}" disabled><i data-lucide="file-archive" class="w-4 h-4"></i>Усе в ZIP</button>
          <button type="button" data-act="clear-results" class="${cls.btnGhost}"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i>Очистити</button>
        </div>
      </div>
      <div data-role="results" class="flex flex-col gap-4"></div>
    </div>`);
  panel.querySelector('[data-role=progress]').appendChild(progress.el);
  mountEl.append(panel, resultsCard);

  const $ = (sel, el = panel) => el.querySelector(sel);
  const infoEl = $('[data-role=info]');
  const optsEl = $('[data-role=options]');
  const drop = $('[data-role=drop]');
  const fileInput = $('[data-role=file]');
  const filesWrap = $('[data-role=files]');
  const thumbsEl = $('[data-role=thumbs]');
  const runBtn = $('[data-act=run]');
  const cancelBtn = $('[data-act=cancel]');
  const resultsEl = resultsCard.querySelector('[data-role=results]');
  const zipBtn = resultsCard.querySelector('[data-act=zip]');

  // ---------------------------------------------------------------- Параметри інструмента
  const segBtn = (name, value, label, active, extra = '') => `
    <button type="button" data-opt="${name}" data-val="${esc(value)}" aria-pressed="${active}" class="min-w-0 px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors ${active
      ? 'bg-violet-50 dark:bg-violet-500/15 border-violet-300 dark:border-violet-500/40 text-violet-700 dark:text-violet-300'
      : 'bg-white dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:border-violet-300 dark:hover:border-violet-500/40'}" ${extra}>${label}</button>`;

  function renderOptions() {
    let html = '';
    if (tool.id === 'bg') {
      html = `
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="min-w-0">
            <span class="${cls.label}">Модель</span>
            <div class="grid grid-cols-2 gap-1.5">
              ${segBtn('model', 'portrait', 'Люди · MODNet', opts.model !== 'general')}
              ${segBtn('model', 'general', 'Предмети · U²-Net', opts.model === 'general')}
            </div>
          </div>
          <div class="min-w-0">
            <span class="${cls.label}">Фон результату</span>
            <div class="grid grid-cols-3 gap-1.5">
              ${segBtn('background', 'transparent', 'Прозорий', opts.background === 'transparent')}
              ${segBtn('background', 'color', 'Колір', opts.background === 'color')}
              ${segBtn('background', 'blur', 'Розмиття', opts.background === 'blur')}
            </div>
          </div>
          <div class="min-w-0 ${opts.background === 'color' ? '' : 'hidden'}">
            <label class="${cls.label}" for="ailBgColor">Колір фону</label>
            <div class="flex items-center gap-2 flex-wrap">
              <input id="ailBgColor" type="color" class="ail-color" value="${esc(opts.color)}" data-input="color" aria-label="Колір фону">
              ${SWATCHES.map((c) => `<button type="button" data-swatch="${c}" class="w-7 h-7 rounded-lg border border-slate-300 dark:border-zinc-600 ${c.toLowerCase() === String(opts.color).toLowerCase() ? 'ring-2 ring-violet-500 ring-offset-1 ring-offset-white dark:ring-offset-zinc-900' : ''}" style="background:${c}" aria-label="Колір ${c}"></button>`).join('')}
            </div>
          </div>
          <div class="min-w-0 ${opts.background === 'blur' ? '' : 'hidden'}">
            <label class="${cls.labelInline} justify-between" for="ailBgBlur">Сила розмиття <span class="text-violet-500 font-bold" data-role="blur-val">${opts.blur}</span></label>
            <input id="ailBgBlur" type="range" min="4" max="60" step="1" value="${opts.blur}" class="${cls.range}" data-input="blur">
          </div>
        </div>`;
    } else if (tool.id === 'upscale') {
      html = `
        <div class="grid gap-4 sm:grid-cols-2">
          <div><span class="${cls.label}">Масштаб</span>
            <div class="grid grid-cols-2 gap-1.5">
              ${segBtn('scale', '2', '×2 · швидко', Number(opts.scale) !== 4)}
              ${segBtn('scale', '4', '×4 · максимум', Number(opts.scale) === 4)}
            </div>
          </div>
          <div class="${cls.muted} leading-relaxed self-end" data-role="limits"></div>
        </div>`;
    } else if (tool.id === 'restore') {
      html = `
        <div class="grid gap-4 sm:grid-cols-2">
          <div><span class="${cls.label}">Розмір результату</span>
            <div class="grid grid-cols-3 gap-1.5">
              ${segBtn('scale', '1', 'Як оригінал', Number(opts.scale) === 1)}
              ${segBtn('scale', '2', '×2', Number(opts.scale) === 2)}
              ${segBtn('scale', '4', '×4', Number(opts.scale) === 4)}
            </div>
          </div>
          <div class="${cls.muted} leading-relaxed self-end" data-role="limits"></div>
        </div>`;
    } else if (tool.id === 'segment') {
      html = `
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="${cls.labelInline} justify-between" for="ailSegThr">Поріг упевненості <span class="text-violet-500 font-bold" data-role="thr-val">${Math.round(opts.threshold * 100)}%</span></label>
            <input id="ailSegThr" type="range" min="0.3" max="0.95" step="0.05" value="${opts.threshold}" class="${cls.range}" data-input="threshold">
          </div>
          <p class="${cls.muted} leading-relaxed self-end">Нижчий поріг — більше дрібних об'єктів, вищий — лише впевнені знахідки.</p>
        </div>`;
    } else if (tool.id === 'describe') {
      html = `
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="flex items-start gap-3 cursor-pointer min-w-0">
            <input type="checkbox" class="${cls.toggle} mt-0.5" data-input="caption" ${opts.caption ? 'checked' : ''}>
            <span class="min-w-0"><span class="block text-sm font-semibold text-slate-700 dark:text-zinc-200">Опис-речення</span>
            <span class="${cls.muted}">ViT-GPT2 складає підпис до зображення (англійською). Без нього — лише мітки, це значно легше.</span></span>
          </label>
          <div><span class="${cls.label}">Кількість міток</span>
            <div class="grid grid-cols-3 gap-1.5">
              ${[3, 5, 10].map((k) => segBtn('topK', String(k), `Топ-${k}`, Number(opts.topK) === k)).join('')}
            </div>
          </div>
        </div>`;
    } else if (tool.id === 'ocr') {
      const sel = String(opts.langs || 'ukr+eng').split('+');
      html = `
        <div><span class="${cls.label}">Мови тексту</span>
          <div class="flex flex-wrap gap-1.5">
            ${OCR_LANGS.map(([code, name]) => segBtn('lang', code, name, sel.includes(code))).join('')}
          </div>
          <p class="${cls.muted} mt-2">Обирайте лише мови, що справді є на зображенні — так розпізнавання точніше й швидше.</p>
        </div>
        <div class="mt-4"><span class="${cls.label}">Макет тексту</span>
          <div class="grid grid-cols-3 gap-1.5">
            ${segBtn('psm', '3', 'Авто', Number(opts.psm || 3) === 3, 'title="Автоматичний аналіз макета: кілька блоків і рядків різного розміру"')}
            ${segBtn('psm', '6', 'Один блок', Number(opts.psm) === 6, 'title="Суцільний блок тексту (документ, абзац)"')}
            ${segBtn('psm', '11', 'Розкиданий', Number(opts.psm) === 11, 'title="Окремі написи по всьому зображенню (банери, скріншоти)"')}
          </div>
        </div>`;
    }
    optsEl.innerHTML = html;
    bindOptions();
    renderLimits();
  }

  function renderLimits() {
    const el = optsEl.querySelector('[data-role=limits]');
    if (!el || !info) return;
    const dev = info.device;
    const L = ai.LIMITS;
    const mp = tool.id === 'upscale' ? L.upscale[Number(opts.scale) === 4 ? 4 : 2][dev] : L.restore[dev];
    const side = Math.floor(Math.sqrt(mp));
    el.innerHTML = `Ліміт входу на ${dev === 'webgpu' ? 'GPU' : 'CPU'}: до ${(mp / 1e6).toFixed(1)} Мп (≈ ${side}×${side} px). Великі зображення обробляються тайлами.`;
  }

  function bindOptions() {
    optsEl.querySelectorAll('[data-opt]').forEach((b) => b.addEventListener('click', () => {
      const name = b.dataset.opt;
      const val = b.dataset.val;
      if (name === 'lang') {
        const cur = new Set(String(opts.langs || '').split('+').filter(Boolean));
        if (cur.has(val)) { if (cur.size === 1) { ui.toast('Потрібна хоча б одна мова', 'warning'); return; } cur.delete(val); } else cur.add(val);
        setOpts({ langs: OCR_LANGS.map(([c]) => c).filter((c) => cur.has(c)).join('+') });
      } else if (name === 'scale' || name === 'topK' || name === 'psm') setOpts({ [name]: Number(val) });
      else setOpts({ [name]: val });
      renderOptions();
      refreshInfo();
    }));
    optsEl.querySelectorAll('[data-swatch]').forEach((b) => b.addEventListener('click', () => { setOpts({ color: b.dataset.swatch }); renderOptions(); }));
    const color = optsEl.querySelector('[data-input=color]');
    if (color) color.addEventListener('input', () => setOpts({ color: color.value }));
    const blur = optsEl.querySelector('[data-input=blur]');
    if (blur) blur.addEventListener('input', () => { setOpts({ blur: Number(blur.value) }); optsEl.querySelector('[data-role=blur-val]').textContent = blur.value; });
    const thr = optsEl.querySelector('[data-input=threshold]');
    if (thr) thr.addEventListener('input', () => { setOpts({ threshold: Number(thr.value) }); optsEl.querySelector('[data-role=thr-val]').textContent = `${Math.round(thr.value * 100)}%`; });
    const cap = optsEl.querySelector('[data-input=caption]');
    if (cap) cap.addEventListener('change', () => { setOpts({ caption: cap.checked }); refreshInfo(); });
    ui.refreshIcons();
  }

  async function refreshInfo() {
    try {
      const caps = await ai.capabilities();
      info = await ai.toolInfo(tool.id, opts);
      if (destroyed) return;
      const warn = [];
      const notes = [];
      const heavy = info.models.filter((m) => m.heavyOnCpu && m.device === 'wasm');
      if (heavy.length) {
        warn.push(`<b>${heavy.map((m) => esc(m.name)).join(', ')}</b> — важка модель: на процесорі ~1 тис. пікселів за секунду, тому для зображення 500×500 це кілька хвилин. Хід обробки й час, що залишився, видно на індикаторі; обробку можна скасувати.`);
      }
      if (tool.id === 'describe' && opts.caption && !info.cached) warn.push('Модель опису важить ~237 МБ. Якщо потрібні лише мітки — вимкніть «Опис-речення» (тоді ~28 МБ).');
      if (tool.id === 'bg') {
        notes.push(opts.model === 'general'
          ? 'U²-Net виділяє головний об\'єкт кадру (товар, тварину, предмет). Для фото людей точніший режим «Люди · MODNet».'
          : 'MODNet навчено на портретах: найкраще вирізає людей. Для товарів і предметів оберіть «Предмети · U²-Net».');
      }
      if (!caps.webgpu && info.models.some((m) => m.key === 'modnet')) notes.push('Без WebGPU модель працює на процесорі у стиснутому варіанті (q8) — це трохи повільніше, але так само локально.');
      infoEl.innerHTML = modelInfoHtml(info, ui)
        + notes.map((n) => `
        <div class="flex items-start gap-2 px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 text-xs text-sky-800 dark:text-sky-300 leading-relaxed">
          <i data-lucide="info" class="w-4 h-4 shrink-0 mt-0.5"></i><span class="min-w-0">${n}</span>
        </div>`).join('')
        + warn.map((w) => `
        <div class="flex items-start gap-2 p-3 rounded-xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20 text-xs text-orange-800 dark:text-orange-300 leading-relaxed">
          <i data-lucide="triangle-alert" class="w-4 h-4 shrink-0 mt-0.5"></i><span class="min-w-0">${w}</span>
        </div>`).join('');
      updateRunLabel();
      renderLimits();
      ui.refreshIcons();
    } catch (e) {
      infoEl.innerHTML = `<p class="text-xs text-red-600 dark:text-red-400">${esc(e.message)}</p>`;
    }
  }

  function updateRunLabel() {
    const ready = info && info.cached && !info.runtimeMB;
    const n = shared.files.length;
    const text = ready
      ? (n > 1 ? `Запустити (${n} ${plural(n, 'файл', 'файли', 'файлів')})` : 'Запустити')
      : `Завантажити модель та запустити${info ? ` (~${fmtMB(info.downloadMB + (info.runtimeMB || 0))})` : ''}`;
    runBtn.innerHTML = `<i data-lucide="${ready ? 'play' : 'cloud-download'}" class="w-4 h-4 shrink-0"></i><span data-role="run-label" class="min-w-0 text-center leading-tight">${esc(text)}</span>`;
    ui.refreshIcons();
  }

  // ---------------------------------------------------------------- Файли
  function addFiles(list) {
    const arr = [...list].filter((f) => f && (/^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name || '')));
    const skipped = list.length - arr.length;
    let tooBig = 0;
    let over = 0;
    for (const f of arr) {
      if (f.size > MAX_FILE_MB * 1048576) { tooBig++; continue; }
      if (shared.files.length >= MAX_FILES) { over++; continue; }
      shared.files.push({ id: ++uid, file: f, name: f.name || `image_${uid}.png` });
    }
    if (skipped) ui.toast(`Пропущено файлів, що не є зображеннями: ${skipped}`, 'warning');
    if (tooBig) ui.toast(`Пропущено завеликих файлів (> ${MAX_FILE_MB} МБ): ${tooBig}`, 'warning');
    if (over) ui.toast(`Максимум ${MAX_FILES} файлів у черзі`, 'warning');
    renderFiles();
  }

  function renderFiles() {
    const files = shared.files;
    filesWrap.classList.toggle('hidden', files.length === 0);
    const total = files.reduce((s, f) => s + (f.file.size || 0), 0);
    $('[data-role=count]').textContent = `${files.length} ${plural(files.length, 'файл', 'файли', 'файлів')} · ${ui.formatBytes(total)}`;
    // Звільняємо прев'ю видалених файлів
    for (const [id, url] of thumbOf) if (!files.some((f) => f.id === id)) { thumbUrls.revoke(url); thumbOf.delete(id); }
    thumbsEl.innerHTML = '';
    for (const f of files) {
      if (!thumbOf.has(f.id)) thumbOf.set(f.id, thumbUrls.add(f.file));
      const el = h(`
        <div class="relative rounded-lg overflow-hidden border border-slate-200 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-800 min-w-0" data-file="${f.id}" title="${esc(f.name)}">
          <img class="ail-thumb w-full object-cover" alt="${esc(f.name)}" loading="lazy" decoding="async">
          <div data-role="state" class="absolute inset-0 hidden items-center justify-center bg-slate-900/45 text-white"></div>
          <button type="button" data-act="remove" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/60 hover:bg-red-500 text-white flex items-center justify-center" aria-label="Прибрати ${esc(f.name)}"><i data-lucide="x" class="w-3 h-3"></i></button>
          <div class="absolute bottom-0 inset-x-0 h-1 bg-black/20"><div data-role="bar" class="ail-bar h-full bg-gradient-to-r from-violet-500 to-pink-500" style="width:0%"></div></div>
        </div>`);
      el.querySelector('img').src = thumbOf.get(f.id);
      el.querySelector('[data-act=remove]').addEventListener('click', (e) => {
        e.stopPropagation();
        if (running) { ui.toast('Не можна змінювати чергу під час обробки', 'warning'); return; }
        shared.files = shared.files.filter((x) => x.id !== f.id);
        renderFiles();
      });
      thumbsEl.appendChild(el);
    }
    updateRunLabel();
    ui.refreshIcons();
  }

  const fileState = new Map();
  function setFileState(id, st, p = 0) {
    fileState.set(id, st);
    const el = thumbsEl.querySelector(`[data-file="${id}"]`);
    if (!el) return;
    const s = el.querySelector('[data-role=state]');
    const bar = el.querySelector('[data-role=bar]');
    bar.style.width = `${Math.round((st === 'done' ? 1 : p) * 100)}%`;
    const icons = { running: 'loader-circle', done: 'check', error: 'triangle-alert', cancelled: 'ban', queued: 'clock' };
    if (st === 'idle') { s.classList.add('hidden'); s.classList.remove('flex'); return; }
    s.classList.remove('hidden'); s.classList.add('flex');
    s.className = `absolute inset-0 flex items-center justify-center text-white ${st === 'done' ? 'bg-emerald-600/45' : st === 'error' ? 'bg-red-600/55' : 'bg-slate-900/45'}`;
    s.innerHTML = `<i data-lucide="${icons[st]}" class="w-5 h-5 ${st === 'running' ? 'animate-spin' : ''}"></i>`;
    ui.refreshIcons();
  }

  drop.addEventListener('click', () => { if (!running) fileInput.click(); });
  drop.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !running) { e.preventDefault(); fileInput.click(); } });
  fileInput.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag-active'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag-active'); }));
  drop.addEventListener('drop', (e) => { if (running) return; if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files); });
  const onPaste = (e) => {
    const panelSection = mountEl.closest('[data-v2-panel]');
    if (destroyed || running || (panelSection && panelSection.classList.contains('hidden'))) return;
    const t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return;
    const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => /^image\//.test(f.type));
    if (files.length) { e.preventDefault(); addFiles(files); ui.toast(`Додано з буфера: ${files.length}`); }
  };
  window.addEventListener('paste', onPaste);
  panel.querySelector('[data-act=clear-files]').addEventListener('click', () => {
    if (running) return;
    shared.files = [];
    renderFiles();
  });

  // ---------------------------------------------------------------- Запуск
  async function runOne(file, o) {
    switch (tool.id) {
      case 'bg': return ai.removeBackground(file, { ...o, model: opts.model, background: opts.background, color: opts.color, blur: opts.blur });
      case 'upscale': return ai.upscale(file, { ...o, scale: opts.scale });
      case 'restore': return ai.restore(file, { ...o, scale: opts.scale });
      case 'segment': return ai.segment(file, { ...o, threshold: opts.threshold });
      case 'describe': return ai.describeImage(file, { ...o, caption: !!opts.caption, topK: opts.topK });
      case 'ocr': return ai.ocr(file, { ...o, langs: opts.langs, psm: Number(opts.psm) || 3 });
      default: throw new Error('Невідомий інструмент');
    }
  }

  function setRunning(b) {
    running = b;
    setBusy(b);
    runBtn.disabled = b;
    cancelBtn.classList.toggle('hidden', !b);
    drop.classList.toggle('opacity-50', b);
    drop.classList.toggle('pointer-events-none', b);
  }

  async function runAll() {
    if (running) return;
    const items = [...shared.files];
    if (!items.length) { ui.toast('Спочатку додайте зображення', 'warning'); drop.focus(); return; }
    clearResults();
    setRunning(true);
    abort = new AbortController();
    const signal = abort.signal;
    items.forEach((it) => setFileState(it.id, 'queued'));
    resultsCard.classList.remove('hidden');
    let ok = 0;
    let failed = 0;
    let cancelled = false;
    progress.set(0, 'Підготовка…');
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (signal.aborted) { cancelled = true; break; }
      setFileState(it.id, 'running', 0);
      const prefix = items.length > 1 ? `Файл ${i + 1} / ${items.length} · ` : '';
      const t0 = performance.now();
      try {
        const out = await runOne(it.file, {
          signal,
          onProgress: (p) => {
            if (destroyed) return;
            const frac = p.stage === 'run' ? (i + (p.progress || 0)) / items.length : (p.progress || 0);
            progress.set(frac, `${prefix}${p.message || ''}`);
            setFileState(it.id, 'running', p.stage === 'run' ? p.progress || 0 : 0.02);
          },
        });
        if (destroyed) return;
        await renderResult(it, out, performance.now() - t0);
        setFileState(it.id, 'done');
        ok++;
      } catch (e) {
        if (destroyed) return;
        if (e && e.name === 'AbortError') { cancelled = true; setFileState(it.id, 'cancelled'); break; }
        failed++;
        setFileState(it.id, 'error');
        renderErrorResult(it, e);
        console.error('[AI Лаб]', e);
      }
      await lazy.yieldToUi();
    }
    if (destroyed) return;
    if (cancelled) items.forEach((it) => { if (['queued', 'running'].includes(fileState.get(it.id))) setFileState(it.id, 'cancelled'); });
    setRunning(false);
    abort = null;
    progress.set(1, cancelled ? `Скасовано. Готово: ${ok}` : `Готово: ${ok}${failed ? ` · з помилками: ${failed}` : ''}`);
    if (!ok && !failed && cancelled) progress.hide();
    if (ok) ui.toast(cancelled ? `Скасовано. Оброблено файлів: ${ok}` : `Готово! Оброблено файлів: ${ok}`);
    else if (failed) ui.toast('Не вдалося обробити файли — див. повідомлення в результатах', 'warning');
    updateZip();
    refreshInfo();
  }

  runBtn.addEventListener('click', runAll);
  cancelBtn.addEventListener('click', () => {
    if (!abort) return;
    progress.set(0, 'Скасовуємо…');
    abort.abort();
  });

  // ---------------------------------------------------------------- Результати
  function resultShell(it, metaHtml, actionsHtml = '') {
    const el = h(`
      <div class="rounded-2xl border border-slate-200 dark:border-zinc-800 p-3 md:p-4 bg-white/60 dark:bg-zinc-900/40 min-w-0" data-result="${it.id}">
        <div class="flex items-start sm:items-center justify-between gap-2 mb-3 flex-col sm:flex-row">
          <div class="min-w-0 max-w-full">
            <p class="text-sm font-bold text-slate-800 dark:text-zinc-100 truncate" title="${esc(it.name)}">${esc(it.name)}</p>
            <p class="${cls.muted}">${metaHtml}</p>
          </div>
          <div class="flex gap-2 flex-wrap shrink-0" data-role="actions">${actionsHtml}</div>
        </div>
        <div data-role="body" class="min-w-0"></div>
      </div>`);
    resultsEl.appendChild(el);
    resultsCard.querySelector('[data-role=res-count]').textContent = String(resultsEl.children.length);
    return el;
  }

  function sizeBox(w, hh, maxH = 460) {
    return `width:min(100%, ${Math.round(maxH * (w / hh))}px)`;
  }

  async function renderImageResult(it, canvas, ms, suffix, inW, inH) {
    const blob = await ui.canvasToBlob(canvas, 'image/png');
    const name = `${baseName(it.name)}_${suffix}.png`;
    const after = resultUrls.add(blob);
    const before = thumbOf.get(it.id) || resultUrls.add(it.file);
    const meta = `${inW}×${inH} → ${canvas.width}×${canvas.height} · ${fmtMs(ms)} · PNG ${ui.formatBytes(blob.size)}`;
    const el = resultShell(it, meta, `<button type="button" data-act="dl" class="${cls.btnSecondary}"><i data-lucide="download" class="w-4 h-4"></i>PNG</button>`);
    const cmp = compareSlider({ before, after, w: canvas.width, h: canvas.height, labelBefore: 'До', labelAfter: 'Після' });
    cmp.classList.add('mx-auto');
    cmp.setAttribute('style', `${cmp.getAttribute('style')};${sizeBox(canvas.width, canvas.height)}`);
    el.querySelector('[data-role=body]').appendChild(cmp);
    el.querySelector('[data-act=dl]').addEventListener('click', () => ui.downloadBlob(blob, name));
    results.push({ id: it.id, files: [{ name, blob }] });
    canvas.width = canvas.height = 0; // звільняємо пам'ять canvas
  }

  async function renderResult(it, out, ms) {
    if (tool.id === 'bg') {
      const suf = opts.background === 'transparent' ? 'nobg' : opts.background === 'color' ? 'bg-color' : 'bg-blur';
      return renderImageResult(it, out, ms, suf, out.width, out.height);
    }
    if (tool.id === 'upscale') { const s = Number(opts.scale) === 4 ? 4 : 2; return renderImageResult(it, out, ms, `x${s}`, out.width / s, out.height / s); }
    if (tool.id === 'restore') { const s = Number(opts.scale) || 1; return renderImageResult(it, out, ms, s === 1 ? 'restored' : `restored_x${s}`, out.width / s, out.height / s); }
    if (tool.id === 'segment') return renderSegments(it, out, ms);
    if (tool.id === 'describe') return renderDescribe(it, out, ms);
    if (tool.id === 'ocr') return renderOcr(it, out, ms);
    return null;
  }

  function renderErrorResult(it, e) {
    const el = resultShell(it, '<span class="text-red-600 dark:text-red-400 font-semibold">Помилка</span>');
    el.classList.add('!border-red-200', 'dark:!border-red-500/30');
    el.querySelector('[data-role=body]').innerHTML = `
      <div class="flex items-start gap-2 text-sm text-red-700 dark:text-red-300"><i data-lucide="circle-alert" class="w-4 h-4 shrink-0 mt-0.5"></i><span class="min-w-0 break-words">${esc((e && e.message) || String(e))}</span></div>`;
    ui.refreshIcons();
  }

  async function loadBitmap(file) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { return null; }
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  async function renderSegments(it, segs, ms) {
    const bmp = await loadBitmap(it.file);
    const W = bmp ? bmp.width : (segs[0] && segs[0].mask.width) || 1;
    const H = bmp ? bmp.height : (segs[0] && segs[0].mask.height) || 1;
    const k = Math.min(1, 1100 / Math.max(W, H));
    const dw = Math.max(1, Math.round(W * k));
    const dh = Math.max(1, Math.round(H * k));
    // Кольорові шари масок у розмірі прев'ю
    const layers = segs.map((s, i) => {
      const c = document.createElement('canvas'); c.width = dw; c.height = dh;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(s.mask, 0, 0, dw, dh);
      const d = x.getImageData(0, 0, dw, dh);
      const [r, g, b] = hexToRgb(ai.SEG_COLORS[i % ai.SEG_COLORS.length]);
      for (let j = 0; j < d.data.length; j += 4) { const v = d.data[j]; d.data[j] = r; d.data[j + 1] = g; d.data[j + 2] = b; d.data[j + 3] = v > 127 ? 255 : 0; }
      x.putImageData(d, 0, 0);
      return c;
    });
    const overlay = document.createElement('canvas');
    overlay.width = dw; overlay.height = dh;
    overlay.className = 'ail-seg-canvas rounded-xl border border-slate-200 dark:border-zinc-700';
    let active = null;
    const draw = () => {
      const x = overlay.getContext('2d');
      x.clearRect(0, 0, dw, dh);
      if (bmp) x.drawImage(bmp, 0, 0, dw, dh);
      layers.forEach((l, i) => { if (active === null || active === i) { x.globalAlpha = active === i ? 0.62 : 0.45; x.drawImage(l, 0, 0); } });
      x.globalAlpha = 1;
    };
    draw();
    const el = resultShell(it, `${W}×${H} · об'єктів: ${segs.length} · ${fmtMs(ms)}`, `
      <button type="button" data-act="dl-overlay" class="${cls.btnSecondary}"><i data-lucide="download" class="w-4 h-4"></i>Накладення</button>
      <button type="button" data-act="dl-sel" class="${cls.btnSecondary}" disabled title="Оберіть об'єкт нижче"><i data-lucide="scissors" class="w-4 h-4"></i>Вирізати</button>`);
    const body = el.querySelector('[data-role=body]');
    const wrap = h(`<div class="mx-auto" style="${sizeBox(dw, dh, 440)}"></div>`);
    wrap.appendChild(overlay);
    body.appendChild(wrap);
    const chips = h(`<div class="mt-3 flex flex-wrap gap-1.5"></div>`);
    if (!segs.length) chips.innerHTML = `<p class="${cls.muted}">Об'єктів не знайдено. Спробуйте знизити поріг упевненості.</p>`;
    segs.forEach((s, i) => {
      const color = ai.SEG_COLORS[i % ai.SEG_COLORS.length];
      const b = h(`<button type="button" class="ail-seg-chip ${cls.chip} !py-1.5 hover:border-violet-300" aria-pressed="false" style="color:${color}" title="${esc(s.en)}">
        <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${color}"></span>
        <span class="text-slate-700 dark:text-zinc-200">${esc(s.label)}</span>
        <span class="text-slate-400 dark:text-zinc-500 font-bold">${Math.round(s.score * 100)}%</span></button>`);
      b.addEventListener('click', () => {
        active = active === i ? null : i;
        chips.querySelectorAll('.ail-seg-chip').forEach((c, j) => c.setAttribute('aria-pressed', String(active === j)));
        el.querySelector('[data-act=dl-sel]').disabled = active === null;
        draw();
      });
      chips.appendChild(b);
    });
    body.appendChild(chips);

    const cutout = async (i) => {
      const s = segs[i];
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d', { willReadFrequently: true });
      if (bmp) x.drawImage(bmp, 0, 0);
      const img = x.getImageData(0, 0, W, H);
      const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
      const mx = mc.getContext('2d', { willReadFrequently: true });
      mx.drawImage(s.mask, 0, 0, W, H);
      const md = mx.getImageData(0, 0, W, H).data;
      for (let j = 3; j < img.data.length; j += 4) img.data[j] = Math.min(img.data[j], md[j - 3]);
      x.putImageData(img, 0, 0);
      const blob = await ui.canvasToBlob(c, 'image/png');
      c.width = c.height = 0; mc.width = mc.height = 0;
      return blob;
    };
    const safe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_');
    el.querySelector('[data-act=dl-overlay]').addEventListener('click', async () => ui.downloadBlob(await ui.canvasToBlob(overlay, 'image/png'), `${baseName(it.name)}_segments.png`));
    el.querySelector('[data-act=dl-sel]').addEventListener('click', async () => {
      if (active === null) return;
      ui.downloadBlob(await cutout(active), `${baseName(it.name)}_${String(active + 1).padStart(2, '0')}_${safe(segs[active].en)}.png`);
    });
    const files = [{ name: `${baseName(it.name)}/накладення.png`, blob: () => ui.canvasToBlob(overlay, 'image/png') }];
    segs.forEach((s, i) => {
      const n = `${String(i + 1).padStart(2, '0')}_${safe(s.en)}`;
      files.push({ name: `${baseName(it.name)}/маски/${n}.png`, blob: () => ui.canvasToBlob(s.mask, 'image/png') });
      files.push({ name: `${baseName(it.name)}/об'єкти/${n}.png`, blob: () => cutout(i) });
    });
    results.push({ id: it.id, files });
    ui.refreshIcons();
  }

  async function renderDescribe(it, out, ms) {
    const report = [
      `Файл: ${it.name}`,
      out.caption ? `Опис (EN): ${out.caption}` : null,
      'Мітки:',
      ...out.labels.map((l) => `  ${(l.score * 100).toFixed(1)}%  ${l.label}${l.uk ? ` (${l.en})` : ''}`),
    ].filter(Boolean).join('\n');
    const el = resultShell(it, `Аналіз · ${fmtMs(ms)}`, `
      <button type="button" data-act="copy" class="${cls.btnSecondary}"><i data-lucide="copy" class="w-4 h-4"></i>Копіювати</button>`);
    const body = el.querySelector('[data-role=body]');
    const thumb = thumbOf.get(it.id) || resultUrls.add(it.file);
    body.innerHTML = `
      <div class="grid gap-4 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
        <div class="v2-checker rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 self-start max-w-[220px] sm:max-w-none"><img alt="" class="w-full h-auto block"></div>
        <div class="min-w-0 flex flex-col gap-3">
          ${out.caption ? `
          <div class="${cls.panelInset}">
            <span class="${cls.label}">Опис</span>
            <p class="text-sm text-slate-800 dark:text-zinc-100 font-medium break-words" data-role="caption">${esc(out.caption)}</p>
            <p class="text-sm text-violet-700 dark:text-violet-300 font-medium break-words mt-1 hidden" data-role="caption-uk"></p>
            <button type="button" data-act="tr" class="${cls.btnGhost} !px-0 mt-1"><i data-lucide="languages" class="w-3.5 h-3.5"></i>Перекласти українською (локально)</button>
          </div>` : ''}
          <div>
            <span class="${cls.label}">Мітки вмісту</span>
            <div class="flex flex-col gap-1.5">
              ${out.labels.map((l) => `
                <div class="min-w-0">
                  <div class="flex items-baseline justify-between gap-2 text-xs">
                    <span class="font-semibold text-slate-700 dark:text-zinc-200 truncate" title="${esc(l.en)}">${esc(l.label)}${l.uk ? ` <span class="font-normal text-slate-400 dark:text-zinc-500">${esc(l.en)}</span>` : ''}</span>
                    <span class="font-bold text-violet-600 dark:text-violet-400 shrink-0">${(l.score * 100).toFixed(1)}%</span>
                  </div>
                  <div class="h-1.5 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden mt-1"><div class="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-500" style="width:${Math.max(2, Math.round(l.score * 100))}%"></div></div>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </div>`;
    body.querySelector('img').src = thumb;
    let text = report;
    el.querySelector('[data-act=copy]').addEventListener('click', async () => { ui.toast((await ui.copyText(text)) ? 'Скопійовано' : 'Не вдалося скопіювати', 'info'); });
    const trBtn = body.querySelector('[data-act=tr]');
    if (trBtn) {
      trBtn.addEventListener('click', async () => {
        if (running) { ui.toast('Дочекайтеся завершення обробки черги', 'warning'); return; }
        const tInfo = await ai.toolInfo('translate', { from: 'en', to: 'uk' });
        trBtn.disabled = true;
        const label = trBtn.innerHTML;
        trBtn.innerHTML = `<i data-lucide="loader-circle" class="w-3.5 h-3.5 animate-spin"></i>${tInfo.cached ? 'Перекладаємо…' : `Завантажуємо модель перекладу (~${fmtMB(tInfo.downloadMB + (tInfo.runtimeMB || 0))})…`}`;
        ui.refreshIcons();
        setBusy(true);
        try {
          const uk = await ai.translate(out.caption, { from: 'en', to: 'uk', onProgress: (p) => { if (p.stage === 'download') trBtn.lastChild.textContent = ` ${p.message}`; } });
          const ukEl = body.querySelector('[data-role=caption-uk]');
          ukEl.textContent = uk;
          ukEl.classList.remove('hidden');
          text = `${report}\nОпис (UK): ${uk}`;
          const r = results.find((x) => x.id === it.id);
          if (r) r.files = [{ name: `${baseName(it.name)}_аналіз.txt`, blob: new Blob(['﻿', text], { type: 'text/plain;charset=utf-8' }) }];
          trBtn.remove();
        } catch (e) {
          trBtn.disabled = false;
          trBtn.innerHTML = label;
          if (e.name !== 'AbortError') ui.toast(e.message, 'warning');
        } finally {
          setBusy(false);
          ui.refreshIcons();
        }
      });
    }
    results.push({ id: it.id, files: [{ name: `${baseName(it.name)}_аналіз.txt`, blob: new Blob(['﻿', report], { type: 'text/plain;charset=utf-8' }) }] });
    ui.refreshIcons();
  }

  async function renderOcr(it, out, ms) {
    const conf = out.confidence;
    const badge = conf >= 80 ? cls.badgeOk : conf >= 55 ? cls.badgeWarn : cls.badgeErr;
    const el = resultShell(it, `Слів: ${out.words.length} · ${fmtMs(ms)} · <span class="${badge}">упевненість ${conf}%</span>`, `
      <button type="button" data-act="copy" class="${cls.btnSecondary}"><i data-lucide="copy" class="w-4 h-4"></i>Копіювати</button>
      <button type="button" data-act="txt" class="${cls.btnSecondary}"><i data-lucide="file-text" class="w-4 h-4"></i>TXT</button>`);
    const body = el.querySelector('[data-role=body]');
    const thumb = thumbOf.get(it.id) || resultUrls.add(it.file);
    const bmp = await loadBitmap(it.file);
    const W = bmp ? bmp.width : 1;
    const H = bmp ? bmp.height : 1;
    if (bmp) bmp.close();
    body.innerHTML = `
      <div class="grid gap-4 md:grid-cols-2">
        <div class="min-w-0">
          <div class="relative mx-auto rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 v2-checker" style="${sizeBox(W, H, 360)}">
            <img alt="" class="block w-full h-auto">
            <div data-role="boxes" class="absolute inset-0"></div>
          </div>
          <label class="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-zinc-400 cursor-pointer"><input type="checkbox" class="${cls.checkbox}" data-role="show-boxes" checked> Показати рамки слів</label>
        </div>
        <div class="min-w-0">
          <label class="${cls.label}">Розпізнаний текст</label>
          <textarea class="${cls.textarea} h-48 md:h-64 font-mono !text-xs" readonly></textarea>
        </div>
      </div>`;
    body.querySelector('img').src = thumb;
    body.querySelector('textarea').value = out.text || '';
    if (!out.text) body.querySelector('textarea').placeholder = 'Текст не знайдено. Перевірте вибрані мови або якість зображення.';
    const boxes = body.querySelector('[data-role=boxes]');
    boxes.innerHTML = out.words.filter((w) => w.text && w.text.trim()).slice(0, 2000).map((w) => {
      const b = w.bbox;
      return `<div class="ail-ocr-box" style="left:${(b.x0 / W) * 100}%;top:${(b.y0 / H) * 100}%;width:${((b.x1 - b.x0) / W) * 100}%;height:${((b.y1 - b.y0) / H) * 100}%" title="${esc(w.text)} · ${Math.round(w.confidence)}%"></div>`;
    }).join('');
    body.querySelector('[data-role=show-boxes]').addEventListener('change', (e) => boxes.classList.toggle('hidden', !e.target.checked));
    const name = `${baseName(it.name)}_текст.txt`;
    el.querySelector('[data-act=copy]').addEventListener('click', async () => { ui.toast((await ui.copyText(out.text || '')) ? 'Текст скопійовано' : 'Не вдалося скопіювати', 'info'); });
    el.querySelector('[data-act=txt]').addEventListener('click', () => ui.downloadText(out.text || '', name));
    results.push({ id: it.id, text: out.text || '', files: [{ name, blob: new Blob(['﻿', out.text || ''], { type: 'text/plain;charset=utf-8' }) }] });
    ui.refreshIcons();
  }

  function updateZip() {
    zipBtn.disabled = !results.length;
    resultsCard.classList.toggle('hidden', !resultsEl.children.length && !running);
  }

  zipBtn.addEventListener('click', async () => {
    if (!results.length) return;
    if (typeof window.JSZip !== 'function') { ui.toast('Бібліотека ZIP недоступна', 'warning'); return; }
    zipBtn.disabled = true;
    try {
      const zip = new window.JSZip();
      const used = new Set();
      for (const r of results) {
        for (const f of r.files) {
          let n = f.name;
          for (let k = 2; used.has(n); k++) n = f.name.replace(/(\.[^.]+)$/, `_${k}$1`);
          used.add(n);
          zip.file(n, typeof f.blob === 'function' ? await f.blob() : f.blob);
          await lazy.yieldToUi();
        }
      }
      if (tool.id === 'ocr') zip.file('усі_тексти.txt', '﻿' + results.map((r) => `===== ${shared.files.find((x) => x.id === r.id)?.name || r.id} =====\n${r.text || ''}`).join('\n\n'));
      const blob = await zip.generateAsync({ type: 'blob', compression: tool.id === 'ocr' || tool.id === 'describe' ? 'DEFLATE' : 'STORE' });
      ui.downloadBlob(blob, `topuniq_ai_${tool.id}_${ui.timestamp()}.zip`);
    } catch (e) {
      ui.toast(`Не вдалося створити ZIP: ${e.message}`, 'warning');
    } finally {
      zipBtn.disabled = !results.length;
    }
  });

  function clearResults() {
    results = [];
    resultsEl.innerHTML = '';
    resultUrls.clear();
    resultsCard.querySelector('[data-role=res-count]').textContent = '';
    updateZip();
  }
  resultsCard.querySelector('[data-act=clear-results]').addEventListener('click', () => {
    if (running) return;
    clearResults();
    progress.hide();
    shared.files.forEach((f) => setFileState(f.id, 'idle'));
  });

  renderOptions();
  renderFiles();
  ui.refreshIcons();

  return {
    async refresh() { renderOptions(); await refreshInfo(); },
    destroy() {
      destroyed = true;
      if (abort) abort.abort();
      window.removeEventListener('paste', onPaste);
      resultUrls.clear();
      thumbUrls.clear();
      thumbOf.clear();
      if (running) setBusy(false);
      mountEl.innerHTML = '';
    },
  };
}

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
