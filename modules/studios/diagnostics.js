// TopUniq 2.0 — «Діагностика креативу»: технічний аналіз зображення прямо в браузері.
// Розмір/формат/вага, ICC, прозорість, SHA-256, різкість, гістограма, SSIM/PSNR, метадані (ExifReader),
// C2PA/JUMBF, OCR і читабельність. Файли нікуди не відправляються.
import { analyzeContainer, checkMismatch, aspectInfo } from './diagnostics/format.js';
import { parseIcc, describeCicp } from './diagnostics/icc.js';
import { analyzeC2pa, describeDigitalSourceType } from './diagnostics/c2pa.js';
import {
  rasterize, alphaStats, toneStats, grayscale, laplacianVarianceJs, laplacianVarianceCv, edgeStrength, regionalSharpness, sharpnessVerdict, SHARPNESS_THRESHOLDS,
  ssim, psnr, psnrRgb, diffStats, renderHeatmap, HEAT_GRADIENT_CSS, interpretSsim, interpretPsnr, phash, hamming, sha256Hex,
} from './diagnostics/metrics.js';
import { readMetadata, loadExifReader, sensitiveCategories } from './diagnostics/metadata.js';
import { runOcr, prepareOcrCanvas, analyzeReadability } from './diagnostics/ocr.js';
import { findingsFor, buildJson, toMarkdown, toHtml, fmtNum } from './diagnostics/report.js';

const MAX_ANALYSIS_PIXELS = 16e6;
const COMPARE_PIXELS = 1.2e6;

let ui; let lazy; let ctxRef; let root;
let state = { main: null, cmp: null, compare: null, ocr: null, readability: null };
let busy = { main: 0, cmp: 0 };
let themeObserver = null;

const $ = (sel) => root.querySelector(sel);
const e = (s) => ui.escapeHtml(s);
const fmtBytes = (n) => ui.formatBytes(n);
const pct = (v, d = 1) => (v == null || Number.isNaN(v) ? '—' : `${Number(v).toFixed(d)}%`);

const LEVEL = {
  ok: { icon: 'check-circle-2', text: 'text-emerald-600 dark:text-emerald-400', panel: 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-900 dark:text-emerald-200' },
  warn: { icon: 'triangle-alert', text: 'text-orange-500 dark:text-orange-400', panel: 'bg-orange-50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/20 text-orange-900 dark:text-orange-200' },
  err: { icon: 'octagon-alert', text: 'text-red-500 dark:text-red-400', panel: 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/25 text-red-900 dark:text-red-200' },
  info: { icon: 'info', text: 'text-violet-500 dark:text-violet-400', panel: 'bg-violet-50 dark:bg-violet-500/10 border-violet-200 dark:border-violet-500/20 text-violet-900 dark:text-violet-200' },
};
const badge = (level, text, attrs = '') => `<span class="${{ ok: ui.cls.badgeOk, warn: ui.cls.badgeWarn, err: ui.cls.badgeErr, info: ui.cls.badgeInfo }[level] || ui.cls.badgeInfo}" ${attrs}>${e(text)}</span>`;

// ---------------------------------------------------------------- Шаблони
function cardHead(icon, title, right = '') {
  return `<div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 mb-4 md:mb-5">
    <h3 class="${ui.cls.cardTitle} !mb-0 min-w-0"><i data-lucide="${icon}" class="${ui.cls.cardTitleIcon} shrink-0"></i><span class="truncate">${e(title)}</span></h3>${right}</div>`;
}
function kv(rows) {
  return `<dl class="divide-y divide-slate-100 dark:divide-zinc-800/80 -my-2">${rows.filter(Boolean).map(([k, v, attrs = '']) => `
    <div class="flex items-start justify-between gap-4 py-2.5">
      <dt class="text-xs text-slate-500 dark:text-zinc-400 pt-0.5 shrink-0 max-w-[48%]">${e(k)}</dt>
      <dd class="text-xs md:text-[13px] font-semibold text-slate-800 dark:text-zinc-100 text-right min-w-0 break-words" ${attrs}>${v}</dd>
    </div>`).join('')}</dl>`;
}
function tile(label, value, sub = '', attrs = '', extra = '') {
  return `<div class="${ui.cls.panelInset} min-w-0 ${extra}">
    <p class="${ui.cls.label} !mb-1 truncate">${e(label)}</p>
    <p class="text-base md:text-lg font-bold text-slate-900 dark:text-zinc-100 leading-tight truncate" ${attrs}>${value}</p>
    ${sub ? `<p class="${ui.cls.muted} mt-1 leading-snug">${sub}</p>` : ''}</div>`;
}
function notice(level, html, icon) {
  const L = LEVEL[level] || LEVEL.info;
  return `<div class="flex gap-2.5 items-start p-3 rounded-xl border text-xs md:text-[13px] leading-relaxed ${L.panel}">
    <i data-lucide="${icon || L.icon}" class="w-4 h-4 shrink-0 mt-0.5"></i><div class="min-w-0">${html}</div></div>`;
}
const metric = (name, value) => `data-dgn-metric="${name}" data-value="${e(value)}"`;

// ---------------------------------------------------------------- Каркас
function skeleton() {
  const c = ui.cls;
  return `
  <style>
    .dgn-root canvas { image-rendering: auto; }
    .dgn-root details > summary { list-style: none; cursor: pointer; }
    .dgn-root details > summary::-webkit-details-marker { display: none; }
    .dgn-root details[open] > summary .dgn-chevron { transform: rotate(90deg); }
    .dgn-root .dgn-chevron { transition: transform .2s; }
    .dgn-root .dgn-drop.drag-active { border-color: #8b5cf6 !important; background: rgba(139, 92, 246, .06); }
    .dgn-root .dgn-meter { background: linear-gradient(90deg, #ef4444 0%, #f97316 22%, #eab308 45%, #22c55e 75%, #10b981 100%); }
    .dgn-root .dgn-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; }
    .dgn-root .dgn-fade { animation: dgnFade .35s ease both; }
    @keyframes dgnFade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  </style>
  <div class="dgn-root">
    ${ui.sectionHeader({ icon: 'scan-search', title: 'Діагностика креативу', subtitle: 'Технічний аналіз зображення прямо в браузері: формат, колір, метадані, C2PA, різкість, OCR і читабельність', badge: 'локально' })}
    <div class="${c.grid2}">
      <aside class="${c.colSide}">
        <div class="${c.card}">
          ${cardHead('image', 'Зображення')}
          <input type="file" data-dgn="file-main" class="hidden" accept="image/*,.heic,.heif,.avif,.jxl,.webp">
          <div data-dgn="slot-main"></div>
          <div class="mt-5 pt-5 border-t border-slate-100 dark:border-zinc-800">
            <div class="flex items-center justify-between gap-2 mb-2">
              <p class="${c.labelInline} !mb-0"><i data-lucide="git-compare" class="w-3.5 h-3.5 mr-1.5 text-pink-500"></i>Для порівняння <span class="font-normal ml-1 text-slate-400 dark:text-zinc-500">· необов’язково</span></p>
              <button type="button" data-dgn="swap" class="${c.btnGhost} hidden" title="Поміняти місцями"><i data-lucide="arrow-up-down" class="w-3.5 h-3.5"></i>Обміняти</button>
            </div>
            <input type="file" data-dgn="file-cmp" class="hidden" accept="image/*,.heic,.heif,.avif,.jxl,.webp">
            <div data-dgn="slot-cmp"></div>
          </div>
        </div>

        <div class="${c.card}">
          ${cardHead('wand-2', 'Інструменти')}
          <button type="button" data-dgn="ocr-run" class="${c.btnGradient} w-full" disabled><i data-lucide="scan-text" class="w-4 h-4"></i>Розпізнати текст (OCR)</button>
          <p class="${c.muted} mt-2 leading-relaxed">Перевіряє текст на креативі: розмір, контраст, площу. Перший запуск завантажує ≈ 9 МБ (рушій і мовні дані укр + англ), далі — з кешу браузера.</p>
          <div data-dgn="ocr-progress-side" class="mt-3"></div>
          <div class="mt-5 pt-5 border-t border-slate-100 dark:border-zinc-800">
            <p class="${c.label}">Звіт</p>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-dgn="export-json" class="${c.btnSecondary}" disabled><i data-lucide="braces" class="w-4 h-4"></i>JSON</button>
              <button type="button" data-dgn="export-html" class="${c.btnSecondary}" disabled><i data-lucide="file-code-2" class="w-4 h-4"></i>HTML</button>
              <button type="button" data-dgn="export-md" class="${c.btnSecondary}" disabled><i data-lucide="file-text" class="w-4 h-4"></i>Markdown</button>
              <button type="button" data-dgn="copy-report" class="${c.btnSecondary}" disabled><i data-lucide="clipboard-copy" class="w-4 h-4"></i>Копіювати</button>
            </div>
          </div>
        </div>

        <div class="${c.panelInset} flex gap-3 items-start">
          <div class="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-500/10 flex items-center justify-center shrink-0"><i data-lucide="shield-check" class="w-4 h-4 text-emerald-600 dark:text-emerald-400"></i></div>
          <p class="text-[11px] md:text-xs leading-relaxed text-slate-600 dark:text-zinc-400"><b class="text-slate-800 dark:text-zinc-200">Файли не залишають ваш пристрій.</b> Аналіз виконується локально; з мережі підвантажуються лише бібліотеки (ExifReader, Tesseract.js) з CDN. Інструмент лише читає файл — нічого не змінює і не видаляє.</p>
        </div>
      </aside>

      <div class="${c.colMain} min-w-0" data-dgn="main">
        <div data-dgn="progress"></div>
        <div data-dgn="report" class="flex flex-col gap-4 md:gap-5 min-w-0"></div>
      </div>
    </div>
  </div>`;
}

function emptyState() {
  const feats = [
    ['ruler', 'Розмір і формат', 'px, Мп, пропорції, справжній формат за сигнатурою'],
    ['palette', 'Колір', 'ICC-профіль: sRGB, Display P3, Adobe RGB, CMYK'],
    ['layers', 'Прозорість', 'альфа-канал, частка прозорих пікселів'],
    ['fingerprint', 'Хеші', 'SHA-256 файлу й пікселів, перцептивний pHash'],
    ['focus', 'Різкість', 'дисперсія Лапласіана з поясненням порогів'],
    ['chart-column', 'Гістограма', 'RGB і яскравість, пересвіти та провали'],
    ['git-compare', 'Порівняння', 'SSIM, PSNR і теплова карта різниці'],
    ['shield-alert', 'Метадані', 'GPS, серійні номери, автор, права, ознаки ШІ'],
    ['badge-check', 'C2PA', 'Content Credentials, підпис, історія змін'],
    ['scan-text', 'OCR і читабельність', 'розмір і контраст тексту для мобільної стрічки'],
  ];
  return `
  <div class="${ui.cls.card} dgn-fade" data-dgn="empty">
    <div data-dgn="drop-big" class="dgn-drop ${ui.cls.dropZone} !p-6 md:!p-10 group max-lg:!hidden">
      <div class="w-14 h-14 md:w-16 md:h-16 mb-2 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center group-hover:scale-110 group-hover:bg-violet-100 dark:group-hover:bg-violet-500/20 transition-all duration-300">
        <i data-lucide="scan-search" class="w-7 h-7 md:w-8 md:h-8 text-slate-400 dark:text-zinc-500 group-hover:text-violet-500" stroke-width="1.5"></i>
      </div>
      <h3 class="text-lg md:text-xl font-bold text-slate-800 dark:text-zinc-200">Перевірте креатив перед запуском</h3>
      <p class="text-xs md:text-sm text-slate-500 dark:text-zinc-500 max-w-md">Перетягніть зображення сюди, натисніть або вставте з буфера (Ctrl+V). Два файли одразу — основне + для порівняння.</p>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:mt-5">
      ${feats.map(([icon, t, d]) => `
        <div class="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/40 border border-slate-100 dark:border-zinc-800">
          <div class="w-8 h-8 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center shrink-0"><i data-lucide="${icon}" class="w-4 h-4 text-violet-500"></i></div>
          <div class="min-w-0"><p class="text-xs md:text-sm font-bold text-slate-800 dark:text-zinc-200">${e(t)}</p><p class="${ui.cls.muted} leading-snug">${e(d)}</p></div>
        </div>`).join('')}
    </div>
  </div>`;
}

// ---------------------------------------------------------------- Слоти файлів
function renderSlot(which) {
  const slot = $(`[data-dgn="slot-${which}"]`);
  const a = state[which];
  const loading = busy[which] > 0 && !a;
  if (!a) {
    const isMain = which === 'main';
    slot.innerHTML = `
      <div data-dgn="drop-${which}" role="button" tabindex="0" class="dgn-drop ${ui.cls.dropZone} ${isMain ? '!p-5 md:!p-6' : '!p-4 !gap-1'} group">
        ${loading ? '<i data-lucide="loader-2" class="w-6 h-6 text-violet-500 animate-spin"></i><p class="text-xs font-semibold text-slate-500 dark:text-zinc-400">Аналізуємо…</p>' : `
        <i data-lucide="${isMain ? 'image-plus' : 'images'}" class="${isMain ? 'w-7 h-7' : 'w-5 h-5'} text-slate-400 dark:text-zinc-500 group-hover:text-violet-500 transition-colors" stroke-width="1.5"></i>
        <p class="text-xs md:text-sm font-bold text-slate-700 dark:text-zinc-300">${isMain ? 'Оберіть або перетягніть зображення' : 'Додати друге зображення'}</p>
        <p class="${ui.cls.muted}">${isMain ? 'JPEG, PNG, WebP, GIF, AVIF, BMP…' : 'напр. оригінал і оброблена версія'}</p>`}
      </div>`;
  } else {
    const im = a.image || {};
    slot.innerHTML = `
      <div data-dgn="chip-${which}" class="dgn-drop flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/50">
        <div class="w-14 h-14 rounded-lg overflow-hidden v2-checker shrink-0 border border-slate-200 dark:border-zinc-700 flex items-center justify-center">
          ${a._url && !a.decodeError ? `<img src="${a._url}" alt="" class="w-full h-full object-contain">` : '<i data-lucide="file-question" class="w-5 h-5 text-slate-400"></i>'}
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-slate-800 dark:text-zinc-200 truncate" title="${e(a.file.name)}">${e(a.file.name)}</p>
          <p class="${ui.cls.muted} truncate">${im.width ? `${im.width}×${im.height} · ` : ''}${fmtBytes(a.file.size)} · ${e(a.format.detected)}</p>
        </div>
        <div class="flex items-center shrink-0">
          <button type="button" data-dgn="replace-${which}" class="${ui.cls.btnIcon}" title="Замінити"><i data-lucide="refresh-cw" class="w-4 h-4"></i></button>
          <button type="button" data-dgn="remove-${which}" class="${ui.cls.btnIcon} hover:!text-red-500" title="Прибрати"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
      </div>`;
  }
  $('[data-dgn="swap"]').classList.toggle('hidden', !(state.main && state.cmp));
  ui.refreshIcons();
}

function bindDrop(el, onFiles) {
  if (!el || el.dataset.dgnBound) return;
  el.dataset.dgnBound = '1';
  el.addEventListener('dragover', (ev) => { ev.preventDefault(); el.classList.add('drag-active'); });
  el.addEventListener('dragleave', () => el.classList.remove('drag-active'));
  el.addEventListener('drop', (ev) => {
    ev.preventDefault(); el.classList.remove('drag-active');
    const files = [...(ev.dataTransfer?.files || [])];
    if (files.length) onFiles(files);
  });
}

// ---------------------------------------------------------------- Аналіз одного файлу
// OpenCV.js 4.x — це Emscripten-модуль із методом then(): якщо віддати його в resolve()/await,
// проміс нескінченно «розгортає» thenable і блокує головний потік. Тому чекаємо готовності й повертаємо boolean.
function openCvReady(timeout) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      if (window.cv && window.cv.Mat && typeof window.cv.Laplacian === 'function') return resolve(true);
      if (performance.now() - t0 > timeout) return resolve(false);
      setTimeout(tick, 150);
    };
    tick();
  });
}

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (e1) {
    return ui.loadImage(file); // HTMLImageElement (SVG тощо); кидає, якщо браузер не вміє декодувати
  }
}

