// TopUniq 2.0 — картка «Корекція 2.0» у розділі «Креативи» (STEP 8).
// Додається НИЖЧЕ існуючих карток лівої колонки; існуючі елементи не змінюються.
import { cls, escapeHtml, refreshIcons, toast, loadImage } from '../shared/ui.js';
import * as store from '../shared/store.js';
import * as adjust from './adjust.js';
import { curveLUT, labStats, dominantColors } from './pixel-ops.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
let state = clone(adjust.DEFAULTS);
let enabled = false;
let root, previewCanvas, previewInfo, curveCanvas, curveChannel = 'rgb';
let previewSource = null, previewFileKey = null, previewTimer = null, showOriginal = false;

const SLIDERS = [
  // [група, ключ, підпис, min, max, step, формат]
  ['light', 'temperature', 'Температура', -100, 100, 1, (v) => (v > 0 ? `+${v} тепліше` : v < 0 ? `${v} холодніше` : '0')],
  ['light', 'tint', 'Відтінок (зелений ↔ пурпуровий)', -100, 100, 1, (v) => String(v)],
  ['light', 'gamma', 'Гамма', 0.4, 2.5, 0.05, (v) => Number(v).toFixed(2)],
  ['light', 'highlights', 'Світлі тони', -100, 100, 1, (v) => String(v)],
  ['light', 'shadows', 'Тіні', -100, 100, 1, (v) => String(v)],
  ['light', 'autoLight', 'Автокорекція освітлення', 0, 100, 1, (v) => (v ? `${v}%` : 'вимк.')],
  ['detail', 'sharpness', 'Різкість', 0, 100, 1, (v) => (v ? `${v}%` : 'вимк.')],
  ['detail', 'denoise', 'Шумозаглушення', 0, 100, 1, (v) => (v ? `${v}%` : 'вимк.')],
];

const CURVE_PRESETS = {
  linear: { label: 'Лінійна', pts: [[0, 0], [255, 255]] },
  s: { label: 'S-контраст', pts: [[0, 0], [64, 48], [192, 208], [255, 255]] },
  fade: { label: 'Вицвілий', pts: [[0, 32], [128, 132], [255, 236]] },
  bright: { label: 'Яскравіше', pts: [[0, 0], [110, 140], [255, 255]] },
};

function sliderHtml([, key, label, min, max, step, fmt], value) {
  return `
    <div>
      <div class="flex justify-between items-center mb-1">
        <label for="v2adj-${key}" class="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">${label}</label>
        <span data-val="${key}" class="text-[11px] font-bold text-violet-600 dark:text-violet-400">${fmt(value)}</span>
      </div>
      <input type="range" id="v2adj-${key}" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${value}" class="${cls.range} h-1.5">
    </div>`;
}

function section(id, icon, title, body, open = false) {
  return `
    <details class="group/v2 border-t border-slate-100 dark:border-zinc-800/60 pt-3" data-sec="${id}" ${open ? 'open' : ''}>
      <summary class="flex items-center justify-between cursor-pointer select-none list-none text-xs font-bold text-slate-700 dark:text-zinc-300 hover:text-violet-600 dark:hover:text-violet-400 transition-colors">
        <span class="flex items-center gap-2"><i data-lucide="${icon}" class="w-3.5 h-3.5 text-violet-500"></i>${title}</span>
        <i data-lucide="chevron-down" class="w-4 h-4 transition-transform group-open/v2:rotate-180"></i>
      </summary>
      <div class="mt-3 space-y-3">${body}</div>
    </details>`;
}

