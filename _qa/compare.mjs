// Порівняння двох регресійних прогонів (еталон vs нова версія).
//
//   node compare.mjs <папка-еталону> <папка-нового-прогону> [--out report.md]
//
// Регресія = сценарій став гіршим, змінився результат без очікуваної причини,
// з'явились нові помилки JS або візуальні зміни інтерфейсу.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, launchBrowser, pixelDiff } from './lib.mjs';

const args = parseArgs();
const [A, B] = args._.map((p) => path.resolve(p));
if (!A || !B) { console.error('Використання: node compare.mjs <еталон> <новий> [--out report.md]'); process.exit(2); }
const OUT = path.resolve(args.out || path.join(B, 'compare-report.md'));
const sa = JSON.parse(fs.readFileSync(path.join(A, 'summary.json'), 'utf8'));
const sb = JSON.parse(fs.readFileSync(path.join(B, 'summary.json'), 'utf8'));

// Імена містять випадкове 6-значне число (особливість застосунку) — порівнюємо за назвою без нього
const baseName = (n) => n.replace(/_\d{6}(\.[a-z0-9]+)$/i, '$1');
const safeFile = (n) => n.replace(/[<>:"/\\|?*]/g, '_');
const RANK = { ok: 4, 'ok-with-errors': 3, partial: 2, 'verify-failed': 1, hang: 0, error: 0 };
// Допустима частка змінених пікселів скріншоту. Калібровано 2026-11-29: v1.0 проти самої себе
// дає до ~0.08% шуму згладжування тексту на mobile dark.
const UI_TOLERANCE_PCT = 0.1;
// Помилки завантаження сторонніх бібліотек із CDN (обрив мережі) — не регресія коду, лише позначаємо.
const NETWORK_NOISE = /WebAssembly|CompileError|Failed to fetch|net::ERR_/i;

const browser = await launchBrowser();
const page = await (await browser.newContext()).newPage();
await page.goto('about:blank');

const rel = (p) => path.relative(process.cwd(), p).split(path.sep).join('/');
const lines = [`# Порівняння прогонів`, '', `- Еталон: \`${rel(A)}\` (${sa.site}, ${sa.browser})`, `- Новий: \`${rel(B)}\` (${sb.site}, ${sb.browser})`, ''];
let regressions = 0, improvements = 0;

// ---------- Сценарії ----------
if (sa.scenarios && sb.scenarios) {
  lines.push('## Функціональні сценарії', '', '| Сценарій | Еталон | Новий | Вихідні файли | Оцінка |', '|---|---|---|---|---|');
  const names = [...new Set([...sa.scenarios.map((s) => s.name), ...sb.scenarios.map((s) => s.name)])];
  for (const n of names) {
    const a = sa.scenarios.find((s) => s.name === n);
    const b = sb.scenarios.find((s) => s.name === n);
    if (!a || !b) { lines.push(`| ${n} | ${a ? a.status : '—'} | ${b ? b.status : '—'} | | ℹ️ сценарій є лише в одному прогоні |`); continue; }
    const notes = [];
    let verdict = '✅ без змін';
    const ra = RANK[a.status] ?? 0, rb = RANK[b.status] ?? 0;
    const rbAdj = b.status === 'ok-with-errors' && [...new Set(b.pageErrors)].every((e) => NETWORK_NOISE.test(e)) ? RANK.ok : rb;
    const raAdj = a.status === 'ok-with-errors' && [...new Set(a.pageErrors)].every((e) => NETWORK_NOISE.test(e)) ? RANK.ok : ra;
    if (rbAdj < raAdj) { verdict = '❌ РЕГРЕСІЯ'; regressions++; }
    else if (rbAdj > raAdj) { verdict = '🟢 виправлено'; improvements++; }
    const newErrsAll = [...new Set(b.pageErrors)].filter((e) => !a.pageErrors.includes(e));
    const noise = newErrsAll.filter((e) => NETWORK_NOISE.test(e));
    if (noise.length) notes.push('ℹ️ мережевий шум CDN: ' + noise.map((e) => e.slice(0, 80)).join('; '));
    const newErrs = newErrsAll.filter((e) => !NETWORK_NOISE.test(e));
    if (newErrs.length) { notes.push('нові помилки JS: ' + newErrs.join('; ')); if (rbAdj <= raAdj) { verdict = '❌ РЕГРЕСІЯ'; regressions++; } }
    const ao = a.outputs || [], bo = b.outputs || [];
    if (ao.length && bo.length) {
      let identical = 0;
      for (const o of bo) {
        const m = ao.find((x) => baseName(x.name) === baseName(o.name));
        if (!m) { notes.push(`новий файл ${o.name}`); continue; }
        if (m.sha256 === o.sha256) { identical++; continue; }
        if (m.width !== o.width || m.height !== o.height) { notes.push(`${o.name}: розмір ${m.width}×${m.height} → ${o.width}×${o.height}`); if (verdict.startsWith('✅')) { verdict = '❌ РЕГРЕСІЯ'; regressions++; } continue; }
        const fa = path.join(A, 'outputs', n, safeFile(m.name)), fb = path.join(B, 'outputs', n, safeFile(o.name));
        if (!fs.existsSync(fa) || !fs.existsSync(fb)) { notes.push(`${o.name}: хеш відрізняється (файлів для попіксельного порівняння немає)`); if (verdict.startsWith('✅')) verdict = '⚠️ змінився результат'; continue; }
        if (/\.(png|jpe?g)$/i.test(o.name)) {
          const d = await pixelDiff(page, fa, fb);
          notes.push(`${o.name}: відрізняється ${d.diffPct}% пікселів (макс. Δ ${d.maxDelta})`);
          if (d.diffPct > 0.01 && verdict.startsWith('✅')) { verdict = '⚠️ змінився результат'; }
        } else {
          const durOk = m.duration == null || o.duration == null || Math.abs(m.duration - o.duration) < 1.0;
          notes.push(`${o.name}: відео ${o.width}×${o.height}, ${o.duration ?? '?'} с (еталон ${m.duration ?? '?'} с)${durOk ? '' : ' ⚠️ тривалість'}`);
          if (!durOk && verdict.startsWith('✅')) verdict = '⚠️ змінився результат';
        }
      }
      const missing = ao.filter((x) => !bo.find((o) => baseName(o.name) === baseName(x.name))).map((x) => x.name);
      if (missing.length) notes.push('зникли файли: ' + missing.join(', '));
      notes.unshift(`${identical}/${bo.length} байт-у-байт однакові`);
    } else {
      notes.unshift(`${ao.length} → ${bo.length} файлів`);
    }
    if (b.checks) notes.push(`скачування: один ${b.checks.single?.matchesBlob ? '✅' : '❌'}, ZIP ${b.checks.zip?.matchesBlobs ? '✅' : '❌'}`);
    if (b.heapAfterMB != null && a.heapAfterMB != null && b.heapAfterMB - a.heapAfterMB > 20) notes.push(`⚠️ пам'ять +${(b.heapAfterMB - a.heapAfterMB).toFixed(1)} MB`);
    lines.push(`| ${n} | ${a.status} | ${b.status} | ${notes.join('<br>')} | ${verdict} |`);
  }
  lines.push('');
}

// ---------- Інтерфейс ----------
if (sa.ui && sb.ui) {
  lines.push('## Інтерфейс (скріншоти)', '', `Поріг: зміна > ${UI_TOLERANCE_PCT}% пікселів вважається візуальною зміною.`,
    'Суворо порівнюються блоки існуючого інтерфейсу (`--el-*`). Повні сторінки — довідково: нова навігація зсуває вміст вниз.', '',
    '| Скріншот | Результат |', '|---|---|');
  const EXPECTED_CHANGES = (args['expected-ui'] ? String(args['expected-ui']).split(',') : []);
  for (const shot of sb.ui.screenshots) {
    const pa = path.join(A, 'screenshots', shot), pb = path.join(B, 'screenshots', shot);
    if (!fs.existsSync(pa)) { lines.push(`| ${shot} | ℹ️ немає в еталоні |`); continue; }
    const d = await pixelDiff(page, pa, pb, 16);
    const strict = shot.includes('--el-');
    const expected = EXPECTED_CHANGES.some((e) => e && shot.includes(e));
    let res;
    const changed = !d.sameSize ? `розмір ${d.a.join('×')} → ${d.b.join('×')}` : d.diffPct > UI_TOLERANCE_PCT ? `змінено ${d.diffPct}% пікселів` : null;
    if (!changed) res = `✅ ${d.diffPct}%`;
    else if (!strict) res = `ℹ️ ${changed} (повна сторінка — довідково)`;
    else if (expected) res = `🟡 очікувана зміна: ${changed}`;
    else { res = `❌ ${changed}`; regressions++; }
    lines.push(`| ${shot} | ${res} |`);
  }
  lines.push('');
  const overflowNew = Object.entries(sb.ui.layout).filter(([k, v]) => v.horizontalOverflow && !(sa.ui.layout[k] || {}).horizontalOverflow).map(([k]) => k);
  if (overflowNew.length) { lines.push(`❌ Новий горизонтальний скрол: ${overflowNew.join(', ')}`, ''); regressions++; }
  const newUiErr = [...new Set(sb.ui.pageErrors)].filter((e) => !sa.ui.pageErrors.includes(e) && !NETWORK_NOISE.test(e));
  if (newUiErr.length) { lines.push(`❌ Нові помилки JS в інтерфейсі: ${newUiErr.join('; ')}`, ''); regressions++; }
}

lines.splice(4, 0, `**Підсумок:** регресій — ${regressions}, виправлень — ${improvements}.`, '');
fs.writeFileSync(OUT, lines.join('\n'));
await browser.close();
console.log(`Регресій: ${regressions}, виправлень: ${improvements}\nЗвіт: ${OUT}`);
process.exit(regressions ? 1 : 0);