async function analyzeFile(file, onStep) {
  const a = { file: { name: file.name || 'clipboard.png', size: file.size, type: file.type || '', lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null } };
  onStep(0.05, 'Читаємо файл');
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  onStep(0.12, 'Розбираємо структуру');
  const c = await analyzeContainer(bytes);
  const mm = checkMismatch(c.id, a.file.name, a.file.type);
  a.format = {
    detected: c.formatName, id: c.id, container: c.container, mimeDetected: c.mime,
    extension: mm.ext, mime: mm.mime, extensionMatches: mm.extOk, mimeMatches: mm.mimeOk,
    bitDepth: c.bitDepth || null,
    colorType: c.colorTypeName || c.colorModel || (c.id === 'webp' ? (c.hasAlpha ? 'RGBA' : 'RGB') : null),
    encoding: c.id === 'jpeg' ? `${c.sof || '—'}${c.progressive ? ' · прогресивний' : ' · базовий (baseline)'}${c.scans > 1 ? `, сканів: ${c.scans}` : ''}`
      : c.id === 'png' ? `Deflate, черезрядковість: ${c.interlace || '—'}${c.paletteSize ? `, палітра ${c.paletteSize} кольорів` : ''}`
        : c.id === 'webp' ? c.compression || '—' : c.codec || c.compression || null,
    progressive: c.id === 'jpeg' ? !!c.progressive : null,
    chroma: c.chroma || null, quality: c.quality || null, qualityChroma: c.qualityChroma || null,
  };
  a.structure = {
    container: c.container,
    items: (c.segments || c.chunks || c.boxes || []).filter((s) => s.marker !== 'EOI').map((s) => ({ name: s.marker ? `${s.marker}${s.id ? ` · ${s.id}` : ''}` : s.type, length: s.length })),
    trailing: c.trailing || null, warnings: c.warnings || [], pngTexts: (c.texts || []).map((t) => ({ keyword: t.keyword, chunk: t.chunk, value: t.value.slice(0, 2000) })),
    idat: c.idat || null, gifExtensions: c.extensions || null,
  };
  onStep(0.2, 'SHA-256');
  a.hashes = { fileSha256: await sha256Hex(buf) };

  // Колір
  const col = { hasProfile: false };
  if (c.icc) {
    const p = parseIcc(c.icc);
    if (!p.error) {
      Object.assign(col, { hasProfile: true, description: p.description, version: p.version, deviceClass: p.deviceClass, colorSpace: p.colorSpace, copyright: p.copyright, platform: p.platform, size: c.icc.length, ...p.classification });
      col.source = c.id === 'jpeg' ? 'APP2 ICC_PROFILE' : c.id === 'png' ? `чанк iCCP «${c.iccName || ''}»` : c.id === 'webp' ? 'чанк ICCP' : 'colr (prof)';
    }
  }
  const cicp = describeCicp(c.nclx || c.cicp);
  if (cicp) { col.cicp = cicp.text; col.hdr = cicp.hdr; }
  if (!col.hasProfile) {
    if (c.colorModel === 'CMYK' || c.colorModel === 'YCCK') Object.assign(col, { name: 'CMYK (без профілю)', level: 'err', note: 'CMYK-JPEG без профілю: браузери показують кольори непередбачувано. Конвертуйте в sRGB.' });
    else if (cicp) Object.assign(col, { name: cicp.text, level: cicp.wide || cicp.hdr ? 'warn' : 'ok', note: cicp.wide ? 'Широкий колірний охоплення (CICP). Не всі платформи коректно його показують.' : 'Колірний простір задано CICP/NCLX.' });
    else if (c.srgbIntent) Object.assign(col, { name: 'sRGB (чанк sRGB)', level: 'ok', note: `sRGB явно вказано, інтент: ${c.srgbIntent}.` });
    else Object.assign(col, { name: 'Не вказано → sRGB', level: 'ok', note: 'Профілю немає — браузери й платформи трактують кольори як sRGB. Для вебу це нормально.' });
  }
  a.color = col;

  // Декодування
  onStep(0.3, 'Декодуємо зображення');
  let src = null;
  try { src = await decode(file); } catch (err) { a.decodeError = err && err.message ? err.message : 'не вдалося декодувати'; }
  const W = src ? (src.width || src.naturalWidth) : c.width; const H = src ? (src.height || src.naturalHeight) : c.height;
  a.image = {
    width: W || null, height: H || null, megapixels: W && H ? (W * H) / 1e6 : null, aspect: aspectInfo(W, H),
    storedWidth: c.width || null, storedHeight: c.height || null,
    orientation: c.exif?.orientation || null, animated: !!c.animated, frames: c.frames || null,
  };
  if (src && W && H) {
    onStep(0.4, 'Пікселі: прозорість і тон');
    const px = rasterize(src, MAX_ANALYSIS_PIXELS);
    a.analysisScale = px.scale;
    a._px = px; a._source = src;
    a.transparency = { alphaChannel: !!c.hasAlpha, ...alphaStats(px.data) };
    a.tone = toneStats(px.data);
    if (px.scale === 1) a.hashes.pixelSha256 = await sha256Hex(px.data);
    a.hashes.phash = phash(src, W, H);
    onStep(0.55, 'Різкість');
    const g = grayscale(src, 1024, W, H);
    const cv = (await openCvReady(1200)) ? window.cv : null;
    let value; let engine = 'JavaScript';
    if (cv) { try { value = laplacianVarianceCv(cv, g.gray, g.width, g.height); engine = 'OpenCV.js'; } catch (err) { value = undefined; } }
    if (value === undefined) value = laplacianVarianceJs(g.gray, g.width, g.height);
    const edge = edgeStrength(g.gray, g.width, g.height);
    const reg = regionalSharpness(g.gray, g.width, g.height);
    a.sharpness = { value, region: reg.value, sharpestZone: reg.best, edge, verdict: sharpnessVerdict(value, reg.value, edge), engine, size: `${g.width}×${g.height}` };
  }
  onStep(0.7, 'Метадані (ExifReader)');
  a.metadata = await readMetadata(buf, lazy, (c.texts || []).map((t) => `${t.keyword}=${t.value}`));
  onStep(0.85, 'C2PA / підписи');
  a.c2pa = await analyzeC2pa(bytes, c);
  a.c2pa.remoteManifest = (a.metadata.groups.find((g) => g.key === 'xmp')?.tags.find((t) => t.name === 'provenance') || {}).value || null;
  a.findings = findingsFor(a);
  a._bytes = bytes;
  a._file = file;
  try { a._url = URL.createObjectURL(file); } catch (err) { a._url = null; }
  onStep(1, 'Готово');
  return a;
}

function releaseAnalysis(a) {
  if (!a) return;
  try { if (a._url) URL.revokeObjectURL(a._url); } catch (err) { /* ignore */ }
  try { if (a._source && typeof a._source.close === 'function') a._source.close(); } catch (err) { /* ignore */ }
  for (const m of a.c2pa?.manifests || []) { if (m.thumbnail?._url) { URL.revokeObjectURL(m.thumbnail._url); m.thumbnail._url = null; } }
  if (a._px) { a._px.canvas.width = 0; a._px = null; }
}

