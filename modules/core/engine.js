// TopUniq 2.0 — Automatic Core Engine для статичних зображень.
// Викликається з існуючого processImage() при КОЖНОМУ натисканні кнопки обробки (окремої кнопки немає).
// Обов'язкові автоматичні операції: цілісність файлу, формат, коректне декодування, орієнтація,
// очищення персональних метаданих, прозорість, кольоровий профіль, розміри, контроль якості, формування файлу.
// Без вибору користувача роздільність, формат і співвідношення сторін НЕ змінюються.
import * as metadata from './metadata.js';

export const VERSION = '2.0.0';

// Ліміти канвасу Chrome/Safari — більші зображення браузер не може безпечно обробити
const MAX_SIDE = 16384;
const MAX_PIXELS = 120_000_000;
const DECODABLE = new Set(['jpeg', 'png', 'webp', 'gif', 'bmp', 'avif']);
const FORMAT_LABEL = { jpeg: 'JPEG', png: 'PNG', webp: 'WebP', gif: 'GIF', bmp: 'BMP', avif: 'AVIF', heic: 'HEIC', tiff: 'TIFF' };

let p3Supported = null;
function supportsP3() {
  if (p3Supported != null) return p3Supported;
  try {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d', { colorSpace: 'display-p3' });
    p3Supported = !!(ctx && ctx.getContextAttributes && ctx.getContextAttributes().colorSpace === 'display-p3');
  } catch (e) { p3Supported = false; }
  return p3Supported;
}

/**
 * Крок 1: перевірка файлу до декодування.
 * @returns {Promise<{ok:boolean, fatal?:string, warnings:string[], format, label, meta, dims, colorSpace}>}
 */
export async function inspect(file) {
  const warnings = [];
  if (!file || !file.size) return { ok: false, fatal: 'Файл порожній (0 байт).', warnings };
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch (e) { return { ok: false, fatal: 'Не вдалося прочитати файл.', warnings }; }
  const format = metadata.detectFormat(bytes);
  if (!format) return { ok: false, fatal: 'Невідомий або пошкоджений формат (сигнатура файлу не розпізнана).', warnings };
  if (!DECODABLE.has(format)) return { ok: false, fatal: `${FORMAT_LABEL[format] || format} не підтримується браузером для обробки. Збережіть файл як JPEG або PNG.`, warnings, format };
  const declared = (file.type || '').toLowerCase();
  const real = metadata.FORMAT_MIME[format];
  if (declared && declared !== real && !(declared === 'image/jpg' && real === 'image/jpeg')) {
    warnings.push(`Розширення/тип файлу (${declared}) не збігається з вмістом (${real}) — обробляємо за вмістом.`);
  }
  const meta = await metadata.analyze(bytes);
  if (meta.errors.length) warnings.push(...meta.errors.map((e) => `Структура файлу: ${e}`));
  if (format === 'jpeg' && !hasJpegEnd(bytes)) warnings.push('JPEG обрізаний (немає маркера кінця) — частина зображення може бути сірою.');
  if (meta.animated) warnings.push('Анімоване зображення: буде оброблено лише перший кадр.');
  const dims = meta.width && meta.height ? { width: meta.width, height: meta.height } : null;
  if (dims) {
    if (dims.width > MAX_SIDE || dims.height > MAX_SIDE || dims.width * dims.height > MAX_PIXELS) {
      return { ok: false, fatal: `Зображення завелике для обробки у браузері (${dims.width}×${dims.height}). Максимум ${MAX_SIDE} px по стороні та ${Math.round(MAX_PIXELS / 1e6)} Мп.`, warnings, format };
    }
  }
  let colorSpace = 'srgb';
  if (meta.icc) {
    colorSpace = meta.icc.colorSpace;
    if (colorSpace === 'cmyk') warnings.push('CMYK-профіль: браузер перетворить кольори в RGB, відтінки можуть трохи змінитись.');
  }
  return {
    ok: true, warnings, format, label: FORMAT_LABEL[format], meta, dims, colorSpace,
    useP3: colorSpace === 'display-p3' && supportsP3(),
    preserved: meta.summary.preserved,
    sourceMayHaveAlpha: format === 'png' || format === 'webp' || format === 'gif' || format === 'avif' || format === 'bmp',
  };
}

function hasJpegEnd(b) {
  for (let i = b.length - 1; i >= Math.max(0, b.length - 64); i--) if (b[i - 1] === 0xff && b[i] === 0xd9) return true;
  return false;
}

/** Опції контексту канвасу: P3-зображення обробляємо в P3, щоб не втрачати насиченість. Для sRGB — без змін (як у v1). */
export function canvasOptions(info) {
  return info && info.useP3 ? { colorSpace: 'display-p3' } : undefined;
}

/**
 * Крок 2: перевірка декодування. Браузер сам застосовує EXIF-орієнтацію (image-orientation: from-image),
 * тому тут лише фіксуємо, що вона врахована, і що розміри збігаються з заголовком файлу.
 */
