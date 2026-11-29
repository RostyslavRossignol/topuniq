// TopUniq 2.0 — спільний локальний AI-рушій.
// Нейромережі працюють на комп'ютері користувача: Transformers.js (ONNX Runtime Web: WebGPU або WASM)
// в окремому воркері та Tesseract.js для OCR. Жодних зовнішніх AI API, зображення й тексти нікуди не відправляються.
// Бібліотеки та ваги моделей завантажуються лише під час першого запуску відповідного інструмента.
import {
  MODELS, TESSERACT, RUNTIME_MB, LANGS, PARAPHRASE_LANGS, TRANSFORMERS_VERSION,
  translationRoute, pickVariant, weightUrls, variantMB, modelUrl,
} from './models.js';

export { MODELS, TESSERACT, LANGS, PARAPHRASE_LANGS, TRANSFORMERS_VERSION, translationRoute };

const PREF_KEY = 'topuniq-ai-device';
const RUNTIME_FLAG = 'topuniq-ai-runtime';
const OCR_FLAG = 'topuniq-ai-ocr-langs';
const CACHE_NAME = 'transformers-cache';

// Обмеження розміру входу (пікселі), щоб не вичерпати пам'ять і не чекати годинами
export const LIMITS = {
  maxPixels: 40e6, // загальне обмеження для будь-якого зображення
  // CPU (1 потік): Swin2SR ×2 ≈ 5 тис. px/с, ×4 і відновлення ≈ 1 тис. px/с — ліміти тримають час у межах кількох хвилин
  upscale: { 2: { webgpu: 2.5e6, wasm: 1.0e6 }, 4: { webgpu: 0.6e6, wasm: 0.25e6 } },
  restore: { webgpu: 1.0e6, wasm: 0.3e6 },
  segmentSide: 1024, // сегментація працює на копії до 1024 px по довшій стороні
  textChars: 6000,
};

const lsGet = (k, d = null) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } };

function abortError() {
  const e = new Error('Операцію скасовано.');
  e.name = 'AbortError';
  return e;
}

// ---------------------------------------------------------------- Можливості пристрою
let capsPromise = null;
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

function detectBase() {
  if (capsPromise) return capsPromise;
  capsPromise = (async () => {
    let webgpu = false;
    let fp16 = false;
    let gpuName = null;
    try {
      if (navigator.gpu) {
        const adapter = await Promise.race([
          navigator.gpu.requestAdapter(),
          new Promise((r) => setTimeout(() => r(null), 4000)),
        ]);
        if (adapter) {
          webgpu = true;
          fp16 = adapter.features.has('shader-f16');
          let info = adapter.info || null;
          if (!info && typeof adapter.requestAdapterInfo === 'function') { try { info = await adapter.requestAdapterInfo(); } catch (e) { /* ignore */ } }
          if (info) gpuName = [info.vendor, info.architecture, info.description].filter(Boolean).join(' · ') || null;
        }
      }
    } catch (e) { /* WebGPU недоступний */ }
    let wasm = false;
    let simd = false;
    try {
      wasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
      simd = wasm && WebAssembly.validate(SIMD_TEST);
    } catch (e) { /* ignore */ }
    const threads = !!(self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined');
    const memoryGB = typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null;
    return {
      webgpu, wasm: wasm && simd, threads, memoryGB, fp16, gpuName, simd,
      cores: navigator.hardwareConcurrency || null,
      worker: typeof Worker !== 'undefined',
    };
  })();
  return capsPromise;
}

/** Можливості пристрою: { webgpu, wasm, threads, memoryGB, device, ... } */
export async function capabilities() {
  const c = await detectBase();
  const preferred = getPreferredDevice();
  const device = c.webgpu && preferred !== 'wasm' ? 'webgpu' : 'wasm';
  return { ...c, preferred, device, threadsCount: c.threads ? Math.max(1, Math.min(4, (c.cores || 2) - 1)) : 1 };
}

/** 'auto' | 'webgpu' | 'wasm' */
export function getPreferredDevice() {
  const v = lsGet(PREF_KEY, 'auto');
  return ['auto', 'webgpu', 'wasm'].includes(v) ? v : 'auto';
}

export async function setPreferredDevice(pref) {
  lsSet(PREF_KEY, ['webgpu', 'wasm'].includes(pref) ? pref : null);
  // Моделі, завантажені під інший пристрій, звільняємо
  await release();
}

async function ensureSupported() {
  const c = await capabilities();
  if (!c.worker) throw new Error('Ваш браузер не підтримує Web Workers — локальні нейромережі недоступні.');
  if (!c.wasm && !c.webgpu) throw new Error('Ваш браузер не підтримує WebAssembly SIMD і WebGPU — локальні нейромережі недоступні. Оновіть браузер (Chrome, Edge, Firefox або Safari останніх версій).');
  return c;
}

// ---------------------------------------------------------------- Воркер (Transformers.js)
let worker = null;
let seq = 0;
const pending = new Map();

function failAll(message, name) {
  for (const [, p] of pending) {
    const e = new Error(message);
    if (name) e.name = name;
    p.reject(e);
  }
  pending.clear();
}

function getWorker() {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module', name: 'topuniq-ai' });
  } catch (e) {
    worker = null;
    throw new Error('Браузер не підтримує модульні Web Workers — оновіть його, щоб користуватися локальними нейромережами.');
  }
  worker.addEventListener('message', (ev) => {
    const { id, type, data, message } = ev.data || {};
    const p = pending.get(id);
    if (!p) return;
    if (type === 'progress') { try { p.onProgress && p.onProgress(data); } catch (e) { /* ignore */ } return; }
    pending.delete(id);
    if (type === 'result') { if (p.model) lsSet(RUNTIME_FLAG, TRANSFORMERS_VERSION); p.resolve(data); return; }
    const err = new Error(message || 'Невідома помилка нейромережі.');
    if (ev.data.gpuFail) err.gpuFail = ev.data.gpuFail;
    if (ev.data.fresh) err.fresh = true;
    p.reject(err);
  });
  worker.addEventListener('error', (ev) => {
    ev.preventDefault && ev.preventDefault();
    console.error('[AI] Помилка воркера:', ev.message || ev);
    failAll('Не вдалося запустити локальну нейромережу у фоновому потоці. Оновіть сторінку та спробуйте ще раз.');
    try { worker.terminate(); } catch (e) { /* ignore */ }
    worker = null;
  });
  return worker;
}

