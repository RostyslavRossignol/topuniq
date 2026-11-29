// Регресійний прогін TopUniq: скріншоти інтерфейсу + функціональні сценарії через реальний UI.
//
//   node regression.mjs [--site <папка з index.html>] [--out <папка результатів>]
//                       [--ref <git-ref>] [--only <regex сценаріїв>] [--skip-ui] [--skip-func] [--headed] [--merge]
//
// За замовчуванням тестується index.html з кореня репозиторію.
// --ref v1.0-stable — протестувати index.html з указаного коміту/тегу (напр., щоб перебудувати еталон).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  QA_DIR, REPO_DIR, VIEWPORTS, parseArgs, sha256, startServer, launchBrowser, newContext, openApp,
  setCheck, setValue, setBorders, setResize, setHardUniq, drawEraserMask, placeWatermark,
  ensureFixtures, fixturePath,
} from './lib.mjs';

const args = parseArgs();
function siteFromRef(ref) {
  const dir = path.join(QA_DIR, 'runs', 'site-' + ref.replace(/[^w.-]+/g, '_'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), execFileSync('git', ['show', `${ref}:index.html`], { cwd: REPO_DIR }));
  return dir;
}
const SITE_DIR = path.resolve(args.ref ? siteFromRef(args.ref) : (args.site || REPO_DIR));
const OUT_DIR = path.resolve(args.out || path.join(QA_DIR, 'runs', new Date().toISOString().replace(/[:.]/g, '-')));
const ONLY = args.only ? new RegExp(args.only) : null;

const L = () => fixturePath('L');
const P = () => fixturePath('P');
const V = () => fixturePath('video');
const asBuf = (p) => ({ name: path.basename(p), mimeType: { '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm' }[path.extname(p)], buffer: fs.readFileSync(p) });
const copies = (n) => {
  const files = [];
  for (let i = 0; i < n; i++) {
    const src = i % 2 ? P() : L();
    files.push({ name: `batch_${String(i + 1).padStart(2, '0')}${path.extname(src)}`, mimeType: i % 2 ? 'image/png' : 'image/jpeg', buffer: fs.readFileSync(src) });
  }
  return files;
};

const HARD_ONLY = (k) => ({ uniqRotate: false, uniqZoom: false, uniqColor: false, uniqGrain: false, uniqVignette: false, [k]: true });
const HARD_ALL = { uniqRotate: true, uniqZoom: true, uniqColor: true, uniqGrain: true, uniqVignette: true };

