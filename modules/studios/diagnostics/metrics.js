// Діагностика: піксельні метрики — прозорість, гістограма/тон, різкість (дисперсія Лапласіана),
// SSIM/PSNR, теплова карта різниці, перцептивний хеш, WCAG-контраст. Усе локально, без бібліотек.

/** Малює джерело на canvas (з обмеженням кількості пікселів) і повертає пікселі RGBA. */
export function rasterize(source, maxPixels = 24e6, { width, height } = {}) {
  const sw = width || source.width; const sh = height || source.height;
  const scale = Math.min(1, Math.sqrt(maxPixels / (sw * sh)));
  const w = Math.max(1, Math.round(sw * scale)); const h = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  return { canvas, ctx, width: w, height: h, scale, data: img.data, imageData: img };
}

export function alphaStats(data) {
  let t = 0; let s = 0;
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i];
    if (a === 0) t++; else if (a < 255) s++;
  }
  const n = data.length / 4;
  return { transparentPct: (t / n) * 100, semiPct: (s / n) * 100, opaquePct: ((n - t - s) / n) * 100, anyTransparency: t + s > 0, pixels: n };
}

/** Гістограми R/G/B/Y + тонова статистика (ігнорує повністю прозорі пікселі). */
export function toneStats(data) {
  const r = new Uint32Array(256); const g = new Uint32Array(256); const b = new Uint32Array(256); const y = new Uint32Array(256);
  let n = 0; let sumY = 0; let sumY2 = 0; let sumS = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const R = data[i]; const G = data[i + 1]; const B = data[i + 2];
    r[R]++; g[G]++; b[B]++;
    const Y = (54 * R + 183 * G + 19 * B + 128) >> 8; // Rec.709 luma
    y[Y]++; sumY += Y; sumY2 += Y * Y;
    const mx = R > G ? (R > B ? R : B) : (G > B ? G : B);
    const mn = R < G ? (R < B ? R : B) : (G < B ? G : B);
    if (mx) sumS += (mx - mn) / mx;
    n++;
  }
  if (!n) return { empty: true, r, g, b, y, count: 0 };
  const mean = sumY / n;
  const std = Math.sqrt(Math.max(0, sumY2 / n - mean * mean));
  const pct = (q) => { let acc = 0; const target = q * n; for (let i = 0; i < 256; i++) { acc += y[i]; if (acc >= target) return i; } return 255; };
  const shadows = (y[0] + y[1] + y[2]) / n * 100;
  const highlights = (y[253] + y[254] + y[255]) / n * 100;
  const chClip = (h) => ({ low: h[0] / n * 100, high: h[255] / n * 100 });
  return {
    r, g, b, y, count: n,
    meanBrightness: mean, brightnessPct: (mean / 255) * 100, contrast: std,
    p1: pct(0.01), p99: pct(0.99), median: pct(0.5),
    clipShadowsPct: shadows, clipHighlightsPct: highlights,
    channelClip: { r: chClip(r), g: chClip(g), b: chClip(b) },
    saturationPct: (sumS / n) * 100,
  };
}

/** Сіра копія з довгою стороною targetLong (без збільшення). Повертає Float32Array 0..255. */
export function grayscale(source, targetLong = 1024, srcW = source.width, srcH = source.height) {
  const k = Math.min(1, targetLong / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * k)); const h = Math.max(1, Math.round(srcH * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // прозорість → білий фон (стабільніше для метрик)
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return { gray, width: w, height: h, rgba: d };
}

/** Дисперсія Лапласіана (ядро 3×3: 0 1 0 / 1 −4 1 / 0 1 0, межі — reflect-101 як у OpenCV). */
export function laplacianVarianceJs(gray, w, h) {
  if (w < 3 || h < 3) return 0;
  let sum = 0; let sum2 = 0;
  for (let y = 0; y < h; y++) {
    const ym = (y > 0 ? y - 1 : 1) * w; const yp = (y < h - 1 ? y + 1 : h - 2) * w; const yc = y * w;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 1; const xp = x < w - 1 ? x + 1 : w - 2;
      const v = gray[ym + x] + gray[yp + x] + gray[yc + xm] + gray[yc + xp] - 4 * gray[yc + x];
      sum += v; sum2 += v * v;
    }
  }
  const n = w * h; const mean = sum / n;
  return sum2 / n - mean * mean;
}