async function setFile(which, file) {
  if (!file) return;
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|avif|heic|heif|jxl|bmp|tiff?|ico|svg)$/i.test(file.name || '')) {
    ui.toast(`Файл «${file.name}» не схожий на зображення`, 'warning');
    return;
  }
  const tokenKey = `${which}Token`;
  busy[tokenKey] = (busy[tokenKey] || 0) + 1;
  const token = busy[tokenKey];
  busy[which]++;
  const old = state[which];
  state[which] = null;
  releaseAnalysis(old);
  if (which === 'main') { state.ocr = null; state.readability = null; }
  state.compare = null;
  syncBusy();
  renderSlot(which);
  renderReport();
  const progress = ui.createProgress();
  const holder = $('[data-dgn="progress"]');
  holder.innerHTML = ''; holder.appendChild(progress.el);
  progress.set(0.02, which === 'main' ? 'Аналізуємо зображення…' : 'Аналізуємо друге зображення…');
  try {
    const a = await analyzeFile(file, (p, t) => progress.set(p, t));
    if (busy[tokenKey] !== token) { releaseAnalysis(a); return; }
    state[which] = a;
    if (state.main && state.cmp) {
      progress.set(1, 'Порівнюємо зображення…');
      await ctxRef.lazy.yieldToUi();
      state.compare = compareImages(state.main, state.cmp);
    }
  } catch (err) {
    console.error('[Діагностика]', err);
    ui.toast(`Не вдалося проаналізувати файл: ${err.message || err}`, 'warning');
  } finally {
    busy[which]--;
    progress.hide();
    renderSlot(which);
    renderReport();
    syncBusy();
  }
}

/** Стан для автотестів і доступності: data-dgn-busy на корені розділу. */
function syncBusy() {
  const n = busy.main + busy.cmp;
  root.dataset.dgnBusy = String(n);
  root.setAttribute('aria-busy', n ? 'true' : 'false');
}

// ---------------------------------------------------------------- Порівняння
function flat(source, w, h, sw, sh) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(source, 0, 0, sw, sh, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}
function luma(d) {
  const out = new Float32Array(d.length / 4);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return out;
}
function compareImages(A, B) {
  if (!A._source || !B._source) return { error: 'Одне з зображень не вдалося декодувати — піксельне порівняння неможливе.' };
  const W = A.image.width; const H = A.image.height;
  const k = Math.min(1, Math.sqrt(COMPARE_PIXELS / (W * H)));
  const w = Math.max(8, Math.round(W * k)); const h = Math.max(8, Math.round(H * k));
  const da = flat(A._source, w, h, W, H);
  const db = flat(B._source, w, h, B.image.width, B.image.height);
  const la = luma(da); const lb = luma(db);
  const s = ssim(la, lb, w, h);
  const p = psnr(la, lb);
  const pr = psnrRgb(da, db);
  const d = diffStats(da, db);
  const ar = Math.abs(Math.log((A.image.width / A.image.height) / (B.image.width / B.image.height)));
  return {
    width: w, height: h, scale: k,
    ssim: s.value, ssimText: interpretSsim(s.value).text, ssimLevel: interpretSsim(s.value).level,
    psnr: p.value, psnrText: interpretPsnr(p.value).text, mse: p.mse, psnrRgb: pr.value,
    changedPct: d.changedPct, maxDelta: d.maxDelta, meanDelta: d.meanDelta,
    phashDistance: A.hashes.phash && B.hashes.phash ? hamming(A.hashes.phash, B.hashes.phash) : null,
    resized: A.image.width !== B.image.width || A.image.height !== B.image.height,
    aspectDiffers: ar > 0.01, sameBytes: A.hashes.fileSha256 === B.hashes.fileSha256,
    _diff: d.diff, _base: da,
  };
}

// ---------------------------------------------------------------- Звіт (головна колонка)
function renderReport() {
  const box = $('[data-dgn="report"]');
  const a = state.main;
  const has = !!a;
  for (const k of ['export-json', 'export-html', 'export-md', 'copy-report']) $(`[data-dgn="${k}"]`).disabled = !has;
  $('[data-dgn="ocr-run"]').disabled = !(a && a._source) || !!state.ocrBusy;
  if (!a) {
    box.innerHTML = busy.main ? '' : emptyState();
    const big = $('[data-dgn="drop-big"]');
    if (big) {
      big.addEventListener('click', () => $('[data-dgn="file-main"]').click());
      bindDrop(big, handleDropped);
    }
    ui.refreshIcons();
    return;
  }
  box.innerHTML = [
    summaryCard(a),
    `<div class="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-5 min-w-0">${formatCard(a)}${colorCard(a)}${transparencyCard(a)}${sharpnessCard(a)}</div>`,
    toneCard(a),
    hashCard(a),
    compareCard(),
    metadataCard(a),
    c2paCard(a),
    ocrCard(),
  ].join('');
  drawHistogram();
  drawHeatmap();
  drawOcrOverlay();
  bindReportEvents();
  ui.refreshIcons();
}

function summaryCard(a) {
  const im = a.image || {};
  const chips = [
    [a.format.detected, 'file-type'], im.width ? [`${im.width}×${im.height}`, 'maximize'] : null, im.megapixels ? [`${fmtNum(im.megapixels, 2)} Мп`, 'grid-3x3'] : null,
    im.aspect ? [`${im.aspect.exact}${im.aspect.exact !== im.aspect.nearest ? ` ≈ ${im.aspect.nearest}` : ''}`, 'ratio'] : null, [fmtBytes(a.file.size), 'hard-drive'],
  ].filter(Boolean);
  const counts = { err: 0, warn: 0 };
  a.findings.forEach((f) => { if (counts[f.level] != null) counts[f.level]++; });
  const status = counts.err ? badge('err', `Критичних: ${counts.err}`) : counts.warn ? badge('warn', `Попереджень: ${counts.warn}`) : badge('ok', 'Без проблем');
  return `
  <div class="${ui.cls.card} dgn-fade" data-dgn="summary">
    <div class="flex flex-col md:flex-row gap-5">
      <div class="md:w-[40%] shrink-0">
        <div class="v2-checker rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-700 flex items-center justify-center h-[220px] md:h-[280px]">
          ${a._url && !a.decodeError ? `<img src="${a._url}" alt="Попередній перегляд" class="max-w-full max-h-full object-contain">` : `<div class="text-center p-4"><i data-lucide="image-off" class="w-8 h-8 mx-auto text-slate-400"></i><p class="${ui.cls.muted} mt-2">Браузер не може показати цей формат</p></div>`}
        </div>
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="${ui.cls.label}">Звіт діагностики</p>
            <h3 class="text-base md:text-xl font-bold text-slate-900 dark:text-zinc-100 truncate" title="${e(a.file.name)}">${e(a.file.name)}</h3>
          </div>
          <div class="shrink-0 pt-1">${status}</div>
        </div>
        <div class="flex flex-wrap gap-1.5 mt-3">${chips.map(([t, icon]) => `<span class="${ui.cls.chip}"><i data-lucide="${icon}" class="w-3 h-3"></i>${e(t)}</span>`).join('')}</div>
        <p class="${ui.cls.label} mt-5">Висновки</p>
        <ul class="flex flex-col gap-1.5" data-dgn="findings">
          ${a.findings.map((f) => `<li class="flex gap-2 items-start text-xs md:text-[13px] leading-snug text-slate-700 dark:text-zinc-300" data-level="${f.level}"><i data-lucide="${LEVEL[f.level].icon}" class="w-4 h-4 shrink-0 ${LEVEL[f.level].text}"></i><span class="min-w-0">${e(f.text)}</span></li>`).join('')}
        </ul>
      </div>
    </div>
  </div>`;
}

function formatCard(a) {
  const fm = a.format; const im = a.image || {};
  const match = fm.extensionMatches && fm.mimeMatches;
  const rows = [
    ['Формат (за сигнатурою)', `${badge(fm.id === 'unknown' ? 'err' : 'info', fm.detected, metric('format', fm.detected))}`],
    ['Розширення / MIME', `${e(fm.extension ? `.${fm.extension}` : '—')} / ${e(fm.mime || '—')} ${match ? badge('ok', 'збігаються') : badge('warn', 'не збігаються')}`],
    ['Розмір', im.width ? `<span ${metric('width', im.width)}>${im.width}</span>×<span ${metric('height', im.height)}>${im.height}</span> px` : '—'],
    ['Мегапікселі', im.megapixels ? fmtNum(im.megapixels, 2) : '—'],
    ['Пропорції', im.aspect ? `${e(im.aspect.exact)} <span class="text-slate-400 dark:text-zinc-500 font-normal">(${im.aspect.ratio})</span>` : '—'],
    ['Найближчий стандарт', im.aspect ? `${im.aspect.matches ? badge('ok', im.aspect.nearest) : badge('warn', `${im.aspect.nearest} · ±${im.aspect.deviationPct}%`)}<span class="block text-[11px] font-normal text-slate-500 dark:text-zinc-400 mt-0.5">${e(im.aspect.nearestUse)}</span>` : '—'],
    ['Вага файлу', `<span ${metric('fileSize', a.file.size)}>${fmtBytes(a.file.size)}</span>${im.megapixels ? ` <span class="text-slate-400 dark:text-zinc-500 font-normal">· ${fmtNum((a.file.size * 8) / (im.width * im.height), 2)} біт/пікс.</span>` : ''}`],
    fm.bitDepth || fm.colorType ? ['Глибина / колір', e([fm.bitDepth ? `${fm.bitDepth} біт/канал` : '', fm.colorType || ''].filter(Boolean).join(' · '))] : null,
    fm.encoding ? ['Кодування', `<span ${metric('encoding', fm.progressive == null ? '' : fm.progressive ? 'progressive' : 'baseline')}>${e(fm.encoding)}</span>`] : null,
    fm.chroma ? ['Субдискретизація', e(fm.chroma)] : null,
    fm.quality ? ['Якість JPEG (оцінка)', `≈ ${fm.quality}${fm.qualityChroma ? ` <span class="text-slate-400 dark:text-zinc-500 font-normal">/ кольор. ${fm.qualityChroma}</span>` : ''}`] : null,
    im.animated ? ['Анімація', `${im.frames || '?'} кадрів`] : null,
    im.orientation && im.orientation !== 1 ? ['EXIF-орієнтація', `${im.orientation} (у файлі ${im.storedWidth}×${im.storedHeight})`] : null,
  ];
  return `<div class="${ui.cls.card} min-w-0">${cardHead('ruler', 'Розмір і формат')}${kv(rows)}</div>`;
}

function colorCard(a) {
  const c = a.color;
  const rows = [
    ['Колірний простір', `${badge(c.level || 'info', c.name || '—', metric('colorSpace', c.id || c.name || ''))}`],
    ['ICC-профіль', c.hasProfile ? `<span ${metric('icc', 'yes')}>${e(c.description || 'без опису')}</span>` : `<span ${metric('icc', 'no')} class="text-slate-500 dark:text-zinc-400">немає</span>`],
    c.hasProfile ? ['Версія / клас', e(`v${c.version} · ${c.deviceClass} · ${c.colorSpace}`)] : null,
    c.hasProfile ? ['Де в файлі', `${e(c.source)} <span class="text-slate-400 dark:text-zinc-500 font-normal">· ${fmtBytes(c.size)}</span>`] : null,
    c.hasProfile && c.matchedBy ? ['Визначено за', e(c.matchedBy)] : null,
    c.copyright ? ['Copyright профілю', e(c.copyright)] : null,
    c.cicp ? ['CICP / NCLX', e(c.cicp)] : null,
  ];
  return `<div class="${ui.cls.card} min-w-0">${cardHead('palette', 'Колір і профіль')}${kv(rows)}
    <div class="mt-4">${notice(c.level === 'err' ? 'err' : c.level === 'warn' ? 'warn' : 'ok', e(c.note || ''))}</div></div>`;
}