// ---------- Функціональні сценарії ----------
const SCENARIOS = [
  { name: 'img-default', files: () => [L(), P()] },
  { name: 'img-jpeg-q100', files: () => [L(), P()], setup: async (p) => { await setValue(p, 'outputFormat', 'image/jpeg'); await setValue(p, 'imageQuality', '100', 'input'); } },
  { name: 'img-png-q10', files: () => [L(), P()], setup: async (p) => { await setValue(p, 'outputFormat', 'image/png'); await setValue(p, 'imageQuality', '10', 'input'); } },
  { name: 'img-suffix-custom', files: () => [L()], setup: (p) => p.fill('#nameSuffix', 'promo_v2') },
  { name: 'img-suffix-empty', files: () => [L()], setup: (p) => p.fill('#nameSuffix', '') },
  { name: 'img-borders-a', files: () => [L(), P()], setup: (p) => setBorders(p, [
    { width: 12, shape: 'straight', color: '#ff0000' }, { width: 8, shape: 'dashed', color: '#00ff00' }, { width: 10, shape: 'wave', color: 'rainbow' }]) },
  { name: 'img-borders-b', files: () => [L()], setup: (p) => setBorders(p, [
    { width: 10, shape: 'dotted', color: '#3b82f6' }, { width: 14, shape: 'zigzag', color: '#f59e0b' }]) },
  { name: 'img-resize-smart-smear-916', files: () => [L(), P()], setup: (p) => setResize(p, '1080x1920', 'smart-smear') },
  { name: 'img-resize-cover-45', files: () => [L(), P()], setup: (p) => setResize(p, '1080x1350', 'cover') },
  { name: 'img-resize-blur-11', files: () => [L(), P()], setup: (p) => setResize(p, '1080x1080', 'blur') },
  { name: 'img-resize-blurbw-191', files: () => [L(), P()], setup: (p) => setResize(p, '1080x566', 'blur-bw') },
  { name: 'img-resize-echo-675', files: () => [L(), P()], setup: (p) => setResize(p, '675x675', 'echo') },
  { name: 'img-resize-shadow', files: () => [L(), P()], setup: (p) => setResize(p, '1080x1080', 'shadow', { bgColor: '#8b5cf6' }) },
  { name: 'img-resize-gradient', files: () => [L(), P()], setup: (p) => setResize(p, '1080x1350', 'gradient', { bgColor: '#ec4899' }) },
  { name: 'img-resize-color-custom', files: () => [L(), P()], setup: (p) => setResize(p, 'custom', 'color', { w: 500, h: 700, bgColor: '#10b981' }) },
  { name: 'img-hard-defaults', files: () => [L(), P()], setup: (p) => setHardUniq(p, {}) },
  { name: 'img-hard-rotate', files: () => [L()], setup: (p) => setHardUniq(p, HARD_ONLY('uniqRotate')) },
  { name: 'img-hard-zoom', files: () => [L()], setup: (p) => setHardUniq(p, HARD_ONLY('uniqZoom')) },
  { name: 'img-hard-color', files: () => [L()], setup: (p) => setHardUniq(p, HARD_ONLY('uniqColor')) },
  { name: 'img-hard-grain', files: () => [L()], setup: (p) => setHardUniq(p, HARD_ONLY('uniqGrain')) },
  { name: 'img-hard-vignette', files: () => [L(), P()], setup: (p) => setHardUniq(p, HARD_ONLY('uniqVignette')), timeout: 30000 },
  { name: 'img-hard-all', files: () => [L(), P()], setup: (p) => setHardUniq(p, HARD_ALL), timeout: 30000 },
  { name: 'img-watermark', files: () => [L(), P()], setup: (p) => placeWatermark(p, 0.75, 0.2) },
  { name: 'img-eraser-blur', files: () => [L(), P()], setup: (p) => drawEraserMask(p, 'blur') },
  { name: 'img-eraser-inpaint', files: () => [L(), P()], needsCv: true, setup: (p) => drawEraserMask(p, 'inpaint'), timeout: 120000 },
  { name: 'img-combo', files: () => [L(), P()], setup: async (p) => {
    await setResize(p, '1080x1350', 'smart-smear');
    await setBorders(p, [{ width: 6, shape: 'straight', color: '#ffffff' }, { width: 10, shape: 'dashed', color: '#8b5cf6' }]);
    await setHardUniq(p, {});
    await placeWatermark(p, 0.5, 0.85);
    await setValue(p, 'outputFormat', 'image/png');
  } },
  { name: 'img-batch-12', files: () => copies(12), setup: (p) => setHardUniq(p, {}), timeout: 180000 },
  { name: 'downloads', files: () => [L(), P()], after: checkDownloads },
  { name: 'video-default', files: () => [V()], timeout: 90000 },
  { name: 'video-hard-all', files: () => [V()], timeout: 90000, setup: async (p) => {
    await setResize(p, '1080x1920', 'smart-smear');
    await setBorders(p, [{ width: 10, shape: 'straight', color: '#ec4899' }]);
    await setHardUniq(p, HARD_ALL);
    await placeWatermark(p, 0.5, 0.2);
  } },
  { name: 'video-endslate', files: () => [V()], timeout: 120000, setup: async (p) => {
    await setCheck(p, 'enableEndSlate', true);
    await setValue(p, 'endSlateDuration', '15');
    await setValue(p, 'endSlateType', 'preset-ocean');
  } },
  { name: 'mixed-batch', files: () => [L(), V(), P()], timeout: 120000, setup: (p) => setHardUniq(p, {}) },
  // Пошкоджені файли: один битий файл не повинен вішати всю чергу.
  { name: 'img-corrupt-file', timeout: 30000, files: () => [
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('це не картинка') }, asBuf(L())] },
  { name: 'video-corrupt-file', timeout: 30000, files: () => [
    { name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('це не відео') }, asBuf(L())] },
];