function callWorker(op, payload, { onProgress, signal, transfer = [] } = {}) {
  if (signal && signal.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const id = ++seq;
    let w;
    try { w = getWorker(); } catch (e) { reject(e); return; }
    let onAbort = null;
    const cleanup = () => { if (signal && onAbort) signal.removeEventListener('abort', onAbort); };
    pending.set(id, {
      resolve: (v) => { cleanup(); resolve(v); },
      reject: (e) => { cleanup(); reject(e); },
      onProgress,
      model: !['release', 'ping'].includes(op),
    });
    if (signal) {
      onAbort = () => cancel();
      signal.addEventListener('abort', onAbort, { once: true });
    }
    w.postMessage({ id, op, payload }, transfer);
  });
}

// Моделі, що дали збій на WebGPU в цій сесії сторінки (надалі — лише CPU)
const gpuBlocked = new Set();

function restartWorker(reason) {
  if (worker) { try { worker.terminate(); } catch (err) { /* ignore */ } worker = null; }
  failAll(reason);
}

/**
 * Виконує операцію у воркері з відновленням після збоїв (make() щоразу створює свіжий payload):
 *  - модель не впоралася на WebGPU → новий воркер, повтор цієї моделі на CPU (WASM);
 *  - збій купи WASM (нестача/фрагментація пам'яті після багатьох моделей) → новий воркер зі свіжою купою, один повтор.
 */
async function runOp(op, make, { onProgress, signal } = {}) {
  let freshUsed = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { payload, transfer } = make();
    try {
      return await callWorker(op, { ...payload, noGpu: [...gpuBlocked] }, { onProgress, signal, transfer });
    } catch (e) {
      if (e && e.gpuFail && !gpuBlocked.has(e.gpuFail)) {
        gpuBlocked.add(e.gpuFail);
        restartWorker('Операцію перервано через збій GPU. Спробуйте ще раз.');
        if (onProgress) onProgress({ stage: 'init', progress: 0, message: 'GPU не впорався — повторюємо на процесорі (WASM)…' });
        continue;
      }
      if (e && e.fresh && !freshUsed) {
        freshUsed = true;
        restartWorker('Операцію перервано через нестачу пам\'яті. Спробуйте ще раз.');
        if (onProgress) onProgress({ stage: 'init', progress: 0, message: 'Звільняємо пам\'ять і повторюємо…' });
        continue;
      }
      throw e;
    }
  }
  throw new Error('Не вдалося виконати операцію нейромережі.');
}

