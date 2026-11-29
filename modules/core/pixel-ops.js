// TopUniq 2.0 — піксельні операції «Корекції 2.0» (STEP 8).
// Чисті функції над {data: Uint8ClampedArray RGBA, width, height}; працюють і в головному потоці, і у Web Worker.

const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// ---------------------------------------------------------------- Криві (монотонна кубічна інтерполяція)
export function curveLUT(points) {
  const lut = new Uint8Array(256);
  const pts = (points && points.length >= 2 ? points : [[0, 0], [255, 255]]).map(([x, y]) => [clamp8(x), clamp8(y)]).sort((a, b) => a[0] - b[0]);
  const uniq = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0]);
  const n = uniq.length;
  if (n < 2) { for (let i = 0; i < 256; i++) lut[i] = i; return lut; }
  const xs = uniq.map((p) => p[0]), ys = uniq.map((p) => p[1]);
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) { // Fritsch–Carlson
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  for (let x = 0; x < 256; x++) {
    if (x <= xs[0]) { lut[x] = clamp8(Math.round(ys[0])); continue; }
    if (x >= xs[n - 1]) { lut[x] = clamp8(Math.round(ys[n - 1])); continue; }
    let k = 0; while (xs[k + 1] < x) k++;
    const h = xs[k + 1] - xs[k], t = (x - xs[k]) / h, t2 = t * t, t3 = t2 * t;
    const y = (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h * m[k + 1];
    lut[x] = clamp8(Math.round(y));
  }
  return lut;
}

const isIdentityCurve = (pts) => !pts || pts.length < 2 || (pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 255 && pts[1][1] === 255);

/** LUT-и тону: температура, відтінок, гамма, криві (композиція в одну таблицю на канал). */
export function toneLUTs(s) {
  const t = (s.temperature || 0) / 100, tint = (s.tint || 0) / 100, g = s.gamma || 1;
  const cur = s.curves || {};
  const master = isIdentityCurve(cur.rgb) ? null : curveLUT(cur.rgb);
  const per = ['r', 'g', 'b'].map((c) => (isIdentityCurve(cur[c]) ? null : curveLUT(cur[c])));
  const luts = [new Uint8Array(256), new Uint8Array(256), new Uint8Array(256)];
  for (let i = 0; i < 256; i++) {
    // Температура: теплий = +R −B; відтінок: + = пурпуровий (−G), − = зелений (+G)
    let r = i * (1 + 0.18 * t), gg = i * (1 - 0.12 * tint), b = i * (1 - 0.18 * t);
    if (t < 0) { r = i * (1 + 0.12 * t); b = i * (1 - 0.22 * t); }
    const vals = [r, gg, b].map((v) => {
      v = clamp8(v);
      if (g !== 1) v = 255 * Math.pow(v / 255, 1 / g);
      return clamp8(Math.round(v));
    });
    for (let c = 0; c < 3; c++) {
      let v = vals[c];
      if (master) v = master[v];
      if (per[c]) v = per[c][v];
      luts[c][i] = v;
    }
  }
  return luts;
}

export function applyLUTs(img, luts) {
  const d = img.data, [lr, lg, lb] = luts;
  for (let i = 0; i < d.length; i += 4) { d[i] = lr[d[i]]; d[i + 1] = lg[d[i + 1]]; d[i + 2] = lb[d[i + 2]]; }
}

// ---------------------------------------------------------------- Тіні / світла
export function shadowsHighlights(img, shadows, highlights) {
  const s = (shadows || 0) / 100, h = (highlights || 0) / 100;
  if (!s && !h) return;
  const d = img.data;
  const lutS = new Float32Array(256), lutH = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const L = i / 255; lutS[i] = Math.pow(1 - L, 2) * 0.6; lutH[i] = Math.pow(L, 2) * 0.6; }
  for (let i = 0; i < d.length; i += 4) {
    const L = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    const delta = (s * lutS[L] + h * lutH[L]) * 255;
    if (delta === 0) continue;
    d[i] = clamp8(d[i] + delta); d[i + 1] = clamp8(d[i + 1] + delta); d[i + 2] = clamp8(d[i + 2] + delta);
  }
}

