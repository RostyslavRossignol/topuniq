// TopUniq 2.0 — «Корекція 2.0»: застосування розширених інструментів до кадру перед рамками/ресайзом.
// Викликається з processImage() лише якщо користувач увімкнув «Корекцію 2.0» (без неї вихід ідентичний v1).
import * as ops from './pixel-ops.js';

export const DEFAULTS = Object.freeze({
  temperature: 0, tint: 0, gamma: 1, highlights: 0, shadows: 0, autoLight: 0,
  curves: { rgb: [[0, 0], [255, 255]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 0], [255, 255]] },
  sharpness: 0, denoise: 0,
  texture: { type: 'none', intensity: 25, blend: 'overlay', scale: 1 },
  perspective: { v: 0, h: 0 },
  resize: { mode: 'off', value: 100, w: 1080, h: 1080, algo: 'lanczos' },
  transparency: { flattenColor: '#ffffff', edgeThreshold: 0 },
  reference: { stats: null, strength: 0 },
});

export function isIdentity(s) {
  if (!s) return true;
  return !ops.needsTone(s) && !s.highlights && !s.shadows && !s.autoLight && !s.sharpness && !s.denoise
    && (!s.texture || s.texture.type === 'none' || !s.texture.intensity)
    && (!s.perspective || (!s.perspective.v && !s.perspective.h))
    && (!s.resize || s.resize.mode === 'off')
    && (!s.transparency || !s.transparency.edgeThreshold)
    && (!s.reference || !s.reference.stats || !s.reference.strength);
}

// ---------------------------------------------------------------- Worker (з запасним виконанням у головному потоці)
let worker = null, workerBroken = false, seq = 0;
const pending = new Map();
function getWorker() {
  if (workerBroken) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./adjust-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { const p = pending.get(e.data.id); if (!p) return; pending.delete(e.data.id); e.data.ok ? p.resolve(e.data) : p.reject(new Error(e.data.error)); };
    worker.onerror = (e) => { workerBroken = true; for (const p of pending.values()) p.reject(new Error('Worker: ' + (e.message || 'помилка'))); pending.clear(); worker = null; };
  } catch (e) { workerBroken = true; worker = null; }
  return worker;
}

async function runPixels(imageData, settings) {
  const w = getWorker();
  const plain = JSON.parse(JSON.stringify(settings)); // без функцій/посилань
  if (w) {
    try {
      const id = ++seq;
      const res = await new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        const buf = imageData.data.buffer.slice(0);
        w.postMessage({ id, width: imageData.width, height: imageData.height, buffer: buf, settings: plain }, [buf]);
      });
      return { data: new Uint8ClampedArray(res.buffer), width: res.width, height: res.height };
    } catch (e) {
      console.warn('[Корекція 2.0] Worker недоступний, обробка в головному потоці:', e);
    }
  }
  const img = { data: new Uint8ClampedArray(imageData.data), width: imageData.width, height: imageData.height };
  return ops.processPixels(img, plain);
}

// ---------------------------------------------------------------- Текстури (процедурні, детерміновані)
const textureCache = new Map();
function rng(seed) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const TEXTURES = {
  paper: 'Папір', canvas: 'Полотно', film: 'Плівкове зерно', halftone: 'Растр (халфтон)', linen: 'Льон', concrete: 'Бетон',
};