/** Скасовує всі поточні обчислення (зупиняє воркери; моделі перезавантажаться з кешу при наступному запуску). */
export function cancel() {
  if (worker) { try { worker.terminate(); } catch (e) { /* ignore */ } worker = null; }
  failAll('Операцію скасовано.', 'AbortError');
  if (tess.worker) {
    const w = tess.worker;
    tess.worker = null;
    tess.langs = null;
    try { Promise.resolve(w.terminate()).catch(() => {}); } catch (e) { /* ignore */ }
  }
  if (tess.reject) { const r = tess.reject; tess.reject = null; r(abortError()); }
}

/** Звільняє пам'ять (GPU/WASM): вивантажує всі моделі та воркери. Кеш завантажених ваг лишається. */
export async function release() {
  if (worker && !pending.size) {
    try { await callWorker('release', {}); } catch (e) { /* ignore */ }
  }
  if (worker) { try { worker.terminate(); } catch (e) { /* ignore */ } worker = null; }
  failAll('Операцію скасовано.', 'AbortError');
  if (tess.worker) { try { await tess.worker.terminate(); } catch (e) { /* ignore */ } tess.worker = null; tess.langs = null; }
}

// ---------------------------------------------------------------- Зображення
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** Будь-яке джерело → HTMLCanvasElement (з урахуванням EXIF-орієнтації для файлів). */
export async function sourceToCanvas(source) {
  if (!source) throw new Error('Не передано зображення.');
  let bmp = null;
  let w = 0;
  let h = 0;
  let draw = null;
  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    if (source.type && !/^image\//.test(source.type)) throw new Error(`Файл «${source.name || 'без назви'}» не є зображенням.`);
    try {
      bmp = await createImageBitmap(source, { imageOrientation: 'from-image' });
    } catch (e) {
      // Резервний шлях через <img> (наприклад, SVG)
      const url = URL.createObjectURL(source);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const c = makeCanvas(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(img, 0, 0);
        return c;
      } catch (e2) {
        throw new Error(`Не вдалося прочитати зображення «${source.name || 'файл'}» (пошкоджений або непідтримуваний формат).`);
      } finally { URL.revokeObjectURL(url); }
    }
    w = bmp.width; h = bmp.height; draw = bmp;
  } else if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
    return source;
  } else if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    if (!source.complete || !source.naturalWidth) { try { await source.decode(); } catch (e) { throw new Error('Зображення ще не завантажене або пошкоджене.'); } }
    w = source.naturalWidth; h = source.naturalHeight; draw = source;
  } else if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
    w = source.width; h = source.height; draw = source;
  } else if (typeof OffscreenCanvas !== 'undefined' && source instanceof OffscreenCanvas) {
    w = source.width; h = source.height; draw = source;
  } else if (typeof ImageData !== 'undefined' && source instanceof ImageData) {
    const c = makeCanvas(source.width, source.height);
    c.getContext('2d').putImageData(source, 0, 0);
    return c;
  } else {
    throw new Error('Непідтримуване джерело зображення (очікується файл, <img>, <canvas> або ImageBitmap).');
  }
  if (!w || !h) throw new Error('Зображення має нульовий розмір.');
  const c = makeCanvas(w, h);
  c.getContext('2d').drawImage(draw, 0, 0);
  if (bmp) bmp.close();
  return c;
}

function readPixels(canvas, maxSide) {
  let src = canvas;
  if (maxSide && Math.max(canvas.width, canvas.height) > maxSide) {
    const k = maxSide / Math.max(canvas.width, canvas.height);
    src = scaleCanvas(canvas, Math.max(1, Math.round(canvas.width * k)), Math.max(1, Math.round(canvas.height * k)));
  }
  const ctx = src.getContext('2d', { willReadFrequently: true });
  const id = ctx.getImageData(0, 0, src.width, src.height);
  let hasAlpha = false;
  const d = id.data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { hasAlpha = true; break; }
  return { data: d, width: src.width, height: src.height, hasAlpha };
}

