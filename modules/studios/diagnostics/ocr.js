// Діагностика: OCR (через AI-рушій TopUniq або резервний Tesseract.js) та оцінка читабельності тексту.
import { relLuminance, contrastRatio } from './metrics.js';

export const TESSERACT_VERSION = '5.1.1';
const TESS = {
  script: `https://cdn.jsdelivr.net/npm/tesseract.js@${TESSERACT_VERSION}/dist/tesseract.min.js`,
  workerPath: `https://cdn.jsdelivr.net/npm/tesseract.js@${TESSERACT_VERSION}/dist/worker.min.js`,
  corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
  // Мовні дані з репозиторію naptha/tessdata, закріплені на конкретному коміті (обидві мови в одній теці)
  langPath: 'https://cdn.jsdelivr.net/gh/naptha/tessdata@806cd9adc8c6e8abc11c782db1818c990576bebc/4.0.0_best_int',
};
const LANGS = 'ukr+eng';

const STATUS_UA = {
  'loading tesseract core': 'Завантаження рушія OCR',
  'initializing tesseract': 'Ініціалізація рушія',
  'loading language traineddata': 'Мовні дані (укр + англ)',
  'loading language traineddata (from cache)': 'Мовні дані з кешу',
  'initializing api': 'Підготовка розпізнавання',
  'recognizing text': 'Розпізнавання тексту',
};

function normalizeResult(r) {
  const words = (r.words || []).map((w) => ({
    text: String(w.text ?? ''),
    confidence: Number(w.confidence ?? w.conf ?? 0),
    bbox: w.bbox ? { x0: +w.bbox.x0, y0: +w.bbox.y0, x1: +w.bbox.x1, y1: +w.bbox.y1 } : null,
  })).filter((w) => w.bbox && w.bbox.x1 > w.bbox.x0 && w.bbox.y1 > w.bbox.y0);
  // Деякі рушії повертають впевненість 0..1 — приводимо до 0..100
  const frac = words.length && words.every((w) => w.confidence <= 1);
  if (frac) words.forEach((w) => { w.confidence *= 100; });
  let confidence = Number(r.confidence ?? 0);
  if (confidence <= 1 && (frac || confidence > 0)) confidence *= 100;
  if (!confidence && words.length) confidence = words.reduce((s, w) => s + w.confidence, 0) / words.length;
  return { text: String(r.text || ''), confidence, words };
}

let tessWorker = null;
async function tesseractOcr(lazy, canvas, onProgress) {
  const T = await lazy.loadScript(TESS.script, { globalName: 'Tesseract', timeout: 90000 });
  onProgress(0.04, 'Рушій OCR завантажено');
  const worker = await T.createWorker(LANGS, 1, {
    workerPath: TESS.workerPath,
    corePath: TESS.corePath,
    langPath: TESS.langPath,
    logger: (m) => {
      if (!m || !m.status) return;
      const base = { 'loading tesseract core': [0.05, 0.25], 'initializing tesseract': [0.25, 0.3], 'loading language traineddata': [0.3, 0.7], 'initializing api': [0.7, 0.75], 'recognizing text': [0.75, 1] }[m.status] || [0.05, 0.75];
      onProgress(base[0] + (base[1] - base[0]) * (m.progress || 0), STATUS_UA[m.status] || m.status);
    },
    errorHandler: (e) => console.warn('[Діагностика] Tesseract:', e),
  });
  tessWorker = worker;
  try {
    // PSM 3 (автоматичний аналіз макета): за замовчуванням Tesseract.js бере PSM 6 (один блок)
    // і пропускає розкиданий по креативу текст (підписи, CTA).
    await worker.setParameters({ tessedit_pageseg_mode: '3' });
    const { data } = await worker.recognize(canvas);
    return normalizeResult(data);
  } finally {
    tessWorker = null;
    worker.terminate().catch(() => {});
  }
}

/**
 * OCR зображення. Спершу — спільний AI-рушій (ctx.ai().ocr), якщо він доступний; інакше Tesseract.js.
 * @returns {Promise<{text, confidence, words, engine}>}
 */
export async function runOcr(ctx, canvas, onProgress = () => {}) {
  let engineError = null;
  try {
    const ai = await ctx.ai();
    if (ai && typeof ai.ocr === 'function') {
      onProgress(0.02, 'AI-рушій TopUniq');
      const r = await ai.ocr(canvas, {
        langs: LANGS,
        psm: 3, // підказка рушію: автоматичний аналіз макета (креативи мають розкиданий текст)
        onProgress: (p, msg) => {
          if (p && typeof p === 'object') {
            // Етапи рушія (download/init/run) мають власний прогрес 0..1 — зводимо в загальну шкалу
            const range = { download: [0.02, 0.55], init: [0.55, 0.65], run: [0.65, 1] }[p.stage] || [0, 1];
            const f = Math.max(0, Math.min(1, Number(p.progress ?? p.value ?? 0)));
            onProgress(range[0] + (range[1] - range[0]) * f, p.message || STATUS_UA[p.status] || p.status || p.text || 'Розпізнавання');
          } else onProgress(Number(p) || 0, typeof msg === 'string' ? (STATUS_UA[msg] || msg) : 'Розпізнавання');
        },
      });
      if (r && typeof r.text === 'string') return { ...normalizeResult(r), engine: 'AI-рушій TopUniq' };
      engineError = 'AI-рушій повернув неочікуваний результат';
    } else engineError = 'AI-рушій без функції OCR';
  } catch (e) {
    engineError = e && e.message ? e.message : String(e);
  }
  console.info('[Діагностика] OCR через резервний Tesseract.js:', engineError);
  const r = await tesseractOcr(ctx.lazy, canvas, onProgress);
  return { ...r, engine: `Tesseract.js ${TESSERACT_VERSION} (резервний)` };
}