function transparencyCard(a) {
  const t = a.transparency;
  if (!t) return `<div class="${ui.cls.card} min-w-0">${cardHead('layers', 'Прозорість')}<p class="${ui.cls.muted}">Недоступно: зображення не декодовано.</p></div>`;
  const bar = (v, color) => `<div class="h-2 rounded-full ${color}" style="width:${Math.max(v > 0 ? 1.5 : 0, Math.min(100, v)).toFixed(2)}%"></div>`;
  return `<div class="${ui.cls.card} min-w-0">${cardHead('layers', 'Прозорість', t.anyTransparency ? badge('info', 'Є прозорість', metric('hasTransparency', 'yes')) : badge('ok', 'Непрозоре', metric('hasTransparency', 'no')))}
    <div class="flex gap-4 items-stretch">
      <div class="v2-checker w-24 h-24 md:w-28 md:h-28 rounded-xl border border-slate-200 dark:border-zinc-700 overflow-hidden flex items-center justify-center shrink-0">
        ${a._url ? `<img src="${a._url}" alt="" class="max-w-full max-h-full object-contain">` : ''}
      </div>
      <div class="min-w-0 flex-1 flex flex-col justify-center gap-2.5">
        <div><div class="flex justify-between text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1"><span>Прозорі</span><span ${metric('transparentPct', t.transparentPct.toFixed(4))}>${pct(t.transparentPct, 2)}</span></div><div class="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">${bar(t.transparentPct, 'bg-violet-500')}</div></div>
        <div><div class="flex justify-between text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1"><span>Напівпрозорі</span><span ${metric('semiPct', t.semiPct.toFixed(4))}>${pct(t.semiPct, 2)}</span></div><div class="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">${bar(t.semiPct, 'bg-pink-500')}</div></div>
        <div><div class="flex justify-between text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1"><span>Непрозорі</span><span>${pct(t.opaquePct, 2)}</span></div><div class="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">${bar(t.opaquePct, 'bg-slate-400 dark:bg-zinc-500')}</div></div>
      </div>
    </div>
    <p class="${ui.cls.muted} mt-3">Альфа-канал у файлі: <b class="text-slate-700 dark:text-zinc-300" ${metric('alphaChannel', t.alphaChannel ? 'yes' : 'no')}>${t.alphaChannel ? 'так' : 'ні'}</b>${a.analysisScale < 1 ? ' · оцінка на зменшеній копії' : ''}</p></div>`;
}

function sharpnessCard(a) {
  const s = a.sharpness;
  if (!s) return `<div class="${ui.cls.card} min-w-0">${cardHead('focus', 'Різкість')}<p class="${ui.cls.muted}">Недоступно: зображення не декодовано.</p></div>`;
  const T = SHARPNESS_THRESHOLDS;
  // Логарифмічна шкала 1…10000 для маркера найрізкішої зони
  const pos = (v) => Math.max(0, Math.min(100, (Math.log10(Math.max(1, v)) / 4) * 100));
  const mark = (v) => `<div class="absolute top-3 text-[10px] text-slate-400 dark:text-zinc-500" style="left:${pos(v).toFixed(1)}%;transform:translateX(-50%)">${v}</div>`;
  return `<div class="${ui.cls.card} min-w-0">${cardHead('focus', 'Різкість', badge(s.verdict.level, s.verdict.text, metric('sharpnessVerdict', s.verdict.key)))}
    <div class="grid grid-cols-2 gap-2">
      ${tile('Весь кадр', `<span ${metric('sharpness', s.value.toFixed(3))}>${fmtNum(s.value, 0)}</span>`, `дисперсія Лапласіана · ${e(s.engine)}`)}
      ${tile('Найрізкіша зона', `<span ${metric('sharpnessRegion', s.region.toFixed(3))}>${fmtNum(s.region, 0)}</span>`, 'середнє 3 найкращих із 36 зон')}
    </div>
    <div class="relative mt-4 mb-1">
      <div class="dgn-meter h-2 rounded-full opacity-80"></div>
      <div class="absolute -top-1 w-1 h-4 rounded-full bg-slate-900 dark:bg-white shadow ring-2 ring-white dark:ring-zinc-900" style="left:calc(${pos(s.region).toFixed(1)}% - 2px)" title="Найрізкіша зона"></div>
      ${mark(T.blurry)}${mark(T.sharp)}
    </div>
    <div class="flex justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500 mt-4"><span>розмите</span><span>нормальне</span><span>різке</span></div>
    <div class="flex items-center justify-between gap-3 mt-3 py-2 px-3 rounded-lg bg-slate-50 dark:bg-zinc-800/50 border border-slate-100 dark:border-zinc-800">
      <span class="text-[11px] text-slate-500 dark:text-zinc-400">Сила контурів <span class="opacity-70">(99.8-й перцентиль |L|)</span></span>
      <span class="text-xs font-bold text-slate-800 dark:text-zinc-100" ${metric('edgeStrength', s.edge)}>${s.edge}</span>
    </div>
    ${s.verdict.note ? `<p class="text-[11px] text-slate-600 dark:text-zinc-300 mt-2">${e(s.verdict.note[0].toUpperCase() + s.verdict.note.slice(1))}.</p>` : ''}
    <p class="${ui.cls.muted} mt-2 leading-relaxed">Дисперсія Лапласіана на сірій копії ${e(s.size)}. Вердикт — за найрізкішою зоною (сітка 6×6), щоб фото з розмитим фоном і однотонні макети не вважались розмитими: &lt; ${T.blurry} — розмите, ${T.blurry}–${T.sharp} — нормальне, ≥ ${T.sharp} при чітких контурах (≥ ${T.edgeCrisp}) — різке. Якщо навіть найчіткіші контури слабкі (&lt; ${T.edgeSoft}) — розмите.</p></div>`;
}

function toneCard(a) {
  const t = a.tone;
  if (!t || t.empty) return '';
  const legend = [['R', 'bg-red-500'], ['G', 'bg-green-500'], ['B', 'bg-blue-500'], ['Яскравість', 'bg-slate-700 dark:bg-zinc-200']];
  return `<div class="${ui.cls.card} min-w-0">${cardHead('chart-column', 'Гістограма', `<div class="flex flex-wrap gap-x-3 gap-y-1 justify-end">${legend.map(([l, c]) => `<span class="flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-zinc-400"><span class="w-2.5 h-2.5 rounded-sm ${c}"></span>${l}</span>`).join('')}</div>`)}
    <div class="rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-100 dark:border-zinc-800 p-2 md:p-3">
      <canvas data-dgn="histogram" class="block w-full h-[170px] md:h-[200px]" aria-label="Гістограма RGB і яскравості"></canvas>
    </div>
    <div class="grid grid-cols-2 md:grid-cols-3 gap-2 md:gap-3 mt-4">
      ${tile('Середня яскравість', `${fmtNum(t.meanBrightness, 0)}<span class="text-xs text-slate-400 font-semibold">/255</span>`, `${pct(t.brightnessPct, 0)} · ${t.meanBrightness < 60 ? 'темне' : t.meanBrightness > 200 ? 'дуже світле' : 'збалансоване'}`, metric('brightness', t.meanBrightness.toFixed(2)))}
      ${tile('Контраст (σ)', fmtNum(t.contrast, 1), t.contrast < 25 ? 'низький' : t.contrast > 75 ? 'високий' : 'нормальний', metric('contrast', t.contrast.toFixed(2)))}
      ${tile('Діапазон', `${t.p1}–${t.p99}`, '1–99 перцентиль яскравості')}
      ${tile('Провали в тінях', pct(t.clipShadowsPct, 2), 'яскравість ≤ 2', metric('clipShadows', t.clipShadowsPct.toFixed(3)), t.clipShadowsPct > 5 ? '!border-orange-300 dark:!border-orange-500/40' : '')}
      ${tile('Пересвіти', pct(t.clipHighlightsPct, 2), 'яскравість ≥ 253', metric('clipHighlights', t.clipHighlightsPct.toFixed(3)), t.clipHighlightsPct > 5 ? '!border-orange-300 dark:!border-orange-500/40' : '')}
      ${tile('Насиченість', pct(t.saturationPct, 0), 'середня (HSV)')}
    </div></div>`;
}

function hashCard(a) {
  const row = (label, val, key, hint) => `
    <div class="py-2.5">
      <div class="flex items-center justify-between gap-2"><p class="${ui.cls.label} !mb-0">${e(label)}</p>${val ? `<button type="button" class="${ui.cls.btnGhost} !px-1.5 !py-0.5" data-dgn-copy="${e(val)}" title="Копіювати"><i data-lucide="copy" class="w-3.5 h-3.5"></i></button>` : ''}</div>
      <p class="dgn-mono text-[11px] md:text-xs break-all text-slate-700 dark:text-zinc-300 mt-1" ${metric(key, val || '')}>${e(val || '—')}</p>
      ${hint ? `<p class="${ui.cls.muted} mt-0.5">${hint}</p>` : ''}
    </div>`;
  return `<div class="${ui.cls.card} min-w-0">${cardHead('fingerprint', 'Хеші та відбитки')}
    <div class="divide-y divide-slate-100 dark:divide-zinc-800/80 -my-2">
      ${row('SHA-256 файлу', a.hashes.fileSha256, 'sha256', 'Змінюється від будь-якої зміни байтів, навіть метаданих.')}
      ${row('SHA-256 декодованих пікселів (RGBA)', a.hashes.pixelSha256, 'pixelSha256', a.hashes.pixelSha256 ? 'Не залежить від метаданих; може відрізнятися між браузерами (декодер, колірне керування).' : 'Не рахується для дуже великих або недекодованих зображень.')}
      ${row('pHash (перцептивний, 64 біти)', a.hashes.phash, 'phash', 'Схожі зображення мають близькі pHash — так платформи знаходять дублікати.')}
    </div></div>`;
}