/** Якісне масштабування canvas (поступове зменшення вдвічі для уникнення муару). */
function scaleCanvas(src, w, h) {
  let cur = src;
  while (cur.width / 2 >= w && cur.height / 2 >= h) {
    const half = makeCanvas(Math.max(w, Math.round(cur.width / 2)), Math.max(h, Math.round(cur.height / 2)));
    const x = half.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(cur, 0, 0, half.width, half.height);
    cur = half;
  }
  const out = makeCanvas(w, h);
  const x = out.getContext('2d');
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.drawImage(cur, 0, 0, w, h);
  return out;
}

function checkPixels(w, h, max, what) {
  if (w * h > max) {
    const mp = (max / 1e6).toFixed(1).replace(/\.0$/, '');
    throw new Error(`Зображення завелике для ${what}: ${w}×${h} (${(w * h / 1e6).toFixed(1)} Мп). Максимум — ${mp} Мп. Зменшіть зображення й спробуйте знову.`);
  }
}

function rgbaToCanvas(buffer, w, h) {
  const c = makeCanvas(w, h);
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buffer), w, h), 0, 0);
  return c;
}

function prefDevice() { return getPreferredDevice(); }

/** Можливості з урахуванням моделей, що вже не впоралися з WebGPU. */
function effCaps(c, key) { return gpuBlocked.has(key) ? { ...c, webgpu: false } : c; }

// ---------------------------------------------------------------- Видалення фону
/**
 * Видаляє фон. Повертає HTMLCanvasElement того ж розміру.
 * Додаткові опції: model: 'portrait' (MODNet — люди) | 'general' (U²-Net-p — головний об'єкт: товари, тварини, предмети),
 * background: 'transparent' | 'color' | 'blur', color, blur (px).
 */
export async function removeBackground(source, { onProgress, signal, model = 'portrait', background = 'transparent', color = '#ffffff', blur = 18 } = {}) {
  await ensureSupported();
  const canvas = await sourceToCanvas(source);
  checkPixels(canvas.width, canvas.height, LIMITS.maxPixels, 'видалення фону');
  const px = readPixels(canvas);
  const res = await runOp('matte', () => {
    const copy = new Uint8ClampedArray(px.data); // копія для кожної спроби: буфер передається воркеру
    return { payload: { rgba: copy.buffer, width: px.width, height: px.height, model, pref: prefDevice() }, transfer: [copy.buffer] };
  }, { onProgress, signal });
  const mask = new Uint8ClampedArray(res.mask);
  const out = new Uint8ClampedArray(px.data);
  for (let i = 0, j = 3; i < mask.length; i++, j += 4) out[j] = (out[j] * mask[i]) / 255;
  const cut = makeCanvas(px.width, px.height);
  cut.getContext('2d').putImageData(new ImageData(out, px.width, px.height), 0, 0);
  if (background === 'transparent') return cut;
  return composeBackground(canvas, cut, { background, color, blur });
}

/** Накладає вирізаний об'єкт на суцільний колір або розмите оригінальне тло. */
export function composeBackground(original, cutout, { background = 'color', color = '#ffffff', blur = 18 } = {}) {
  const w = cutout.width;
  const h = cutout.height;
  const c = makeCanvas(w, h);
  const x = c.getContext('2d');
  if (background === 'blur') {
    const r = Math.max(2, Math.round(blur * Math.max(w, h) / 1000));
    if ('filter' in x) {
      // Розширюємо краї, щоб розмиття не темнішало по периметру
      x.filter = `blur(${r}px)`;
      x.drawImage(original, -r * 2, -r * 2, w + r * 4, h + r * 4);
      x.filter = 'none';
    } else {
      const k = Math.max(4, r);
      const small = scaleCanvas(original, Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)));
      x.imageSmoothingQuality = 'high';
      x.drawImage(small, 0, 0, w, h);
    }
  } else {
    x.fillStyle = color || '#ffffff';
    x.fillRect(0, 0, w, h);
  }
  x.drawImage(cutout, 0, 0);
  return c;
}

// ---------------------------------------------------------------- Сегментація
const SEG_COLORS = ['#8b5cf6', '#ec4899', '#22c55e', '#f59e0b', '#06b6d4', '#ef4444', '#3b82f6', '#84cc16', '#f97316', '#14b8a6', '#a855f7', '#eab308'];
export { SEG_COLORS };