async function collectOutputs(page) {
  return page.evaluate(async () => {
    const res = [];
    for (const [name, blob] of Object.entries(window.generatedBlobs || {})) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      const info = { name, type: blob.type, size: blob.size, b64: btoa(bin) };
      if (/^image\//.test(blob.type) || /\.(png|jpe?g)$/i.test(name)) {
        try { const bmp = await createImageBitmap(blob); info.width = bmp.width; info.height = bmp.height; bmp.close(); } catch (e) { info.decodeError = String(e); }
      } else {
        const url = URL.createObjectURL(blob);
        const v = document.createElement('video'); v.muted = true; v.preload = 'metadata'; v.src = url;
        await new Promise((r) => { v.onloadedmetadata = r; v.onerror = r; setTimeout(r, 8000); });
        info.width = v.videoWidth; info.height = v.videoHeight;
        if (!isFinite(v.duration)) {
          v.currentTime = 1e9;
          await new Promise((r) => { v.ontimeupdate = r; setTimeout(r, 8000); });
        }
        info.duration = isFinite(v.duration) ? +v.duration.toFixed(2) : null;
        URL.revokeObjectURL(url);
      }
      res.push(info);
    }
    return res;
  });
}

async function heapMB(page) {
  return page.evaluate(() => {
    if (window.gc) window.gc();
    return performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null;
  });
}

async function checkDownloads(page, result, outDir) {
  const dlDir = path.join(outDir, 'downloads');
  fs.mkdirSync(dlDir, { recursive: true });
  const checks = {};
  // 1) Скачування одного файлу
  const [single] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.locator('#galleryGrid button', { hasText: 'Стягнути один' }).first().click(),
  ]);
  const singlePath = path.join(dlDir, single.suggestedFilename());
  await single.saveAs(singlePath);
  const firstOut = result.outputs[0];
  checks.single = {
    filename: single.suggestedFilename(),
    size: fs.statSync(singlePath).size,
    matchesBlob: !!firstOut && single.suggestedFilename() === firstOut.name && fs.statSync(singlePath).size === firstOut.size,
  };
  // 2) ZIP-архів
  const [zip] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.click('#downloadZipBtn'),
  ]);
  const zipPath = path.join(dlDir, zip.suggestedFilename());
  await zip.saveAs(zipPath);
  const entries = await page.evaluate(async (b64) => {
    const z = await JSZip.loadAsync(b64, { base64: true }); // eslint-disable-line no-undef
    const list = [];
    for (const [n, f] of Object.entries(z.files)) list.push({ name: n, size: (await f.async('uint8array')).length });
    return list;
  }, fs.readFileSync(zipPath).toString('base64'));
  const expected = result.outputs.map((o) => `${o.name}:${o.size}`).sort();
  const got = entries.map((e) => `${e.name}:${e.size}`).sort();
  checks.zip = { filename: zip.suggestedFilename(), entries, matchesBlobs: JSON.stringify(expected) === JSON.stringify(got) };
  // Модалка успіху має з'явитися
  checks.zip.successModalShown = await page.waitForFunction(() => !document.getElementById('successZuckModal').classList.contains('hidden'), null, { timeout: 5000 }).then(() => true, () => false);
  return checks;
}

