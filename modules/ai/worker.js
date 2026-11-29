// TopUniq 2.0 — воркер локальних нейромереж (Transformers.js + ONNX Runtime Web).
// Працює в окремому потоці, щоб інтерфейс не зависав. Дані користувача не залишають браузер:
// з мережі завантажуються лише ваги моделей (Hugging Face) та сама бібліотека (jsDelivr).
import { TRANSFORMERS_URL, MODELS, pickVariant, variantMB, translationRoute } from './models.js';

let T = null;
let caps = null;
let runtimeWarm = false;
const loaded = new Map(); // ключ -> { pipe, mb, used }
const gpuBroken = new Set(); // моделі, які не запрацювали на WebGPU у цій сесії
const MAX_MODELS = 3;
const MAX_MB = 700;

const MB = 1048576;
const fmtMB = (b) => (b / MB).toFixed(b >= 100 * MB ? 0 : 1);

// ---------------------------------------------------------------- Інфраструктура
async function detectCaps() {
  if (caps) return caps;
  let webgpu = false;
  let fp16 = false;
  try {
    if (self.navigator && navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) { webgpu = true; fp16 = adapter.features.has('shader-f16'); }
    }
  } catch (e) { /* WebGPU недоступний */ }
  caps = { webgpu, fp16 };
  return caps;
}

async function lib(report) {
  if (T) return T;
  report({ stage: 'download', progress: 0, message: 'Завантаження бібліотеки Transformers.js…' });
  try {
    T = await import(TRANSFORMERS_URL);
  } catch (e) {
    throw new Error('Не вдалося завантажити бібліотеку Transformers.js. Перевірте з\'єднання з інтернетом.');
  }
  T.env.allowLocalModels = false;
  T.env.allowRemoteModels = true;
  T.env.useBrowserCache = true;
  const onnx = T.env.backends && T.env.backends.onnx;
  if (onnx && onnx.wasm) {
    // Без cross-origin isolation SharedArrayBuffer недоступний → лише 1 потік.
    onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  }
  if (onnx && onnx.logLevel !== undefined) onnx.logLevel = 'error';
  return T;
}