function textureTile(type, scale) {
  const key = `${type}:${scale}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const S = 256;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  const rand = rng(type.length * 7919 + 17);
  const img = x.createImageData(S, S); const d = img.data;
  const set = (i, v) => { d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; };
  if (type === 'film' || type === 'concrete' || type === 'paper') {
    // багатооктавний value-noise
    const grid = (n) => { const g = new Float32Array((n + 1) * (n + 1)); for (let i = 0; i < g.length; i++) g[i] = rand(); return g; };
    const octaves = type === 'film' ? [[128, 1]] : type === 'paper' ? [[4, 0.35], [16, 0.3], [64, 0.2], [128, 0.15]] : [[8, 0.4], [32, 0.35], [128, 0.25]];
    const grids = octaves.map(([n]) => ({ n, g: grid(n) }));
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
      let v = 0;
      grids.forEach(({ n, g }, k) => {
        const fx = (xx / S) * n, fy = (y / S) * n, x0 = Math.floor(fx) % n, y0 = Math.floor(fy) % n, tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
        const at = (a, b) => g[(b % n) * (n + 1) + (a % n)];
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        v += ((at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy) * octaves[k][1];
      });
      if (type === 'film') v = rand() * 0.5 + v * 0.5;
      set((y * S + xx) * 4, Math.round(128 + (v - 0.5) * 200));
    }
    x.putImageData(img, 0, 0);
  } else if (type === 'canvas' || type === 'linen') {
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
      const per = type === 'canvas' ? 6 : 3;
      const weave = Math.sin((xx / per) * Math.PI) * Math.sin((y / per) * Math.PI);
      const fib = (rand() - 0.5) * (type === 'linen' ? 60 : 30);
      set((y * S + xx) * 4, Math.round(128 + weave * 50 + fib));
    }
    x.putImageData(img, 0, 0);
  } else if (type === 'halftone') {
    x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.fillStyle = '#000';
    const step = 8;
    for (let y = 0; y < S; y += step) for (let xx = 0; xx < S; xx += step) { x.beginPath(); x.arc(xx + step / 2, y + step / 2, step * 0.32, 0, Math.PI * 2); x.fill(); }
  }
  let tile = c;
  if (scale && scale !== 1) {
    const t = document.createElement('canvas'); t.width = Math.max(8, Math.round(S * scale)); t.height = t.width;
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); tile = t;
  }
  textureCache.set(key, tile);
  return tile;
}

function applyTexture(canvas, tex) {
  if (!tex || tex.type === 'none' || !tex.intensity) return;
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d');
  const layer = document.createElement('canvas'); layer.width = w; layer.height = h;
  const lx = layer.getContext('2d');
  lx.drawImage(canvas, 0, 0);
  lx.globalCompositeOperation = tex.blend || 'overlay';
  lx.globalAlpha = Math.min(1, tex.intensity / 100);
  lx.fillStyle = lx.createPattern(textureTile(tex.type, tex.scale || 1), 'repeat');
  lx.fillRect(0, 0, w, h);
  // зберігаємо альфу оригіналу (текстура не «зафарбовує» прозорі ділянки)
  lx.globalAlpha = 1; lx.globalCompositeOperation = 'destination-in';
  lx.drawImage(canvas, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(layer, 0, 0);
}

/**
 * Застосовує «Корекцію 2.0» до канвасу кадру. Повертає НОВИЙ канвас (розмір може змінитись лише через Advanced Resize).
 * @param {HTMLCanvasElement} src
 */
export async function apply(src, settings, { canvasOpts } = {}) {
  if (isIdentity(settings)) return src;
  const sctx = src.getContext('2d', canvasOpts);
  const imageData = sctx.getImageData(0, 0, src.width, src.height);
  const colorSpace = imageData.colorSpace || 'srgb';
  // Нелінійні алгоритми ресайзу (не Lanczos) виконує сам канвас; решта — у Worker
  const pre = settings.resize && settings.resize.mode !== 'off' && settings.resize.algo !== 'lanczos';
  const result = await runPixels(imageData, pre ? { ...settings, resize: { mode: 'off' } } : settings);
  let out = document.createElement('canvas');
  out.width = result.width; out.height = result.height;
  const octx = out.getContext('2d', canvasOpts);
  octx.putImageData(new ImageData(result.data, result.width, result.height, { colorSpace }), 0, 0);
  if (pre) {
    const [tw, th] = ops.targetSize(out.width, out.height, settings.resize);
    const r = document.createElement('canvas'); r.width = tw; r.height = th;
    const rctx = r.getContext('2d', canvasOpts);
    rctx.imageSmoothingEnabled = settings.resize.algo !== 'nearest';
    rctx.imageSmoothingQuality = settings.resize.algo === 'bicubic' ? 'high' : 'low';
    rctx.drawImage(out, 0, 0, tw, th);
    out = r;
  }
  applyTexture(out, settings.texture);
  return out;
}

export { ops };