function compareCard() {
  const A = state.main; const B = state.cmp; const c = state.compare;
  if (!B) {
    return `<div class="${ui.cls.card} min-w-0" data-dgn="compare-empty">
      <div class="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
        <div class="w-10 h-10 rounded-xl bg-pink-100 dark:bg-pink-500/10 flex items-center justify-center shrink-0"><i data-lucide="git-compare" class="w-5 h-5 text-pink-500"></i></div>
        <div class="min-w-0 flex-1"><p class="text-sm font-bold text-slate-800 dark:text-zinc-200">Порівняння двох версій</p><p class="${ui.cls.muted} leading-relaxed">Додайте друге зображення (напр. оригінал і оброблений креатив) — порахуємо SSIM, PSNR, відстань pHash і покажемо карту різниці.</p></div>
        <button type="button" data-dgn="add-cmp" class="${ui.cls.btnSecondary} shrink-0"><i data-lucide="plus" class="w-4 h-4"></i>Додати</button>
      </div></div>`;
  }
  if (!c || c.error) return `<div class="${ui.cls.card}">${cardHead('git-compare', 'Порівняння')}${notice('warn', e(c?.error || 'Порівняння ще не виконано.'))}</div>`;
  const ss = interpretSsim(c.ssim); const ps = interpretPsnr(c.psnr);
  const cell = (v, diff) => `<td class="py-2 px-2 md:px-3 align-top break-words ${diff ? 'font-semibold text-slate-900 dark:text-zinc-100' : ''}">${v}</td>`;
  const cmpRow = (label, va, vb) => {
    const diff = String(va) !== String(vb);
    return `<tr class="border-t border-slate-100 dark:border-zinc-800 ${diff ? 'bg-amber-50/70 dark:bg-amber-500/5' : ''}" ${diff ? 'data-diff="1"' : ''}><th class="py-2 px-2 md:px-3 text-left font-semibold text-slate-500 dark:text-zinc-400 ${diff ? 'border-l-2 border-amber-400' : 'border-l-2 border-transparent'}">${e(label)}</th>${cell(e(va), diff)}${cell(e(vb), diff)}</tr>`;
  };
  const sens = (x) => (x.metadata?.ok ? `${x.metadata.sensitive.length}` : '—');
  return `<div class="${ui.cls.card} min-w-0" data-dgn="compare">${cardHead('git-compare', 'Порівняння зображень', c.sameBytes ? badge('info', 'Ідентичні файли') : badge(ss.level === 'err' ? 'err' : ss.level === 'warn' ? 'warn' : 'info', ss.text))}
    <div class="grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3">
      ${tile('SSIM', fmtNum(c.ssim, 4), e(ss.text), metric('ssim', c.ssim))}
      ${tile('PSNR', Number.isFinite(c.psnr) ? `${fmtNum(c.psnr, 2)} <span class="text-xs text-slate-400 font-semibold">dB</span>` : '∞', e(ps.text), metric('psnr', Number.isFinite(c.psnr) ? c.psnr : 'Infinity'))}
      ${tile('Змінено пікселів', pct(c.changedPct, 2), `макс. Δ ${c.maxDelta}, сер. Δ ${fmtNum(c.meanDelta, 2)}`, metric('changedPct', c.changedPct))}
      ${tile('Відстань pHash', c.phashDistance == null ? '—' : `${c.phashDistance}<span class="text-xs text-slate-400 font-semibold">/64</span>`, c.phashDistance == null ? '' : c.phashDistance <= 4 ? 'перцептивно однакові' : c.phashDistance <= 12 ? 'схожі' : 'різні', metric('phashDistance', c.phashDistance ?? ''))}
    </div>
    <div class="mt-4 grid grid-cols-1 lg:grid-cols-5 gap-4">
      <div class="lg:col-span-3 min-w-0">
        <div class="flex items-center justify-between gap-2 mb-2">
          <p class="${ui.cls.label} !mb-0">Карта різниці</p>
          <label class="flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">Підсилення
            <select data-dgn="heat-amp" class="bg-input dark:bg-dark-input border border-slate-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs text-slate-800 dark:text-zinc-100">
              ${[1, 4, 10, 25].map((v) => `<option value="${v}" ${v === (state.heatAmp || 4) ? 'selected' : ''}>×${v}</option>`).join('')}
            </select></label>
        </div>
        <div class="rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 bg-zinc-900 flex items-center justify-center"><canvas data-dgn="heatmap" class="block max-w-full h-auto max-h-[380px]"></canvas></div>
        <div class="mt-2 h-2 rounded-full" style="background:${HEAT_GRADIENT_CSS}"></div>
        <div class="flex justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500 mt-1"><span>без змін</span><span>сильні зміни</span></div>
      </div>
      <div class="lg:col-span-2 min-w-0 flex flex-col gap-3">
        <div class="grid grid-cols-2 gap-2">
          ${[['Основне', A], ['Порівняння', B]].map(([l, x]) => `<div class="min-w-0"><div class="v2-checker rounded-lg border border-slate-200 dark:border-zinc-700 h-24 flex items-center justify-center overflow-hidden">${x._url ? `<img src="${x._url}" class="max-w-full max-h-full object-contain" alt="">` : ''}</div><p class="${ui.cls.muted} mt-1 truncate"><b class="text-slate-600 dark:text-zinc-300">${l}</b> · ${x.image?.width}×${x.image?.height}</p></div>`).join('')}
        </div>
        ${c.resized ? notice(c.aspectDiffers ? 'warn' : 'info', `Розміри різні — друге зображення масштабовано до ${A.image.width}×${A.image.height}${c.aspectDiffers ? ', пропорції не збігаються (картинку розтягнуто)' : ''}. Метрики пораховано на ${c.width}×${c.height} px.`) : `<p class="${ui.cls.muted}">Метрики пораховано на ${c.width}×${c.height} px (яскравість, гаусове вікно 11×11, σ = 1.5).</p>`}
        <p class="${ui.cls.muted} leading-relaxed">SSIM: 1 — ідентичні, &gt; 0.97 — різницю майже не видно, &lt; 0.9 — помітні зміни. PSNR: &gt; 40 dB — непомітно оку, 30–40 — незначно, &lt; 20 — сильно.</p>
      </div>
    </div>
    <div class="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-zinc-800">
      <table class="w-full min-w-[300px] text-xs text-slate-700 dark:text-zinc-300">
        <thead class="bg-slate-50 dark:bg-zinc-800/60 text-[10px] uppercase tracking-wide text-slate-500 dark:text-zinc-400"><tr><th class="py-2 px-2 md:px-3 text-left border-l-2 border-transparent">Параметр</th><th class="py-2 px-2 md:px-3 text-left">Основне</th><th class="py-2 px-2 md:px-3 text-left">Порівняння</th></tr></thead>
        <tbody>
          ${cmpRow('Формат', A.format.detected, B.format.detected)}
          ${cmpRow('Розмір', `${A.image.width}×${A.image.height}`, `${B.image.width}×${B.image.height}`)}
          ${cmpRow('Вага', fmtBytes(A.file.size), fmtBytes(B.file.size))}
          ${cmpRow('SHA-256', `${A.hashes.fileSha256.slice(0, 10)}…`, `${B.hashes.fileSha256.slice(0, 10)}…`)}
          ${cmpRow('Колір', A.color.name, B.color.name)}
          ${cmpRow('Тегів метаданих', A.metadata?.total ?? '—', B.metadata?.total ?? '—')}
          ${cmpRow('Чутливих тегів', sens(A), sens(B))}
          ${cmpRow('C2PA', A.c2pa?.found ? 'є' : 'немає', B.c2pa?.found ? 'є' : 'немає')}
          ${cmpRow('Різкість', A.sharpness ? fmtNum(A.sharpness.value, 0) : '—', B.sharpness ? fmtNum(B.sharpness.value, 0) : '—')}
          ${cmpRow('Яскравість', A.tone ? fmtNum(A.tone.meanBrightness, 0) : '—', B.tone ? fmtNum(B.tone.meanBrightness, 0) : '—')}
        </tbody>
      </table>
    </div></div>`;
}

function flagBadges(t) {
  const out = [];
  if (t.flags.sensitive) out.push(`<span class="${ui.cls.badgeErr} !text-[10px]"><i data-lucide="eye" class="w-3 h-3"></i>${e(t.flags.sensitive)}</span>`);
  if (t.flags.provenance) out.push(`<span class="${ui.cls.badgeOk} !text-[10px]"><i data-lucide="bookmark-check" class="w-3 h-3"></i>Важливо · ${e(t.flags.provenance)}</span>`);
  if (t.flags.personal && !t.flags.sensitive) out.push(`<span class="${ui.cls.badgeWarn} !text-[10px]">${e(t.flags.personal)}</span>`);
  return out.join(' ');
}

function valueHtml(v) {
  const s = String(v ?? '');
  if (s.length <= 280) return e(s);
  return `${e(s.slice(0, 220))}… <details class="inline"><summary class="inline text-violet-600 dark:text-violet-400 font-semibold">показати повністю</summary><span class="block mt-1 whitespace-pre-wrap">${e(s)}</span></details>`;
}

function metadataCard(a) {
  const md = a.metadata;
  if (!md) return '';
  const head = cardHead('shield-alert', 'Метадані', md.ok ? `<span class="${ui.cls.chip}" ${metric('metaTotal', md.total)}>${md.total} тегів</span>` : '');
  if (!md.ok) return `<div class="${ui.cls.card}">${head}${notice('warn', e(md.error || 'Метадані не прочитано'))}</div>`;
  const cats = sensitiveCategories(md);
  const sensBlock = md.sensitive.length
    ? `<div class="rounded-xl border border-red-200 dark:border-red-500/25 bg-red-50 dark:bg-red-500/10 p-3 md:p-4" data-dgn="sensitive">
        <p class="text-sm font-bold text-red-700 dark:text-red-300 flex items-center gap-2"><i data-lucide="eye" class="w-4 h-4"></i>Чутливі дані: ${md.sensitive.length}</p>
        <div class="flex flex-wrap gap-1.5 mt-2">${cats.map((x) => `<span class="${ui.cls.badgeErr}">${e(x.reason)} · ${x.count}</span>`).join('')}</div>
        <ul class="mt-3 flex flex-col gap-1">${md.sensitive.slice(0, 40).map((x) => `<li class="text-xs text-red-900 dark:text-red-200 break-words" data-dgn-sensitive="${e(x.name)}"><span class="dgn-mono font-semibold">${e(x.name)}</span> <span class="opacity-60">(${e(x.group)})</span>: ${e(x.value)}</li>`).join('')}</ul>
        <p class="text-[11px] text-red-800/80 dark:text-red-300/70 mt-3">Ці поля можуть розкрити місце зйомки, пристрій або особу. Перед публікацією приберіть їх у редакторі чи конвертері — цей інструмент лише читає файл.</p>
      </div>`
    : notice('ok', 'Чутливих персональних даних (GPS, серійні номери, контакти, коментарі, унікальні ID) не знайдено.');
  const provBlock = md.provenance.length
    ? `<div class="rounded-xl border border-emerald-200 dark:border-emerald-500/25 bg-emerald-50 dark:bg-emerald-500/10 p-3 md:p-4" data-dgn="provenance">
        <p class="text-sm font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2"><i data-lucide="bookmark-check" class="w-4 h-4"></i>Авторство і походження — важливо, збережено</p>
        <ul class="mt-2 flex flex-col gap-1">${md.provenance.slice(0, 30).map((x) => `<li class="text-xs text-emerald-900 dark:text-emerald-200 break-words" data-dgn-provenance="${e(x.name)}"><span class="dgn-mono font-semibold">${e(x.name)}</span> <span class="opacity-60">(${e(x.group)})</span>: ${e(x.value)}${x.note ? ` — <b>${e(x.note)}</b>` : ''}</li>`).join('')}</ul>
        ${md.digitalSourceType ? `<p class="text-[11px] text-emerald-800/80 dark:text-emerald-300/70 mt-2">DigitalSourceType (IPTC) описує, як створено зображення. Значення <b>trainedAlgorithmicMedia</b> означає «згенеровано ШІ»; платформи використовують його для міток «AI info».</p>` : ''}
      </div>` : '';
  const aiBlock = md.aiMarkers.length ? notice('warn', `<b>Ознаки ШІ в метаданих:</b> ${e(md.aiMarkers.join(', '))}. Це текстові сліди у файлі, а не аналіз пікселів.`, 'sparkles') : '';
  const thumb = md.thumbnail
    ? `<div class="flex gap-3 items-center p-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/40" data-dgn="exif-thumb">
        ${md.thumbnail.base64 ? `<img src="data:${e(md.thumbnail.type || 'image/jpeg')};base64,${md.thumbnail.base64}" alt="EXIF-мініатюра" class="w-20 h-20 object-contain rounded-lg v2-checker border border-slate-200 dark:border-zinc-700 shrink-0">` : ''}
        <p class="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed"><b class="text-slate-800 dark:text-zinc-200">Вбудована EXIF-мініатюра</b> (${fmtBytes(md.thumbnail.bytes)}). Порівняйте з основним зображенням: після обрізання чи ретуші мініатюра часто залишається старою.</p>
      </div>` : '';
  const hist = md.xmpHistory?.length
    ? `<div><p class="${ui.cls.label}">Історія редагування (xmpMM:History)</p><ol class="relative border-l border-slate-200 dark:border-zinc-700 ml-1.5 flex flex-col gap-2">${md.xmpHistory.slice(0, 20).map((x) => `<li class="pl-4 relative text-xs text-slate-700 dark:text-zinc-300"><span class="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-violet-500"></span><b>${e(x.action || '—')}</b>${x.softwareAgent ? ` · ${e(x.softwareAgent)}` : ''}${x.when ? `<span class="block ${ui.cls.muted}">${e(x.when)}</span>` : ''}</li>`).join('')}</ol></div>` : '';
  const groups = md.groups.map((g) => {
    const sensN = g.tags.filter((t) => t.flags.sensitive).length;
    const open = sensN > 0 && g.tags.length <= 60;
    return `<details class="rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden" ${open ? 'open' : ''} data-dgn-group="${e(g.key)}">
      <summary class="flex items-center gap-2 px-3 py-2.5 bg-slate-50 dark:bg-zinc-800/50 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors">
        <i data-lucide="chevron-right" class="dgn-chevron w-4 h-4 text-slate-400"></i>
        <span class="text-xs md:text-sm font-bold text-slate-700 dark:text-zinc-200">${e(g.title)}</span>
        <span class="${ui.cls.chip} !py-0 !px-2">${g.tags.length}</span>
        ${sensN ? `<span class="${ui.cls.badgeErr} ml-auto">${sensN} чутл.</span>` : ''}
      </summary>
      <div class="p-1.5 md:p-2 flex flex-col">
        ${g.tags.map((t) => `<div class="grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-0.5 py-1.5 px-2 rounded-lg ${t.flags.sensitive ? 'bg-red-50 dark:bg-red-500/10' : t.flags.provenance ? 'bg-emerald-50/60 dark:bg-emerald-500/5' : ''}" data-dgn-tag="${e(t.name)}" ${t.flags.sensitive ? 'data-sensitive="1"' : ''} ${t.flags.provenance ? 'data-provenance="1"' : ''}>
          <div class="dgn-mono text-[11px] md:text-xs ${t.flags.sensitive ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-slate-500 dark:text-zinc-400'} break-all">${e(t.name)}</div>
          <div class="text-xs md:text-[13px] text-slate-800 dark:text-zinc-200 break-words min-w-0">${valueHtml(t.value)}${t.note ? ` <span class="${ui.cls.badgeInfo} !text-[10px]">${e(t.note)}</span>` : ''} ${flagBadges(t)}</div>
        </div>`).join('')}
      </div></details>`;
  }).join('');
  return `<div class="${ui.cls.card} min-w-0" data-dgn="metadata">${head}
    <div class="flex flex-col gap-3">
      ${md.error ? notice('warn', e(md.error)) : ''}
      ${sensBlock}${provBlock}${aiBlock}${thumb}${hist}
      ${md.groups.length ? `<div class="flex flex-col gap-2">${groups}</div>` : `<p class="${ui.cls.muted}">Метаданих не знайдено — файл «чистий».</p>`}
    </div></div>`;
}