// Збої купи WASM: числовий код винятку ONNX Runtime (зазвичай bad_alloc), нестача пам'яті, аварійне завершення.
// Після них стан рушія ненадійний — головний потік перезапускає воркер (свіжа купа) і повторює операцію.
const HEAP_RE = /^\d+$|out of memory|Array buffer allocation failed|bad_alloc|memory access out of bounds|RangeError.*(Invalid typed array length|allocation)|Cannot enlarge memory|OOM|Aborted\(|unreachable/i;

function friendlyError(e) {
  const msg = String((e && e.message) || e || '').trim();
  if (HEAP_RE.test(msg)) {
    const err = new Error('Недостатньо пам\'яті для цієї операції. Спробуйте менше зображення, натисніть «Звільнити пам\'ять» або закрийте інші вкладки.');
    err.fresh = true;
    return err;
  }
  if (/Failed to fetch|NetworkError|network error|Load failed|net::ERR_|ERR_NETWORK|ERR_CONNECTION/i.test(msg)) {
    return new Error('Не вдалося завантажити файли моделі. Перевірте з\'єднання з інтернетом і спробуйте ще раз.');
  }
  if (/QuotaExceeded/i.test(msg)) return new Error('Недостатньо місця в сховищі браузера для кешу моделей. Очистіть кеш моделей і спробуйте знову.');
  return new Error(`Помилка нейромережі: ${msg.slice(0, 300)}`);
}

async function evict(incomingMB) {
  const entries = [...loaded.entries()].sort((a, b) => a[1].used - b[1].used);
  let total = entries.reduce((s, [, e]) => s + e.mb, 0) + incomingMB;
  while (entries.length && (entries.length >= MAX_MODELS || total > MAX_MB)) {
    const [k, e] = entries.shift();
    loaded.delete(k);
    total -= e.mb;
    try { await e.pipe.dispose(); } catch (err) { /* ignore */ }
  }
}

async function disposeAll() {
  const all = [...loaded.values()];
  loaded.clear();
  for (const e of all) { try { await e.pipe.dispose(); } catch (err) { /* ignore */ } }
}

/** Завантажує (або бере з пам'яті) pipeline для моделі з урахуванням пристрою. */
async function getPipeline(key, pref, report) {
  const c = await detectCaps();
  const effCaps = gpuBroken.has(key) ? { ...c, webgpu: false } : c;
  const variant = pickVariant(key, effCaps, pref);
  if (!variant) throw new Error('Ця модель потребує WebGPU, а він недоступний у вашому браузері.');
  const m = MODELS[key];
  const id = `${key}|${variant.device}|${variant.dtype}`;
  const hit = loaded.get(id);
  if (hit) { hit.used = performance.now(); return { pipe: hit.pipe, variant }; }

  const mb = variantMB(key, variant);
  await evict(mb);
  const { pipeline } = await lib(report);
  const totalBytes = mb * MB;
  const perFile = new Map();
  let lastPost = 0;
  let initPosted = false;
  const deviceName = variant.device === 'webgpu' ? 'GPU (WebGPU)' : 'CPU (WASM)';
  const postInit = () => {
    if (initPosted) return;
    initPosted = true;
    report({
      stage: 'init', progress: 0.5,
      message: runtimeWarm ? `Ініціалізація моделі ${m.name} на ${deviceName}…` : `Ініціалізація ${m.name} на ${deviceName} (перший запуск: рушій ONNX Runtime ~22 МБ)…`,
    });
  };
  report({ stage: 'download', progress: 0, message: `Підготовка моделі ${m.name}…` });
  const progress_callback = (d) => {
    if (!d || !d.file) return;
    if (d.status === 'progress') {
      perFile.set(d.file, d.loaded || 0);
      const now = performance.now();
      if (now - lastPost < 150) return;
      lastPost = now;
      let sum = 0;
      for (const v of perFile.values()) sum += v;
      report({
        stage: 'download',
        progress: Math.min(0.995, sum / totalBytes),
        message: `Завантаження ${m.name}: ${fmtMB(Math.min(sum, totalBytes))} / ${fmtMB(totalBytes)} МБ`,
      });
    } else if (d.status === 'done' && /\.onnx$/.test(d.file)) {
      const onnxFiles = variant.files.length;
      const doneOnnx = [...perFile.keys()].filter((f) => /\.onnx$/.test(f)).length;
      if (doneOnnx >= onnxFiles) postInit();
    }
  };
  let pipe;
  const options = { device: variant.device, dtype: variant.dtype, progress_callback, session_options: { logSeverityLevel: 3 } };
  try {
    if (m.task === 'raw') {
      // «Сирий» ONNX без готового pipeline (власний препроцесинг) — обгортка з тим самим інтерфейсом dispose()
      const model = await T.AutoModel.from_pretrained(m.id, options);
      pipe = { model, dispose: () => model.dispose() };
    } else {
      pipe = await pipeline(m.task, m.id, options);
    }
  } catch (e) {
    if (variant.device === 'webgpu') throw gpuFailure(key, e);
    throw friendlyError(e);
  }
  runtimeWarm = true;
  report({ stage: 'init', progress: 1, message: `Модель ${m.name} готова (${deviceName})` });
  loaded.set(id, { pipe, mb, used: performance.now() });
  return { pipe, variant };
}

/**
 * Збій WebGPU (непідтримуване ядро, ліміти пристрою, втрата пристрою). Повтор у цьому ж воркері ненадійний:
 * після помилки WebGPU-ядра стан ONNX Runtime може бути зіпсований. Тому рушій у головному потоці
 * перезапускає воркер і повторює операцію з цією моделлю на CPU (WASM).
 */
function gpuFailure(key, e) {
  console.warn(`[AI] WebGPU не впорався з моделлю ${key}:`, e);
  const err = new Error(`GPU не впорався з моделлю ${MODELS[key].name}.`);
  err.gpuFail = key;
  return err;
}

/** Виконує fn(pipe); збій на WebGPU повідомляє рушію для повтору на CPU. */
async function withModel(key, pref, report, fn) {
  const { pipe, variant } = await getPipeline(key, pref, report);
  try {
    return await fn(pipe, variant);
  } catch (e) {
    if (variant.device === 'webgpu') throw gpuFailure(key, e);
    throw friendlyError(e);
  }
}

// ---------------------------------------------------------------- Робота із зображеннями
/** RGBA → RGB (прозорість змішується з білим тлом, як бачить людина на світлому фоні). */
function toRGB(rgba, w, h) {
  const n = w * h;
  const out = new Uint8ClampedArray(n * 3);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const k = i * 4;
    const a = rgba[k + 3];
    if (a === 255) { out[j] = rgba[k]; out[j + 1] = rgba[k + 1]; out[j + 2] = rgba[k + 2]; }
    else {
      const f = a / 255;
      out[j] = rgba[k] * f + 255 * (1 - f);
      out[j + 1] = rgba[k + 1] * f + 255 * (1 - f);
      out[j + 2] = rgba[k + 2] * f + 255 * (1 - f);
    }
  }
  return out;
}