/**
 * Різкість найрізкішої зони: кадр ділиться на сітку 6×6, у кожній клітинці рахується дисперсія Лапласіана,
 * результат — середнє трьох найкращих клітинок. Не «карає» фото з розмитим фоном (боке) та однотонні макети.
 */
export function regionalSharpness(gray, w, h, grid = 6, top = 3) {
  if (w < grid * 3 || h < grid * 3) return { value: 0, best: null };
  const tiles = [];
  for (let ty = 0; ty < grid; ty++) {
    for (let tx = 0; tx < grid; tx++) {
      const x0 = Math.max(1, Math.floor((tx * w) / grid)); const x1 = Math.min(w - 1, Math.floor(((tx + 1) * w) / grid));
      const y0 = Math.max(1, Math.floor((ty * h) / grid)); const y1 = Math.min(h - 1, Math.floor(((ty + 1) * h) / grid));
      let s = 0; let s2 = 0; let n = 0;
      for (let y = y0; y < y1; y++) {
        const yc = y * w;
        for (let x = x0; x < x1; x++) {
          const v = gray[yc - w + x] + gray[yc + w + x] + gray[yc + x - 1] + gray[yc + x + 1] - 4 * gray[yc + x];
          s += v; s2 += v * v; n++;
        }
      }
      tiles.push({ v: n ? s2 / n - (s / n) ** 2 : 0, tx, ty });
    }
  }
  tiles.sort((a, z) => z.v - a.v);
  const k = Math.min(top, tiles.length);
  return { value: tiles.slice(0, k).reduce((acc, t) => acc + t.v, 0) / k, best: { x: tiles[0].tx / grid, y: tiles[0].ty / grid, size: 1 / grid } };
}

/**
 * Сила найрізкіших контурів: 99.8-й перцентиль |Лапласіана|. Дисперсія Лапласіана занижена для однотонних
 * макетів (мало деталей), тоді як чіткі контури там все одно дають великі |L|. Розмиття ж «гасить» обидві метрики.
 */
export function edgeStrength(gray, w, h, q = 0.998) {
  if (w < 3 || h < 3) return 0;
  const hist = new Uint32Array(1021);
  for (let y = 1; y < h - 1; y++) {
    const yc = y * w;
    for (let x = 1; x < w - 1; x++) {
      const v = Math.abs(gray[yc - w + x] + gray[yc + w + x] + gray[yc + x - 1] + gray[yc + x + 1] - 4 * gray[yc + x]);
      hist[Math.min(1020, Math.round(v))]++;
    }
  }
  const n = (w - 2) * (h - 2); const target = n * q;
  let acc = 0;
  for (let i = 0; i < hist.length; i++) { acc += hist[i]; if (acc >= target) return i; }
  return 1020;
}

export function laplacianVarianceCv(cv, gray, w, h) {
  const u8 = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) u8[i] = Math.round(gray[i]);
  let src; let dst; let mean; let std;
  try {
    src = cv.matFromArray(h, w, cv.CV_8UC1, u8);
    dst = new cv.Mat(); mean = new cv.Mat(); std = new cv.Mat();
    cv.Laplacian(src, dst, cv.CV_64F, 1, 1, 0, cv.BORDER_DEFAULT);
    cv.meanStdDev(dst, mean, std);
    const s = std.doubleAt(0, 0);
    return s * s;
  } finally {
    [src, dst, mean, std].forEach((m) => { try { m && m.delete(); } catch (e) { /* ignore */ } });
  }
}

// Пороги відкалібровано на фото (у т. ч. макро з розмитим фоном), графіці й тексті з розмиттям 1–3 px.
// Вердикт — за найрізкішою зоною (regionalSharpness), бо глобальна дисперсія занижена для боке та однотонних макетів.
export const SHARPNESS_THRESHOLDS = { blurry: 60, sharp: 500, edgeCrisp: 80, edgeSoft: 30 };
export function sharpnessVerdict(globalVar, region, edge) {
  const T = SHARPNESS_THRESHOLDS;
  if (edge < T.edgeSoft) return { key: 'blurry', text: 'розмите', level: 'err', note: 'навіть найчіткіші контури м’які' };
  if (region < T.blurry) return { key: 'blurry', text: 'розмите', level: 'err', note: 'немає жодної різкої зони' };
  const note = globalVar < T.blurry ? 'у кадрі є різка зона, а решта — розмитий фон або однотонні ділянки' : '';
  if (region >= T.sharp && edge >= T.edgeCrisp) return { key: 'sharp', text: 'різке', level: 'ok', note };
  return { key: 'normal', text: 'нормальне', level: 'warn', note };
}