async function runScenario(ctx, baseUrl, sc) {
  const t0 = Date.now();
  const { page, log } = await openApp(ctx, baseUrl, { theme: 'dark' });
  const result = { name: sc.name, status: 'ok', notes: [] };
  try {
    if (sc.needsCv) {
      const ok = await page.waitForFunction(() => typeof cv !== 'undefined' && cv.Mat, null, { timeout: 90000 }).then(() => true, () => false);
      result.cvReady = ok;
      if (!ok) result.notes.push('OpenCV не завантажився — працюватиме запасний JS-алгоритм');
    }
    const files = sc.files();
    await page.setInputFiles('#fileInput', files);
    result.inputCount = files.length;
    if (sc.setup) await sc.setup(page);
    result.heapBeforeMB = await heapMB(page);
    await page.evaluate(() => window.__qaReseed(20260101));
    const tProc = Date.now();
    await page.click('#processBtn');
    const finished = await page.waitForFunction(
      () => !document.getElementById('gallerySection').classList.contains('hidden'),
      null, { timeout: sc.timeout || 60000, polling: 250 },
    ).then(() => true, () => false);
    result.processMs = Date.now() - tProc;
    result.galleryCards = await page.evaluate(() => document.getElementById('galleryGrid').children.length);
    result.processBtnDisabled = await page.evaluate(() => document.getElementById('processBtn').disabled);
    if (!finished) {
      result.status = 'hang';
      result.notes.push(`Обробка не завершилась за ${(sc.timeout || 60000) / 1000} с; кнопка обробки ${result.processBtnDisabled ? 'заблокована' : 'активна'}`);
      await page.screenshot({ path: path.join(OUT_DIR, 'hang', `${sc.name}.png`) }).catch(() => {});
    } else if (result.galleryCards !== files.length) {
      result.status = 'partial';
      result.notes.push(`Отримано ${result.galleryCards} з ${files.length} файлів`);
    }
    const outs = await collectOutputs(page);
    const outDir = path.join(OUT_DIR, 'outputs', sc.name);
    fs.mkdirSync(outDir, { recursive: true });
    result.outputs = outs.map((o) => {
      const buf = Buffer.from(o.b64, 'base64');
      fs.writeFileSync(path.join(outDir, o.name), buf);
      const { b64, ...rest } = o;
      return { ...rest, sha256: sha256(buf) };
    });
    result.heapAfterMB = await heapMB(page);
    if (sc.after && finished) result.checks = await sc.after(page, result, OUT_DIR);
  } catch (e) {
    result.status = 'error';
    result.notes.push('Виняток тесту: ' + String((e && e.message) || e).split('\n')[0]);
  }
  result.consoleErrors = log.consoleErrors;
  result.pageErrors = log.pageErrors;
  if (result.status === 'ok' && log.pageErrors.length) result.status = 'ok-with-errors';
  result.totalMs = Date.now() - t0;
  await page.close();
  return result;
}

// ---------- Скріншоти інтерфейсу ----------
async function expandAll(page) {
  for (const id of ['enableEraser', 'enableWatermark', 'enableResize', 'enableEndSlate', 'hardUniq']) await setCheck(page, id, true);
  await page.setInputFiles('#fileInput', [L(), P()]);
  await page.waitForTimeout(300);
}

// Сторонні анімовані GIF-вставки (gifer, tenor) змінюються від кадру до кадру — маскуємо їх на скріншотах,
// щоб порівняння ловило лише зміни самого інтерфейсу. На сторінці нічого не змінюється.
const DYNAMIC_EMBEDS = 'iframe[src*="gifer.com"], img[src*="gifer.com"], .tenor-gif-embed';

async function shoot(page, file, fullPage = true) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: file, fullPage, animations: 'disabled', caret: 'hide', mask: [page.locator(DYNAMIC_EMBEDS)], maskColor: '#ff00ff' });
}

async function layoutInfo(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    scrollHeight: document.documentElement.scrollHeight,
  }));
}