function rawImage(rgb, w, h) { return new T.RawImage(rgb, w, h, 3); }

function crop3(rgb, w, x0, y0, cw, ch) {
  const out = new Uint8ClampedArray(cw * ch * 3);
  for (let y = 0; y < ch; y++) {
    const src = ((y0 + y) * w + x0) * 3;
    out.set(rgb.subarray(src, src + cw * 3), y * cw * 3);
  }
  return out;
}

const yieldNow = () => new Promise((r) => setTimeout(r, 0));

/**
 * Суперроздільність Swin2SR тайлами з перекриттям (щоб не вичерпати пам'ять на великих зображеннях).
 * outScale < scale моделі → результат кожного тайла зменшується боксовим фільтром (для відновлення якості).
 */
async function superResolve({ rgba, width: w, height: h, model, outScale, pref }, report) {
  await lib(report);
  const m = MODELS[model];
  const s = m.scale;
  const os = outScale || s;
  if (s % os !== 0) throw new Error('Непідтримуваний масштаб результату.');
  const f = s / os; // коефіцієнт боксового зменшення
  const rgb = toRGB(new Uint8ClampedArray(rgba), w, h);
  const OW = w * os;
  const OH = h * os;
  const out = new Uint8ClampedArray(OW * OH * 4);
  return withModel(model, pref, report, async (pipe, variant) => {
    const tile = variant.device === 'webgpu' ? 256 : 128;
    const pad = 12;
    const tx = Math.ceil(w / tile);
    const ty = Math.ceil(h / tile);
    const total = tx * ty;
    let done = 0;
    const t0 = performance.now();
    report({ stage: 'run', progress: 0, message: `Обробка: тайл 0 / ${total}` });
    for (let iy = 0; iy < ty; iy++) {
      for (let ix = 0; ix < tx; ix++) {
        const x0 = ix * tile, y0 = iy * tile;
        const x1 = Math.min(w, x0 + tile), y1 = Math.min(h, y0 + tile);
        const ex0 = Math.max(0, x0 - pad), ey0 = Math.max(0, y0 - pad);
        const ex1 = Math.min(w, x1 + pad), ey1 = Math.min(h, y1 + pad);
        const ew = ex1 - ex0, eh = ey1 - ey0;
        const res = await pipe(rawImage(crop3(rgb, w, ex0, ey0, ew, eh), ew, eh));
        const rw = res.width, rc = res.channels, rd = res.data;
        // Копіюємо центральну частину тайла у результат (зі зменшенням f×f, якщо потрібно)
        const ox = (x0 - ex0) * s, oy = (y0 - ey0) * s;
        const cw = (x1 - x0) * os, ch = (y1 - y0) * os;
        for (let y = 0; y < ch; y++) {
          let di = ((y0 * os + y) * OW + x0 * os) * 4;
          for (let x = 0; x < cw; x++, di += 4) {
            if (f === 1) {
              const si = ((oy + y) * rw + ox + x) * rc;
              out[di] = rd[si]; out[di + 1] = rd[si + 1]; out[di + 2] = rd[si + 2];
            } else {
              let r = 0, g = 0, b = 0;
              for (let yy = 0; yy < f; yy++) {
                let si = ((oy + y * f + yy) * rw + ox + x * f) * rc;
                for (let xx = 0; xx < f; xx++, si += rc) { r += rd[si]; g += rd[si + 1]; b += rd[si + 2]; }
              }
              const n = f * f;
              out[di] = r / n; out[di + 1] = g / n; out[di + 2] = b / n;
            }
            out[di + 3] = 255;
          }
        }
        done++;
        const el = (performance.now() - t0) / 1000;
        const eta = done < total ? Math.round((el / done) * (total - done)) : 0;
        report({ stage: 'run', progress: done / total, message: `Обробка: тайл ${done} / ${total}${eta > 2 ? ` · залишилось ~${eta} с` : ''}` });
        await yieldNow();
      }
    }
    return { result: { rgba: out.buffer, width: OW, height: OH, device: variant.device }, transfer: [out.buffer] };
  });
}

/**
 * Маска головного об'єкта моделлю U²-Net (як у rembg): вхід S×S з розтягуванням, нормалізація ImageNet,
 * вихід d0 (ймовірності) → min-max нормалізація → маска S×S → масштаб до оригіналу.
 */