function c2paCard(a) {
  const c = a.c2pa;
  if (!c) return '';
  const st = a.structure;
  const head = cardHead('badge-check', 'C2PA та цифрові підписи', c.found ? badge('info', 'Маніфест знайдено', metric('c2pa', 'found')) : `<span class="${ui.cls.chip}" ${metric('c2pa', 'none')}>Маніфест не знайдено</span>`);
  let body = '';
  if (c.found) {
    const am = c.manifests[c.manifests.length - 1];
    const sig = am?.signature || {};
    body += `<div class="flex flex-wrap gap-1.5">${sig.present ? badge('ok', 'Підпис присутній', metric('c2paSignature', 'present')) : badge('warn', 'Підпису немає', metric('c2paSignature', 'absent'))}
      ${sig.alg ? `<span class="${ui.cls.chip}">${e(sig.alg)}</span>` : ''}${sig.timestamp ? `<span class="${ui.cls.chip}"><i data-lucide="clock" class="w-3 h-3"></i>мітка часу</span>` : ''}
      ${am?.hashBinding ? (am.hashBinding.matches === true ? badge('ok', 'Хеш вмісту збігається', metric('c2paHash', 'match')) : am.hashBinding.matches === false ? badge('err', 'Хеш вмісту НЕ збігається', metric('c2paHash', 'mismatch')) : '') : ''}
      <span class="${ui.cls.chip}">${c.manifests.length} маніфест(и)</span></div>`;
    body += `<div class="mt-3">${notice('info', `<b>Структурна перевірка.</b> Ми розібрали маніфест і показуємо, що в ньому записано. Це не доводить дійсність підпису: перевірка сертифіката й криптографічного підпису потребує офіційної бібліотеки C2PA.${am?.hashBinding?.matches != null ? ' Хеш вмісту (c2pa.hash.data) ми звірили самі через SHA-256 — він показує, чи змінювались байти зображення після підписання.' : ''}`, 'info')}</div>`;
    body += `<div class="mt-3 flex flex-col sm:flex-row sm:items-center gap-2"><button type="button" data-dgn="c2pa-verify" class="${ui.cls.btnSecondary}"><i data-lucide="shield-check" class="w-4 h-4"></i>Перевірити офіційною бібліотекою</button><span class="${ui.cls.muted}">c2pa-js, ≈ 6 МБ, завантажиться лише після натискання</span></div>
      <div data-dgn="c2pa-verify-result" class="mt-3">${a.c2paVerify ? verifyHtml(a.c2paVerify) : ''}</div>`;
    body += c.manifests.slice().reverse().map((m, i) => manifestHtml(m, i === 0)).join('');
    body += `<details class="mt-3 rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden"><summary class="flex items-center gap-2 px-3 py-2.5 bg-slate-50 dark:bg-zinc-800/50 text-xs font-bold text-slate-600 dark:text-zinc-300"><i data-lucide="chevron-right" class="dgn-chevron w-4 h-4 text-slate-400"></i>Дерево JUMBF-боксів</summary><div class="overflow-x-auto"><pre class="dgn-mono text-[11px] leading-relaxed p-3 text-slate-700 dark:text-zinc-300 whitespace-pre">${e(c.tree.join('\n'))}</pre></div></details>`;
  } else {
    body += notice('info', `Вбудованого маніфесту Content Credentials (C2PA) не знайдено: ми перевірили ${a.format.id === 'jpeg' ? 'сегменти APP11' : a.format.id === 'png' ? 'чанки caBX' : a.format.id === 'webp' ? 'RIFF-чанки C2PA' : 'контейнер'} та сирі JUMBF-сигнатури.${c.remoteManifest ? ` У XMP є посилання на віддалений маніфест: ${e(c.remoteManifest)} (ми його не завантажуємо).` : ''}${c.jumbfFound ? ' JUMBF-дані є, але це не C2PA.' : ''}`);
  }
  if (c.errors?.length) body += `<div class="mt-3">${notice('warn', e(c.errors.join('; ')))}</div>`;
  // Інші сліди
  const md = a.metadata || {};
  const xmpTags = md.groups?.find((g) => g.key === 'xmp')?.tags || [];
  const docId = xmpTags.find((t) => /^(DocumentID|InstanceID|OriginalDocumentID)$/.test(t.name));
  const other = [
    ['XMP-історія (xmpMM)', md.xmpHistory?.length ? `${md.xmpHistory.length} записів` : docId ? `ID документа: ${String(docId.value).slice(0, 48)}` : 'немає'],
    ['EXIF-мініатюра', md.thumbnail ? `є (${fmtBytes(md.thumbnail.bytes)})` : 'немає'],
    ['Photoshop IRB / IPTC', (st.items || []).some((x) => /Photoshop/.test(x.name)) || md.groups?.some((g) => g.key === 'photoshop' || g.key === 'iptc') ? 'є' : 'немає'],
    ['Текстові чанки PNG', st.pngTexts?.length ? st.pngTexts.map((t) => t.keyword).slice(0, 8).join(', ') : a.format.id === 'png' ? 'немає' : null],
    ['Дані після кінця файлу', st.trailing ? `${fmtBytes(st.trailing.bytes)} — ${st.trailing.kind}` : 'немає'],
  ].filter((r) => r[1] != null);
  body += `<div class="mt-5 pt-5 border-t border-slate-100 dark:border-zinc-800">
    <p class="${ui.cls.label}">Інші сліди та вбудовані дані</p>
    ${kv(other.map(([k, v]) => [k, e(v)]))}
    <details class="mt-4 rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden" data-dgn="structure">
      <summary class="flex items-center gap-2 px-3 py-2.5 bg-slate-50 dark:bg-zinc-800/50 text-xs font-bold text-slate-600 dark:text-zinc-300"><i data-lucide="chevron-right" class="dgn-chevron w-4 h-4 text-slate-400"></i>Структура файлу: ${e(st.container)} · ${st.items.length} ${a.format.id === 'jpeg' ? 'сегментів' : 'блоків'}</summary>
      <div class="overflow-x-auto"><table class="w-full min-w-[360px] text-xs text-slate-700 dark:text-zinc-300">
        <thead class="text-[10px] uppercase tracking-wide text-slate-500 dark:text-zinc-400"><tr><th class="py-2 px-3 text-left">Блок</th><th class="py-2 px-3 text-right">Розмір</th></tr></thead>
        <tbody>${st.items.slice(0, 120).map((x) => `<tr class="border-t border-slate-100 dark:border-zinc-800"><td class="py-1.5 px-3 dgn-mono">${e(x.name)}</td><td class="py-1.5 px-3 text-right whitespace-nowrap">${fmtBytes(x.length)}</td></tr>`).join('')}</tbody>
      </table></div>
    </details>
    <p class="${ui.cls.muted} mt-3 leading-relaxed">Невидимі водяні знаки в пікселях (Google SynthID, Digimarc, Meta Video Seal тощо) цим інструментом не виявляються. Інструмент лише читає файл і не змінює та не підробляє дані походження.</p>
  </div>`;
  return `<div class="${ui.cls.card} min-w-0" data-dgn="c2pa">${head}${body}</div>`;
}

function manifestHtml(m, active) {
  const sig = m.signature || {};
  const rows = [
    ['Мітка', `<span class="dgn-mono break-all">${e(m.label || '—')}</span>`],
    ['Генератор (claim_generator)', `<span ${active ? metric('claimGenerator', m.claim?.generator || '') : ''}>${e(m.claim?.generator || m.claim?.generatorInfo?.join(', ') || '—')}</span>`],
    m.claim?.title || m.claim?.format ? ['Назва / формат', e(`${m.claim.title || '—'} / ${m.claim.format || '—'}`)] : null,
    m.claim?.instanceID ? ['instanceID', `<span class="dgn-mono break-all">${e(m.claim.instanceID)}</span>`] : null,
    ['Підпис (c2pa.signature)', sig.present ? `${badge('ok', 'присутній')}${sig.alg ? ` <span class="font-normal">${e(sig.alg)}</span>` : ''}${sig.error ? ` <span class="text-orange-500">${e(sig.error)}</span>` : ''}` : badge('warn', 'немає')],
    ...(sig.certificates || []).map((ct, j) => [j === 0 ? 'Сертифікат підписанта' : `Сертифікат ${j + 1}`, ct.error ? e(ct.error) : `<span class="block">${e(ct.subjectOrg || ct.subjectCN || ct.subject)}</span><span class="block font-normal text-[11px] text-slate-500 dark:text-zinc-400">видав: ${e(ct.issuer)}<br>${e(ct.notBefore)} — ${e(ct.notAfter)}${ct.selfSigned ? ' · самопідписаний' : ''} · <i>не перевірено</i></span>`]),
    m.hashBinding ? ['Хеш вмісту (c2pa.hash.data)', m.hashBinding.matches === true ? badge('ok', 'збігається з файлом') : m.hashBinding.matches === false ? badge('err', 'не збігається — файл змінено') : '—'] : null,
  ];
  const dst = (v) => { const d = describeDigitalSourceType(v); return d ? ` <span class="${d.ai ? ui.cls.badgeWarn : ui.cls.badgeInfo} !text-[10px]">${e(d.text)}</span>` : ''; };
  return `<div class="mt-4 rounded-xl border ${active ? 'border-violet-200 dark:border-violet-500/30' : 'border-slate-200 dark:border-zinc-800'} p-3 md:p-4" data-dgn="manifest">
    <div class="flex items-center gap-2 mb-3"><i data-lucide="file-badge" class="w-4 h-4 text-violet-500"></i><p class="text-xs md:text-sm font-bold text-slate-800 dark:text-zinc-200">${active ? 'Активний маніфест' : 'Попередній маніфест'}</p>${m.kind !== 'Стандартний' ? `<span class="${ui.cls.chip}">${e(m.kind)}</span>` : ''}</div>
    <div class="flex flex-col md:flex-row gap-4">
      ${m.thumbnail ? `<img data-dgn-c2pa-thumb="${e(m.label)}" alt="Мініатюра з маніфесту" class="w-28 h-28 object-contain rounded-lg border border-slate-200 dark:border-zinc-700 v2-checker shrink-0">` : ''}
      <div class="min-w-0 flex-1">${kv(rows)}</div>
    </div>
    ${m.assertions.length ? `<p class="${ui.cls.label} mt-4">Твердження (assertions)</p><div class="flex flex-wrap gap-1.5" data-dgn="assertions">${m.assertions.map((x) => `<span class="${ui.cls.chip} dgn-mono !font-medium" data-dgn-assertion="${e(x.label)}">${e(x.label)}${x.error ? ' ⚠' : ''}</span>`).join('')}</div>` : ''}
    ${m.actions.length ? `<p class="${ui.cls.label} mt-4">Дії (c2pa.actions)</p><ul class="flex flex-col gap-1">${m.actions.map((x) => `<li class="text-xs text-slate-700 dark:text-zinc-300 break-words"><span class="dgn-mono font-semibold">${e(x.action)}</span>${x.softwareAgent ? ` · ${e(x.softwareAgent)}` : ''}${x.when ? ` · ${e(x.when)}` : ''}${x.digitalSourceType ? dst(x.digitalSourceType) : ''}</li>`).join('')}</ul>` : ''}
    ${m.ingredients.length ? `<p class="${ui.cls.label} mt-4">Інгредієнти</p><ul class="flex flex-col gap-1">${m.ingredients.map((x) => `<li class="text-xs text-slate-700 dark:text-zinc-300">${e(x.title || '—')} <span class="${ui.cls.muted}">${e(x.format)} · ${e(x.relationship)}</span></li>`).join('')}</ul>` : ''}
    ${m.training.length ? `<p class="${ui.cls.label} mt-4">Дозволи на навчання ШІ</p><div class="flex flex-wrap gap-1.5">${m.training.map((x) => `<span class="${/notAllowed/i.test(x.use) ? ui.cls.badgeErr : /constrained/i.test(x.use) ? ui.cls.badgeWarn : ui.cls.badgeOk}">${e(x.entry.replace(/^(c2pa|cawg)\./, ''))}: ${e(x.use)}</span>`).join('')}</div>` : ''}
    ${m.authors.length ? `<p class="${ui.cls.muted} mt-3">Автор(и) у CreativeWork: <b class="text-slate-700 dark:text-zinc-300">${e(m.authors.join(', '))}</b></p>` : ''}
  </div>`;
}