/** Готує canvas для OCR: прозорість → білий фон, масштаб 800…2400 px по довгій стороні. */
export function prepareOcrCanvas(source, w, h) {
  const long = Math.max(w, h);
  const scale = long > 2400 ? 2400 / long : long < 800 ? Math.min(2, 800 / long) : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(source, 0, 0, c.width, c.height);
  return { canvas: c, scale };
}

// ---------------------------------------------------------------- Читабельність
const MOBILE_WIDTH = 390; // типова ширина стрічки на телефоні, CSS px

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, z) => a - z);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Контраст тексту з фоном усередині рамки слова (фон — кільце навколо рамки). */
function wordContrast(px, W, H, b) {
  const pad = Math.max(2, Math.round((b.y1 - b.y0) * 0.25));
  const X0 = Math.max(0, b.x0 - pad); const Y0 = Math.max(0, b.y0 - pad);
  const X1 = Math.min(W - 1, b.x1 + pad); const Y1 = Math.min(H - 1, b.y1 + pad);
  const area = (X1 - X0) * (Y1 - Y0);
  const step = Math.max(1, Math.floor(Math.sqrt(area / 4000)));
  const inside = []; const ring = [];
  for (let y = Y0; y <= Y1; y += step) {
    for (let x = X0; x <= X1; x += step) {
      const i = (y * W + x) * 4;
      const L = relLuminance(px[i], px[i + 1], px[i + 2]);
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) inside.push(L); else ring.push(L);
    }
  }
  if (inside.length < 4) return null;
  const bg = ring.length >= 4 ? median(ring) : median(inside);
  const dist = inside.map((L) => ({ L, d: Math.abs(L - bg) })).sort((p, q) => q.d - p.d);
  const core = dist.slice(0, Math.max(1, Math.round(dist.length * 0.2))).map((x) => x.L);
  const fg = median(core);
  return { ratio: contrastRatio(fg, bg), fg, bg };
}

/**
 * @param ocr — результат runOcr (координати у системі OCR-canvas)
 * @param px — {data, width, height} пікселі аналізу (можуть бути зменшені відносно оригіналу)
 * @param ocrScale — OCR-canvas / оригінал; pxScale — пікселі аналізу / оригінал
 * @param W,H — розміри оригіналу
 */