function render() {
  const card = document.createElement('div');
  card.id = 'v2AdjustCard';
  card.className = 'bg-surface dark:bg-dark-surface rounded-[20px] md:rounded-[24px] p-5 md:p-6 shadow-soft dark:shadow-soft-dark border border-slate-200 dark:border-zinc-800 transition-colors';
  const selectCls = 'w-full h-[34px] bg-input dark:bg-dark-input border border-slate-300 dark:border-zinc-700 rounded-lg px-2.5 text-slate-800 dark:text-zinc-100 text-xs font-semibold appearance-none';
  card.innerHTML = `
    <h2 class="text-xs md:text-sm font-semibold text-slate-800 dark:text-zinc-200 uppercase tracking-wider mb-4 md:mb-5 flex items-center gap-2">
      <i data-lucide="wand-sparkles" class="w-4 h-4 text-violet-500"></i> Корекція 2.0 ✨
    </h2>
    <div class="flex items-start justify-between gap-3">
      <div class="flex flex-col">
        <span class="flex items-center text-sm font-semibold text-slate-800 dark:text-zinc-200">Розширена корекція
          <span class="tooltip-container"><i data-lucide="circle-help" class="w-3.5 h-3.5 text-slate-400 hover:text-violet-500 transition-colors"></i>
            <span class="tooltip-text whitespace-normal w-56">Криві, температура, тіні/світла, різкість, шумозаглушення, текстури, перспектива, якісний ресайз і перенесення палітри з референсу. Застосовується до фото (відео не змінюється).</span></span>
        </span>
        <span class="text-[10px] md:text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Колір, світло, деталі, текстури, геометрія</span>
      </div>
      <input type="checkbox" id="v2AdjustEnable" class="toggle-switch mt-1" aria-label="Увімкнути розширену корекцію">
    </div>
    <div id="v2AdjustBody" class="hidden mt-4 space-y-3">
      <div class="rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 v2-checker relative">
        <canvas id="v2AdjPreview" class="block w-full h-auto" width="320" height="200" aria-label="Попередній перегляд корекції"></canvas>
        <div id="v2AdjPreviewEmpty" class="absolute inset-0 flex items-center justify-center text-center p-4 text-[11px] font-semibold text-slate-500 dark:text-zinc-400 bg-white/80 dark:bg-zinc-900/80">Додайте фото, щоб побачити попередній перегляд</div>
      </div>
      <div class="flex items-center justify-between gap-2">
        <span id="v2AdjPreviewInfo" class="${cls.muted} truncate"></span>
        <button type="button" id="v2AdjHold" class="${cls.btnGhost} shrink-0" title="Утримуйте, щоб побачити оригінал"><i data-lucide="eye" class="w-3.5 h-3.5"></i> Оригінал</button>
      </div>
      <div class="flex gap-2">
        <select id="v2AdjPreset" class="${selectCls}" aria-label="Пресети корекції"><option value="">Пресети…</option></select>
        <button type="button" id="v2AdjDelPreset" class="${cls.btnIcon} border border-slate-200 dark:border-zinc-700" title="Видалити пресет"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        <button type="button" id="v2AdjReset" class="${cls.btnIcon} border border-slate-200 dark:border-zinc-700" title="Скинути все"><i data-lucide="rotate-ccw" class="w-4 h-4"></i></button>
      </div>
      <div class="flex gap-2">
        <input type="text" id="v2AdjPresetName" maxlength="40" placeholder="Назва нового пресету" class="${cls.input} h-[34px] text-xs" aria-label="Назва пресету">
        <button type="button" id="v2AdjSavePreset" class="${cls.btnSecondary} shrink-0" title="Зберегти поточні налаштування як пресет"><i data-lucide="save" class="w-4 h-4"></i> Зберегти</button>
      </div>
      ${section('light', 'sun', 'Світло і колір', SLIDERS.filter((s) => s[0] === 'light').map((s) => sliderHtml(s, state[s[1]])).join(''), true)}
      ${section('curves', 'spline', 'RGB-криві', `
        <div class="flex gap-1.5 flex-wrap" id="v2CurveChannels">
          ${['rgb', 'r', 'g', 'b'].map((c) => `<button type="button" data-ch="${c}" class="${c === 'rgb' ? cls.chipActive : cls.chip}">${c === 'rgb' ? 'RGB' : c.toUpperCase()}</button>`).join('')}
        </div>
        <canvas id="v2CurveCanvas" width="256" height="256" class="w-full max-w-[240px] aspect-square mx-auto block rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 touch-none cursor-crosshair" aria-label="Редактор кривих"></canvas>
        <p class="${cls.muted} text-center">Клік — додати точку, перетягніть, подвійний клік — видалити</p>
        <div class="flex gap-1.5 flex-wrap justify-center">${Object.entries(CURVE_PRESETS).map(([k, p]) => `<button type="button" data-curve-preset="${k}" class="${cls.chip} hover:border-violet-400">${p.label}</button>`).join('')}</div>`)}
      ${section('detail', 'scan', 'Деталі', SLIDERS.filter((s) => s[0] === 'detail').map((s) => sliderHtml(s, state[s[1]])).join(''))}
      ${section('texture', 'layers', 'Texture Studio', `
        <div><label class="${cls.label}">Текстура</label>
          <select id="v2TexType" class="${selectCls}"><option value="none">Без текстури</option>${Object.entries(adjust.TEXTURES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="${cls.label}">Змішування</label>
            <select id="v2TexBlend" class="${selectCls}"><option value="overlay">Перекриття</option><option value="soft-light">М'яке світло</option><option value="multiply">Множення</option><option value="screen">Екран</option></select></div>
          <div><label class="${cls.label}">Масштаб</label>
            <select id="v2TexScale" class="${selectCls}"><option value="0.5">Дрібний</option><option value="1" selected>Звичайний</option><option value="2">Великий</option></select></div>
        </div>
        ${sliderHtml(['', 'texIntensity', 'Інтенсивність', 0, 100, 1, (v) => `${v}%`], state.texture.intensity)}`)}
      ${section('geometry', 'move-3d', 'Геометрія і розмір', `
        ${sliderHtml(['', 'perspV', 'Перспектива: вертикалі', -30, 30, 1, (v) => String(v)], 0)}
        ${sliderHtml(['', 'perspH', 'Перспектива: горизонталі', -30, 30, 1, (v) => String(v)], 0)}
        <div><label class="${cls.label}">Advanced Resize</label>
          <select id="v2ResizeMode" class="${selectCls}">
            <option value="off">Не змінювати розмір</option><option value="percent">Масштаб у відсотках</option><option value="long">Довга сторона, px</option><option value="fit">Вписати в ширину × висоту</option>
          </select></div>
        <div id="v2ResizeVals" class="hidden grid grid-cols-2 gap-2">
          <input type="number" id="v2ResizeValue" class="${cls.input} h-[34px] text-xs" min="1" max="16384" value="100" aria-label="Значення">
          <input type="number" id="v2ResizeW" class="${cls.input} h-[34px] text-xs hidden" min="16" max="16384" value="1080" aria-label="Ширина">
          <input type="number" id="v2ResizeH" class="${cls.input} h-[34px] text-xs hidden" min="16" max="16384" value="1080" aria-label="Висота">
          <select id="v2ResizeAlgo" class="${selectCls}" aria-label="Алгоритм">
            <option value="lanczos">Lanczos3 (найчіткіше)</option><option value="bicubic">Bicubic</option><option value="bilinear">Bilinear</option><option value="nearest">Піксельний (nearest)</option>
          </select>
        </div>
        <p class="${cls.muted}">Без вибору тут роздільність і пропорції фото не змінюються.</p>`)}
      ${section('alpha', 'square-dashed', 'Прозорість', `
        <div class="flex items-center justify-between gap-3">
          <label for="v2FlattenColor" class="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">Фон під прозорістю (для JPEG)</label>
          <div class="flex items-center gap-1.5">
            <button type="button" data-flat="#ffffff" class="w-5 h-5 rounded-full ring-1 ring-slate-300 dark:ring-zinc-600 bg-white" title="Білий"></button>
            <button type="button" data-flat="#000000" class="w-5 h-5 rounded-full ring-1 ring-slate-300 dark:ring-zinc-600 bg-black" title="Чорний"></button>
            <input type="color" id="v2FlattenColor" value="#ffffff" class="w-7 h-7 rounded cursor-pointer bg-transparent border-0 p-0">
          </div>
        </div>
        ${sliderHtml(['', 'edgeThreshold', 'Чистка напівпрозорих країв', 0, 120, 1, (v) => (v ? String(v) : 'вимк.')], 0)}
        <p class="${cls.muted}">PNG і WebP зберігають прозорість. У JPEG прозорі ділянки заповнюються вибраним кольором.</p>`)}
      ${section('reference', 'palette', 'Референс і палітра', `
        <label class="${cls.btnSecondary} w-full cursor-pointer"><i data-lucide="image-up" class="w-4 h-4"></i> Завантажити референс
          <input type="file" id="v2RefFile" accept="image/*" class="hidden"></label>
        <div id="v2RefBox" class="hidden space-y-2">
          <div class="flex items-center gap-3">
            <img id="v2RefThumb" alt="Референс" class="w-14 h-14 object-cover rounded-lg border border-slate-200 dark:border-zinc-700">
            <div class="flex-1 min-w-0"><div id="v2RefSwatches" class="flex flex-wrap gap-1"></div>
              <button type="button" id="v2RefClear" class="${cls.btnGhost} mt-1 px-0"><i data-lucide="x" class="w-3 h-3"></i> Прибрати</button></div>
          </div>
          ${sliderHtml(['', 'refStrength', 'Перенесення палітри', 0, 100, 1, (v) => `${v}%`], 0)}
        </div>
        <p class="${cls.muted}">Колірна статистика референсу (Lab) переноситься на ваші фото. Референс нікуди не завантажується.</p>`)}
      ${section('background', 'scissors', 'Обробка фону', `
        <p class="${cls.text} text-xs leading-relaxed">Видалення або заміна фону працює в розділі <b>AI Лаб</b> (локальна нейромережа, завантажується лише при відкритті).</p>
        <button type="button" id="v2OpenAiLab" class="${cls.btnSecondary} w-full"><i data-lucide="cpu" class="w-4 h-4"></i> Відкрити AI Лаб</button>`)}
    </div>`;
  return card;
}

// ---------------------------------------------------------------- Стан ↔ UI
function readControls() {
  const v = (id) => root.querySelector(`#${id}`);
  for (const s of SLIDERS) state[s[1]] = Number(v(`v2adj-${s[1]}`).value);
  state.texture = { type: v('v2TexType').value, blend: v('v2TexBlend').value, scale: Number(v('v2TexScale').value), intensity: Number(v('v2adj-texIntensity').value) };
  state.perspective = { v: Number(v('v2adj-perspV').value), h: Number(v('v2adj-perspH').value) };
  state.resize = { mode: v('v2ResizeMode').value, value: Number(v('v2ResizeValue').value), w: Number(v('v2ResizeW').value), h: Number(v('v2ResizeH').value), algo: v('v2ResizeAlgo').value };
  state.transparency = { flattenColor: v('v2FlattenColor').value, edgeThreshold: Number(v('v2adj-edgeThreshold').value) };
  state.reference.strength = Number(v('v2adj-refStrength').value);
}

function writeControls() {
  const v = (id) => root.querySelector(`#${id}`);
  for (const s of SLIDERS) { v(`v2adj-${s[1]}`).value = state[s[1]]; }
  v('v2TexType').value = state.texture.type; v('v2TexBlend').value = state.texture.blend; v('v2TexScale').value = String(state.texture.scale);
  v('v2adj-texIntensity').value = state.texture.intensity;
  v('v2adj-perspV').value = state.perspective.v; v('v2adj-perspH').value = state.perspective.h;
  v('v2ResizeMode').value = state.resize.mode; v('v2ResizeValue').value = state.resize.value; v('v2ResizeW').value = state.resize.w; v('v2ResizeH').value = state.resize.h; v('v2ResizeAlgo').value = state.resize.algo;
  v('v2FlattenColor').value = state.transparency.flattenColor; v('v2adj-edgeThreshold').value = state.transparency.edgeThreshold;
  v('v2adj-refStrength').value = state.reference.strength;
  updateLabels(); updateResizeFields(); drawCurve();
}

function updateLabels() {
  const fmts = Object.fromEntries(SLIDERS.map((s) => [s[1], s[6]]));
  Object.assign(fmts, {
    texIntensity: (x) => `${x}%`, perspV: String, perspH: String, edgeThreshold: (x) => (Number(x) ? String(x) : 'вимк.'), refStrength: (x) => `${x}%`,
  });
  root.querySelectorAll('[data-val]').forEach((el) => {
    const key = el.dataset.val;
    const input = root.querySelector(`#v2adj-${key}`);
    if (input && fmts[key]) el.textContent = fmts[key](Number(input.value));
  });
}

function updateResizeFields() {
  const mode = root.querySelector('#v2ResizeMode').value;
  const box = root.querySelector('#v2ResizeVals');
  box.classList.toggle('hidden', mode === 'off');
  const val = root.querySelector('#v2ResizeValue'), w = root.querySelector('#v2ResizeW'), h = root.querySelector('#v2ResizeH');
  val.classList.toggle('hidden', mode === 'fit');
  w.classList.toggle('hidden', mode !== 'fit'); h.classList.toggle('hidden', mode !== 'fit');
  box.classList.toggle('grid-cols-3', mode === 'fit'); box.classList.toggle('grid-cols-2', mode !== 'fit');
  val.placeholder = mode === 'percent' ? '%' : 'px';
}

// ---------------------------------------------------------------- Редактор кривих
let drag = null;
function curvePts() { return state.curves[curveChannel]; }
function drawCurve() {
  if (!curveCanvas) return;
  const x = curveCanvas.getContext('2d');
  const dark = document.documentElement.classList.contains('dark');
  x.clearRect(0, 0, 256, 256);
  x.strokeStyle = dark ? '#3f3f46' : '#e2e8f0'; x.lineWidth = 1;
  for (let i = 64; i < 256; i += 64) { x.beginPath(); x.moveTo(i + 0.5, 0); x.lineTo(i + 0.5, 256); x.moveTo(0, i + 0.5); x.lineTo(256, i + 0.5); x.stroke(); }
  x.strokeStyle = dark ? '#52525b' : '#cbd5e1'; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(0, 256); x.lineTo(256, 0); x.stroke(); x.setLineDash([]);
  const color = { rgb: dark ? '#e4e4e7' : '#18181b', r: '#ef4444', g: '#22c55e', b: '#3b82f6' }[curveChannel];
  const lut = curveLUT(curvePts());
  x.strokeStyle = color; x.lineWidth = 2; x.beginPath();
  for (let i = 0; i < 256; i++) { const yy = 255 - lut[i]; i ? x.lineTo(i, yy) : x.moveTo(i, yy); }
  x.stroke();
  for (const [px, py] of curvePts()) { x.fillStyle = '#8b5cf6'; x.beginPath(); x.arc(px, 255 - py, 5, 0, Math.PI * 2); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.stroke(); }
}
function curvePos(e) {
  const r = curveCanvas.getBoundingClientRect();
  return [Math.round(((e.clientX - r.left) / r.width) * 255), Math.round(255 - ((e.clientY - r.top) / r.height) * 255)];
}
function nearestPoint(pos) {
  const pts = curvePts(); let best = -1, bd = 14 * 14;
  pts.forEach(([px, py], i) => { const d = (px - pos[0]) ** 2 + (py - pos[1]) ** 2; if (d < bd) { bd = d; best = i; } });
  return best;
}
function bindCurve() {
  curveCanvas.addEventListener('pointerdown', (e) => {
    const pos = curvePos(e); let i = nearestPoint(pos);
    const pts = curvePts();
    if (i < 0) { pts.push([Math.min(254, Math.max(1, pos[0])), Math.min(255, Math.max(0, pos[1]))]); pts.sort((a, b) => a[0] - b[0]); i = nearestPoint(pos); }
    drag = i; curveCanvas.setPointerCapture(e.pointerId); drawCurve(); schedulePreview();
  });
  curveCanvas.addEventListener('pointermove', (e) => {
    if (drag == null || drag < 0) return;
    const pts = curvePts(); const [x, y] = curvePos(e);
    const isEnd = drag === 0 || drag === pts.length - 1;
    const minX = drag === 0 ? 0 : pts[drag - 1][0] + 1, maxX = drag === pts.length - 1 ? 255 : pts[drag + 1][0] - 1;
    pts[drag] = [isEnd ? pts[drag][0] : Math.min(maxX, Math.max(minX, x)), Math.min(255, Math.max(0, y))];
    drawCurve(); schedulePreview();
  });
  const end = () => { drag = null; };
  curveCanvas.addEventListener('pointerup', end); curveCanvas.addEventListener('pointercancel', end);
  curveCanvas.addEventListener('dblclick', (e) => {
    const i = nearestPoint(curvePos(e)); const pts = curvePts();
    if (i > 0 && i < pts.length - 1) { pts.splice(i, 1); drawCurve(); schedulePreview(); }
  });
}

// ---------------------------------------------------------------- Попередній перегляд
function firstImageFile() {
  try { return (typeof selectedFiles !== 'undefined' ? selectedFiles : []).find((f) => f.type.startsWith('image/')) || null; } catch (e) { return null; } // eslint-disable-line no-undef
}
async function ensurePreviewSource() {
  const f = firstImageFile();
  const key = f ? `${f.name}:${f.size}:${f.lastModified}` : null;
  if (key === previewFileKey) return previewSource;
  previewFileKey = key; previewSource = null;
  if (!f) return null;
  try {
    const bmp = await loadImage(f);
    const W = bmp.width || bmp.naturalWidth, H = bmp.height || bmp.naturalHeight;
    const k = Math.min(1, 480 / Math.max(W, H));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    previewSource = { canvas: c, name: f.name, W, H };
  } catch (e) { previewSource = null; }
  return previewSource;
}
function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(updatePreview, 180); }
async function updatePreview() {
  if (!enabled || !previewCanvas) return;
  readControls();
  const src = await ensurePreviewSource();
  const empty = root.querySelector('#v2AdjPreviewEmpty');
  empty.classList.toggle('hidden', !!src);
  if (!src) { previewInfo.textContent = ''; return; }
  let out = src.canvas;
  if (!showOriginal) {
    // Розмір прев'ю не змінюємо (ресайз впливає лише на вихідний файл); масштаб перспективи/текстури — як у виході
    const s = clone(state); s.resize = { mode: 'off' };
    try { out = await adjust.apply(src.canvas, s); } catch (e) { console.error(e); }
  }
  previewCanvas.width = out.width; previewCanvas.height = out.height;
  previewCanvas.getContext('2d').clearRect(0, 0, out.width, out.height);
  previewCanvas.getContext('2d').drawImage(out, 0, 0);
  const [tw, th] = adjust.ops.targetSize(src.W, src.H, state.resize);
  previewInfo.textContent = `${src.name} · ${src.W}×${src.H}${state.resize.mode !== 'off' ? ` → ${tw}×${th}` : ''}${showOriginal ? ' · оригінал' : ''}`;
}

// ---------------------------------------------------------------- Референс
async function loadReference(file) {
  try {
    const bmp = await loadImage(file);
    const W = bmp.width || bmp.naturalWidth, H = bmp.height || bmp.naturalHeight;
    const k = Math.min(1, 400 / Math.max(W, H));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, c.width, c.height);
    const img = x.getImageData(0, 0, c.width, c.height);
    state.reference.stats = labStats(img);
    const colors = dominantColors(img, 6);
    root.querySelector('#v2RefThumb').src = c.toDataURL('image/jpeg', 0.8);
    root.querySelector('#v2RefSwatches').innerHTML = colors.map((cc) => `<span class="w-6 h-6 rounded-md ring-1 ring-black/10" style="background:${cc.hex}" title="${cc.hex} · ${Math.round(cc.share * 100)}%"></span>`).join('');
    root.querySelector('#v2RefBox').classList.remove('hidden');
    if (!Number(root.querySelector('#v2adj-refStrength').value)) { root.querySelector('#v2adj-refStrength').value = 60; }
    updateLabels(); schedulePreview();
  } catch (e) { toast('Не вдалося прочитати референс: ' + e.message, 'warning'); }
}