/** Сегментація об'єктів (DETR panoptic). → [{ label, score, mask: HTMLCanvasElement (біле = об'єкт) }] */
export async function segment(source, { onProgress, signal, threshold = 0.5 } = {}) {
  await ensureSupported();
  const canvas = await sourceToCanvas(source);
  checkPixels(canvas.width, canvas.height, LIMITS.maxPixels, 'сегментації');
  const px = readPixels(canvas, LIMITS.segmentSide);
  const res = await runOp('segment', () => {
    const copy = new Uint8ClampedArray(px.data); // копія для кожної спроби: буфер передається воркеру
    return { payload: { rgba: copy.buffer, width: px.width, height: px.height, threshold, pref: prefDevice() }, transfer: [copy.buffer] };
  }, { onProgress, signal });
  const { labelUk } = await import('./labels-uk.js');
  return res.segments.map((s) => {
    const m = new Uint8ClampedArray(s.mask);
    const rgba = new Uint8ClampedArray(m.length * 4);
    for (let i = 0, j = 0; i < m.length; i++, j += 4) { const v = m[i] > 127 ? 255 : 0; rgba[j] = v; rgba[j + 1] = v; rgba[j + 2] = v; rgba[j + 3] = 255; }
    let mask = rgbaToCanvas(rgba.buffer, s.width, s.height);
    if (s.width !== canvas.width || s.height !== canvas.height) mask = scaleCanvas(mask, canvas.width, canvas.height);
    const uk = labelUk('coco', s.label);
    return { label: uk || s.label, en: s.label, uk: uk || null, score: s.score, mask };
  });
}

// ---------------------------------------------------------------- Апскейл і відновлення
function mergeAlpha(outCanvas, srcCanvas) {
  // Масштабуємо альфа-канал оригіналу до розміру результату
  const a = scaleCanvas(srcCanvas, outCanvas.width, outCanvas.height);
  const ad = a.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, a.width, a.height).data;
  const ox = outCanvas.getContext('2d', { willReadFrequently: true });
  const od = ox.getImageData(0, 0, outCanvas.width, outCanvas.height);
  for (let i = 3; i < od.data.length; i += 4) od.data[i] = ad[i];
  ox.putImageData(od, 0, 0);
  return outCanvas;
}

async function runSR(source, { model, outScale, onProgress, signal, limit, what }) {
  const c = await ensureSupported();
  const canvas = await sourceToCanvas(source);
  const variant = pickVariant(model, effCaps(c, model), getPreferredDevice());
  const max = limit[variant.device] || limit.wasm;
  checkPixels(canvas.width, canvas.height, max, what);
  const px = readPixels(canvas);
  const res = await runOp('sr', () => {
    const copy = new Uint8ClampedArray(px.data); // копія для кожної спроби: буфер передається воркеру
    return { payload: { rgba: copy.buffer, width: px.width, height: px.height, model, outScale, pref: prefDevice() }, transfer: [copy.buffer] };
  }, { onProgress, signal });
  const out = rgbaToCanvas(res.rgba, res.width, res.height);
  if (px.hasAlpha) mergeAlpha(out, canvas);
  return out;
}

/** Збільшення роздільності нейромережею Swin2SR. scale: 2 | 4. */
export async function upscale(source, { scale = 2, onProgress, signal } = {}) {
  const s = Number(scale) === 4 ? 4 : 2;
  return runSR(source, { model: s === 4 ? 'sr4' : 'sr2', outScale: s, onProgress, signal, limit: LIMITS.upscale[s], what: `апскейлу ×${s}` });
}

/** Відновлення якості (артефакти JPEG, шум). Додаткова опція scale: 1 (як оригінал) | 2 | 4. */
export async function restore(source, { onProgress, signal, scale = 1 } = {}) {
  const s = [1, 2, 4].includes(Number(scale)) ? Number(scale) : 1;
  return runSR(source, { model: 'jpeg', outScale: s, onProgress, signal, limit: LIMITS.restore, what: 'відновлення якості' });
}