// ---------------------------------------------------------------- Автокорекція освітлення (автолевели за яскравістю)
export function autoLight(img, strength) {
  const k = (strength || 0) / 100;
  if (!k) return;
  const d = img.data, hist = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 8) continue; hist[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++; n++; }
  if (!n) return;
  let lo = 0, hi = 255, acc = 0;
  for (; lo < 255; lo++) { acc += hist[lo]; if (acc > n * 0.005) break; }
  acc = 0;
  for (; hi > 0; hi--) { acc += hist[hi]; if (acc > n * 0.005) break; }
  if (hi - lo < 10) return;
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) lut[i] = clamp8(Math.round(i + k * ((i - lo) * 255 / (hi - lo) - i)));
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
}

// ---------------------------------------------------------------- Lab і перенесення палітри (Reinhard)
const SRGB_TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; SRGB_TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
const fLab = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fInv = (t) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);
const linToSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255;

function rgbToLab(r, g, b, out) {
  const R = SRGB_TO_LIN[r], G = SRGB_TO_LIN[g], B = SRGB_TO_LIN[b];
  const x = fLab((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const y = fLab(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = fLab((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  out[0] = 116 * y - 16; out[1] = 500 * (x - y); out[2] = 200 * (y - z);
}
function labToRgb(L, a, b, out) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const X = fInv(fx) * 0.95047, Y = fInv(fy), Z = fInv(fz) * 1.08883;
  out[0] = clamp8(linToSrgb(X * 3.2406 + Y * -1.5372 + Z * -0.4986));
  out[1] = clamp8(linToSrgb(X * -0.9689 + Y * 1.8758 + Z * 0.0415));
  out[2] = clamp8(linToSrgb(X * 0.0557 + Y * -0.2040 + Z * 1.0570));
}

export function labStats(img, maxSamples = 250000) {
  const d = img.data, step = Math.max(1, Math.floor(d.length / 4 / maxSamples));
  const sum = [0, 0, 0], sq = [0, 0, 0], lab = [0, 0, 0];
  let n = 0;
  for (let p = 0; p < d.length / 4; p += step) {
    const i = p * 4;
    if (d[i + 3] < 128) continue;
    rgbToLab(d[i], d[i + 1], d[i + 2], lab);
    for (let c = 0; c < 3; c++) { sum[c] += lab[c]; sq[c] += lab[c] * lab[c]; }
    n++;
  }
  if (!n) return null;
  const mean = sum.map((s) => s / n);
  const std = sq.map((s, c) => Math.sqrt(Math.max(1e-6, s / n - mean[c] * mean[c])));
  return { mean, std };
}

export function colorTransfer(img, ref, strength) {
  const k = (strength || 0) / 100;
  if (!k || !ref) return;
  const src = labStats(img);
  if (!src) return;
  const d = img.data, lab = [0, 0, 0], rgb = [0, 0, 0];
  const scale = [0, 1, 2].map((c) => Math.min(3, Math.max(0.33, ref.std[c] / src.std[c])));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    rgbToLab(d[i], d[i + 1], d[i + 2], lab);
    for (let c = 0; c < 3; c++) lab[c] = lab[c] + k * ((lab[c] - src.mean[c]) * scale[c] + ref.mean[c] - lab[c]);
    labToRgb(lab[0], lab[1], lab[2], rgb);
    d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2];
  }
}

/** Домінантні кольори (k-means) для показу палітри референсу. */
export function dominantColors(img, k = 6) {
  const d = img.data, pts = [];
  const step = Math.max(1, Math.floor(d.length / 4 / 6000));
  for (let p = 0; p < d.length / 4; p += step) { const i = p * 4; if (d[i + 3] > 128) pts.push([d[i], d[i + 1], d[i + 2]]); }
  if (!pts.length) return [];
  let cs = Array.from({ length: k }, (_, j) => pts[Math.floor((j + 0.5) * pts.length / k)].slice());
  const assign = new Uint16Array(pts.length);
  for (let it = 0; it < 12; it++) {
    for (let p = 0; p < pts.length; p++) {
      let best = 0, bd = Infinity;
      for (let j = 0; j < k; j++) { const dr = pts[p][0] - cs[j][0], dg = pts[p][1] - cs[j][1], db = pts[p][2] - cs[j][2]; const dd = dr * dr + dg * dg + db * db; if (dd < bd) { bd = dd; best = j; } }
      assign[p] = best;
    }
    const acc = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (let p = 0; p < pts.length; p++) { const a = acc[assign[p]]; a[0] += pts[p][0]; a[1] += pts[p][1]; a[2] += pts[p][2]; a[3]++; }
    cs = acc.map((a, j) => (a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : cs[j]));
  }
  const counts = new Array(k).fill(0); for (const a of assign) counts[a]++;
  return cs.map((c, j) => ({ hex: '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''), share: counts[j] / pts.length }))
    .sort((a, b) => b.share - a.share);
}

// ---------------------------------------------------------------- Шумозаглушення (білатеральний 5×5) і різкість (unsharp mask)
export function denoise(img, strength) {
  const k = (strength || 0) / 100;
  if (!k) return;
  const { width: w, height: h } = img, src = new Uint8ClampedArray(img.data), d = img.data;
  const sigmaR = 8 + 42 * k, R = 2;
  const rangeW = new Float32Array(256 * 3);
  for (let i = 0; i < rangeW.length; i++) rangeW[i] = Math.exp(-(i * i) / (2 * sigmaR * sigmaR * 3));
  const spatial = [];
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) spatial.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * 1.6 * 1.6))]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r0 = src[i], g0 = src[i + 1], b0 = src[i + 2];
      let sr = 0, sg = 0, sb = 0, sw = 0;
      for (let s = 0; s < spatial.length; s++) {
        const xx = Math.min(w - 1, Math.max(0, x + spatial[s][0])), yy = Math.min(h - 1, Math.max(0, y + spatial[s][1]));
        const j = (yy * w + xx) * 4;
        const diff = Math.abs(src[j] - r0) + Math.abs(src[j + 1] - g0) + Math.abs(src[j + 2] - b0);
        const wt = spatial[s][2] * rangeW[diff];
        sr += src[j] * wt; sg += src[j + 1] * wt; sb += src[j + 2] * wt; sw += wt;
      }
      d[i] = r0 + k * (sr / sw - r0); d[i + 1] = g0 + k * (sg / sw - g0); d[i + 2] = b0 + k * (sb / sw - b0);
    }
  }
}

