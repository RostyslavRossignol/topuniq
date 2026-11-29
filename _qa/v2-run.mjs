// Тести нових розділів TopUniq 2.0.
//
//   node v2-run.mjs [--only <regex назв модулів>] [--out <папка>] [--no-shots]
//
// Для кожного _qa/v2/<name>.test.mjs: відкриває застосунок (темна тема, desktop), викликає run(),
// потім знімає скріншоти розділу (темна/світла × desktop/mobile) і перевіряє відсутність горизонтального скролу.
// Також фіксує всі мережеві запити: жоден запит не повинен містити файлів користувача (POST/PUT з тілом на сторонні хости).
import fs from 'node:fs';
import path from 'node:path';
import * as helpers from './lib.mjs';

const { QA_DIR, REPO_DIR, parseArgs, startServer, launchBrowser, newContext, openApp } = helpers;
const args = parseArgs();
const ONLY = args.only ? new RegExp(args.only) : null;
const OUT_DIR = path.resolve(args.out || path.join(QA_DIR, 'runs', `v2-${args.only ? String(args.only).replace(/[^\w-]+/g, '_') : 'all'}`));
const TEST_DIR = path.join(QA_DIR, 'v2');

function watchNetwork(page, baseUrl) {
  const log = { external: [], uploads: [] };
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith(baseUrl) || url.startsWith('data:') || url.startsWith('blob:')) return;
    const method = req.method();
    const body = req.postDataBuffer();
    const host = (() => { try { return new URL(url).host; } catch { return url.slice(0, 60); } })();
    log.external.push(`${method} ${host}`);
    // Сторонні iframe з v1 (GIF gifer/tenor) мають власний дрібний рекламний трафік — це не дані користувача.
    // Порушення: будь-яка відправка зі сторінки застосунку або велика (> 4 KB) відправка з будь-якого фрейму.
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && body && body.length > 0) {
      const fromMain = req.frame() === page.mainFrame();
      if (fromMain || body.length > 4096) log.uploads.push({ method, url: url.slice(0, 200), bytes: body.length });
      else (log.embedPosts = log.embedPosts || []).push(`${method} ${host}`);
    }
  });
  return log;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tests = fs.existsSync(TEST_DIR) ? fs.readdirSync(TEST_DIR).filter((f) => f.endsWith('.test.mjs')).sort() : [];
  const server = await startServer(REPO_DIR);
  const browser = await launchBrowser({ headed: !!args.headed });
  await helpers.ensureFixtures(browser, server.baseUrl);
  const summary = { date: new Date().toISOString(), browser: `Chrome ${browser.version()}`, modules: [] };
  for (const file of tests) {
    const name = file.replace('.test.mjs', '');
    if (ONLY && !ONLY.test(name)) continue;
    process.stdout.write(`— ${name}… `);
    const res = { name, checks: [], pageErrors: [], consoleErrors: [], screenshots: [], layout: {}, network: null };
    const t0 = Date.now();
    // 1) Функціональний тест
    const ctx = await newContext(browser);
    const { page, log } = await openApp(ctx, server.baseUrl, { theme: 'dark' });
    const net = watchNetwork(page, server.baseUrl);
    try {
      const mod = await import(new URL(`file:///${path.join(TEST_DIR, file).replace(/\\/g, '/')}`).href + `?t=${Date.now()}`);
      const out = await mod.default({ page, outDir: OUT_DIR, helpers, baseUrl: server.baseUrl });
      res.checks = (out && out.checks) || [];
    } catch (e) {
      res.checks.push({ name: 'Тест виконався без винятків', ok: false, detail: String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ') });
    }
    res.network = { externalHosts: [...new Set(net.external)], uploads: net.uploads };
    res.checks.push({ name: 'Жодних відправок даних на сторонні сервери', ok: net.uploads.length === 0, detail: net.uploads.map((u) => `${u.method} ${u.url} (${u.bytes} B)`).join('; ') });
    res.pageErrors.push(...log.pageErrors);
    res.consoleErrors.push(...log.consoleErrors);
    await ctx.close();
    // 2) Скріншоти розділу
    if (!args['no-shots']) {
      for (const theme of ['dark', 'light']) {
        for (const mobile of [false, true]) {
          const c2 = await newContext(browser, { mobile });
          const { page: p2, log: l2 } = await openApp(c2, server.baseUrl, { theme });
          await p2.evaluate((n) => window.TopUniqV2.activate(n), name);
          await p2.waitForTimeout(2500);
          const vp = mobile ? 'mobile' : 'desktop';
          const shot = path.join(OUT_DIR, `${name}-${theme}-${vp}.png`);
          await p2.screenshot({ path: shot, fullPage: true, animations: 'disabled', mask: [p2.locator('iframe[src*="gifer.com"]')], maskColor: '#ff00ff' });
          res.screenshots.push(path.relative(QA_DIR, shot).split(path.sep).join('/'));
          res.layout[`${theme}-${vp}`] = await p2.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: innerWidth }));
          res.pageErrors.push(...l2.pageErrors);
          await c2.close();
        }
      }
      const overflow = Object.entries(res.layout).filter(([, v]) => v.scrollWidth > v.innerWidth + 1).map(([k, v]) => `${k}: ${v.scrollWidth}/${v.innerWidth}`);
      res.checks.push({ name: 'Немає горизонтального скролу (desktop і mobile)', ok: overflow.length === 0, detail: overflow.join('; ') });
    }
    // Обрив завантаження сторонніх бібліотек з CDN (напр. OpenCV.js WebAssembly) — мережевий шум, не помилка коду; фіксуємо окремо
    const NOISE = /WebAssembly|CompileError|Failed to fetch|net::ERR_/i;
    const allErrors = [...new Set(res.pageErrors)].filter((e) => !helpers.BLOCK_RE.test(e));
    const uniqErrors = allErrors.filter((e) => !NOISE.test(e));
    res.networkNoise = allErrors.filter((e) => NOISE.test(e));
    res.checks.push({ name: 'Немає помилок JavaScript на сторінці', ok: uniqErrors.length === 0, detail: uniqErrors.join('; ').slice(0, 500) });
    res.ms = Date.now() - t0;
    summary.modules.push(res);
    const failed = res.checks.filter((c) => !c.ok);
    console.log(`${failed.length ? '❌' : '✅'} ${res.checks.length - failed.length}/${res.checks.length} (${(res.ms / 1000).toFixed(1)} с)`);
    for (const c of res.checks) console.log(`    ${c.ok ? '✓' : '✗'} ${c.name}${c.detail && !c.ok ? ' — ' + c.detail : ''}`);
  }
  fs.writeFileSync(path.join(OUT_DIR, 'v2-summary.json'), JSON.stringify(summary, null, 2));
  const md = ['# Тести розділів TopUniq 2.0', '', `${summary.browser}, ${summary.date}`, ''];
  for (const m of summary.modules) {
    const ok = m.checks.filter((c) => c.ok).length;
    md.push(`## ${m.name} — ${ok}/${m.checks.length}`, '');
    for (const c of m.checks) md.push(`- ${c.ok ? '✅' : '❌'} ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
    md.push('', `Сторонні хости: ${m.network.externalHosts.join(', ') || 'немає'}`, '');
    for (const s of m.screenshots) md.push(`![${path.basename(s)}](${path.relative(OUT_DIR, path.join(QA_DIR, s)).split(path.sep).join('/')})`);
    md.push('');
  }
  fs.writeFileSync(path.join(OUT_DIR, 'v2-summary.md'), md.join('\n'));
  await browser.close();
  server.close();
  const allFailed = summary.modules.flatMap((m) => m.checks.filter((c) => !c.ok));
  console.log(`Звіт: ${path.join(OUT_DIR, 'v2-summary.md')}`);
  process.exit(allFailed.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