// ---------------------------------------------------------------- Аналіз вмісту
/** Аналіз вмісту: { caption: string|null, labels: [{ label, score, en, uk }] }. Опції: caption (true), topK (5). */
export async function describeImage(source, { onProgress, signal, caption = true, topK = 5 } = {}) {
  await ensureSupported();
  const canvas = await sourceToCanvas(source);
  checkPixels(canvas.width, canvas.height, LIMITS.maxPixels, 'аналізу');
  const px = readPixels(canvas, 1024);
  const res = await runOp('describe', () => {
    const copy = new Uint8ClampedArray(px.data); // копія для кожної спроби: буфер передається воркеру
    return { payload: { rgba: copy.buffer, width: px.width, height: px.height, caption, topK, pref: prefDevice() }, transfer: [copy.buffer] };
  }, { onProgress, signal });
  const { labelUk, imagenetShort } = await import('./labels-uk.js');
  const labels = res.labels.map((l) => {
    const uk = labelUk('imagenet', l.index);
    const en = imagenetShort(l.label);
    return { label: uk || en, score: l.score, en, uk: uk || null };
  });
  return { caption: res.caption, labels };
}

// ---------------------------------------------------------------- Текст
function checkText(text) {
  const t = String(text ?? '').trim();
  if (!t) throw new Error('Введіть текст.');
  if (t.length > LIMITS.textChars) throw new Error(`Текст задовгий: ${t.length} символів. Максимум — ${LIMITS.textChars}. Розбийте його на частини.`);
  return t;
}

/** Переклад тексту OPUS-MT (локально). from/to: uk, en, ru, pl, de, es, fr (pl — лише як вихідна мова). */
export async function translate(text, { from = 'uk', to = 'en', onProgress, signal } = {}) {
  await ensureSupported();
  const t = checkText(text);
  if (!LANGS[from] || !LANGS[to]) throw new Error('Непідтримувана мова перекладу.');
  if (from === to) return t;
  if (!translationRoute(from, to)) throw new Error(`Переклад ${LANGS[from]} → ${LANGS[to]} поки недоступний локально.`);
  const res = await runOp('translate', () => ({ payload: { text: t, from, to, pref: prefDevice() } }), { onProgress, signal });
  return res.text;
}

/** Перефразування: англійська — Flan-T5; інші мови — переклад → перефразування англійською → зворотний переклад. */
export async function paraphrase(text, { count = 3, lang = 'uk', onProgress, signal } = {}) {
  await ensureSupported();
  const t = checkText(text);
  if (!PARAPHRASE_LANGS.includes(lang)) throw new Error(`Перефразування для мови «${LANGS[lang] || lang}» недоступне.`);
  const res = await runOp('paraphrase', () => ({ payload: { text: t, lang, count: Math.max(1, Math.min(5, Number(count) || 3)), pref: prefDevice() } }), { onProgress, signal });
  return res.variants;
}

// ---------------------------------------------------------------- OCR (Tesseract.js)
const tess = { lib: null, worker: null, langs: null, psm: null, onProgress: null, reject: null };

function tessReport(m) {
  const p = tess.onProgress;
  if (!p || !m) return;
  const s = m.status || '';
  const prog = typeof m.progress === 'number' ? m.progress : 0;
  if (/loading tesseract core/.test(s)) p({ stage: 'download', progress: prog * 0.4, message: 'Завантаження рушія Tesseract…' });
  else if (/loading language/.test(s)) p({ stage: 'download', progress: 0.4 + prog * 0.6, message: 'Завантаження мовних даних OCR…' });
  else if (/initializ/.test(s)) p({ stage: 'init', progress: prog, message: 'Ініціалізація OCR…' });
  else if (/recognizing/.test(s)) p({ stage: 'run', progress: prog, message: `Розпізнавання тексту: ${Math.round(prog * 100)}%` });
}

async function getTesseract(langs) {
  if (tess.worker && tess.langs === langs) return tess.worker;
  if (!tess.lib) {
    tess.onProgress && tess.onProgress({ stage: 'download', progress: 0, message: 'Завантаження Tesseract.js…' });
    try {
      const mod = await import(TESSERACT.url);
      tess.lib = mod.default || mod;
    } catch (e) {
      throw new Error('Не вдалося завантажити бібліотеку Tesseract.js. Перевірте з\'єднання з інтернетом.');
    }
  }
  if (tess.worker) { try { await tess.worker.terminate(); } catch (e) { /* ignore */ } tess.worker = null; }
  const w = await tess.lib.createWorker(langs.split('+'), 1, {
    workerPath: TESSERACT.workerPath,
    corePath: TESSERACT.corePath,
    logger: tessReport,
    errorHandler: (e) => console.warn('[OCR]', e),
  });
  tess.worker = w;
  tess.langs = langs;
  tess.psm = null; // новий воркер — режим сегментації треба задати знову
  try {
    const prev = JSON.parse(lsGet(OCR_FLAG, '[]'));
    lsSet(OCR_FLAG, JSON.stringify([...new Set([...prev, ...langs.split('+')])]));
  } catch (e) { /* ignore */ }
  return w;
}