async function runUi(browser, baseUrl) {
  const dir = path.join(OUT_DIR, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const ui = { screenshots: [], layout: {}, consoleErrors: [], pageErrors: [] };
  const ctxD = await newContext(browser);
  const ctxM = await newContext(browser, { mobile: true });
  const collect = (log) => { ui.consoleErrors.push(...log.consoleErrors); ui.pageErrors.push(...log.pageErrors); };
  for (const theme of ['dark', 'light']) {
    for (const vp of ['desktop', 'tablet', 'mobile']) {
      const ctx = vp === 'mobile' ? ctxM : ctxD;
      const viewport = vp === 'tablet' ? VIEWPORTS.tablet : undefined;
      let { page, log } = await openApp(ctx, baseUrl, { theme, viewport });
      ui.layout[`${theme}-${vp}-home`] = await layoutInfo(page);
      await shoot(page, path.join(dir, `${theme}-${vp}-home.png`)); ui.screenshots.push(`${theme}-${vp}-home.png`);
      await expandAll(page);
      ui.layout[`${theme}-${vp}-expanded`] = await layoutInfo(page);
      await shoot(page, path.join(dir, `${theme}-${vp}-expanded.png`)); ui.screenshots.push(`${theme}-${vp}-expanded.png`);
      collect(log); await page.close();

      if (vp !== 'tablet') {
        ({ page, log } = await openApp(ctx, baseUrl, { theme, faqSeen: false, viewport }));
        await page.waitForTimeout(1200);
        await shoot(page, path.join(dir, `${theme}-${vp}-faq.png`), false); ui.screenshots.push(`${theme}-${vp}-faq.png`);
        collect(log); await page.close();

        ({ page, log } = await openApp(ctx, baseUrl, { theme, viewport }));
        await page.setInputFiles('#fileInput', [L(), P()]);
        await page.evaluate(() => window.__qaReseed(20260101));
        await page.click('#processBtn');
        await page.waitForFunction(() => !document.getElementById('gallerySection').classList.contains('hidden'), null, { timeout: 60000 }).catch(() => {});
        await page.waitForTimeout(800);
        ui.layout[`${theme}-${vp}-gallery`] = await layoutInfo(page);
        await shoot(page, path.join(dir, `${theme}-${vp}-gallery.png`)); ui.screenshots.push(`${theme}-${vp}-gallery.png`);
        collect(log); await page.close();
      }
    }
  }
  await ctxD.close(); await ctxM.close();
  return ui;
}

function writeSummaryMd(summary) {
  const lines = [];
  lines.push(`# Регресійний прогін TopUniq`, '');
  lines.push(`- Сайт: \`${summary.site}\``);
  lines.push(`- Дата: ${summary.date}`);
  lines.push(`- Браузер: ${summary.browser}`, '');
  if (summary.ui) {
    lines.push('## Інтерфейс', '');
    lines.push(`Скріншотів: ${summary.ui.screenshots.length}. Помилки JS на сторінці: ${summary.ui.pageErrors.length}. Помилки консолі: ${summary.ui.consoleErrors.length}.`, '');
    lines.push('| Екран | Ширина документа / вікна | Горизонтальний скрол |', '|---|---|---|');
    for (const [k, v] of Object.entries(summary.ui.layout)) lines.push(`| ${k} | ${v.scrollWidth} / ${v.innerWidth} | ${v.horizontalOverflow ? '⚠️ так' : 'ні'} |`);
    lines.push('');
  }
  if (summary.scenarios) {
    lines.push('## Функціональні сценарії', '');
    lines.push('| Сценарій | Статус | Файлів (вхід → вихід) | Розміри | Час обробки | Heap до → після, MB | Помилки JS |', '|---|---|---|---|---|---|---|');
    for (const r of summary.scenarios) {
      const dims = (r.outputs || []).map((o) => `${o.width}×${o.height}${o.duration ? ` ${o.duration}s` : ''} ${o.name.split('.').pop()}`).join('<br>');
      const icon = { ok: '✅', 'ok-with-errors': '⚠️', partial: '⚠️', hang: '❌', error: '❌' }[r.status] || '';
      lines.push(`| ${r.name} | ${icon} ${r.status} | ${r.inputCount ?? '?'} → ${(r.outputs || []).length} | ${dims} | ${r.processMs != null ? (r.processMs / 1000).toFixed(1) + ' с' : ''} | ${r.heapBeforeMB} → ${r.heapAfterMB} | ${[...new Set(r.pageErrors || [])].join('; ')} |`);
    }
    lines.push('');
    const notes = summary.scenarios.filter((r) => r.notes.length || r.checks);
    if (notes.length) {
      lines.push('### Примітки', '');
      for (const r of notes) {
        for (const n of r.notes) lines.push(`- **${r.name}**: ${n}`);
        if (r.checks) lines.push(`- **${r.name}**: скачування одного файлу — ${r.checks.single?.matchesBlob ? '✅' : '❌'} (${r.checks.single?.filename}); ZIP — ${r.checks.zip?.matchesBlobs ? '✅' : '❌'} (${r.checks.zip?.entries?.length} файлів), модалка успіху — ${r.checks.zip?.successModalShown ? '✅' : '❌'}`);
      }
      lines.push('');
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, 'summary.md'), lines.join('\n'));
}

async function main() {
  fs.mkdirSync(path.join(OUT_DIR, 'hang'), { recursive: true });
  const server = await startServer(SITE_DIR);
  const browser = await launchBrowser({ headed: !!args.headed });
  await ensureFixtures(browser, server.baseUrl);
  // Шляхи у звітах — відносні (без імені користувача ПК), бо звіти комітяться в публічний репозиторій.
  const site = args.ref ? `git:${args.ref}` : (path.relative(REPO_DIR, SITE_DIR).split(path.sep).join('/') || '.');
  const summary = { site, date: new Date().toISOString(), browser: `Chrome ${browser.version()}` };
  console.log(`Сайт: ${site}\nРезультати: ${path.relative(REPO_DIR, OUT_DIR)}\n${summary.browser}`);

  if (!args['skip-ui']) {
    console.log('— Скріншоти інтерфейсу…');
    summary.ui = await runUi(browser, server.baseUrl);
    console.log(`  готово: ${summary.ui.screenshots.length} скріншотів`);
  }
  // --merge: дописати/замінити сценарії в уже наявному summary.json цієї папки
  const prev = args.merge && fs.existsSync(path.join(OUT_DIR, 'summary.json')) ? JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'summary.json'), 'utf8')) : null;
  if (prev && args['skip-ui']) summary.ui = prev.ui;
  if (prev && args['skip-func']) summary.scenarios = prev.scenarios;
  if (!args['skip-func']) {
    summary.scenarios = prev && prev.scenarios ? prev.scenarios : [];
    const ctx = await newContext(browser);
    for (const sc of SCENARIOS) {
      if (ONLY && !ONLY.test(sc.name)) continue;
      process.stdout.write(`— ${sc.name}… `);
      const r = await runScenario(ctx, server.baseUrl, sc);
      const idx = summary.scenarios.findIndex((s) => s.name === r.name);
      if (idx >= 0) summary.scenarios[idx] = r; else summary.scenarios.push(r);
      console.log(`${r.status} (${(r.outputs || []).length} файлів, ${(r.totalMs / 1000).toFixed(1)} с)${r.pageErrors.length ? ' JS: ' + [...new Set(r.pageErrors)].join('; ') : ''}`);
      fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2));
    }
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2));
  writeSummaryMd(summary);
  await browser.close();
  server.close();
  console.log(`Звіт: ${path.join(OUT_DIR, 'summary.md')}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