// ---------------------------------------------------------------- SSIM / PSNR
function gaussianKernel(size = 11, sigma = 1.5) {
  const k = new Float32Array(size); const c = (size - 1) / 2; let s = 0;
  for (let i = 0; i < size; i++) { k[i] = Math.exp(-((i - c) ** 2) / (2 * sigma * sigma)); s += k[i]; }
  for (let i = 0; i < size; i++) k[i] /= s;
  return k;
}
function blurSep(src, w, h, k, tmp, out) {
  const r = (k.length - 1) / 2;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) { let xx = x + i; if (xx < 0) xx = 0; else if (xx >= w) xx = w - 1; acc += src[row + xx] * k[i + r]; }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) { let yy = y + i; if (yy < 0) yy = 0; else if (yy >= h) yy = h - 1; acc += tmp[yy * w + x] * k[i + r]; }
      out[y * w + x] = acc;
    }
  }
  return out;
}

/**
 * SSIM (Wang et al. 2004) на яскравості: гаусове вікно 11×11, σ = 1.5, K1 = 0.01, K2 = 0.03, L = 255.
 * Усереднення по «валідній» області (без 5-піксельної рамки), як в еталонній реалізації.
 */
export function ssim(a, b, w, h) {
  const n = w * h;
  let same = true;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) { same = false; break; }
  const k = gaussianKernel(11, 1.5);
  const tmp = new Float32Array(n);
  const mu1 = blurSep(a, w, h, k, tmp, new Float32Array(n));
  const mu2 = blurSep(b, w, h, k, tmp, new Float32Array(n));
  const prod = new Float32Array(n);
  for (let i = 0; i < n; i++) prod[i] = a[i] * a[i];
  const s11 = blurSep(prod, w, h, k, tmp, new Float32Array(n));
  for (let i = 0; i < n; i++) prod[i] = b[i] * b[i];
  const s22 = blurSep(prod, w, h, k, tmp, new Float32Array(n));
  for (let i = 0; i < n; i++) prod[i] = a[i] * b[i];
  const s12 = blurSep(prod, w, h, k, tmp, prod);
  const C1 = (0.01 * 255) ** 2; const C2 = (0.03 * 255) ** 2;
  const map = tmp; // повторно використовуємо буфер
  const m = w > 11 && h > 11 ? 5 : 0;
  let sum = 0; let cnt = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const m1 = mu1[i]; const m2 = mu2[i];
      const v1 = s11[i] - m1 * m1; const v2 = s22[i] - m2 * m2; const cov = s12[i] - m1 * m2;
      const s = ((2 * m1 * m2 + C1) * (2 * cov + C2)) / ((m1 * m1 + m2 * m2 + C1) * (v1 + v2 + C2));
      map[i] = s;
      if (x >= m && y >= m && x < w - m && y < h - m) { sum += s; cnt++; }
    }
  }
  return { value: same ? 1 : Math.min(1, sum / cnt), map, identical: same };
}

export function psnr(a, b) {
  let se = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; se += d * d; }
  const mse = se / a.length;
  return { mse, value: mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse) };
}

/** PSNR по RGB (прозорі пікселі накладено на білий). */
export function psnrRgb(da, db) {
  let se = 0; let n = 0;
  for (let i = 0; i < da.length; i += 4) {
    for (let c = 0; c < 3; c++) { const d = da[i + c] - db[i + c]; se += d * d; }
    n += 3;
  }
  const mse = se / n;
  return { mse, value: mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse) };
}