// Режими сегментації сторінки Tesseract, що не потребують даних OSD
const PSM_OK = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

/**
 * OCR: { text, confidence (0–100), words: [{ text, confidence, bbox: { x0, y0, x1, y1 } }] }
 * Додаткова опція psm — режим сегментації сторінки Tesseract (за замовчуванням 3 — автоматичний аналіз макета,
 * знаходить кілька блоків/рядків різного розміру; 6 — один блок тексту, 7 — один рядок, 11 — розріджений текст).
 */
export async function ocr(source, { langs = 'ukr+eng', psm = 3, onProgress, signal } = {}) {
  const c = await capabilities();
  if (!c.wasm) throw new Error('Ваш браузер не підтримує WebAssembly SIMD — розпізнавання тексту недоступне.');
  const L = String(langs || 'ukr+eng').split('+').filter((l) => /^[a-z_]{3,8}$/.test(l)).join('+') || 'ukr+eng';
  const mode = PSM_OK.includes(Number(psm)) ? Number(psm) : 3;
  if (signal && signal.aborted) throw abortError();
  const canvas = await sourceToCanvas(source);
  checkPixels(canvas.width, canvas.height, LIMITS.maxPixels, 'розпізнавання тексту');
  tess.onProgress = onProgress || null;
  const onAbort = () => cancel();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  try {
    const run = (async () => {
      const w = await getTesseract(L);
      if (tess.psm !== mode) {
        await w.setParameters({ tessedit_pageseg_mode: String(mode) });
        tess.psm = mode;
      }
      return w.recognize(canvas);
    })();
    run.catch(() => { /* після скасування воркер Tesseract може відхилити проміс пізніше */ });
    const aborted = new Promise((_, reject) => { tess.reject = reject; });
    const { data } = await Promise.race([run, aborted]);
    const words = (data.words || []).map((wd) => ({
      text: wd.text,
      confidence: wd.confidence,
      bbox: { x0: wd.bbox.x0, y0: wd.bbox.y0, x1: wd.bbox.x1, y1: wd.bbox.y1 },
    }));
    onProgress && onProgress({ stage: 'run', progress: 1, message: 'Текст розпізнано' });
    return { text: (data.text || '').replace(/\n{3,}/g, '\n\n').trim(), confidence: Math.round(data.confidence || 0), words };
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    const msg = String((e && e.message) || e || '');
    if (/fetch|network|Failed to load/i.test(msg)) throw new Error('Не вдалося завантажити дані OCR. Перевірте з\'єднання з інтернетом.');
    throw new Error(`Помилка розпізнавання тексту: ${msg.slice(0, 200)}`);
  } finally {
    tess.reject = null;
    tess.onProgress = null;
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

// ---------------------------------------------------------------- Інформація про інструменти та кеш
/** Список моделей інструмента з урахуванням опцій. */
export function toolModels(tool, opts = {}) {
  switch (tool) {
    case 'bg': return [opts.model === 'general' ? 'u2netp' : 'modnet'];
    case 'segment': return ['detr'];
    case 'upscale': return [Number(opts.scale) === 4 ? 'sr4' : 'sr2'];
    case 'restore': return ['jpeg'];
    case 'describe': return opts.caption === false ? ['convnext'] : ['convnext', 'caption'];
    case 'translate': return translationRoute(opts.from || 'uk', opts.to || 'en') || [];
    case 'paraphrase': {
      const l = opts.lang || 'uk';
      if (l === 'en') return ['flant5'];
      return [...(translationRoute(l, 'en') || []), 'flant5', ...(translationRoute('en', l) || [])];
    }
    default: return [];
  }
}

async function cacheHas(urls) {
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open(CACHE_NAME);
    for (const u of urls) if (!(await cache.match(u))) return false;
    return true;
  } catch (e) { return false; }
}

/**
 * Інформація для інтерфейсу: моделі, ліцензії, розмір завантаження, чи вже в кеші.
 * → { device, models: [{ key, id, name, license, url, mb, device, dtype, cached }], totalMB, downloadMB, runtimeMB, cached }
 */
export async function toolInfo(tool, opts = {}) {
  const c = await capabilities();
  if (tool === 'ocr') {
    const langs = String(opts.langs || 'ukr+eng').split('+');
    let have = [];
    try { have = JSON.parse(lsGet(OCR_FLAG, '[]')); } catch (e) { /* ignore */ }
    const cached = langs.every((l) => have.includes(l));
    const mb = +(TESSERACT.coreMB + langs.reduce((s, l) => s + ((TESSERACT.langs[l] && TESSERACT.langs[l].mb) || 2.5), 0)).toFixed(1);
    return {
      device: 'wasm',
      models: [{ key: 'tesseract', id: `tesseract.js@${TESSERACT.version}`, name: `Tesseract.js ${TESSERACT.version} (LSTM, ${langs.join('+')})`, license: TESSERACT.license, url: 'https://github.com/naptha/tesseract.js', mb, device: 'wasm', dtype: 'LSTM', cached }],
      totalMB: mb, downloadMB: cached ? 0 : mb, runtimeMB: 0, cached,
    };
  }
  const keys = toolModels(tool, opts);
  const models = [];
  for (const key of keys) {
    const v = pickVariant(key, effCaps(c, key), getPreferredDevice());
    const m = MODELS[key];
    models.push({ key, id: m.id, name: m.name, license: m.license, url: modelUrl(key), note: m.note || '', heavyOnCpu: !!m.heavyOnCpu, mb: variantMB(key, v), device: v.device, dtype: v.dtype, cached: await cacheHas(weightUrls(key, v)) });
  }
  const totalMB = +models.reduce((s, m) => s + m.mb, 0).toFixed(1);
  const downloadMB = +models.filter((m) => !m.cached).reduce((s, m) => s + m.mb, 0).toFixed(1);
  const runtimeMB = lsGet(RUNTIME_FLAG) === TRANSFORMERS_VERSION ? 0 : RUNTIME_MB;
  return { device: models.some((m) => m.device === 'webgpu') ? 'webgpu' : 'wasm', models, totalMB, downloadMB, runtimeMB, cached: models.length > 0 && models.every((m) => m.cached) };
}

/** Обсяг кешу моделей (МБ) і доступне місце. */
export async function cacheUsage() {
  let modelsMB = 0;
  let files = 0;
  try {
    if (typeof caches !== 'undefined' && (await caches.has(CACHE_NAME))) {
      const cache = await caches.open(CACHE_NAME);
      const reqs = await cache.keys();
      files = reqs.length;
      for (const r of reqs) {
        if (!/\.onnx$/.test(r.url)) continue;
        const resp = await cache.match(r);
        const len = resp && Number(resp.headers.get('content-length'));
        if (len) modelsMB += len / 1048576;
      }
    }
  } catch (e) { /* ignore */ }
  let quotaMB = null;
  let usageMB = null;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      quotaMB = e.quota ? e.quota / 1048576 : null;
      usageMB = e.usage ? e.usage / 1048576 : null;
    }
  } catch (e) { /* ignore */ }
  return { modelsMB: +modelsMB.toFixed(1), files, quotaMB, usageMB };
}

/** Видаляє завантажені ваги моделей із кешу браузера. */
export async function clearModelCache() {
  await release();
  try { if (typeof caches !== 'undefined') await caches.delete(CACHE_NAME); } catch (e) { /* ignore */ }
  // Мовні дані Tesseract зберігаються в IndexedDB «keyval-store» (ключі *.traineddata)
  try {
    if (indexedDB.databases) {
      const dbs = await indexedDB.databases();
      if (dbs.some((d) => d.name === 'keyval-store')) {
        await new Promise((resolve) => {
          const req = indexedDB.open('keyval-store');
          req.onsuccess = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('keyval')) { db.close(); return resolve(); }
            const t = db.transaction('keyval', 'readwrite');
            const st = t.objectStore('keyval');
            const kr = st.getAllKeys();
            kr.onsuccess = () => { for (const k of kr.result || []) if (/\.traineddata$/.test(String(k))) st.delete(k); };
            t.oncomplete = () => { db.close(); resolve(); };
            t.onerror = () => { db.close(); resolve(); };
          };
          req.onerror = () => resolve();
        });
      }
    }
  } catch (e) { /* ignore */ }
  lsSet(OCR_FLAG, null);
  lsSet(RUNTIME_FLAG, null);
}
