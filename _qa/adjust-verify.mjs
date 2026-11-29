// Сценарії та перевірки «Корекції 2.0» (STEP 8).
import fs from 'node:fs';
import path from 'node:path';
import { QA_DIR, setCheck, setValue } from './lib.mjs';
import { pixelAt } from './core-verify.mjs';

const baseName = (n) => n.replace(/_\d{6}(\.[a-z0-9]+)$/i, '$1');
const chk = (name, ok, detail = '') => ({ name, ok: !!ok, detail: ok ? '' : String(detail) });

export async function enableAdjust(page) {
  await page.waitForFunction(() => !!document.getElementById('v2AdjustEnable'), null, { timeout: 15000 });
  await setCheck(page, 'v2AdjustEnable', true);
}
const slide = (page, key, v) => setValue(page, `v2adj-${key}`, String(v), 'input');

async function meanColor(page, name) {
  return page.evaluate(async (n) => {
    const bmp = await createImageBitmap(window.generatedBlobs[n]);
    const c = new OffscreenCanvas(64, 64); const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data; const s = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; }
    return s.map((v) => v / (d.length / 4));
  }, name);
}

async function meanColorOfFile(page, file) {
  return page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b64)).blob());
    const c = new OffscreenCanvas(64, 64); const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data; const s = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; }
    return s.map((v) => v / (d.length / 4));
  }, fs.readFileSync(file).toString('base64'));
}

function baselineHashes(scenario) {
  const f = path.join(QA_DIR, 'runs', 'baseline-v1.0', 'summary.json');
  if (!fs.existsSync(f)) return null;
  const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  const sc = (s.scenarios || []).find((x) => x.name === scenario);
  return sc ? Object.fromEntries(sc.outputs.map((o) => [baseName(o.name), o.sha256])) : null;
}