export function sharpen(img, strength) {
  const amount = ((strength || 0) / 100) * 1.6;
  if (!amount) return;
  const { width: w, height: h } = img, src = new Uint8ClampedArray(img.data), d = img.data;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 1), y1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 1), x1 = Math.min(w - 1, x + 1);
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        // гаусове розмиття 3×3 (1-2-1)
        const blur = (src[(y0 * w + x0) * 4 + c] + 2 * src[(y0 * w + x) * 4 + c] + src[(y0 * w + x1) * 4 + c]
          + 2 * src[(y * w + x0) * 4 + c] + 4 * src[i + c] + 2 * src[(y * w + x1) * 4 + c]
          + src[(y1 * w + x0) * 4 + c] + 2 * src[(y1 * w + x) * 4 + c] + src[(y1 * w + x1) * 4 + c]) / 16;
        const diff = src[i + c] - blur;
        if (Math.abs(diff) > 2) d[i + c] = clamp8(src[i + c] + amount * diff);
      }
    }
  }
}

// ---------------------------------------------------------------- Прозорість: чистка країв альфа-каналу
export function alphaEdges(img, threshold) {
  const t = Math.round(threshold || 0);
  if (!t) return;
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) { if (d[i] < t) d[i] = 0; else if (d[i] > 255 - t) d[i] = 255; }
}