export function checkDecoded(info, img) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error('Зображення не декодувалось (0×0).');
  const notes = [];
  const o = info && info.meta ? info.meta.summary.orientation : 1;
  if (o && o !== 1) notes.push(`Орієнтацію EXIF (${o}) застосовано до пікселів`);
  if (info && info.dims) {
    const swapped = o >= 5 && o <= 8;
    const ew = swapped ? info.dims.height : info.dims.width, eh = swapped ? info.dims.width : info.dims.height;
    if (ew !== w || eh !== h) notes.push(`Розміри після декодування ${w}×${h} (у заголовку ${info.dims.width}×${info.dims.height})`);
  }
  return notes;
}

/** Чи має джерело справжню прозорість (сканування альфа-каналу; лише для форматів з альфою). */
export function sourceHasTransparency(info, ctx, w, h) {
  if (!info || !info.sourceMayHaveAlpha) return false;
  if (info.meta && info.meta.hasAlpha === false) return false;
  return canvasHasTransparency(ctx, w, h);
}

export function canvasHasTransparency(ctx, w, h) {
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 2_000_000))); // до ~2 Мп вибірки
  const data = ctx.getImageData(0, 0, w, h).data;
  const rowStride = w * 4;
  for (let y = 0; y < h; y += step) {
    const row = y * rowStride;
    for (let x = 0; x < w; x += step) if (data[row + x * 4 + 3] < 255) return true;
  }
  return false;
}

/**
 * Вибір формату виходу. «Не чіпати рідний» (auto): JPEG→JPEG, PNG→PNG (як у v1), WebP→WebP (нове: раніше ставав JPEG).
 * Явний вибір користувача завжди має пріоритет.
 */
export function outputFormat(info, settings, legacy) {
  if (settings.format === 'auto' && info && info.format === 'webp') return { mimeType: 'image/webp', extension: '.webp' };
  return legacy;
}

/**
 * Крок 3: підготовка до кодування. JPEG не має альфа-каналу: прозорі ділянки браузер робить ЧОРНИМИ.
 * Якщо джерело прозоре — накладаємо на білий (або колір з налаштувань «Контроль прозорості»).
 */
export function prepareForEncode(canvas, mimeType, state) {
  if (mimeType !== 'image/jpeg' || !state || !state.sourceTransparent) return { canvas, transparency: state && state.sourceTransparent ? 'preserved' : 'none' };
  const ctx = canvas.getContext('2d');
  if (!canvasHasTransparency(ctx, canvas.width, canvas.height)) return { canvas, transparency: 'opaque' };
  const flat = document.createElement('canvas');
  flat.width = canvas.width; flat.height = canvas.height;
  const opts = ctx.getContextAttributes ? { colorSpace: ctx.getContextAttributes().colorSpace } : undefined;
  const fctx = flat.getContext('2d', opts);
  fctx.fillStyle = state.flattenColor || '#ffffff';
  fctx.fillRect(0, 0, flat.width, flat.height);
  fctx.drawImage(canvas, 0, 0);
  return { canvas: flat, transparency: `flattened:${state.flattenColor || '#ffffff'}` };
}

/**
 * PSNR між канвасом і декодованим результатом (контроль якості кодування).
 * Порівнюємо 1:1 (без масштабування — різні фільтри ресемплінгу дали б хибну різницю)
 * на трьох вибіркових фрагментах до 256×256.
 */
async function qualityCheck(srcCanvas, blob) {
  const res = { decodeOk: false, width: 0, height: 0, psnr: null };
  let bmp;
  try { bmp = await createImageBitmap(blob); } catch (e) { return res; }
  res.decodeOk = true; res.width = bmp.width; res.height = bmp.height;
  try {
    const cw = Math.min(256, bmp.width), ch = Math.min(256, bmp.height);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const x = c.getContext('2d', { willReadFrequently: true });
    let se = 0, n = 0;
    for (const f of [0.25, 0.5, 0.75]) {
      const sx = Math.max(0, Math.min(bmp.width - cw, Math.round(bmp.width * f - cw / 2)));
      const sy = Math.max(0, Math.min(bmp.height - ch, Math.round(bmp.height * f - ch / 2)));
      x.clearRect(0, 0, cw, ch); x.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, cw, ch); const a = x.getImageData(0, 0, cw, ch).data;
      x.clearRect(0, 0, cw, ch); x.drawImage(bmp, sx, sy, cw, ch, 0, 0, cw, ch); const b = x.getImageData(0, 0, cw, ch).data;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i + 3] < 8 && b[i + 3] < 8) continue; // повністю прозорі пікселі не рахуємо
        for (let k = 0; k < 3; k++) { const d = a[i + k] - b[i + k]; se += d * d; } n += 3;
      }
    }
    const mse = n ? se / n : 0;
    res.psnr = mse === 0 ? Infinity : +(10 * Math.log10((255 * 255) / mse)).toFixed(1);
  } catch (e) { /* PSNR не критичний */ }
  bmp.close && bmp.close();
  return res;
}

/**
 * Крок 4: фіналізація виходу — контроль якості + запис збережених полів (©, автор, AI-позначка).
 * Персональні метадані у вихід не потрапляють взагалі: перекодування через canvas їх не переносить,
 * а ми додаємо назад лише дозволені поля.
 */