async function salientMask(model, cfg, img) {
  const S = cfg.input;
  const small = await img.resize(S, S);
  const src = small.data;
  const ch = small.channels;
  const plane = S * S;
  const data = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) data[c * plane + i] = (src[i * ch + c] / 255 - cfg.mean[c]) / cfg.std[c];
  }
  const session = model.sessions.model;
  const inputName = session.inputNames[0];
  const out = await model({ [inputName]: new T.Tensor('float32', data, [1, 3, S, S]) });
  const first = out[session.outputNames[0]] || Object.values(out)[0];
  const pred = first.data;
  let mi = Infinity;
  let ma = -Infinity;
  for (let i = 0; i < plane; i++) { const v = pred[i]; if (v < mi) mi = v; if (v > ma) ma = v; }
  const range = ma - mi || 1;
  const m8 = new Uint8ClampedArray(plane);
  for (let i = 0; i < plane; i++) m8[i] = ((pred[i] - mi) / range) * 255;
  return new T.RawImage(m8, S, S, 1).resize(img.width, img.height);
}

async function matte({ rgba, width: w, height: h, model, pref }, report) {
  await lib(report);
  const key = model === 'general' ? 'u2netp' : 'modnet';
  const img = rawImage(toRGB(new Uint8ClampedArray(rgba), w, h), w, h);
  return withModel(key, pref, report, async (pipe, variant) => {
    report({ stage: 'run', progress: 0.1, message: 'Виділяємо об\'єкт…' });
    const mask = key === 'u2netp' ? await salientMask(pipe.model, MODELS[key], img) : (await pipe(img))[0].mask;
    let data = mask.data;
    if (mask.width !== w || mask.height !== h || mask.channels !== 1) {
      const fixed = await mask.resize(w, h);
      data = fixed.channels === 1 ? fixed.data : fixed.grayscale().data;
    }
    const buf = new Uint8ClampedArray(data).buffer;
    report({ stage: 'run', progress: 1, message: 'Маску отримано' });
    return { result: { mask: buf, width: w, height: h, device: variant.device }, transfer: [buf] };
  });
}

async function segment({ rgba, width: w, height: h, threshold, pref }, report) {
  await lib(report);
  const img = rawImage(toRGB(new Uint8ClampedArray(rgba), w, h), w, h);
  return withModel('detr', pref, report, async (pipe, variant) => {
    report({ stage: 'run', progress: 0.1, message: 'Шукаємо об\'єкти…' });
    // «Речові» класи COCO (небо, трава, стіна…) зливаємо в один сегмент на клас
    const id2label = (pipe.model && pipe.model.config && pipe.model.config.id2label) || {};
    const fuse = new Set(Object.keys(id2label).map(Number).filter((i) => i >= 92 && !/^LABEL_|^N\/A$/.test(id2label[i])));
    const out = await pipe(img, { threshold: threshold ?? 0.5, label_ids_to_fuse: fuse });
    const segments = [];
    const transfer = [];
    for (const s of out) {
      if (!s.label || /^LABEL_|^N\/A$/.test(s.label)) continue;
      const buf = new Uint8ClampedArray(s.mask.data).buffer;
      transfer.push(buf);
      segments.push({ label: s.label, score: s.score, mask: buf, width: s.mask.width, height: s.mask.height });
    }
    report({ stage: 'run', progress: 1, message: `Знайдено сегментів: ${segments.length}` });
    return { result: { segments, device: variant.device }, transfer };
  });
}

async function describe({ rgba, width: w, height: h, caption, topK, pref }, report) {
  await lib(report);
  const img = rawImage(toRGB(new Uint8ClampedArray(rgba), w, h), w, h);
  const labels = await withModel('convnext', pref, report, async (pipe) => {
    report({ stage: 'run', progress: 0.2, message: 'Класифікуємо вміст…' });
    const res = await pipe(img, { top_k: topK || 5 });
    const l2i = (pipe.model && pipe.model.config && pipe.model.config.label2id) || {};
    return res.map((r) => ({ label: r.label, score: r.score, index: l2i[r.label] ?? null }));
  });
  let text = null;
  if (caption) {
    text = await withModel('caption', pref, report, async (pipe) => {
      report({ stage: 'run', progress: 0.6, message: 'Складаємо опис зображення…' });
      const res = await pipe(img, { max_new_tokens: 32 });
      const t = (res && res[0] && res[0].generated_text) || '';
      return t.trim().replace(/\s+/g, ' ') || null;
    });
  }
  report({ stage: 'run', progress: 1, message: 'Аналіз завершено' });
  return { result: { caption: text, labels } };
}