export function analyzeReadability(ocr, px, ocrScale, pxScale, W, H) {
  const words = (ocr.words || []).filter((w) => /[\p{L}\p{N}]/u.test(w.text) && w.confidence >= 30);
  const chars = (ocr.text || '').replace(/\s+/g, '').length;
  if (!words.length) {
    return { hasText: false, chars, words: 0, verdict: { text: chars ? 'Текст нерозбірливий' : 'Текст не знайдено', level: chars ? 'warn' : 'info', score: null }, tips: chars ? ['Розпізнавач бачить символи, але не впевнений у словах — ймовірно, текст дрібний, стилізований або малоконтрастний.'] : ['На зображенні не знайдено тексту — перевірка читабельності не потрібна.'] };
  }
  const toOrig = (b) => ({ x0: b.x0 / ocrScale, y0: b.y0 / ocrScale, x1: b.x1 / ocrScale, y1: b.y1 / ocrScale });
  const boxes = words.map((w) => ({ ...toOrig(w.bbox), conf: w.confidence, text: w.text }));
  // Висота тексту (рамка слова), у пікселях оригіналу
  const heights = boxes.map((b) => b.y1 - b.y0);
  const hMed = median(heights);
  const hMin = Math.min(...heights);
  const relPct = (hMed / H) * 100;
  const mobilePx = hMed * (MOBILE_WIDTH / W);
  // Площа тексту: об'єднання рамок на сітці
  const G = 256; const gw = G; const gh = Math.max(1, Math.round((G * H) / W));
  const grid = new Uint8Array(gw * gh);
  for (const b of boxes) {
    const x0 = Math.floor((b.x0 / W) * gw); const x1 = Math.ceil((b.x1 / W) * gw);
    const y0 = Math.floor((b.y0 / H) * gh); const y1 = Math.ceil((b.y1 / H) * gh);
    for (let y = Math.max(0, y0); y < Math.min(gh, y1); y++) for (let x = Math.max(0, x0); x < Math.min(gw, x1); x++) grid[y * gw + x] = 1;
  }
  const coverage = (grid.reduce((s, v) => s + v, 0) / grid.length) * 100;
  // Контраст (WCAG) — зважене за площею значення та найгірший випадок
  const contrasts = [];
  for (const b of boxes) {
    const pb = { x0: Math.round(b.x0 * pxScale), y0: Math.round(b.y0 * pxScale), x1: Math.round(b.x1 * pxScale), y1: Math.round(b.y1 * pxScale) };
    const c = wordContrast(px.data, px.width, px.height, pb);
    if (c) contrasts.push({ ratio: c.ratio, w: (b.x1 - b.x0) * (b.y1 - b.y0) });
  }
  let cMed = 0; let cMin = 0;
  if (contrasts.length) {
    const sorted = contrasts.sort((p, q) => p.ratio - q.ratio);
    const totalW = sorted.reduce((s, c) => s + c.w, 0);
    let acc = 0;
    for (const c of sorted) { acc += c.w; if (acc >= totalW / 2) { cMed = c.ratio; break; } }
    cMin = sorted[Math.floor(sorted.length * 0.1)].ratio;
  }
  const conf = ocr.confidence || words.reduce((s, w) => s + w.confidence, 0) / words.length;
  // Оцінка
  let score = 100; const tips = []; const issues = [];
  if (relPct < 2) { score -= 35; issues.push('size'); tips.push(`Текст дуже дрібний: ≈${relPct.toFixed(1)}% висоти кадру (≈${mobilePx.toFixed(0)} px на екрані телефона). Збільште шрифт хоча б до 3–4% висоти.`); }
  else if (relPct < 3) { score -= 20; issues.push('size'); tips.push(`Текст дрібнуватий для мобільної стрічки (≈${relPct.toFixed(1)}% висоти, ≈${mobilePx.toFixed(0)} px на телефоні). Рекомендовано ≥ 3% висоти кадру.`); }
  else if (relPct < 4.5) { score -= 6; tips.push('Розмір тексту прийнятний; для заголовків і CTA краще 5%+ висоти кадру.'); }
  if (contrasts.length) {
    if (cMed < 3) { score -= 30; issues.push('contrast'); tips.push(`Низький контраст тексту з фоном (${cMed.toFixed(1)}:1). Додайте підкладку, тінь або обведення — ціль ≥ 4.5:1 (WCAG AA).`); }
    else if (cMed < 4.5) { score -= 14; issues.push('contrast'); tips.push(`Контраст ${cMed.toFixed(1)}:1 достатній лише для великого тексту (WCAG AA Large). Для дрібного — ≥ 4.5:1.`); }
    if (cMin < 3 && cMed >= 3) { score -= 6; tips.push(`Частина слів має слабкий контраст (найгірші ≈ ${cMin.toFixed(1)}:1) — перевірте текст на строкатих ділянках фону.`); }
  }
  if (coverage > 40) { score -= 20; issues.push('coverage'); tips.push(`Текст займає ≈${coverage.toFixed(0)}% площі. Залиште головне повідомлення — менше тексту на зображенні зазвичай дає кращі охоплення.`); }
  else if (coverage > 20) { score -= 8; tips.push(`Текст займає ≈${coverage.toFixed(0)}% площі — це багато для реклами; спробуйте скоротити.`); }
  if (conf < 60) { score -= 15; issues.push('confidence'); tips.push(`Розпізнавач невпевнений (${conf.toFixed(0)}%) — шрифт може бути складним для читання: дуже декоративний, тонкий або з ефектами.`); }
  else if (conf < 75) { score -= 6; tips.push(`Середня впевненість OCR (${conf.toFixed(0)}%) — перевірте, чи шрифт не надто стилізований.`); }
  if (chars > 150) { score -= 10; tips.push(`Багато тексту (${chars} символів). На мобільних люди читають 3–7 слів — винесіть деталі в підпис до публікації.`); }
  else if (chars > 90) { score -= 4; tips.push(`Текст об'ємний (${chars} символів) — подумайте про скорочення.`); }
  score = Math.max(0, Math.min(100, Math.round(score)));
  if (!tips.length) tips.push('Текст достатнього розміру, контрастний і впевнено розпізнається — гарна читабельність.');
  const verdict = score >= 80 ? { text: 'Добре читається', level: 'ok', score } : score >= 55 ? { text: 'Прийнятно', level: 'warn', score } : { text: 'Погано читається', level: 'err', score };
  return {
    hasText: true, words: words.length, chars,
    coveragePct: coverage, textHeightPx: hMed, textHeightMinPx: hMin, textHeightPct: relPct, mobilePx,
    contrastMedian: cMed || null, contrastMin: cMin || null, wcag: cMed >= 7 ? 'AAA' : cMed >= 4.5 ? 'AA' : cMed >= 3 ? 'AA Large' : 'не відповідає',
    confidence: conf, verdict, tips, issues,
  };
}

export function terminateOcr() {
  if (tessWorker) { tessWorker.terminate().catch(() => {}); tessWorker = null; }
}