export async function finalize(blob, { info, canvas, mimeType, quality, state }) {
  if (!blob || !blob.size) throw new Error('Браузер не зміг закодувати результат (можливо, завеликий розмір).');
  const qc = await qualityCheck(canvas, blob);
  if (!qc.decodeOk) throw new Error('Контроль якості: результат не декодується — файл пропущено.');
  if (qc.width !== canvas.width || qc.height !== canvas.height) throw new Error(`Контроль якості: розмір результату ${qc.width}×${qc.height} не збігається з очікуваним ${canvas.width}×${canvas.height}.`);
  const preserved = info && info.preserved ? { ...info.preserved } : {};
  let out = blob;
  let metaWritten = false;
  if (metadata.hasPreserved(preserved)) {
    try {
      out = await metadata.writePreserved(blob, mimeType, preserved, { width: canvas.width, height: canvas.height, hasAlpha: !!(state && state.sourceTransparent && mimeType !== 'image/jpeg') });
      metaWritten = out !== blob;
    } catch (e) {
      out = blob; // не ламаємо обробку через метадані
      (state.warnings = state.warnings || []).push('Не вдалося записати поля авторських прав: ' + e.message);
    }
  }
  const warnings = [...((info && info.warnings) || []), ...((state && state.warnings) || [])];
  if (qc.psnr != null && qc.psnr !== Infinity && qc.psnr < 30 && quality >= 0.7) warnings.push(`Помітні втрати якості при кодуванні (PSNR ${qc.psnr} дБ).`);
  const removed = info && info.meta ? info.meta.summary.removed : {};
  return {
    blob: out,
    report: {
      engine: VERSION,
      input: info ? { format: info.label, width: info.dims && info.dims.width, height: info.dims && info.dims.height, colorSpace: info.colorSpace, icc: info.meta.icc ? info.meta.icc.description : null } : null,
      output: { mimeType, width: canvas.width, height: canvas.height, bytes: out.size, colorSpace: info && info.useP3 ? 'display-p3' : 'srgb' },
      removed,
      personalRemoved: info && info.meta ? info.meta.summary.personalCount : 0,
      gpsRemoved: !!(info && info.meta && info.meta.summary.hasGps),
      preserved: metaWritten ? preserved : {},
      c2pa: info && info.meta && info.meta.c2pa && info.meta.c2pa.present ? { present: true, aiGenerated: info.meta.c2pa.aiGenerated || null, note: 'Підпис C2PA стосується оригіналу і не може залишитись дійсним після редагування; AI-позначку (якщо була) перенесено в XMP.' } : null,
      orientation: (state && state.orientationNotes) || [],
      transparency: (state && state.transparency) || 'none',
      qc: { psnr: qc.psnr === Infinity ? '∞' : qc.psnr, decodeOk: qc.decodeOk },
      warnings,
    },
  };
}

/** Короткий текст для картки результату. */
export function shortSummary(report) {
  if (!report) return '';
  const parts = [];
  const removedCount = Object.values(report.removed || {}).reduce((s, a) => s + a.length, 0);
  if (report.gpsRemoved) parts.push('GPS видалено');
  if (removedCount) parts.push(`метаданих очищено: ${removedCount}`);
  else parts.push('персональних метаданих не знайдено');
  if (report.preserved && (report.preserved.copyright || report.preserved.creator)) parts.push('© збережено');
  if (report.preserved && report.preserved.digitalSourceType) parts.push('AI-позначку збережено');
  if (String(report.transparency).startsWith('flattened')) parts.push('прозорість → білий фон');
  if (report.warnings && report.warnings.length) parts.push(`⚠ ${report.warnings.length}`);
  return parts.join(' · ');
}

export function detailText(report) {
  if (!report) return '';
  const lines = [`Core Engine ${report.engine}`];
  if (report.input) lines.push(`Вхід: ${report.input.format} ${report.input.width || '?'}×${report.input.height || '?'}${report.input.icc ? `, ICC: ${report.input.icc}` : ''}`);
  lines.push(`Вихід: ${report.output.mimeType.replace('image/', '').toUpperCase()} ${report.output.width}×${report.output.height}, ${report.output.colorSpace}`);
  for (const [cls, names] of Object.entries(report.removed || {})) lines.push(`Видалено — ${metadata.CLASS_LABELS[cls] || cls}: ${names.join(', ')}`);
  const p = report.preserved || {};
  if (p.copyright) lines.push(`Збережено ©: ${p.copyright}`);
  if (p.creator) lines.push(`Збережено автора: ${p.creator}`);
  if (p.digitalSourceType) lines.push(`Збережено походження: ${p.digitalSourceType.split('/').pop()}`);
  if (report.c2pa) lines.push(`C2PA: ${report.c2pa.note}`);
  for (const o of report.orientation || []) lines.push(o);
  lines.push(`Контроль якості: декодування ОК, PSNR ${report.qc.psnr} дБ`);
  for (const w of report.warnings || []) lines.push(`⚠ ${w}`);
  return lines.join('\n');
}