// ---------------------------------------------------------------- Текст
/** Ділить текст на шматки ≤ max символів, зберігаючи абзаци. Повертає [{ text, sep }] */
function chunkText(text, max = 380) {
  const parts = [];
  const paras = text.split(/(\n+)/);
  for (const p of paras) {
    if (/^\n+$/.test(p)) { if (parts.length) parts[parts.length - 1].sep += p; else parts.push({ text: '', sep: p }); continue; }
    if (!p.trim()) { if (parts.length) parts[parts.length - 1].sep += p; continue; }
    const sentences = p.match(/[^.!?…]+(?:[.!?…]+["»”)']*|$)\s*/g) || [p];
    let cur = '';
    for (const s of sentences) {
      if ((cur + s).length > max && cur) { parts.push({ text: cur.trim(), sep: ' ' }); cur = ''; }
      if (s.length > max) {
        // Дуже довге речення без розділових знаків — ріжемо по словах
        const words = s.split(/(\s+)/);
        for (const wd of words) {
          if ((cur + wd).length > max && cur) { parts.push({ text: cur.trim(), sep: ' ' }); cur = ''; }
          cur += wd;
        }
      } else cur += s;
    }
    if (cur.trim()) parts.push({ text: cur.trim(), sep: '' });
  }
  return parts;
}

async function translateHop(key, chunks, pref, report, base, span, sample = false) {
  return withModel(key, pref, report, async (pipe) => {
    const out = [];
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (!c.text) { out.push(c); continue; }
      const opts = { max_new_tokens: Math.min(512, Math.round(c.text.length * 1.2) + 32) };
      if (sample) Object.assign(opts, { do_sample: true, top_k: 8, temperature: 0.9 });
      const res = await pipe(c.text, opts);
      out.push({ text: ((res && res[0] && res[0].translation_text) || '').trim(), sep: c.sep });
      report({ stage: 'run', progress: base + span * ((i + 1) / chunks.length), message: `Переклад: ${i + 1} / ${chunks.length}` });
    }
    return out;
  });
}

const joinChunks = (chunks) => chunks.map((c) => c.text + c.sep).join('').trim();

async function translate({ text, from, to, pref }, report) {
  await lib(report);
  const route = translationRoute(from, to);
  if (!route) throw new Error('Цей напрямок перекладу поки не підтримується.');
  if (!route.length) return { result: { text } };
  let chunks = chunkText(text);
  for (let h = 0; h < route.length; h++) {
    chunks = await translateHop(route[h], chunks, pref, report, h / route.length, 1 / route.length);
  }
  return { result: { text: joinChunks(chunks) } };
}

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const STOP = new Set('a an the of to in on for and or but is are was were be been it its this that with as at by from we you they he she our your their i'.split(' '));
const words = (t) => new Set(norm(t).split(' ').filter((w) => w.length > 2 && !STOP.has(w)));

/** Наскільки кандидат близький за змістом до оригіналу (0..1): частка спільних значущих слів. */
function closeness(src, cand) {
  const a = words(src);
  const b = words(cand);
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const w of b) if (a.has(w)) common++;
  return common / Math.max(a.size, b.size);
}

async function paraphraseEn(sentences, count, pref, report, base, span) {
  // Для кожного речення генеруємо більше кандидатів, ніж потрібно (семплювання Flan-T5),
  // і відкидаємо «галюцинації»: занадто далекі за змістом, занадто короткі/довгі або майже ідентичні оригіналу.
  return withModel('flant5', pref, report, async (pipe) => {
    const variants = Array.from({ length: count }, () => []);
    const prompts = [
      (t) => `Paraphrase the following sentence: ${t}`,
      (t) => `Rewrite this sentence using different words: ${t}`,
      (t) => `Rephrase: ${t}`,
    ];
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i];
      if (!s.text) { for (const v of variants) v.push(s); continue; }
      const seen = new Set([norm(s.text)]);
      const cands = [];
      const budget = Math.max(6, count * 4);
      for (let attempt = 0; attempt < budget; attempt++) {
        const res = await pipe(prompts[attempt % prompts.length](s.text), {
          max_new_tokens: Math.min(256, Math.round(s.text.length / 2) + 24),
          do_sample: true, top_k: 30, temperature: 0.7, repetition_penalty: 1.15, no_repeat_ngram_size: 3,
        });
        const t = ((res && res[0] && res[0].generated_text) || '').trim();
        const n = norm(t);
        report({ stage: 'run', progress: base + span * ((i + (attempt + 1) / budget) / sentences.length), message: `Перефразування: речення ${i + 1} / ${sentences.length}` });
        if (!t || n.length < 3 || seen.has(n)) continue;
        seen.add(n);
        const sim = closeness(s.text, t);
        const ratio = t.length / s.text.length;
        if (sim < 0.25 || ratio < 0.45 || ratio > 2.2) continue;
        cands.push({ t, score: Math.abs(sim - 0.6) + (ratio < 0.7 ? 0.2 : 0) });
        if (cands.length >= count * 2) break;
      }
      cands.sort((a, b) => a.score - b.score);
      const got = cands.map((c) => c.t);
      for (let k = 0; k < count; k++) variants[k].push({ text: got[k] || got[k % Math.max(1, got.length)] || s.text, sep: s.sep });
    }
    return variants;
  });
}