// ---------------------------------------------------------------- Перспектива (гомографія + білінійна вибірка)
function solveHomography(src, dst) {
  // dst = H * src ; 8 невідомих
  const A = [], bv = [];
  for (let k = 0; k < 4; k++) {
    const [x, y] = src[k], [u, v] = dst[k];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); bv.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); bv.push(v);
  }
  for (let c = 0; c < 8; c++) { // Гаус із вибором головного елемента
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [bv[c], bv[p]] = [bv[p], bv[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      bv[r] -= f * bv[c];
    }
  }
  const h = bv.map((v, i) => v / A[i][i]);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function perspective(img, vertical, horizontal) {
  const v = (vertical || 0) / 100, hz = (horizontal || 0) / 100;
  if (!v && !hz) return img;
  const { width: w, height: h } = img;
  const ax = Math.abs(v) * w / 2, ay = Math.abs(hz) * h / 2;
  // Трапеція у джерелі, яка має стати прямокутником (корекція «завалених» вертикалей/горизонталей)
  const TL = [v > 0 ? ax : 0, hz > 0 ? ay : 0], TR = [w - (v > 0 ? ax : 0), hz < 0 ? ay : 0];
  const BR = [w - (v < 0 ? ax : 0), h - (hz < 0 ? ay : 0)], BL = [v < 0 ? ax : 0, h - (hz > 0 ? ay : 0)];
  const H = solveHomography([[0, 0], [w, 0], [w, h], [0, h]], [TL, TR, BR, BL]);
  const src = img.data, out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const den = H[6] * (x + 0.5) + H[7] * (y + 0.5) + 1;
      let u = (H[0] * (x + 0.5) + H[1] * (y + 0.5) + H[2]) / den - 0.5;
      let vv = (H[3] * (x + 0.5) + H[4] * (y + 0.5) + H[5]) / den - 0.5;
      u = Math.min(w - 1, Math.max(0, u)); vv = Math.min(h - 1, Math.max(0, vv));
      const x0 = Math.floor(u), y0 = Math.floor(vv), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
      const fx = u - x0, fy = vv - y0;
      const o = (y * w + x) * 4, a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4;
      for (let k = 0; k < 4; k++) {
        out[o + k] = (src[a + k] * (1 - fx) + src[b + k] * fx) * (1 - fy) + (src[c + k] * (1 - fx) + src[e + k] * fx) * fy;
      }
    }
  }
  return { data: out, width: w, height: h };
}

// ---------------------------------------------------------------- Lanczos3 (з премультиплікацією альфи, без ореолів)
function lanczosWeights(srcSize, dstSize) {
  const scale = dstSize / srcSize, a = 3;
  const support = scale < 1 ? a / scale : a;
  const filterScale = scale < 1 ? scale : 1;
  const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
  const out = [];
  for (let i = 0; i < dstSize; i++) {
    const center = (i + 0.5) / scale - 0.5;
    const left = Math.ceil(center - support), right = Math.floor(center + support);
    const idx = [], w = [];
    let sum = 0;
    for (let j = left; j <= right; j++) {
      const x = (j - center) * filterScale;
      const wt = Math.abs(x) < a ? sinc(x) * sinc(x / a) : 0;
      if (!wt) continue;
      idx.push(Math.min(srcSize - 1, Math.max(0, j))); w.push(wt); sum += wt;
    }
    out.push({ idx, w: w.map((x) => x / sum) });
  }
  return out;
}