export function interpretSsim(v) {
  if (v >= 0.995) return { text: 'Практично ідентичні', level: 'info' };
  if (v >= 0.97) return { text: 'Дуже схожі — дрібні зміни', level: 'info' };
  if (v >= 0.9) return { text: 'Помітні локальні зміни', level: 'warn' };
  if (v >= 0.7) return { text: 'Суттєві відмінності', level: 'warn' };
  return { text: 'Різні зображення', level: 'err' };
}
export function interpretPsnr(v) {
  if (!Number.isFinite(v)) return { text: 'Пікселі ідентичні', level: 'info' };
  if (v >= 40) return { text: 'Різниця непомітна оку', level: 'info' };
  if (v >= 30) return { text: 'Незначна різниця', level: 'info' };
  if (v >= 20) return { text: 'Помітна різниця', level: 'warn' };
  return { text: 'Сильна різниця', level: 'err' };
}

/** Теплова карта різниці: незмінні ділянки — приглушений сірий, змінені — «гарячі» кольори. */
const STOPS = [[0, [76, 29, 149]], [0.35, [192, 38, 211]], [0.65, [244, 63, 94]], [0.85, [251, 146, 60]], [1, [254, 240, 138]]];
function heatColor(t) {
  for (let i = 1; i < STOPS.length; i++) {
    if (t <= STOPS[i][0]) {
      const [t0, c0] = STOPS[i - 1]; const [t1, c1] = STOPS[i];
      const f = (t - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return STOPS[STOPS.length - 1][1];
}
export function diffStats(da, db) {
  const n = da.length / 4;
  const diff = new Uint8Array(n);
  let changed = 0; let max = 0; let sum = 0;
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
    diff[j] = d; sum += d;
    if (d > max) max = d;
    if (d > 8) changed++;
  }
  return { diff, changedPct: (changed / n) * 100, maxDelta: max, meanDelta: sum / n };
}
export function renderHeatmap(canvas, diff, base, w, h, amp = 4) {
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const o = img.data;
  for (let j = 0, i = 0; j < diff.length; j++, i += 4) {
    const t = Math.min(1, (diff[j] * amp) / 255);
    const g = (0.2126 * base[i] + 0.7152 * base[i + 1] + 0.0722 * base[i + 2]) * 0.28 + 12;
    if (t < 0.03) { o[i] = g; o[i + 1] = g; o[i + 2] = g; } else {
      const c = heatColor(t);
      const a = Math.min(1, 0.35 + t);
      o[i] = g * (1 - a) + c[0] * a; o[i + 1] = g * (1 - a) + c[1] * a; o[i + 2] = g * (1 - a) + c[2] * a;
    }
    o[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
export const HEAT_GRADIENT_CSS = `linear-gradient(90deg, rgb(40,40,44), ${STOPS.map(([t, c]) => `rgb(${c.join(',')}) ${Math.round(t * 100)}%`).join(', ')})`;

// ---------------------------------------------------------------- Перцептивний хеш (pHash, 64 біти)
export function phash(source, srcW = source.width, srcH = source.height) {
  const { gray } = grayscaleExact(source, 32, 32, srcW, srcH);
  const N = 32; const dct = new Float32Array(64);
  const cos = new Float32Array(N * 8);
  for (let u = 0; u < 8; u++) for (let x = 0; x < N; x++) cos[u * N + x] = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N));
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let s = 0;
      for (let y = 0; y < N; y++) { const cy = cos[v * N + y]; for (let x = 0; x < N; x++) s += gray[y * N + x] * cos[u * N + x] * cy; }
      dct[v * 8 + u] = s;
    }
  }
  const vals = Array.from(dct).slice(1);
  const median = [...vals].sort((p, q) => p - q)[Math.floor(vals.length / 2)];
  let bits = '';
  for (let i = 0; i < 64; i++) bits += dct[i] > median ? '1' : '0';
  let hex = '';
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}
function grayscaleExact(source, w, h, srcW, srcH) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return { gray };
}
export function hamming(h1, h2) {
  let d = 0;
  for (let i = 0; i < Math.min(h1.length, h2.length); i++) {
    let x = parseInt(h1[i], 16) ^ parseInt(h2[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

// ---------------------------------------------------------------- WCAG
export function relLuminance(r, g, b) {
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrastRatio(l1, l2) {
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export async function sha256Hex(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return Array.from(d, (x) => x.toString(16).padStart(2, '0')).join('');
}
