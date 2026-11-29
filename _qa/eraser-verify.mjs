// Сценарії та перевірки Smart Eraser 2.0 (STEP 9).
import fs from 'node:fs';
import path from 'node:path';
import { QA_DIR, setCheck, setValue } from './lib.mjs';

const chk = (name, ok, detail = '') => ({ name, ok: !!ok, detail: ok ? '' : String(detail) });

async function openEraser(page, mode) {
  await setCheck(page, 'enableEraser', true);
  await setValue(page, 'eraserMode', mode);
  if (mode === 'inpaint') await page.waitForFunction(() => typeof cv !== 'undefined' && cv.Mat, null, { timeout: 90000 }).catch(() => {});
  // OpenCV не має падати в запасний JS-метод (у 1.0 inpaint завжди падав через RGBA)
  page.__cvFallback = [];
  page.on('console', (m) => { if (/OpenCV inpainting/.test(m.text())) page.__cvFallback.push(m.text().slice(0, 200)); });
  await page.click('#openEraserBtn');
  await page.waitForFunction(() => { const m = document.getElementById('eraserModal'); return !m.classList.contains('hidden') && !m.classList.contains('opacity-0'); });
  await page.waitForTimeout(300);
  const box = await page.locator('#eraserPreviewCanvas').boundingBox();
  return (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
}
async function drag(page, p, from, to, steps = 12) {
  await page.mouse.move(...p(...from)); await page.mouse.down();
  await page.mouse.move(...p(...to), { steps }); await page.mouse.up();
}
const opsCount = (page) => page.evaluate(() => v2EraserOps.length); // eslint-disable-line no-undef

/** Середня різниця пікселів у відносній області між виходом і еталонним виходом без гумки. */
async function regionDiff(page, outName, baselineFile, box) {
  if (!fs.existsSync(baselineFile)) return null;
  return page.evaluate(async ([n, b64, box]) => {
    const A = await createImageBitmap(window.generatedBlobs[n]);
    const B = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const w = A.width, h = A.height;
    const c = new OffscreenCanvas(w, h); const x = c.getContext('2d', { willReadFrequently: true });
    const [fx0, fy0, fx1, fy1] = box; const rx = Math.round(fx0 * w), ry = Math.round(fy0 * h), rw = Math.round((fx1 - fx0) * w), rh = Math.round((fy1 - fy0) * h);
    x.drawImage(A, 0, 0); const a = x.getImageData(rx, ry, rw, rh).data;
    x.clearRect(0, 0, w, h); x.drawImage(B, 0, 0, w, h); const bb = x.getImageData(rx, ry, rw, rh).data;
    let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - bb[i]) + Math.abs(a[i + 1] - bb[i + 1]) + Math.abs(a[i + 2] - bb[i + 2]);
    return s / (a.length / 4) / 3;
  }, [outName, fs.readFileSync(baselineFile).toString('base64'), box]);
}
/** Частка темних пікселів і середня яскравість у відносній області виходу. */
async function regionStats(page, outName, box) {
  return page.evaluate(async ([n, box]) => {
    const A = await createImageBitmap(window.generatedBlobs[n]);
    const w = A.width, h = A.height;
    const c = new OffscreenCanvas(w, h); const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(A, 0, 0);
    const [fx0, fy0, fx1, fy1] = box;
    const d = x.getImageData(Math.round(fx0 * w), Math.round(fy0 * h), Math.round((fx1 - fx0) * w), Math.round((fy1 - fy0) * h)).data;
    let dark = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; sum += l; if (l < 128) dark++; }
    return { dark: +(dark / (d.length / 4)).toFixed(4), mean: +(sum / (d.length / 4)).toFixed(1) };
  }, [outName, box]);
}
const cvOk = (page) => chk('OpenCV inpaint відпрацював без запасного методу', !(page.__cvFallback || []).length, (page.__cvFallback || [])[0]);
const baselineOut = (scenario, name) => path.join(QA_DIR, 'runs', 'baseline-v1.0', 'outputs', scenario, name);