function verifyHtml(v) {
  if (v.loading) return `<p class="${ui.cls.muted} flex items-center gap-2"><i data-lucide="loader-2" class="w-4 h-4 animate-spin text-violet-500"></i>Завантажуємо офіційну бібліотеку та перевіряємо…</p>`;
  return notice(v.level, `<b>${e(v.title)}</b><br>${e(v.summary)}${v.items?.length ? `<ul class="mt-1.5 list-disc pl-4">${v.items.slice(0, 12).map((x) => `<li class="break-words">${e(x)}</li>`).join('')}</ul>` : ''}`, v.level === 'ok' ? 'shield-check' : v.level === 'err' ? 'shield-x' : 'shield-alert');
}

function ocrCard() {
  const r = state.readability; const o = state.ocr;
  const head = cardHead('scan-text', 'Текст і читабельність', r?.verdict ? badge(r.verdict.level === 'info' ? 'info' : r.verdict.level, r.verdict.score != null ? `${r.verdict.text} · ${r.verdict.score}/100` : r.verdict.text, metric('readability', r.verdict.level)) : '');
  if (!o) {
    return `<div class="${ui.cls.card} min-w-0" data-dgn="ocr">${head}
      <div class="flex flex-col sm:flex-row gap-4 sm:items-center">
        <p class="text-xs md:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed flex-1">Розпізнаємо текст (українська + англійська) і перевіримо, чи його добре видно в мобільній стрічці: висота літер, контраст з фоном за WCAG, площа тексту та впевненість розпізнавання.</p>
        <button type="button" data-dgn="ocr-run-inline" class="${ui.cls.btnPrimary} shrink-0" ${state.ocrBusy ? 'disabled' : ''}><i data-lucide="scan-text" class="w-4 h-4"></i>Розпізнати текст</button>
      </div>
      <div data-dgn="ocr-progress" class="mt-3"></div></div>`;
  }
  const tiles = r?.hasText ? `
    <div class="grid grid-cols-2 md:grid-cols-3 gap-2 md:gap-3">
      ${tile('Висота тексту', `${fmtNum(r.textHeightPx, 0)} <span class="text-xs text-slate-400 font-semibold">px</span>`, `${pct(r.textHeightPct, 1)} висоти кадру${r.issues.includes('size') ? ' · замало' : ''}`, metric('textHeight', r.textHeightPx.toFixed(1)), r.issues.includes('size') ? '!border-orange-300 dark:!border-orange-500/40' : '')}
      ${tile('На телефоні', `≈ ${fmtNum(r.mobilePx, 0)} <span class="text-xs text-slate-400 font-semibold">px</span>`, 'при ширині стрічки 390 px')}
      ${tile('Контраст (WCAG)', r.contrastMedian ? `${fmtNum(r.contrastMedian, 1)}<span class="text-xs text-slate-400 font-semibold">:1</span>` : '—', r.contrastMedian ? `${e(r.wcag)}${r.contrastMin ? ` · найгірше ${fmtNum(r.contrastMin, 1)}:1` : ''}` : '', metric('textContrast', r.contrastMedian ?? ''), r.issues.includes('contrast') ? '!border-orange-300 dark:!border-orange-500/40' : '')}
      ${tile('Площа тексту', pct(r.coveragePct, 1), 'частка кадру під словами', metric('textCoverage', r.coveragePct.toFixed(2)), r.issues.includes('coverage') ? '!border-orange-300 dark:!border-orange-500/40' : '')}
      ${tile('Впевненість OCR', pct(r.confidence, 0), `${r.words} слів`, metric('ocrConfidence', r.confidence.toFixed(1)))}
      ${tile('Символів', String(r.chars), 'без пробілів', metric('ocrChars', r.chars))}
    </div>` : '';
  return `<div class="${ui.cls.card} min-w-0" data-dgn="ocr">${head}
    <div class="grid grid-cols-1 lg:grid-cols-5 gap-4">
      <div class="lg:col-span-2 min-w-0">
        <div class="rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 v2-checker flex items-center justify-center"><canvas data-dgn="ocr-canvas" class="block max-w-full h-auto max-h-[360px]"></canvas></div>
        <div class="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
          <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm border-2 border-emerald-500"></span>впевнено</span>
          <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm border-2 border-amber-500"></span>середньо</span>
          <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm border-2 border-red-500"></span>невпевнено</span>
        </div>
      </div>
      <div class="lg:col-span-3 min-w-0 flex flex-col gap-3">
        ${r?.verdict ? notice(r.verdict.level === 'info' ? 'info' : r.verdict.level, `<b data-dgn="readability-verdict">${e(r.verdict.text)}${r.verdict.score != null ? ` — ${r.verdict.score}/100` : ''}</b><ul class="mt-1.5 flex flex-col gap-1 list-disc pl-4">${(r.tips || []).map((t) => `<li>${e(t)}</li>`).join('')}</ul>`, r.verdict.level === 'ok' ? 'check-circle-2' : undefined) : ''}
        ${tiles}
      </div>
    </div>
    <div class="mt-4">
      <div class="flex items-center justify-between gap-2 mb-1.5">
        <p class="${ui.cls.label} !mb-0">Розпізнаний текст <span class="normal-case font-normal">· <span ${metric('ocrEngine', o.engine)}>${e(o.engine)}</span> · ${pct(o.confidence, 0)}</span></p>
        <div class="flex items-center gap-1">
          <button type="button" data-dgn="ocr-copy" class="${ui.cls.btnGhost}" ${o.text.trim() ? '' : 'disabled'}><i data-lucide="copy" class="w-3.5 h-3.5"></i>Копіювати</button>
          <button type="button" data-dgn="ocr-run-inline" class="${ui.cls.btnGhost}"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>Ще раз</button>
        </div>
      </div>
      <textarea data-dgn="ocr-text" readonly rows="${Math.min(8, Math.max(3, o.text.split('\n').length))}" class="${ui.cls.textarea} dgn-mono !text-xs">${e(o.text.trim() || '(текст не знайдено)')}</textarea>
      <div data-dgn="ocr-progress" class="mt-3"></div>
    </div></div>`;
}

// ---------------------------------------------------------------- Canvas: гістограма, теплова карта, OCR
function drawHistogram(target, forceLight) {
  const canvas = target || $('[data-dgn="histogram"]');
  const t = state.main?.tone;
  if (!canvas || !t || t.empty) return;
  const dark = forceLight ? false : ui.isDark();
  const dpr = target ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const cssW = target ? 760 : (canvas.clientWidth || 640); const cssH = target ? 240 : (canvas.clientHeight || 200);
  canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
  const x = canvas.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, cssW, cssH);
  if (target) { x.fillStyle = '#ffffff'; x.fillRect(0, 0, cssW, cssH); }
  const padB = 16; const plotH = cssH - padB - 4; const top = 4;
  // Сітка
  x.strokeStyle = dark ? 'rgba(63,63,70,0.7)' : 'rgba(226,232,240,1)';
  x.lineWidth = 1;
  for (let i = 1; i < 4; i++) { const yy = Math.round(top + (plotH * i) / 4) + 0.5; x.beginPath(); x.moveTo(0, yy); x.lineTo(cssW, yy); x.stroke(); }
  for (const v of [64, 128, 192]) { const xx = Math.round((v / 255) * cssW) + 0.5; x.beginPath(); x.moveTo(xx, top); x.lineTo(xx, top + plotH); x.stroke(); }
  // Зони обрізання
  x.fillStyle = dark ? 'rgba(249,115,22,0.10)' : 'rgba(249,115,22,0.08)';
  x.fillRect(0, top, (3 / 256) * cssW, plotH); x.fillRect((253 / 256) * cssW, top, (3 / 256) * cssW, plotH);
  // Шкала: √ щоб піки не «з'їдали» решту
  let max = 1;
  for (const h of [t.r, t.g, t.b, t.y]) for (let i = 0; i < 256; i++) if (h[i] > max) max = h[i];
  const sy = (v) => top + plotH - Math.sqrt(v / max) * plotH;
  const path = (h) => { x.beginPath(); x.moveTo(0, top + plotH); for (let i = 0; i < 256; i++) x.lineTo((i / 255) * cssW, sy(h[i])); x.lineTo(cssW, top + plotH); x.closePath(); };
  const chans = [[t.r, '239,68,68'], [t.g, '34,197,94'], [t.b, '59,130,246']];
  x.globalCompositeOperation = dark ? 'lighter' : 'multiply';
  for (const [h, c] of chans) { path(h); x.fillStyle = `rgba(${c},${dark ? 0.32 : 0.22})`; x.fill(); }
  x.globalCompositeOperation = 'source-over';
  for (const [h, c] of chans) { x.beginPath(); for (let i = 0; i < 256; i++) { const px = (i / 255) * cssW; if (i) x.lineTo(px, sy(h[i])); else x.moveTo(px, sy(h[i])); } x.strokeStyle = `rgba(${c},0.9)`; x.lineWidth = 1; x.stroke(); }
  x.beginPath();
  for (let i = 0; i < 256; i++) { const px = (i / 255) * cssW; if (i) x.lineTo(px, sy(t.y[i])); else x.moveTo(px, sy(t.y[i])); }
  x.strokeStyle = dark ? 'rgba(244,244,245,0.95)' : 'rgba(30,41,59,0.95)'; x.lineWidth = 1.75; x.stroke();
  // Підписи осі
  x.fillStyle = dark ? '#71717a' : '#94a3b8';
  x.font = '600 10px Inter, system-ui, sans-serif'; x.textBaseline = 'bottom';
  for (const v of [0, 64, 128, 192, 255]) { const xx = (v / 255) * cssW; x.textAlign = v === 0 ? 'left' : v === 255 ? 'right' : 'center'; x.fillText(String(v), xx, cssH); }
  canvas.dataset.drawn = '1';
}

function drawHeatmap() {
  const canvas = $('[data-dgn="heatmap"]');
  const c = state.compare;
  if (!canvas || !c || !c._diff) return;
  renderHeatmap(canvas, c._diff, c._base, c.width, c.height, state.heatAmp || 4);
  canvas.dataset.drawn = '1';
}