export function lanczosResize(img, dw, dh) {
  const { width: sw, height: sh, data: s } = img;
  if (dw === sw && dh === sh) return img;
  const pre = new Float32Array(sw * sh * 4);
  for (let i = 0; i < s.length; i += 4) { const a = s[i + 3] / 255; pre[i] = s[i] * a; pre[i + 1] = s[i + 1] * a; pre[i + 2] = s[i + 2] * a; pre[i + 3] = s[i + 3]; }
  const wx = lanczosWeights(sw, dw), wy = lanczosWeights(sh, dh);
  const tmp = new Float32Array(dw * sh * 4);
  for (let y = 0; y < sh; y++) for (let x = 0; x < dw; x++) {
    const { idx, w } = wx[x]; const o = (y * dw + x) * 4;
    let r = 0, g = 0, b = 0, al = 0;
    for (let k = 0; k < idx.length; k++) { const j = (y * sw + idx[k]) * 4; r += pre[j] * w[k]; g += pre[j + 1] * w[k]; b += pre[j + 2] * w[k]; al += pre[j + 3] * w[k]; }
    tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b; tmp[o + 3] = al;
  }
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const { idx, w } = wy[y];
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, al = 0;
      for (let k = 0; k < idx.length; k++) { const j = (idx[k] * dw + x) * 4; r += tmp[j] * w[k]; g += tmp[j + 1] * w[k]; b += tmp[j + 2] * w[k]; al += tmp[j + 3] * w[k]; }
      const o = (y * dw + x) * 4;
      const A = Math.min(255, Math.max(0, al));
      if (A > 0.5) { const f = 255 / A; out[o] = r * f; out[o + 1] = g * f; out[o + 2] = b * f; }
      out[o + 3] = A;
    }
  }
  return { data: out, width: dw, height: dh };
}

/** Цільовий розмір для Advanced Resize (з урахуванням режиму). */
export function targetSize(w, h, r) {
  if (!r || r.mode === 'off') return [w, h];
  let tw = w, th = h;
  if (r.mode === 'percent') { const k = Math.max(1, Math.min(400, Number(r.value) || 100)) / 100; tw = w * k; th = h * k; }
  else if (r.mode === 'long') { const L = Math.max(16, Math.min(16384, Number(r.value) || Math.max(w, h))); const k = L / Math.max(w, h); tw = w * k; th = h * k; }
  else if (r.mode === 'fit') { const k = Math.min((Number(r.w) || w) / w, (Number(r.h) || h) / h); tw = w * k; th = h * k; }
  return [Math.max(1, Math.round(tw)), Math.max(1, Math.round(th))];
}

/** Повний ланцюжок піксельних операцій (без текстури — вона накладається канвасом). */
export function processPixels(img, s) {
  let cur = img;
  if (s.perspective && (s.perspective.v || s.perspective.h)) cur = perspective(cur, s.perspective.v, s.perspective.h);
  if (s.resize && s.resize.mode !== 'off' && s.resize.algo === 'lanczos') {
    const [tw, th] = targetSize(cur.width, cur.height, s.resize);
    cur = lanczosResize(cur, tw, th);
  }
  if (s.transparency && s.transparency.edgeThreshold) alphaEdges(cur, s.transparency.edgeThreshold);
  if (s.autoLight) autoLight(cur, s.autoLight);
  if (s.reference && s.reference.stats && s.reference.strength) colorTransfer(cur, s.reference.stats, s.reference.strength);
  if (needsTone(s)) applyLUTs(cur, toneLUTs(s));
  if (s.shadows || s.highlights) shadowsHighlights(cur, s.shadows, s.highlights);
  if (s.denoise) denoise(cur, s.denoise);
  if (s.sharpness) sharpen(cur, s.sharpness);
  return cur;
}

export function needsTone(s) {
  const c = s.curves || {};
  return !!(s.temperature || s.tint || (s.gamma && s.gamma !== 1) || !isIdentityCurve(c.rgb) || !isIdentityCurve(c.r) || !isIdentityCurve(c.g) || !isIdentityCurve(c.b));
}