export function scenarios({ L, P }) {
  return [
    { name: 'eraser2-tools-undo-redo', files: () => [L()], setup: async (page) => {
      const p = await openEraser(page, 'blur');
      const res = {};
      await drag(page, p, [0.30, 0.40], [0.62, 0.42]);                 // пензель
      await drag(page, p, [0.10, 0.10], [0.20, 0.20]);                 // ще штрих
      res.afterTwo = await opsCount(page);
      await page.click('#v2EraserUndo'); res.afterUndo = await opsCount(page);
      await page.click('#v2EraserRedo'); res.afterRedo = await opsCount(page);
      await page.keyboard.press('Control+z'); res.afterCtrlZ = await opsCount(page);
      await page.click('[data-er-tool="rect"]');
      await drag(page, p, [0.70, 0.70], [0.92, 0.95]);                 // прямокутна область (шахівниця)
      await page.click('[data-er-tool="lasso"]');
      await page.mouse.move(...p(0.05, 0.75)); await page.mouse.down();
      for (const pt of [[0.15, 0.72], [0.2, 0.85], [0.1, 0.95], [0.04, 0.88]]) await page.mouse.move(...p(...pt), { steps: 4 });
      await page.mouse.up();
      res.final = await opsCount(page);
      await page.click('#v2EraserPreviewBtn'); await page.waitForTimeout(500);
      res.preview = await page.evaluate(() => document.getElementById('v2EraserPreviewBtn').getAttribute('aria-pressed'));
      await page.click('#v2EraserPreviewBtn');
      res.filesCount = await page.evaluate(() => document.getElementById('eraserFilesCount').textContent);
      await page.click('#saveEraserBtn'); await page.waitForTimeout(400);
      page.__eraserRes = res;
    }, verify: async (page, r) => {
      const res = page.__eraserRes || {};
      const d = await regionDiff(page, r.outputs[0].name, baselineOut('img-default', r.outputs[0].name), [0.75, 0.78, 0.9, 0.92]);
      return [
        chk('Два штрихи → 2 операції', res.afterTwo === 2, res.afterTwo),
        chk('Undo прибирає штрих', res.afterUndo === 1, res.afterUndo),
        chk('Redo повертає штрих', res.afterRedo === 2, res.afterRedo),
        chk('Ctrl+Z працює', res.afterCtrlZ === 1, res.afterCtrlZ),
        chk('Прямокутник і ласо додають області (разом 3)', res.final === 3, res.final),
        chk('Кнопка «Показати результат» перемикається', res.preview === 'true', res.preview),
        chk('Лічильник файлів у модалці показує кількість файлів', res.filesCount === '1', res.filesCount),
        chk('Прямокутна область змінила зображення (шахівниця розмита)', d == null || d > 15, d),
      ];
    } },
    { name: 'eraser2-multisize-inpaint', files: () => [L(), P()], needsCv: true, timeout: 120000, setup: async (page) => {
      const p = await openEraser(page, 'inpaint');
      await setValue(page, 'eraserSize', '60', 'input');
      await drag(page, p, [0.30, 0.38], [0.62, 0.42], 16);
      await page.click('#saveEraserBtn'); await page.waitForTimeout(400);
    }, verify: async (page, r) => {
      const portrait = r.outputs.find((o) => /portrait/.test(o.name));
      const d = await regionDiff(page, portrait.name, baselineOut('img-default', portrait.name), [0.40, 0.37, 0.52, 0.42]);
      return [chk('Маска масштабується на файл іншого розміру (портрет змінено в тій самій відносній зоні)', d == null || d > 3, d), cvOk(page)];
    } },
    { name: 'eraser2-soft-blur', files: () => [L()], setup: async (page) => {
      const p = await openEraser(page, 'blur');
      await setValue(page, 'v2EraserSoft', '70', 'input');
      await drag(page, p, [0.30, 0.40], [0.62, 0.42]);
      await page.click('#saveEraserBtn'); await page.waitForTimeout(400);
    }, verify: async (page, r) => [chk('М\'яка маска: обробка завершилась', r.outputs.length === 1)] },
    { name: 'eraser2-soft-inpaint-ns', files: () => [L()], needsCv: true, timeout: 120000, setup: async (page) => {
      const p = await openEraser(page, 'inpaint');
      await setValue(page, 'v2EraserSoft', '50', 'input');
      await setValue(page, 'v2EraserAlgo', 'ns'); await setValue(page, 'v2EraserRadius', '10', 'input');
      await drag(page, p, [0.30, 0.40], [0.62, 0.42]);
      await page.click('#saveEraserBtn'); await page.waitForTimeout(400);
    }, verify: async (page, r) => {
      const d = await regionDiff(page, r.outputs[0].name, baselineOut('img-default', r.outputs[0].name), [0.40, 0.39, 0.55, 0.43]);
      return [chk('Navier–Stokes + м\'якість: зону змінено', d == null || d > 3, d), cvOk(page)];
    } },
    // UAT-виправлення: режим «Лише текст» — прямокутник довкола напису стирає літери, фон лишається
    { name: 'eraser2-text-only', files: () => [path.join(QA_DIR, 'fixtures', 'v2', 'diag-ocr.png')], needsCv: true, timeout: 120000, setup: async (page) => {
      const p = await openEraser(page, 'inpaint');
      await page.click('[data-er-tool="rect"]');
      await drag(page, p, [0.10, 0.27], [0.90, 0.53]);
      await page.check('#v2EraserTextOnly');
      await page.click('#saveEraserBtn'); await page.waitForTimeout(400);
    }, verify: async (page, r) => {
      const inside = await regionStats(page, r.outputs[0].name, [0.12, 0.30, 0.88, 0.50]);
      const other = await regionStats(page, r.outputs[0].name, [0.25, 0.62, 0.75, 0.72]);
      return [
        chk('Напис у виділенні стерто (темних пікселів < 1%)', inside.dark < 0.01, JSON.stringify(inside)),
        chk('Фон у виділенні лишився світлим (яскравість > 235)', inside.mean > 235, JSON.stringify(inside)),
        chk('Текст поза виділенням не зачеплено', other.dark > 0.05, JSON.stringify(other)),
        cvOk(page),
      ];
    } },
  ];
}