function drawOcrOverlay(target) {
  const canvas = target || $('[data-dgn="ocr-canvas"]');
  const a = state.main; const o = state.ocr;
  if (!canvas || !a?._source || !o) return;
  const W = a.image.width; const H = a.image.height;
  const k = Math.min(1, 1200 / Math.max(W, H));
  canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
  const x = canvas.getContext('2d');
  x.drawImage(a._source, 0, 0, canvas.width, canvas.height);
  const f = k / (o._scale || 1);
  const lw = Math.max(2, canvas.width / 360);
  for (const w of o.words) {
    if (!/[\p{L}\p{N}]/u.test(w.text)) continue;
    const color = w.confidence >= 80 ? '16,185,129' : w.confidence >= 60 ? '245,158,11' : '239,68,68';
    const bx = w.bbox.x0 * f; const by = w.bbox.y0 * f; const bw = (w.bbox.x1 - w.bbox.x0) * f; const bh = (w.bbox.y1 - w.bbox.y0) * f;
    x.fillStyle = `rgba(${color},0.14)`; x.fillRect(bx, by, bw, bh);
    x.strokeStyle = `rgba(${color},0.95)`; x.lineWidth = lw; x.strokeRect(bx, by, bw, bh);
  }
  canvas.dataset.drawn = '1';
}

// ---------------------------------------------------------------- OCR
async function runOcrFlow() {
  const a = state.main;
  if (!a?._source || state.ocrBusy) return;
  state.ocrBusy = true;
  root.dataset.dgnOcr = 'busy';
  const btns = root.querySelectorAll('[data-dgn="ocr-run"], [data-dgn="ocr-run-inline"]');
  btns.forEach((b) => { b.disabled = true; });
  const progress = ui.createProgress();
  const slot = $('[data-dgn="ocr-progress"]') || $('[data-dgn="ocr-progress-side"]');
  slot.innerHTML = ''; slot.appendChild(progress.el);
  progress.set(0.01, 'Готуємо зображення…');
  try {
    const { canvas, scale } = prepareOcrCanvas(a._source, a.image.width, a.image.height);
    const r = await runOcr(ctxRef, canvas, (p, t) => progress.set(p, t));
    if (state.main !== a) return;
    state.ocr = { ...r, _scale: scale, size: `${canvas.width}×${canvas.height}` };
    state.readability = analyzeReadability(r, { data: a._px.data, width: a._px.width, height: a._px.height }, scale, a._px.scale, a.image.width, a.image.height);
    progress.set(1, 'Готово');
    root.dataset.dgnOcr = 'done';
  } catch (err) {
    root.dataset.dgnOcr = 'error';
    console.error('[Діагностика] OCR:', err);
    ui.toast(`OCR не вдався: ${err && err.message ? err.message : err}`, 'warning');
    progress.hide();
  } finally {
    state.ocrBusy = false;
    if (state.main === a) renderReport();
    const side = $('[data-dgn="ocr-progress-side"]'); if (side) side.innerHTML = '';
  }
}

// ---------------------------------------------------------------- Офіційна перевірка C2PA (за запитом)
async function verifyC2pa() {
  const a = state.main;
  if (!a?.c2pa?.found) return;
  a.c2paVerify = { loading: true };
  root.dataset.dgnC2paVerify = 'busy';
  const out = $('[data-dgn="c2pa-verify-result"]');
  const btn = $('[data-dgn="c2pa-verify"]');
  if (btn) btn.disabled = true;
  if (out) { out.innerHTML = verifyHtml(a.c2paVerify); ui.refreshIcons(); }
  try {
    const { verifyWithSdk } = await import('./diagnostics/c2pa-verify.js');
    a.c2paVerify = await verifyWithSdk(a._file);
  } catch (err) {
    a.c2paVerify = { level: 'warn', title: 'Офіційну перевірку виконати не вдалося', summary: `${err && err.message ? err.message : err}. Показано лише структурний розбір — він не підтверджує дійсність підпису.`, items: [] };
  }
  root.dataset.dgnC2paVerify = 'done';
  if (state.main === a) {
    const o2 = $('[data-dgn="c2pa-verify-result"]');
    if (o2) { o2.innerHTML = verifyHtml(a.c2paVerify); ui.refreshIcons(); }
    const b2 = $('[data-dgn="c2pa-verify"]'); if (b2) b2.disabled = false;
  }
}

// ---------------------------------------------------------------- Експорт
function exportName(ext) {
  const base = (state.main?.file.name || 'image').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60);
  return `diagnostics_${base}_${ui.timestamp()}.${ext}`;
}
function canvasDataUrl(draw, type = 'image/png', q) {
  try { const c = document.createElement('canvas'); if (!draw(c)) return null; return c.toDataURL(type, q); } catch (err) { return null; }
}
function reportImages() {
  const a = state.main;
  const images = {};
  images.preview = canvasDataUrl((c) => {
    if (!a._source) return false;
    const k = Math.min(1, 360 / Math.max(a.image.width, a.image.height));
    c.width = Math.max(1, Math.round(a.image.width * k)); c.height = Math.max(1, Math.round(a.image.height * k));
    c.getContext('2d').drawImage(a._source, 0, 0, c.width, c.height);
    return true;
  }, a.transparency?.anyTransparency ? 'image/png' : 'image/jpeg', 0.85);
  images.histogram = canvasDataUrl((c) => { if (!a.tone || a.tone.empty) return false; drawHistogram(c, true); return true; });
  images.heatmap = canvasDataUrl((c) => {
    const cmp = state.compare; if (!cmp?._diff) return false;
    renderHeatmap(c, cmp._diff, cmp._base, cmp.width, cmp.height, state.heatAmp || 4); return true;
  }, 'image/jpeg', 0.85);
  images.ocr = canvasDataUrl((c) => { if (!state.ocr) return false; drawOcrOverlay(c); return true; }, 'image/jpeg', 0.85);
  return images;
}

function bindReportEvents() {
  root.querySelectorAll('[data-dgn-copy]').forEach((b) => b.addEventListener('click', async () => {
    ui.toast((await ui.copyText(b.dataset.dgnCopy)) ? 'Скопійовано' : 'Не вдалося скопіювати', 'success');
  }));
  const amp = $('[data-dgn="heat-amp"]');
  if (amp) amp.addEventListener('change', () => { state.heatAmp = Number(amp.value) || 4; drawHeatmap(); });
  $('[data-dgn="add-cmp"]')?.addEventListener('click', () => $('[data-dgn="file-cmp"]').click());
  root.querySelectorAll('[data-dgn="ocr-run-inline"]').forEach((b) => b.addEventListener('click', runOcrFlow));
  $('[data-dgn="ocr-copy"]')?.addEventListener('click', async () => {
    ui.toast((await ui.copyText(state.ocr?.text || '')) ? 'Текст скопійовано' : 'Не вдалося скопіювати', 'success');
  });
  $('[data-dgn="c2pa-verify"]')?.addEventListener('click', verifyC2pa);
  // Мініатюри з маніфестів C2PA
  const manifests = state.main?.c2pa?.manifests || [];
  root.querySelectorAll('[data-dgn-c2pa-thumb]').forEach((img) => {
    const m = manifests.find((x) => x.label === img.dataset.dgnC2paThumb);
    if (!m?.thumbnail) return;
    if (!m.thumbnail._url) m.thumbnail._url = URL.createObjectURL(new Blob([m.thumbnail.bytes], { type: m.thumbnail.mediaType || 'image/jpeg' }));
    img.src = m.thumbnail._url;
  });
}

function handleDropped(files) {
  const imgs = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|avif|heic|heif|jxl|bmp|tiff?|ico|svg)$/i.test(f.name));
  if (!imgs.length) { ui.toast('Потрібен файл зображення', 'warning'); return; }
  setFile('main', imgs[0]);
  if (imgs[1]) setFile('cmp', imgs[1]);
}

// ---------------------------------------------------------------- mount
export async function mount(rootEl, ctx) {
  root = rootEl; ctxRef = ctx; ui = ctx.ui; lazy = ctx.lazy;
  root.innerHTML = skeleton();
  renderSlot('main'); renderSlot('cmp');
  renderReport();
  syncBusy();

  const inMain = $('[data-dgn="file-main"]'); const inCmp = $('[data-dgn="file-cmp"]');
  inMain.addEventListener('change', () => { const f = inMain.files[0]; inMain.value = ''; if (f) setFile('main', f); });
  inCmp.addEventListener('change', () => { const f = inCmp.files[0]; inCmp.value = ''; if (f) setFile('cmp', f); });

  // Делегування кліків у слотах (вміст перемальовується)
  root.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-dgn]');
    if (!t || !root.contains(t)) return;
    const k = t.dataset.dgn;
    if (k === 'drop-main' || k === 'replace-main') inMain.click();
    else if (k === 'drop-cmp' || k === 'replace-cmp') inCmp.click();
    else if (k === 'remove-main') { busy.mainToken = (busy.mainToken || 0) + 1; releaseAnalysis(state.main); releaseAnalysis(state.cmp); state = { main: null, cmp: null, compare: null, ocr: null, readability: null, heatAmp: state.heatAmp }; renderSlot('main'); renderSlot('cmp'); renderReport(); }
    else if (k === 'remove-cmp') { busy.cmpToken = (busy.cmpToken || 0) + 1; releaseAnalysis(state.cmp); state.cmp = null; state.compare = null; renderSlot('cmp'); renderReport(); }
    else if (k === 'swap' && state.main && state.cmp) {
      [state.main, state.cmp] = [state.cmp, state.main];
      state.ocr = null; state.readability = null;
      state.compare = compareImages(state.main, state.cmp);
      renderSlot('main'); renderSlot('cmp'); renderReport();
    } else if (k === 'ocr-run') runOcrFlow();
    else if (k === 'export-json' && state.main) ui.downloadText(JSON.stringify(buildJson(state), null, 2), exportName('json'), 'application/json;charset=utf-8');
    else if (k === 'export-md' && state.main) ui.downloadText(toMarkdown(state), exportName('md'), 'text/markdown;charset=utf-8');
    else if (k === 'export-html' && state.main) ui.downloadText(toHtml(state, reportImages()), exportName('html'), 'text/html;charset=utf-8');
    else if (k === 'copy-report' && state.main) ui.copyText(toMarkdown(state)).then((ok) => ui.toast(ok ? 'Звіт скопійовано (Markdown)' : 'Не вдалося скопіювати', ok ? 'success' : 'warning'));
  });
  root.addEventListener('keydown', (ev) => {
    const t = ev.target.closest?.('[data-dgn="drop-main"], [data-dgn="drop-cmp"]');
    if (t && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); t.click(); }
  });
  // Увесь розділ — безпечна зона скидання: файл, кинутий повз слот, не відкриється замість сторінки
  root.addEventListener('dragover', (ev) => { if (ev.dataTransfer?.types?.includes('Files')) ev.preventDefault(); });
  root.addEventListener('drop', (ev) => {
    if (ev.defaultPrevented) return; // уже оброблено слотом
    const files = [...(ev.dataTransfer?.files || [])];
    if (!files.length) return;
    ev.preventDefault();
    handleDropped(files);
  });
  // Перетягування на слоти (включно з уже заповненими — заміна)
  const observeDrops = () => {
    bindDrop($('[data-dgn="slot-main"]'), handleDropped);
    bindDrop($('[data-dgn="slot-cmp"]'), (files) => setFile('cmp', files[0]));
  };
  observeDrops();
  // Вставка з буфера (лише коли розділ видимий)
  document.addEventListener('paste', (ev) => {
    if (!root.isConnected || root.closest('.hidden') || root.offsetParent === null) return;
    if (ev.target && /^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) return;
    const file = [...(ev.clipboardData?.files || [])].find((f) => /^image\//.test(f.type));
    if (file) { ev.preventDefault(); setFile(state.main ? 'cmp' : 'main', file); }
  });
  // Перемальовування графіків при зміні теми
  themeObserver = new MutationObserver(() => drawHistogram());
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  // ExifReader підвантажуємо заздалегідь (у фоні), щоб аналіз був миттєвим
  loadExifReader(lazy).catch((err) => console.warn('[Діагностика] ExifReader:', err && err.message));
}

export function onShow() {
  if (state.main) drawHistogram();
}