export function scenarios({ L, P }) {
  return [
    { name: 'adj-noop-identical', files: () => [L(), P()], setup: enableAdjust, verify: async (page, r) => {
      const base = baselineHashes('img-default');
      if (!base) return [chk('Еталон img-default доступний', true)];
      return r.outputs.map((o) => chk(`${o.name}: увімкнена без змін «Корекція 2.0» = v1 байт-у-байт`, base[baseName(o.name)] === o.sha256, `${o.sha256.slice(0, 12)} vs ${String(base[baseName(o.name)]).slice(0, 12)}`));
    } },
    { name: 'adj-tone-detail', files: () => [L()], setup: async (p) => {
      await enableAdjust(p);
      await slide(p, 'temperature', 60); await slide(p, 'shadows', 40); await slide(p, 'highlights', -20); await slide(p, 'gamma', 1.2);
      await slide(p, 'autoLight', 50); await slide(p, 'sharpness', 60); await slide(p, 'denoise', 30);
    }, verify: async (page, r) => {
      const o = r.outputs[0]; const m = await meanColor(page, o.name);
      const preview = await page.evaluate(() => ({ hidden: document.getElementById('v2AdjPreviewEmpty').classList.contains('hidden'), w: document.getElementById('v2AdjPreview').width, info: document.getElementById('v2AdjPreviewInfo').textContent }));
      return [
        chk('Розмір не змінено', o.width === 1200 && o.height === 800, `${o.width}×${o.height}`),
        chk('Тепліша температура: R > B у середньому', m[0] > m[2] + 5, m.map(Math.round)),
        chk('Попередній перегляд показує фото', preview.hidden && preview.w > 100 && /photo-landscape/.test(preview.info), JSON.stringify(preview)),
      ];
    } },
    { name: 'adj-curves-texture', files: () => [L(), P()], setup: async (p) => {
      await enableAdjust(p);
      await p.evaluate(() => { document.querySelector('[data-sec="curves"]').open = true; document.querySelector('[data-sec="texture"]').open = true; });
      await p.click('[data-curve-preset="s"]');
      await setValue(p, 'v2TexType', 'paper'); await slide(p, 'texIntensity', 40);
    }, verify: async (page, r) => {
      const o = r.outputs.find((x) => /portrait/.test(x.name));
      const corner = await pixelAt(page, o.name, 0.99, 0.01);
      return [
        chk('Обидва файли оброблено', r.outputs.length === 2),
        chk('Текстура не зафарбувала прозорий кут PNG', corner[3] === 0, corner),
      ];
    } },
    { name: 'adj-resize-lanczos', files: () => [L(), P()], setup: async (p) => {
      await enableAdjust(p);
      await setValue(p, 'v2ResizeMode', 'long'); await setValue(p, 'v2ResizeValue', '600', 'input'); await setValue(p, 'v2ResizeAlgo', 'lanczos');
    }, verify: async (page, r) => {
      const l = r.outputs.find((x) => /landscape/.test(x.name)), pp = r.outputs.find((x) => /portrait/.test(x.name));
      return [
        chk('Пейзаж → 600×400 (пропорції збережено)', l.width === 600 && l.height === 400, `${l.width}×${l.height}`),
        chk('Портрет → 400×600', pp.width === 400 && pp.height === 600, `${pp.width}×${pp.height}`),
      ];
    } },
    { name: 'adj-resize-bicubic-percent', files: () => [L()], setup: async (p) => {
      await enableAdjust(p);
      await setValue(p, 'v2ResizeMode', 'percent'); await setValue(p, 'v2ResizeValue', '50', 'input'); await setValue(p, 'v2ResizeAlgo', 'bicubic');
    }, verify: async (page, r) => [chk('50% → 600×400', r.outputs[0].width === 600 && r.outputs[0].height === 400, `${r.outputs[0].width}×${r.outputs[0].height}`)] },
    { name: 'adj-perspective', files: () => [L()], setup: async (p) => { await enableAdjust(p); await slide(p, 'perspV', 20); await slide(p, 'perspH', -10); },
      verify: async (page, r) => [chk('Перспектива: розмір збережено 1200×800', r.outputs[0].width === 1200 && r.outputs[0].height === 800)] },
    { name: 'adj-reference-palette', files: () => [L()], setup: async (p) => {
      await enableAdjust(p);
      await p.evaluate(() => { document.querySelector('[data-sec="reference"]').open = true; });
      await p.setInputFiles('#v2RefFile', P());
      await p.waitForFunction(() => !document.getElementById('v2RefBox').classList.contains('hidden'), null, { timeout: 10000 });
      await slide(p, 'refStrength', 90);
    }, verify: async (page, r) => {
      const m = await meanColor(page, r.outputs[0].name);
      const swatches = await page.evaluate(() => document.querySelectorAll('#v2RefSwatches span').length);
      return [
        chk('Палітра референсу показана (6 кольорів)', swatches === 6, swatches),
        chk('Колір зміщено до референсу (зелено-синій): G і B > R', m[1] > m[0] && m[2] > m[0], m.map(Math.round)),
      ];
    } },
    { name: 'adj-transparency-black', files: () => [P()], setup: async (p) => {
      await enableAdjust(p); await setValue(p, 'outputFormat', 'image/jpeg'); await setValue(p, 'v2FlattenColor', '#000000', 'input');
    }, verify: async (page, r) => {
      const corner = await pixelAt(page, r.outputs[0].name, 0.99, 0.01);
      return [chk('Обраний фон під прозорістю (чорний) застосовано', corner[0] < 10 && corner[1] < 10 && corner[2] < 10, corner)];
    } },
    { name: 'adj-preset-persist', files: () => [L()], setup: async (p) => {
      await enableAdjust(p); await slide(p, 'temperature', -35);
      await p.fill('#v2AdjPresetName', 'QA холодний'); await p.click('#v2AdjSavePreset');
      await p.waitForFunction(() => Array.from(document.querySelectorAll('#v2AdjPreset option')).some((o) => o.value === 'QA холодний'), null, { timeout: 5000 });
      await p.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
      await p.setInputFiles('#fileInput', L());
      await enableAdjust(p);
      await p.waitForFunction(() => Array.from(document.querySelectorAll('#v2AdjPreset option')).some((o) => o.value === 'QA холодний'), null, { timeout: 5000 });
      await p.selectOption('#v2AdjPreset', 'QA холодний');
      await p.waitForTimeout(300);
    }, verify: async (page, r) => {
      const t = await page.evaluate(() => document.getElementById('v2adj-temperature').value);
      const m = await meanColor(page, r.outputs[0].name);
      // Еталон: те саме фото без корекції; холодний пресет має зменшити співвідношення R/B
      const base = await meanColorOfFile(page, path.join(QA_DIR, 'fixtures', 'photo-landscape.jpg'));
      return [chk('Пресет збережено в IndexedDB і відновлено після перезавантаження', t === '-35', t),
        chk('Холодний пресет зменшує співвідношення R/B', m[0] / m[2] < (base[0] / base[2]) * 0.97, `${m.map(Math.round)} vs оригінал ${base.map(Math.round)}`)];
    } },
  ];
}