// ---------------------------------------------------------------- Пресети (IndexedDB)
async function loadPresets() {
  const presets = (await store.get('adjust:presets', {})) || {};
  const sel = root.querySelector('#v2AdjPreset');
  sel.innerHTML = '<option value="">Пресети…</option>' + Object.keys(presets).sort().map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
  return presets;
}

// ---------------------------------------------------------------- Публічне API
export function getSettings() {
  if (!enabled) return null;
  readControls();
  const s = clone(state);
  s.flattenColor = s.transparency.flattenColor;
  return s;
}

export function mount() {
  const col = document.querySelector('#panel-creatives .lg\\:col-span-4');
  if (!col || document.getElementById('v2AdjustCard')) return;
  root = render();
  col.appendChild(root);
  previewCanvas = root.querySelector('#v2AdjPreview');
  previewInfo = root.querySelector('#v2AdjPreviewInfo');
  curveCanvas = root.querySelector('#v2CurveCanvas');
  bindCurve();
  root.querySelector('#v2AdjustEnable').addEventListener('change', (e) => {
    enabled = e.target.checked;
    const body = root.querySelector('#v2AdjustBody');
    body.classList.toggle('hidden', !enabled);
    if (enabled) { body.classList.add('animate-[fadeIn_0.3s_ease-out]'); drawCurve(); schedulePreview(); }
  });
  root.addEventListener('input', (e) => { if (e.target.matches('input, select')) { updateLabels(); schedulePreview(); } });
  root.addEventListener('change', (e) => { if (e.target.id === 'v2ResizeMode') updateResizeFields(); if (e.target.matches('select, input[type=color]')) schedulePreview(); });
  root.querySelector('#v2CurveChannels').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ch]'); if (!b) return;
    curveChannel = b.dataset.ch;
    root.querySelectorAll('#v2CurveChannels [data-ch]').forEach((x) => { x.className = x.dataset.ch === curveChannel ? cls.chipActive : cls.chip; });
    drawCurve();
  });
  root.querySelectorAll('[data-curve-preset]').forEach((b) => b.addEventListener('click', () => {
    state.curves[curveChannel] = clone(CURVE_PRESETS[b.dataset.curvePreset].pts); drawCurve(); schedulePreview();
  }));
  root.querySelectorAll('[data-flat]').forEach((b) => b.addEventListener('click', () => { root.querySelector('#v2FlattenColor').value = b.dataset.flat; schedulePreview(); }));
  root.querySelector('#v2RefFile').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) loadReference(f); e.target.value = ''; });
  root.querySelector('#v2RefClear').addEventListener('click', () => { state.reference = { stats: null, strength: 0 }; root.querySelector('#v2adj-refStrength').value = 0; root.querySelector('#v2RefBox').classList.add('hidden'); updateLabels(); schedulePreview(); });
  const hold = root.querySelector('#v2AdjHold');
  const on = () => { showOriginal = true; updatePreview(); }, off = () => { if (showOriginal) { showOriginal = false; updatePreview(); } };
  hold.addEventListener('pointerdown', on); hold.addEventListener('pointerup', off); hold.addEventListener('pointerleave', off); hold.addEventListener('pointercancel', off);
  root.querySelector('#v2AdjReset').addEventListener('click', () => { const ref = state.reference; state = clone(adjust.DEFAULTS); state.reference = { stats: ref.stats, strength: 0 }; writeControls(); schedulePreview(); });
  root.querySelector('#v2AdjSavePreset').addEventListener('click', async () => {
    const nameInput = root.querySelector('#v2AdjPresetName');
    const name = nameInput.value || '';
    if (!name.trim()) { toast('Введіть назву пресету', 'warning'); nameInput.focus(); return; }
    nameInput.value = '';
    readControls();
    const presets = (await store.get('adjust:presets', {})) || {};
    const s = clone(state); s.reference = { stats: state.reference.stats, strength: state.reference.strength };
    presets[name.trim()] = s;
    await store.set('adjust:presets', presets);
    await loadPresets(); root.querySelector('#v2AdjPreset').value = name.trim();
    toast(`Пресет «${name.trim()}» збережено`);
  });
  root.querySelector('#v2AdjPreset').addEventListener('change', async (e) => {
    const presets = (await store.get('adjust:presets', {})) || {};
    const p = presets[e.target.value]; if (!p) return;
    state = { ...clone(adjust.DEFAULTS), ...clone(p) }; writeControls(); schedulePreview();
  });
  root.querySelector('#v2AdjDelPreset').addEventListener('click', async () => {
    const sel = root.querySelector('#v2AdjPreset'); if (!sel.value) return;
    const presets = (await store.get('adjust:presets', {})) || {};
    delete presets[sel.value]; await store.set('adjust:presets', presets); await loadPresets();
  });
  root.querySelector('#v2OpenAiLab').addEventListener('click', () => window.TopUniqV2 && window.TopUniqV2.activate('ai'));
  // Оновлення прев'ю при зміні списку файлів (існуючий список рендериться в #fileList)
  const list = document.getElementById('fileList');
  if (list) new MutationObserver(() => { if (enabled) schedulePreview(); }).observe(list, { childList: true });
  new MutationObserver(() => drawCurve()).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  updateResizeFields(); updateLabels(); loadPresets(); refreshIcons();
}

/** Для тестів: встановити стан програмно (як користувач через UI). */
export function _setState(patch) { state = { ...state, ...clone(patch) }; if (root) writeControls(); schedulePreview(); }
