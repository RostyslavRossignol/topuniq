// QA: Rebus Studio — генерація 5 композицій, словник, редактор (drag, колір, шрифт, undo/redo),
// експорт PNG (з фоном і прозорий), накладання на фото, збереження/відкриття проєкту після перезавантаження.
import fs from 'node:fs';
import path from 'node:path';

const PANEL = '#panel-rebus';
const q = (role) => `${PANEL} [data-rbs="${role}"]`;

function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

async function qa(page) {
  return page.evaluate(async () => (await window.TopUniqV2.mounted.get('rebus')).qa());
}

async function settle(page, ms = 250) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(ms);
}

async function canvasStats(page, selector) {
  return page.evaluate((sel) => [...document.querySelectorAll(sel)].map((c) => {
    const x = c.getContext('2d');
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    let hash = 0;
    for (let i = 0; i < d.length; i += 4 * 7) {
      const v = (d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3];
      if (seen.size < 5000) seen.add(v);
      hash = (hash * 31 + v) | 0;
    }
    return { w: c.width, h: c.height, colors: seen.size, hash };
  }), selector);
}

async function download(page, selector, outDir, name) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(selector)]);
  const file = path.join(outDir, name || dl.suggestedFilename());
  await dl.saveAs(file);
  return { file, suggested: dl.suggestedFilename() };
}

