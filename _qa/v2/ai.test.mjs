// Тест розділу «AI Лаб» (STEP 11): локальні нейромережі.
// Перевіряє: відсутність завантажень моделей при відкритті вкладки, картку пристрою, API рушія
// та наскрізну роботу інструментів (фон, апскейл, відновлення, сегментація, аналіз, OCR, переклад, перефразування).
// Прогін у чистому профілі завантажує ваги моделей з Hugging Face (~0.36 ГБ) — тому таймаути великі.
import fs from 'node:fs';
import path from 'node:path';

const AI_RE = /huggingface\.co|\.hf\.co|@huggingface\/transformers|tesseract|onnxruntime|ort-wasm/i;
const TOOL_TIMEOUT = 330000;

export default async function run({ page, outDir, helpers }) {
  const checks = [];
  const add = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail ?? '').slice(0, 400) });
  const step = async (name, fn) => {
    const t0 = Date.now();
    try { await fn(); } catch (e) { add(name, false, `${String((e && e.message) || e).split('\n')[0]} (${((Date.now() - t0) / 1000).toFixed(0)} с)`); }
  };
  const shot = (name) => page.screenshot({ path: path.join(outDir, name), fullPage: true, animations: 'disabled' }).catch(() => {});
  const P = (sel) => `#panel-ai ${sel}`;

  // ------------------------------------------------------------ 1. Відкриття вкладки без завантаження моделей
  const reqs = [];
  page.on('request', (r) => reqs.push(r.url()));
  await page.evaluate(() => window.TopUniqV2.activate('ai'));
  await page.waitForSelector(P('.ail-root [data-tool="bg"]'), { timeout: 30000 });
  await page.waitForSelector(P('[data-role=caps]'), { timeout: 30000 });
  await page.waitForTimeout(2000);
  const early = reqs.filter((u) => AI_RE.test(u));
  add('Відкриття вкладки не завантажує бібліотеки й моделі AI', early.length === 0, early.slice(0, 3).join(' | ') || `запитів до HF/jsDelivr AI: 0 (усього запитів: ${reqs.length})`);

  // Перемикання між інструментами також не повинно нічого завантажувати
  for (const t of ['upscale', 'restore', 'segment', 'describe', 'ocr', 'translate', 'paraphrase', 'bg']) {
    await page.click(P(`[data-tool="${t}"]`));
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(800);
  const afterSwitch = reqs.filter((u) => AI_RE.test(u));
  add('Перемикання інструментів не завантажує моделі (лише після «Запустити»)', afterSwitch.length === 0, afterSwitch.slice(0, 3).join(' | '));

  // ------------------------------------------------------------ 2. Картка пристрою
  const capText = (await page.locator(P('[data-role=caps]')).innerText()).replace(/\s+/g, ' ');
  add('Картка пристрою показує WebGPU, режим, потоки та пам\'ять', /WebGPU/i.test(capText) && /(GPU · WebGPU|CPU · WASM)/.test(capText) && /Потоки/i.test(capText) && /Пам/i.test(capText), capText.slice(0, 200));
  const infoText = (await page.locator(P('[data-role=info]')).innerText()).replace(/\s+/g, ' ');
  add('Інструмент показує модель, ліцензію та розмір завантаження', /Xenova\/modnet/.test(infoText) && /Apache-2\.0/.test(infoText) && /МБ/.test(infoText), infoText.slice(0, 200));

  // ------------------------------------------------------------ 3. API рушія
  const api = await page.evaluate(async () => {
    const ai = await import('/modules/ai/engine.js');
    const names = ['capabilities', 'ocr', 'describeImage', 'removeBackground', 'segment', 'upscale', 'restore', 'translate', 'paraphrase'];
    const caps = await ai.capabilities();
    let notImage = null;
    try { await ai.removeBackground(new Blob(['not an image'], { type: 'text/plain' })); } catch (e) { notImage = e.message; }
    let emptyText = null;
    try { await ai.translate('   '); } catch (e) { emptyText = e.message; }
    return { missing: names.filter((n) => typeof ai[n] !== 'function'), caps, notImage, emptyText };
  });
  add('API рушія: експортовано всі 9 функцій', api.missing.length === 0, api.missing.join(', ') || 'capabilities, ocr, describeImage, removeBackground, segment, upscale, restore, translate, paraphrase');
  const c = api.caps;
  add('capabilities() → { webgpu, wasm, threads, memoryGB, device }', typeof c.webgpu === 'boolean' && typeof c.wasm === 'boolean' && typeof c.threads === 'boolean' && (c.memoryGB === null || typeof c.memoryGB === 'number') && ['webgpu', 'wasm'].includes(c.device), JSON.stringify({ webgpu: c.webgpu, wasm: c.wasm, threads: c.threads, memoryGB: c.memoryGB, device: c.device }));
  add('Помилки рушія — зрозумілою українською', /зображенням/.test(api.notImage || '') && /Введіть текст/.test(api.emptyText || ''), `${api.notImage} / ${api.emptyText}`);
  const noModelYet = reqs.filter((u) => AI_RE.test(u));
  add('Помилкові виклики не запускають завантаження моделей', noModelYet.length === 0, noModelYet.slice(0, 2).join(' | '));

  // ------------------------------------------------------------ 4. Видалення фону через інтерфейс (фікстура P)
  await step('Видалення фону: результат із прозорістю', async () => {
    await page.click(P('[data-tool="bg"]'));
    await page.setInputFiles(P('[data-role=file]'), helpers.fixturePath('P'));
    await page.waitForSelector(P('[data-role=thumbs] [data-file]'));
    await page.click(P('[data-act=run]'));
    await page.waitForSelector(P('[data-act=cancel]:not(.hidden)'), { timeout: 10000 });
    await page.waitForSelector(P('[data-result] [data-act=dl]'), { timeout: TOOL_TIMEOUT });
    const r = await page.evaluate(async () => {
      const img = document.querySelector('#panel-ai [data-result] .ail-cmp-after');
      await img.decode();
      const cv = document.createElement('canvas');
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const x = cv.getContext('2d');
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, cv.width, cv.height).data;
      let t = 0; let o = 0;
      for (let i = 3; i < d.length; i += 4) { if (d[i] < 16) t++; else if (d[i] > 240) o++; }
      const n = d.length / 4;
      return { w: cv.width, h: cv.height, transparent: +(t / n * 100).toFixed(1), opaque: +(o / n * 100).toFixed(1) };
    });
    add('Видалення фону: результат має прозорі пікселі й розмір оригіналу (600×900)', r.w === 600 && r.h === 900 && r.transparent > 1, JSON.stringify(r));
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(P('[data-result] [data-act=dl]'))]);
    const file = path.join(outDir, 'ai-bg.png');
    await dl.saveAs(file);
    const buf = fs.readFileSync(file);
    add('Видалення фону: кнопка «PNG» завантажує PNG-файл', buf.slice(1, 4).toString() === 'PNG' && buf.length > 1000 && /_nobg\.png$/.test(dl.suggestedFilename()), `${dl.suggestedFilename()} · ${buf.length} B`);
    // ZIP усіх результатів
    const [zdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(P('[data-act=zip]'))]);
    const zfile = path.join(outDir, 'ai-bg.zip');
    await zdl.saveAs(zfile);
    const zbuf = fs.readFileSync(zfile);
    add('Видалення фону: «Усе в ZIP» створює архів', zbuf.slice(0, 2).toString() === 'PK' && zbuf.length > 1000, `${zdl.suggestedFilename()} · ${zbuf.length} B`);
    await page.locator(P('[data-result]')).first().scrollIntoViewIfNeeded();
    await shot('ai-bg-result-dark.png');
  });

  // Режим «Колір» (без повторного завантаження моделі)
  await step('Видалення фону: режим суцільного кольору (U²-Net-p)', async () => {
    const r = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const src = document.createElement('canvas'); src.width = 200; src.height = 160;
      const x = src.getContext('2d'); x.fillStyle = '#0ea5e9'; x.fillRect(0, 0, 200, 160); x.fillStyle = '#f43f5e'; x.beginPath(); x.arc(100, 80, 50, 0, 7); x.fill();
      const out = await ai.removeBackground(src, { model: 'general', background: 'color', color: '#00ff00' });
      const d = out.getContext('2d').getImageData(0, 0, out.width, out.height).data;
      let opaque = true; for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) { opaque = false; break; }
      const corner = [d[0], d[1], d[2]]; // кут — фон, має стати зеленим
      const centre = ((80 * 200) + 100) * 4; // центр кола — об'єкт, має лишитися рожевим
      return { w: out.width, h: out.height, opaque, corner, centre: [d[centre], d[centre + 1], d[centre + 2]] };
    });
    add('Видалення фону «Предмети · U²-Net» + режим «Колір»: фон замінено, об\'єкт збережено', r.w === 200 && r.h === 160 && r.opaque && r.corner[1] > 200 && r.corner[0] < 60 && r.centre[0] > 180 && r.centre[1] < 120, JSON.stringify(r));
  });

  // ------------------------------------------------------------ 5. Апскейл ×2 (рушій + інтерфейс)
  const crop = await page.evaluate(async () => {
    const img = await createImageBitmap(await (await fetch('/_qa/fixtures/photo-landscape.jpg')).blob());
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
    cv.getContext('2d').drawImage(img, -820, -560);
    const b = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const bytes = new Uint8Array(await b.arrayBuffer());
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }).catch(() => null);
  await step('Апскейл ×2', async () => {
    const r = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
      const x = cv.getContext('2d');
      const g = x.createLinearGradient(0, 0, 128, 128); g.addColorStop(0, '#7c3aed'); g.addColorStop(1, '#f59e0b');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128); x.fillStyle = '#fff'; x.font = 'bold 28px Arial'; x.fillText('TOP', 30, 74);
      const stages = new Set();
      const t0 = performance.now();
      const out = await ai.upscale(cv, { scale: 2, onProgress: (p) => stages.add(p.stage) });
      const d = out.getContext('2d').getImageData(0, 0, out.width, out.height).data;
      let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      return { w: out.width, h: out.height, isCanvas: out instanceof HTMLCanvasElement, mean: Math.round(sum / (d.length / 4) / 3), stages: [...stages], ms: Math.round(performance.now() - t0) };
    });
    add('Апскейл ×2: 128×128 → 256×256 (engine.upscale)', r.isCanvas && r.w === 256 && r.h === 256 && r.mean > 20 && r.mean < 245, JSON.stringify(r));
    add('onProgress отримує етапи download/init/run', ['download', 'init', 'run'].every((s) => r.stages.includes(s)), r.stages.join(', '));
    if (crop) {
      await page.click(P('[data-tool="upscale"]'));
      await page.click(P('[data-opt="scale"][data-val="2"]'));
      await page.click(P('[data-act=clear-files]')).catch(() => {});
      await page.setInputFiles(P('[data-role=file]'), { name: 'crop128.png', mimeType: 'image/png', buffer: Buffer.from(crop, 'base64') });
      await page.click(P('[data-act=run]'));
      await page.waitForSelector(P('[data-result] .ail-cmp-after'), { timeout: TOOL_TIMEOUT });
      const sz = await page.evaluate(async () => { const i = document.querySelector('#panel-ai [data-result] .ail-cmp-after'); await i.decode(); return [i.naturalWidth, i.naturalHeight]; });
      add('Апскейл ×2 через інтерфейс: результат 256×256 зі слайдером «до/після»', sz[0] === 256 && sz[1] === 256 && (await page.locator(P('[data-result] .ail-cmp-range')).count()) === 1, sz.join('×'));
      await shot('ai-upscale-result-dark.png');
    }
  });

  // ------------------------------------------------------------ 6. OCR
  await step('OCR', async () => {
    const r = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const cv = document.createElement('canvas'); cv.width = 900; cv.height = 220;
      const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 220);
      x.fillStyle = '#111'; x.font = 'bold 110px Arial'; x.textBaseline = 'middle'; x.fillText('TOPUNIQ 2025', 40, 112);
      const res = await ai.ocr(cv, { langs: 'ukr+eng' });
      return { text: res.text, confidence: res.confidence, words: res.words.length, w0: res.words[0] || null };
    });
    const two = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const cv = document.createElement('canvas'); cv.width = 1000; cv.height = 300;
      const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 300);
      x.fillStyle = '#111'; x.font = 'bold 90px Arial'; x.fillText('TOPUNIQ 2025', 40, 120);
      x.font = '36px Arial'; x.fillText('Діагностика креативів', 60, 230);
      return (await ai.ocr(cv, { langs: 'ukr+eng', psm: 3 })).text;
    });
    add('OCR з psm: 3 (авто-макет) читає обидва рядки різного розміру', /TOPUNIQ/.test(two) && /Діагност/.test(two), JSON.stringify(two));
    const okBox = r.w0 && r.w0.bbox && ['x0', 'y0', 'x1', 'y1'].every((k) => typeof r.w0.bbox[k] === 'number');
    add('OCR: розпізнає «TOPUNIQ» на canvas (ukr+eng), повертає слова з bbox', /TOPUNIQ/i.test(r.text) && r.confidence > 0 && r.confidence <= 100 && okBox, `${JSON.stringify(r.text)} · ${r.confidence}% · слів ${r.words}`);
  });

  // ------------------------------------------------------------ 7. Переклад (інтерфейс + рушій)
  await step('Переклад uk→en', async () => {
    await page.click(P('[data-tool="translate"]'));
    await page.selectOption(P('[data-input=from]'), 'uk');
    await page.selectOption(P('[data-input=to]'), 'en');
    await page.fill('#ail-translate-input', 'Привіт, світ');
    await page.click(P('[data-act=run]'));
    await page.waitForFunction(() => { const t = document.querySelector('#panel-ai [data-role=out] textarea'); return t && t.value.trim().length > 0; }, null, { timeout: TOOL_TIMEOUT });
    const ui = await page.locator(P('[data-role=out] textarea')).inputValue();
    const direct = await page.evaluate(async () => (await import('/modules/ai/engine.js')).translate('Привіт, світ', { from: 'uk', to: 'en' }));
    add('Переклад «Привіт, світ» uk→en містить Hello/world', /hello|world/i.test(ui) && /hello|world/i.test(direct), `UI: ${JSON.stringify(ui)} · API: ${JSON.stringify(direct)}`);
    await shot('ai-translate-dark.png');
  });

  // ------------------------------------------------------------ 8. Перефразування
  await step('Перефразування', async () => {
    const r = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const t0 = performance.now();
      const v = await ai.paraphrase('Our app helps you quickly create unique ad creatives.', { count: 2, lang: 'en' });
      return { v, ms: Math.round(performance.now() - t0) };
    });
    add('Перефразування (en, Flan-T5) повертає ≥1 рядок', Array.isArray(r.v) && r.v.length >= 1 && r.v.every((s) => typeof s === 'string' && s.trim().length > 3), JSON.stringify(r.v).slice(0, 300));
    await page.click(P('[data-tool="paraphrase"]'));
    await page.selectOption(P('[data-input=lang]'), 'en');
    await page.fill('#ail-paraphrase-input', 'Our app helps you quickly create unique ad creatives.');
    await page.selectOption(P('[data-input=count]'), '2');
    await page.click(P('[data-act=run]'));
    await page.waitForSelector(P('[data-role=variant]'), { timeout: TOOL_TIMEOUT });
    const n = await page.locator(P('[data-role=variant]')).count();
    add('Перефразування через інтерфейс показує варіанти з кнопками копіювання', n >= 1, `варіантів: ${n}`);
    await shot('ai-paraphrase-dark.png');
  });

  // ------------------------------------------------------------ 9. Аналіз вмісту
  await step('Аналіз вмісту', async () => {
    const r = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const blob = await (await fetch('/_qa/fixtures/photo-landscape.jpg')).blob();
      // Мітки без опису-речення (ViT-GPT2 ~237 МБ перевіряється окремо, щоб не подовжувати прогін)
      const res = await ai.describeImage(blob, { caption: false });
      return res;
    });
    add('describeImage повертає мітки { label, score } (caption: null без опису)', Array.isArray(r.labels) && r.labels.length >= 3 && r.labels.every((l) => typeof l.label === 'string' && l.score >= 0 && l.score <= 1) && (r.caption === null || typeof r.caption === 'string'), `${JSON.stringify(r.caption)} · ${r.labels.map((l) => `${l.label} ${(l.score * 100).toFixed(0)}%`).join(', ')}`);
  });

  // ------------------------------------------------------------ 10. Сегментація
  await step('Сегментація', async () => {
    const r = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      // Синтетичні фікстури не містять об'єктів COCO, тому беремо публічне фото з прикладів Transformers.js (640×480, коти)
      const blob = await (await fetch('https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/cats.jpg')).blob();
      const segs = await ai.segment(blob);
      return segs.map((s) => ({ label: s.label, en: s.en, score: +s.score.toFixed(2), w: s.mask.width, h: s.mask.height, canvas: s.mask instanceof HTMLCanvasElement }));
    });
    add('segment() знаходить об\'єкти (кіт) з масками-canvas розміру оригіналу (640×480)', r.length >= 1 && r.some((s) => s.en === 'cat') && r.every((s) => s.canvas && s.w === 640 && s.h === 480 && typeof s.label === 'string'), r.map((s) => `${s.label} ${s.score}`).join(', '));
  });

  // ------------------------------------------------------------ 11. Відновлення якості + скасування
  await step('Відновлення якості', async () => {
    const r = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const cv = document.createElement('canvas'); cv.width = 96; cv.height = 72;
      const x = cv.getContext('2d'); x.fillStyle = '#e11d48'; x.fillRect(0, 0, 96, 72); x.fillStyle = '#fde047'; x.fillRect(20, 16, 50, 40);
      const jpg = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.2));
      const out = await ai.restore(jpg);
      return { w: out.width, h: out.height };
    });
    add('restore() повертає canvas того ж розміру (96×72)', r.w === 96 && r.h === 72, JSON.stringify(r));
  });
  await step('Скасування', async () => {
    const r = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512;
      const x = cv.getContext('2d'); for (let i = 0; i < 60; i++) { x.fillStyle = `hsl(${i * 6},70%,50%)`; x.fillRect((i * 37) % 512, (i * 53) % 512, 90, 70); }
      const ac = new AbortController();
      const p = ai.restore(cv, { signal: ac.signal, onProgress: (pr) => { if (pr.stage === 'run') ac.abort(); } });
      try { await p; return { aborted: false }; } catch (e) { return { aborted: e.name === 'AbortError', message: e.message }; }
    });
    add('Скасування (AbortSignal) зупиняє обчислення з повідомленням «Операцію скасовано»', r.aborted && /скасовано/i.test(r.message || ''), JSON.stringify(r));
    const after = await page.evaluate(async () => {
      const ai = await import('/modules/ai/engine.js');
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; cv.getContext('2d').fillRect(10, 10, 20, 20);
      const out = await ai.upscale(cv, { scale: 2 });
      return [out.width, out.height];
    });
    add('Після скасування рушій працює далі', after[0] === 128 && after[1] === 128, after.join('×'));
  });

  // ------------------------------------------------------------ 12. Кеш і звільнення пам'яті
  await step('Кеш моделей', async () => {
    await page.click(P('[data-tool="bg"]'));
    await page.waitForTimeout(800);
    const t = (await page.locator(P('[data-role=info]')).innerText()).replace(/\s+/g, ' ');
    add('Після першого запуску інструмент показує «Модель вже завантажена»', /вже завантажена/.test(t), t.slice(0, 160));
    await page.click(P('[data-act=release]'));
    await page.waitForTimeout(500);
  });

  // ------------------------------------------------------------ 13. Результати на мобільному у світлій темі
  await step('Мобільний вигляд результатів', async () => {
    await page.setInputFiles(P('[data-role=file]'), helpers.fixturePath('L'));
    await page.click(P('[data-act=run]'));
    await page.waitForSelector(P('[data-result] [data-act=dl]'), { timeout: TOOL_TIMEOUT });
    await page.evaluate(() => { document.documentElement.classList.remove('dark'); });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    const lay = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    add('Мобільний 390 px зі сформованими результатами: без горизонтального скролу', lay.sw <= lay.iw + 1, `${lay.sw}/${lay.iw}`);
    await shot('ai-results-light-mobile.png');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => { document.documentElement.classList.add('dark'); });
  });

  const uploads = reqs.filter((u) => /^blob:|^data:/.test(u) === false && !/127\.0\.0\.1/.test(u) && AI_RE.test(u));
  add('Звернення до мережі під час роботи AI — лише завантаження моделей/бібліотек (HF, jsDelivr)', uploads.every((u) => /huggingface\.co|\.hf\.co|cdn\.jsdelivr\.net/.test(u)), [...new Set(uploads.map((u) => new URL(u).host))].join(', '));
  return { checks };
}