async function paraphrase({ text, lang, count, pref }, report) {
  await lib(report);
  const n = Math.max(1, Math.min(5, count || 3));
  let chunks = chunkText(text, 300);
  const pivot = lang !== 'en';
  let enChunks = chunks;
  if (pivot) {
    const r1 = translationRoute(lang, 'en');
    const r2 = translationRoute('en', lang);
    if (!r1 || !r2) throw new Error('Для цієї мови перефразування недоступне.');
    for (let h = 0; h < r1.length; h++) enChunks = await translateHop(r1[h], enChunks, pref, report, 0.3 * h / r1.length, 0.3 / r1.length);
  }
  const enVariants = await paraphraseEn(enChunks, n, pref, report, pivot ? 0.3 : 0, pivot ? 0.4 : 1);
  let results = [];
  if (pivot) {
    const r2 = translationRoute('en', lang);
    for (let v = 0; v < enVariants.length; v++) {
      let ch = enVariants[v];
      for (let h = 0; h < r2.length; h++) ch = await translateHop(r2[h], ch, pref, report, 0.7 + 0.3 * (v / enVariants.length), 0.3 / enVariants.length / r2.length);
      results.push(joinChunks(ch));
    }
    // Додатковий варіант — зворотний переклад (lang → en → lang) без перефразування
    if (new Set(results.map(norm)).size < n) {
      let ch = enChunks;
      for (const k of translationRoute('en', lang)) ch = await translateHop(k, ch, pref, report, 0.99, 0.01);
      results.push(joinChunks(ch));
    }
  } else {
    results = enVariants.map(joinChunks);
  }
  const src = norm(text);
  const uniq = [];
  const seen = new Set([src]);
  for (const r of results) { const k = norm(r); if (r && !seen.has(k)) { seen.add(k); uniq.push(r); } }
  if (!uniq.length && results.length) uniq.push(results[0]);
  report({ stage: 'run', progress: 1, message: `Готово: варіантів — ${Math.min(n, uniq.length)}` });
  return { result: { variants: uniq.slice(0, n) } };
}

// ---------------------------------------------------------------- Протокол
const OPS = {
  sr: superResolve,
  matte,
  segment,
  describe,
  translate,
  paraphrase,
  async release() { await disposeAll(); return { result: { ok: true } }; },
  async ping() { return { result: { ok: true, caps: await detectCaps() } }; },
};

self.addEventListener('message', async (ev) => {
  const { id, op, payload } = ev.data || {};
  const fn = OPS[op];
  const report = (p) => self.postMessage({ id, type: 'progress', data: p });
  if (!fn) { self.postMessage({ id, type: 'error', message: `Невідома операція: ${op}` }); return; }
  // Моделі, які вже давали збій на WebGPU у цій сесії сторінки, запускаємо на CPU
  for (const k of (payload && payload.noGpu) || []) gpuBroken.add(k);
  try {
    const { result, transfer } = await fn(payload || {}, report);
    self.postMessage({ id, type: 'result', data: result }, transfer || []);
  } catch (e) {
    if (e && e.gpuFail) { self.postMessage({ id, type: 'error', message: e.message, gpuFail: e.gpuFail }); return; }
    console.warn('[AI воркер]', op, e);
    const fe = e && /^(Помилка|Не вдалося|Недостатньо|Операцію|Ця модель|Цей напрямок|Для цієї|Непідтримуваний)/.test(e.message) ? e : friendlyError(e);
    self.postMessage({ id, type: 'error', message: fe.message, fresh: !!fe.fresh });
  }
});