async function decodeInPage(page, file, mime) {
  const b64 = fs.readFileSync(file).toString('base64');
  return page.evaluate(async ([b64, mime]) => {
    const bmp = await createImageBitmap(await (await fetch(`data:${mime};base64,${b64}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bmp, 0, 0);
    const d = x.getImageData(0, 0, bmp.width, bmp.height).data;
    let opaque = 0;
    for (let i = 3; i < d.length; i += 4 * 13) if (d[i] > 200) opaque++;
    const corners = [[0, 0], [bmp.width - 1, 0], [0, bmp.height - 1], [bmp.width - 1, bmp.height - 1]].map(([px, py]) => d[(py * bmp.width + px) * 4 + 3]);
    return { w: bmp.width, h: bmp.height, corners, opaque };
  }, [b64, mime]);
}

export default async function run(args) {
  const checks = [];
  try {
    await flow(args, checks);
  } catch (e) {
    checks.push({ name: 'Сценарій пройшов без винятків', ok: false, detail: String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ') });
  }
  return { checks };
}

async function flow({ page, outDir, helpers }, checks) {
  const check = (name, ok, detail = '') => { checks.push({ name, ok: !!ok, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); };
  const shot = (name) => page.screenshot({ path: path.join(outDir, `rebus-flow-${name}.png`), fullPage: false }).catch(() => {});

  await page.evaluate(() => window.TopUniqV2.activate('rebus'));
  await page.waitForSelector(`${PANEL}[data-ready="1"]`, { timeout: 30000 });
  await settle(page, 400);
  check('Розділ Rebus Studio відкрився', await page.isVisible(q('phrase')));

  // ——— 1. Генерація ———
  await page.fill(q('phrase'), 'Я люблю каву');
  const counter = await page.textContent(q('count'));
  check('Лічильник символів фрази', counter.trim() === '12/80', counter);
  const gen0 = await page.evaluate(() => +document.querySelector('#panel-rebus').dataset.generated || 0);
  await page.click(q('generate'));
  await page.waitForFunction((g) => (+document.querySelector('#panel-rebus').dataset.generated || 0) > g, gen0);
  await settle(page, 400);
  const variants = await canvasStats(page, `${PANEL} [data-rbs="variant"] canvas`);
  check('Згенеровано рівно 5 композицій', variants.length === 5, `${variants.length}`);
  check('Усі 5 прев’ю непорожні (піксели різні)', variants.length === 5 && variants.every((v) => v.colors > 20), variants.map((v) => v.colors).join(', '));
  check('Композиції відрізняються між собою', new Set(variants.map((v) => v.hash)).size === 5, variants.map((v) => v.hash).join(', '));

  // ——— 2. Словник ———
  const subs = await page.$$eval(`${PANEL} [data-rbs="sub"]`, (els) => els.map((e) => ({ t: e.textContent.trim(), sym: e.dataset.sym || '' })));
  const subbed = subs.filter((s) => s.sym);
  check('Словник підставив символи (люблю → ♥, каву → ☕)', subbed.length >= 2 && subbed.some((s) => /каву/.test(s.t)) && subbed.some((s) => /люблю/.test(s.t)), subs);
  let info = await qa(page);
  const symEls = info.elements.filter((e) => e.type === 'icon' || e.type === 'emoji');
  check('У композиції є піктограми/емодзі', symEls.length >= 2, info.elements.map((e) => `${e.key}:${e.type}`).join(' '));
  await shot('generated');

  // ——— 3. Відкрити композицію в редакторі ———
  await page.click(`${PANEL} [data-rbs="variant"][data-i="3"]`);
  await settle(page);
  info = await qa(page);
  const edLabel = await page.textContent(q('ed-layout'));
  check('Композиція 4 відкрита в редакторі', info.layout === 3 && /Постер/.test(edLabel), edLabel);

  // ——— 4. Перетягування мишею ———
  await page.locator(q('stage')).scrollIntoViewIfNeeded();
  await settle(page, 300);
  info = await qa(page);
  const target = info.elements.find((e) => e.type === 'icon') || info.elements.find((e) => e.type === 'text' && e.key !== 'cap');
  const before = { x: target.x, y: target.y };
  await page.mouse.move(target.sx, target.sy);
  await page.mouse.down();
  await page.mouse.move(target.sx + 30, target.sy + 15, { steps: 5 });
  await page.mouse.move(target.sx + 70, target.sy + 45, { steps: 8 });
  await page.mouse.up();
  await settle(page);
  info = await qa(page);
  const moved = info.elements.find((e) => e.key === target.key);
  const ix = await page.inputValue(q('i-x')).catch(() => '');
  check('Елемент виділено кліком', info.selected === target.key, `${info.selected} / ${target.key}`);
  check('Перетягування змінило позицію елемента', moved && Math.abs(moved.x - before.x) > 20 && Math.abs(moved.y - before.y) > 10, moved ? `${before.x.toFixed(0)},${before.y.toFixed(0)} → ${moved.x.toFixed(0)},${moved.y.toFixed(0)}` : 'немає');
  check('Інспектор показує нову координату X', ix && Math.abs(+ix - moved.x) < 1.5, ix);
  await shot('dragged');

  // ——— 5. Колір і шрифт ———
  await page.click(`${q('dtabs')} button[data-v="color"]`);
  let h0 = (await canvasStats(page, q('stage')))[0].hash;
  await page.$eval(q('text'), (el) => { el.value = '#ff3366'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await settle(page);
  let h1 = (await canvasStats(page, q('stage')))[0].hash;
  check('Зміна кольору тексту перемальовує полотно', h0 !== h1);
  await page.click(`${q('dtabs')} button[data-v="font"]`);
  await page.selectOption(q('font'), 'georgia');
  await settle(page, 400);
  const h2 = (await canvasStats(page, q('stage')))[0].hash;
  check('Зміна шрифту перемальовує полотно', h1 !== h2);
  // Позиція після всіх правок (шрифт змінює ширини слів, тож базова позиція в постері теж зсувається)
  const afterAll = (await qa(page)).elements.find((e) => e.key === target.key);

  // ——— 6. Undo / Redo ———
  for (let i = 0; i < 3; i++) { await page.click(q('undo')); await settle(page, 120); }
  info = await qa(page);
  let el = info.elements.find((e) => e.key === target.key);
  const fontAfterUndo = await page.inputValue(q('font'));
  const colorAfterUndo = await page.inputValue(q('text'));
  check('Undo повертає позицію, колір і шрифт', el && Math.abs(el.x - before.x) < 0.6 && Math.abs(el.y - before.y) < 0.6 && fontAfterUndo === 'inter' && colorAfterUndo.toLowerCase() !== '#ff3366', `${el && el.x.toFixed(1)} vs ${before.x.toFixed(1)}, font=${fontAfterUndo}, color=${colorAfterUndo}`);
  for (let i = 0; i < 3; i++) { await page.click(q('redo')); await settle(page, 120); }
  info = await qa(page);
  el = info.elements.find((e) => e.key === target.key);
  const fontAfterRedo = await page.inputValue(q('font'));
  check('Redo повертає правки', el && afterAll && Math.abs(el.x - afterAll.x) < 0.6 && Math.abs(el.y - afterAll.y) < 0.6 && fontAfterRedo === 'georgia', `${el && el.x.toFixed(1)} vs ${afterAll && afterAll.x.toFixed(1)}, font=${fontAfterRedo}`);
  // Повертаємо Inter для подальших кроків (через UI)
  await page.selectOption(q('font'), 'inter');
  await settle(page, 300);

  // ——— 7. Каталог: пошук і заміна символу ———
  await page.fill(q('cat-q'), 'серце');
  await page.waitForTimeout(400);
  const catCount = await page.$$eval(`${PANEL} [data-rbs="cat-grid"] button[data-k]`, (b) => b.length);
  check('Каталог: пошук «серце» знаходить піктограми', catCount > 0, `${catCount}`);
  info = await qa(page);
  const iconEl = info.elements.find((e) => e.type === 'icon' || e.type === 'emoji');
  await page.mouse.click(iconEl.sx, iconEl.sy);
  await settle(page);
  await page.fill(q('cat-q'), 'star');
  await page.waitForTimeout(400);
  await page.click(`${PANEL} [data-rbs="cat-grid"] button[data-k="icon"][data-v="star"]`);
  await settle(page);
  info = await qa(page);
  const swapped = info.elements.find((e) => e.key === iconEl.key);
  check('Заміна символу виділеного елемента з каталогу', swapped && swapped.type === 'icon' && (await page.evaluate(async (k) => {
    const m = await window.TopUniqV2.mounted.get('rebus');
    return m.qa().elements.some((e) => e.key === k);
  }, iconEl.key)), swapped ? swapped.type : 'немає');

  // ——— 8. Розмір полотна + експорт PNG ———
  await page.click(`${q('dtabs')} button[data-v="layout"]`);
  await page.selectOption(q('preset'), '1080x1350');
  await settle(page, 300);
  const png = await download(page, q('png'), outDir, 'rebus-export.png');
  const ps = pngSize(fs.readFileSync(png.file));
  check('Експорт PNG у розмірі пресета 1080×1350', ps && ps.w === 1080 && ps.h === 1350, ps ? `${ps.w}×${ps.h} (${png.suggested})` : 'не PNG');
  const pngDec = await decodeInPage(page, png.file, 'image/png');
  check('PNG з фоном непрозорий у кутах', pngDec.corners.every((a) => a === 255), pngDec.corners.join(','));

  const pngT = await download(page, q('png-t'), outDir, 'rebus-export-transparent.png');
  const tDec = await decodeInPage(page, pngT.file, 'image/png');
  check('Прозорий PNG: альфа в кутах = 0, вміст є', tDec.w === 1080 && tDec.h === 1350 && tDec.corners.every((a) => a === 0) && tDec.opaque > 100, `${tDec.w}×${tDec.h}, кути ${tDec.corners.join(',')}, непрозорих ${tDec.opaque}`);

  // ——— 9. Накладання на зображення ———
  await page.setInputFiles(q('ov-file'), helpers.fixturePath('L'));
  await page.waitForSelector(`${q('ov-wrap')}:not(.hidden)`, { timeout: 15000 });
  await settle(page, 300);
  await page.locator(q('ov-canvas')).scrollIntoViewIfNeeded();
  const ob = await page.locator(q('ov-canvas')).boundingBox();
  await page.mouse.move(ob.x + ob.width * 0.5, ob.y + ob.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(ob.x + ob.width * 0.3, ob.y + ob.height * 0.35, { steps: 8 });
  await page.mouse.up();
  await page.$eval(q('ov-scale'), (s) => { s.value = '45'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle(page, 200);
  await shot('overlay');
  const ovPng = await download(page, q('ov-png'), outDir, 'rebus-overlay.png');
  const ovs = pngSize(fs.readFileSync(ovPng.file));
  check('Накладання: PNG в оригінальному розмірі 1200×800', ovs && ovs.w === 1200 && ovs.h === 800, ovs ? `${ovs.w}×${ovs.h}` : '—');
  const ovJpg = await download(page, q('ov-jpg'), outDir, 'rebus-overlay.jpg');
  const jd = await decodeInPage(page, ovJpg.file, 'image/jpeg');
  check('Накладання: JPEG в оригінальному розмірі 1200×800', jd.w === 1200 && jd.h === 800, `${jd.w}×${jd.h}`);
  const diff = await helpers.pixelDiff(page, helpers.fixturePath('L'), ovPng.file, 24);
  check('Ребус справді накладено на фото', diff.sameSize && diff.diffPct > 0.5 && diff.diffPct < 60, JSON.stringify(diff));

  // ——— 10. Збереження проєкту → перезавантаження → відкриття ———
  await page.fill(q('pname'), 'QA ребус');
  await page.click(q('save'));
  await page.waitForSelector(`${PANEL} [data-rbs="proj"]`, { timeout: 10000 });
  info = await qa(page);
  const savedEl = info.elements.find((e) => e.key === target.key);
  const saved = { layout: info.layout, canvas: info.canvas, x: savedEl && savedEl.x };
  // Сторонній банер-iframe сторінки (gifer.com + рекламні маяки) і важкий OpenCV.js не потрібні Rebus Studio —
  // блокуємо їх на час перезавантаження, щоб повільна мережа не зривала тест (як у тесті Emoji Studio).
  await page.route(/gifer.com|fundingchoicesmessages.google.com|docs.opencv.org/, (r) => r.abort());
  await page.reload({ waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.TopUniqV2 && window.lucide, null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.TopUniqV2.activate('rebus'));
  await page.waitForSelector(`${PANEL}[data-ready="1"]`, { timeout: 60000 });
  await page.waitForSelector(`${PANEL} [data-rbs="proj-load"]`, { timeout: 10000 });
  const phraseFresh = await page.inputValue(q('phrase'));
  await page.click(`${PANEL} [data-rbs="proj-load"]`);
  await page.waitForFunction(() => document.querySelector('#panel-rebus [data-rbs="phrase"]').value === 'Я люблю каву', null, { timeout: 10000 }).catch(() => {});
  await settle(page, 400);
  info = await qa(page);
  const loadedEl = info.elements.find((e) => e.key === target.key);
  const phraseLoaded = await page.inputValue(q('phrase'));
  check('Проєкт відкрито після перезавантаження сторінки', phraseFresh !== 'Я люблю каву' && phraseLoaded === 'Я люблю каву' && info.layout === saved.layout && info.canvas.w === 1080 && info.canvas.h === 1350, `${phraseFresh} → ${phraseLoaded}, layout ${info.layout}, ${info.canvas.w}×${info.canvas.h}`);
  check('Ручні правки збережені в проєкті', loadedEl && Math.abs(loadedEl.x - saved.x) < 0.6, loadedEl ? `${loadedEl.x.toFixed(1)} vs ${saved.x.toFixed(1)}` : 'немає');
  const after = await canvasStats(page, `${PANEL} [data-rbs="variant"] canvas`);
  check('Після відкриття всі 5 прев’ю намальовані', after.length === 5 && after.every((v) => v.colors > 20), after.map((v) => v.colors).join(', '));

  // ——— 11. JSON ———
  const js = await download(page, q('json-down'), outDir, 'rebus-project.json');
  let parsed = null;
  try { parsed = JSON.parse(fs.readFileSync(js.file, 'utf8')); } catch (e) { /* */ }
  check('Завантаження проєкту JSON', parsed && parsed.app === 'topuniq-rebus' && parsed.phrase === 'Я люблю каву' && Array.isArray(parsed.tokens), parsed ? parsed.phrase : 'не JSON');
  await shot('loaded');
}
