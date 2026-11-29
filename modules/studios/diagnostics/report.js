// Діагностика: висновки, побудова звіту (JSON / Markdown / HTML).
import { sensitiveCategories } from './metadata.js';

const fmtBytes = (n) => (n == null || isNaN(n) ? '—' : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);
export const fmtNum = (v, d = 1) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? '∞' : Number(v).toFixed(d));
const pct = (v, d = 1) => (v == null ? '—' : `${fmtNum(v, d)}%`);

// ---------------------------------------------------------------- Висновки
export function findingsFor(a) {
  const f = [];
  const add = (level, text) => f.push({ level, text });
  const fm = a.format || {};
  if (a.decodeError) add('err', `Браузер не зміг декодувати зображення (${fm.detected || 'невідомий формат'}). Соцмережі та рекламні кабінети теж можуть його не прийняти.`);
  if (fm.detected === 'Невідомий') add('err', 'Формат файлу не розпізнано за сигнатурою.');
  if (fm.extension && !fm.extensionMatches) add('warn', `Розширення «.${fm.extension}» не відповідає вмісту — насправді це ${fm.detected}.`);
  if (fm.mime && !fm.mimeMatches) add('warn', `MIME-тип «${fm.mime}» не збігається з реальним форматом (${fm.detected}).`);
  const col = a.color || {};
  if (col.level === 'err') add('err', `Колірний простір ${col.name}: ${col.note}`);
  else if (col.level === 'warn' && col.hasProfile) add('warn', `Профіль ${col.name}: ${col.note}`);
  if (col.hdr) add('warn', 'HDR-передавальна функція (PQ/HLG) — на звичайних екранах кольори й яскравість можуть відрізнятися.');
  const im = a.image || {};
  if (im.width && Math.min(im.width, im.height) < 600) add('warn', `Низька роздільність (${im.width}×${im.height}). Для реклами рекомендовано щонайменше 1080 px по меншій стороні.`);
  if (im.aspect && !im.aspect.matches) add('info', `Пропорції ${im.aspect.exact} нестандартні — платформа може обрізати кадр. Найближчий стандарт: ${im.aspect.nearest} (${im.aspect.nearestUse}).`);
  if (a.file?.size > 30 * 1048576) add('err', `Дуже великий файл (${fmtBytes(a.file.size)}) — більшість платформ мають ліміт 30 МБ.`);
  else if (a.file?.size > 8 * 1048576) add('warn', `Важкий файл (${fmtBytes(a.file.size)}) — повільне завантаження, платформа все одно перестисне.`);
  if (fm.quality && fm.quality >= 97) add('info', `Якість JPEG ≈ ${fm.quality} — вагу можна зменшити (85–92) майже без видимих втрат.`);
  if (fm.quality && fm.quality < 60) add('warn', `Якість JPEG ≈ ${fm.quality} — можливі помітні артефакти стиснення.`);
  const tr = a.transparency;
  if (tr && tr.alphaChannel && !tr.anyTransparency) add('info', 'Альфа-канал є, але всі пікселі непрозорі — можна зберегти без альфи (JPEG/WebP) і зменшити вагу.');
  if (tr && tr.anyTransparency) add('info', `Є прозорість: ${pct(tr.transparentPct)} прозорих і ${pct(tr.semiPct)} напівпрозорих пікселів. Деякі платформи заливають прозорість чорним або білим.`);
  if (a.sharpness?.verdict?.key === 'blurry') add('warn', `Зображення виглядає розмитим: ${a.sharpness.verdict.note || 'низька різкість'} (дисперсія Лапласіана ${fmtNum(a.sharpness.value, 0)}, найрізкіша зона ${fmtNum(a.sharpness.region, 0)}).`);
  const t = a.tone;
  if (t && !t.empty) {
    // Понад ~30% «вибитих» пікселів у фото майже не трапляється — це, найімовірніше, задуманий білий/чорний фон
    // (скріншот, макет, банер). Ручна перевірка: для скріншота інтерфейсу раніше видавалося хибне «втрачені деталі».
    if (t.clipHighlightsPct > 30) add('info', `Великі білі ділянки (${pct(t.clipHighlightsPct)}) — схоже на білий фон, скріншот чи макет. Якщо це фото, деталі у світлих місцях втрачено.`);
    else if (t.clipHighlightsPct > 5) add('warn', `Пересвіти: ${pct(t.clipHighlightsPct)} пікселів майже білі — втрачені деталі у світлих ділянках.`);
    if (t.clipShadowsPct > 30) add('info', `Великі чорні ділянки (${pct(t.clipShadowsPct)}) — схоже на темний фон. Якщо це фото, деталі в тінях втрачено.`);
    else if (t.clipShadowsPct > 5) add('warn', `Провали в тінях: ${pct(t.clipShadowsPct)} пікселів майже чорні.`);
    if (t.contrast < 25) add('info', `Низький контраст (σ = ${fmtNum(t.contrast)}). Креатив може «губитися» в стрічці.`);
  }
  const md = a.metadata;
  if (md?.ok) {
    const cats = sensitiveCategories(md);
    if (cats.length) add('err', `Чутливі метадані: ${cats.map((c) => `${c.reason.toLowerCase()} (${c.count})`).join(', ')}.`);
    else add('ok', 'Чутливих персональних метаданих не знайдено.');
    if (md.provenance.length) add('info', `Збережено дані про авторство/права: ${[...new Set(md.provenance.map((p) => p.name))].slice(0, 5).join(', ')}.`);
    if (md.digitalSourceType?.ai) add('warn', `IPTC DigitalSourceType: ${md.digitalSourceType.text}. Платформи (Meta, TikTok, YouTube) можуть автоматично позначити допис як «AI info».`);
    else if (md.aiMarkers.length) add('warn', `У метаданих є ознаки генерації ШІ: ${md.aiMarkers.join(', ')}.`);
    if (md.thumbnail) add('warn', 'У файлі є вбудована EXIF-мініатюра — вона може показувати стару (необрізану/неотретушовану) версію кадру.');
  } else if (md?.error) add('info', md.error);
  const c2 = a.c2pa;
  if (c2?.found) {
    const m = c2.manifests[c2.manifests.length - 1];
    add('info', `Є Content Credentials (C2PA): ${c2.manifests.length} маніфест(и)${m?.claim?.generator ? `, створено «${m.claim.generator}»` : ''}. Платформи можуть показати мітку походження.`);
    if (m?.actions?.some((x) => /trainedAlgorithmicMedia/i.test(x.digitalSourceType))) add('warn', 'C2PA-маніфест вказує, що вміст згенеровано ШІ.');
    if (m?.hashBinding && m.hashBinding.matches === false) add('warn', 'Хеш вмісту в C2PA (c2pa.hash.data) не збігається з файлом — файл змінено після підписання.');
  } else if (c2?.jumbfFound) add('info', 'Знайдено JUMBF-дані, але не C2PA-маніфест.');
  const st = a.structure;
  if (st?.trailing && st.trailing.bytes > 16) add('warn', `Після кінця зображення є ${fmtBytes(st.trailing.bytes)} даних: ${st.trailing.kind}.`);
  if (st?.warnings?.length) add('warn', `Структура файлу: ${st.warnings.slice(0, 2).join('; ')}`);
  if (im.animated) add('info', `Анімоване зображення (${im.frames || '?'} кадрів) — аналіз пікселів виконано для першого кадру.`);
  if (a.analysisScale && a.analysisScale < 1) add('info', `Велике зображення: піксельний аналіз виконано на зменшеній копії (${Math.round(a.analysisScale * 100)}%).`);
  const order = { err: 0, warn: 1, info: 2, ok: 3 };
  return f.sort((x, y) => order[x.level] - order[y.level]);
}

// ---------------------------------------------------------------- JSON
function plain(v, depth = 0) {
  if (depth > 14) return null;
  if (v == null) return v;
  if (typeof v === 'number') return Number.isFinite(v) ? +v.toFixed(6) : String(v);
  if (typeof v !== 'object') return v;
  if (v instanceof Uint32Array || v instanceof Uint8Array || v instanceof Float32Array) return v.length <= 256 ? Array.from(v) : `[${v.length} значень]`;
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return `[${v.byteLength} байт]`;
  if (Array.isArray(v)) return v.map((x) => plain(x, depth + 1));
  const o = {};
  for (const k of Object.keys(v)) { if (k.startsWith('_')) continue; const x = plain(v[k], depth + 1); if (x !== undefined) o[k] = x; }
  return o;
}

export function buildJson(state) {
  return {
    tool: 'TopUniq 2.0 — Діагностика креативу',
    schema: 1,
    generatedAt: new Date().toISOString(),
    privacy: 'Аналіз виконано локально у браузері; файл нікуди не надсилався.',
    main: plain(state.main),
    comparisonImage: plain(state.cmp),
    comparison: plain(state.compare),
    ocr: plain(state.ocr),
    readability: plain(state.readability),
  };
}

// ---------------------------------------------------------------- Розділи звіту (спільні для MD і HTML)
function fileSections(a, title) {
  const s = [];
  const fm = a.format || {}; const im = a.image || {};
  s.push({ title, rows: [
    ['Файл', a.file.name], ['Вага', `${fmtBytes(a.file.size)} (${a.file.size} B)`],
    ['Формат (за сигнатурою)', fm.detected], ['Розширення / MIME', `.${fm.extension || '—'} / ${fm.mime || '—'}${fm.extensionMatches && fm.mimeMatches ? ' — збігаються' : ' — НЕ збігаються'}`],
    ['Розмір', im.width ? `${im.width}×${im.height} px, ${fmtNum(im.megapixels, 2)} Мп` : '—'],
    ['Пропорції', im.aspect ? `${im.aspect.exact} (≈${im.aspect.ratio}), найближчий стандарт ${im.aspect.nearest}${im.aspect.matches ? '' : ` (відхилення ${im.aspect.deviationPct}%)`}` : '—'],
    ['Глибина / колір', [fm.bitDepth ? `${fm.bitDepth} біт/канал` : '', fm.colorType || ''].filter(Boolean).join(', ') || '—'],
    ...(fm.encoding ? [['Кодування', fm.encoding]] : []),
    ...(fm.chroma ? [['Субдискретизація кольору', fm.chroma]] : []),
    ...(fm.quality ? [['Оцінка якості JPEG', `≈ ${fm.quality}${fm.qualityChroma ? ` (кольоровість ≈ ${fm.qualityChroma})` : ''}`]] : []),
    ...(im.animated ? [['Анімація', `${im.frames || '?'} кадрів`]] : []),
    ...(im.orientation && im.orientation !== 1 ? [['EXIF-орієнтація', String(im.orientation)]] : []),
  ] });
  const col = a.color || {};
  s.push({ title: 'Колір', rows: [
    ['Колірний простір', col.name || '—'], ['ICC-профіль', col.hasProfile ? `${col.description || '—'} (v${col.version || '?'}, ${col.deviceClass || ''})` : 'немає'],
    ...(col.cicp ? [['CICP / NCLX', col.cicp]] : []), ['Примітка', col.note || '—'],
  ] });
  if (a.transparency) {
    const t = a.transparency;
    s.push({ title: 'Прозорість', rows: [['Альфа-канал у файлі', t.alphaChannel ? 'так' : 'ні'], ['Прозорі пікселі', pct(t.transparentPct, 2)], ['Напівпрозорі пікселі', pct(t.semiPct, 2)], ['Непрозорі пікселі', pct(t.opaquePct, 2)]] });
  }
  s.push({ title: 'Хеші', rows: [['SHA-256 файлу', a.hashes?.fileSha256 || '—'], ['SHA-256 пікселів (RGBA)', a.hashes?.pixelSha256 || '—'], ['pHash (64 біти)', a.hashes?.phash || '—']] });
  if (a.sharpness) s.push({ title: 'Різкість', rows: [['Вердикт', `${a.sharpness.verdict?.text || '—'}${a.sharpness.verdict?.note ? ` (${a.sharpness.verdict.note})` : ''}`], ['Дисперсія Лапласіана — весь кадр', fmtNum(a.sharpness.value, 1)], ['Дисперсія Лапласіана — найрізкіша зона', fmtNum(a.sharpness.region, 1)], ['Сила контурів (99.8-й перц. |L|)', String(a.sharpness.edge ?? '—')], ['Як рахували', `${a.sharpness.engine}, сіра копія ${a.sharpness.size}; вердикт за найрізкішою зоною (сітка 6×6): < 60 розмите, 60–500 нормальне, ≥ 500 при контурах ≥ 80 різке; контури < 30 — розмите`]] });
  if (a.tone && !a.tone.empty) {
    const t = a.tone;
    s.push({ title: 'Тон і гістограма', rows: [['Середня яскравість', `${fmtNum(t.meanBrightness, 0)}/255 (${pct(t.brightnessPct, 0)})`], ['Контраст (σ яскравості)', fmtNum(t.contrast, 1)], ['Діапазон (1–99 перцентиль)', `${t.p1}–${t.p99}`], ['Провали в тінях', pct(t.clipShadowsPct, 2)], ['Пересвіти', pct(t.clipHighlightsPct, 2)], ['Насиченість (сер.)', pct(t.saturationPct, 0)]] });
  }
  return s;
}

function metaSections(a) {
  const s = [];
  const md = a.metadata;
  if (!md) return s;
  if (md.error && !md.ok) { s.push({ title: 'Метадані', text: md.error }); return s; }
  s.push({ title: 'Метадані — чутливі дані', rows: md.sensitive.length ? md.sensitive.map((x) => [`${x.group} · ${x.name}`, `${x.value} — ${x.reason}`]) : [['—', 'Чутливих даних не знайдено']] });
  if (md.provenance.length) s.push({ title: 'Метадані — авторство та походження (важливо, збережено)', rows: md.provenance.map((x) => [`${x.group} · ${x.name}`, `${x.value}${x.note ? ` — ${x.note}` : ''}`]) });
  if (md.aiMarkers.length) s.push({ title: 'Ознаки ШІ в метаданих', list: md.aiMarkers });
  if (md.xmpHistory?.length) s.push({ title: 'Історія редагування (xmpMM:History)', rows: md.xmpHistory.map((h) => [h.when || '—', `${h.action} ${h.softwareAgent ? `· ${h.softwareAgent}` : ''}`]) });
  for (const g of md.groups) s.push({ title: `Теги: ${g.title} (${g.tags.length})`, rows: g.tags.map((t) => [t.name, `${String(t.value).slice(0, 300)}${t.flags.sensitive ? ` ⚠ ${t.flags.sensitive}` : ''}${t.flags.provenance ? ` ★ ${t.flags.provenance}` : ''}`]), collapsed: true });
  return s;
}

function c2paSections(a) {
  const c = a.c2pa;
  if (!c) return [];
  if (!c.found) return [{ title: 'C2PA / Content Credentials', rows: [['Маніфест', c.jumbfFound ? 'JUMBF є, але це не C2PA' : 'не знайдено']] }];
  const s = [];
  s.push({ title: 'C2PA / Content Credentials', rows: [
    ['Маніфест', `знайдено (${c.manifests.length})`], ['Де', c.sources.map((x) => `${x.where}, ${fmtBytes(x.bytes)}`).join('; ')], ['Активний маніфест', c.activeManifest || '—'],
    ['Перевірка', 'Структурний розбір. Криптографічна перевірка підпису потребує офіційної бібліотеки C2PA.'],
    ...(a.c2paVerify ? [['Офіційна перевірка', a.c2paVerify.summary]] : []),
  ] });
  c.manifests.forEach((m, i) => {
    s.push({ title: `Маніфест ${i + 1}: ${m.label}`, rows: [
      ['Генератор', m.claim?.generator || m.claim?.generatorInfo?.join(', ') || '—'], ['Назва / формат', `${m.claim?.title || '—'} / ${m.claim?.format || '—'}`],
      ['Підпис', m.signature.present ? `присутній${m.signature.alg ? `, ${m.signature.alg}` : ''}${m.signature.timestamp ? ', з міткою часу' : ''}` : 'немає'],
      ...(m.signature.certificates || []).map((cert, j) => [`Сертифікат ${j + 1}`, cert.error || `${cert.subject} (видав: ${cert.issuer}; ${cert.notBefore} — ${cert.notAfter})`]),
      ['Твердження', m.assertions.map((x) => x.label).join(', ') || '—'],
      ...(m.actions.length ? [['Дії', m.actions.map((x) => `${x.action}${x.softwareAgent ? ` (${x.softwareAgent})` : ''}${x.digitalSourceType ? ` [${x.digitalSourceType.split('/').pop()}]` : ''}`).join('; ')]] : []),
      ...(m.ingredients.length ? [['Інгредієнти', m.ingredients.map((x) => `${x.title} (${x.relationship})`).join('; ')]] : []),
      ...(m.training.length ? [['Навчання ШІ', m.training.map((x) => `${x.entry}: ${x.use}`).join('; ')]] : []),
      ...(m.hashBinding ? [['Хеш вмісту (c2pa.hash.data)', m.hashBinding.matches === true ? 'збігається з файлом' : m.hashBinding.matches === false ? 'НЕ збігається — файл змінено' : 'не перевірено']] : []),
    ] });
  });
  return s;
}

function structureSection(a) {
  const st = a.structure;
  if (!st) return [];
  const rows = (st.items || []).slice(0, 80).map((x) => [x.name, `${fmtBytes(x.length)}${x.note ? ` — ${x.note}` : ''}`]);
  if (st.trailing) rows.push(['Після кінця файлу', `${fmtBytes(st.trailing.bytes)} — ${st.trailing.kind}`]);
  if (a.metadata?.thumbnail) rows.push(['EXIF-мініатюра', `є (${fmtBytes(a.metadata.thumbnail.bytes)})`]);
  return [{ title: `Структура файлу (${st.container})`, rows, collapsed: true }];
}

export function buildSections(state) {
  const a = state.main;
  const sections = [{ title: 'Висновки', findings: a.findings }];
  sections.push(...fileSections(a, 'Файл і формат'));
  if (state.compare) {
    const c = state.compare;
    sections.push({ title: 'Порівняння зображень', rows: [
      ['Друге зображення', `${state.cmp.file.name} (${state.cmp.image?.width}×${state.cmp.image?.height})`],
      ['SSIM', `${fmtNum(c.ssim, 4)} — ${c.ssimText}`], ['PSNR (яскравість)', `${Number.isFinite(c.psnr) ? `${fmtNum(c.psnr, 2)} dB` : '∞ (ідентичні)'} — ${c.psnrText}`],
      ['PSNR (RGB)', Number.isFinite(c.psnrRgb) ? `${fmtNum(c.psnrRgb, 2)} dB` : '∞'], ['Змінені пікселі (Δ > 8)', pct(c.changedPct, 2)],
      ['Відстань pHash', `${c.phashDistance} з 64 біт`], ['Розмір для порівняння', `${c.width}×${c.height}${c.resized ? ' (друге зображення масштабовано до розміру основного)' : ''}`],
      ['Однакові байти файлів', c.sameBytes ? 'так' : 'ні'],
    ] });
  }
  sections.push(...metaSections(a));
  sections.push(...c2paSections(a));
  sections.push(...structureSection(a));
  if (state.ocr) {
    const r = state.readability || {};
    sections.push({ title: 'Текст на зображенні (OCR)', rows: [['Рушій', state.ocr.engine], ['Впевненість', pct(state.ocr.confidence, 0)], ['Слів / символів', `${state.ocr.words?.length || 0} / ${r.chars ?? '—'}`]], pre: state.ocr.text || '(текст не знайдено)' });
    if (r.hasText) {
      sections.push({ title: `Читабельність — ${r.verdict.text} (${r.verdict.score}/100)`, rows: [
        ['Площа тексту', pct(r.coveragePct, 1)], ['Висота тексту (медіана рамки)', `${fmtNum(r.textHeightPx, 0)} px (${pct(r.textHeightPct, 1)} висоти)`], ['На екрані телефона (390 px)', `≈ ${fmtNum(r.mobilePx, 0)} px`],
        ['Контраст (WCAG)', r.contrastMedian ? `${fmtNum(r.contrastMedian, 2)}:1 — ${r.wcag}` : '—'], ['Впевненість OCR', pct(r.confidence, 0)], ['Символів', String(r.chars)],
      ], list: r.tips });
    } else if (r.verdict) sections.push({ title: `Читабельність — ${r.verdict.text}`, list: r.tips || [] });
  }
  if (state.cmp) sections.push(...fileSections(state.cmp, 'Друге зображення: файл і формат').slice(0, 1), ...metaSections(state.cmp).slice(0, 1));
  return sections;
}

// ---------------------------------------------------------------- Markdown
const mdEsc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const LEVEL_MARK = { err: '⛔', warn: '⚠️', info: 'ℹ️', ok: '✅' };
export function toMarkdown(state) {
  const a = state.main;
  const out = [`# Діагностика креативу — ${a.file.name}`, '', `_TopUniq 2.0 · ${new Date().toLocaleString('uk-UA')} · аналіз виконано локально, файл нікуди не надсилався._`, ''];
  for (const s of buildSections(state)) {
    out.push(`## ${s.title}`, '');
    if (s.findings) { for (const f of s.findings) out.push(`- ${LEVEL_MARK[f.level] || '•'} ${f.text}`); out.push(''); }
    if (s.text) out.push(s.text, '');
    if (s.rows?.length) { out.push('| Параметр | Значення |', '|---|---|'); for (const [k, v] of s.rows) out.push(`| ${mdEsc(k)} | ${mdEsc(v)} |`); out.push(''); }
    if (s.list?.length) { for (const x of s.list) out.push(`- ${x}`); out.push(''); }
    if (s.pre != null) out.push('```text', s.pre.replace(/```/g, "'''"), '```', '');
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- HTML
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function toHtml(state, images = {}) {
  const a = state.main;
  const sec = buildSections(state).map((s) => {
    let body = '';
    if (s.findings) body += `<ul class="f">${s.findings.map((f) => `<li class="${f.level}">${h(f.text)}</li>`).join('')}</ul>`;
    if (s.text) body += `<p>${h(s.text)}</p>`;
    if (s.rows?.length) body += `<table>${s.rows.map(([k, v]) => `<tr><th>${h(k)}</th><td>${h(v)}</td></tr>`).join('')}</table>`;
    if (s.list?.length) body += `<ul>${s.list.map((x) => `<li>${h(x)}</li>`).join('')}</ul>`;
    if (s.pre != null) body += `<pre>${h(s.pre)}</pre>`;
    const img = s.title === 'Тон і гістограма' && images.histogram ? `<img class="chart" src="${images.histogram}" alt="Гістограма">`
      : s.title === 'Порівняння зображень' && images.heatmap ? `<img class="chart" src="${images.heatmap}" alt="Карта різниці">`
        : s.title === 'Текст на зображенні (OCR)' && images.ocr ? `<img class="chart" src="${images.ocr}" alt="Розпізнані слова">` : '';
    return s.collapsed ? `<details><summary>${h(s.title)}</summary>${body}</details>` : `<section><h2>${h(s.title)}</h2>${img}${body}</section>`;
  }).join('\n');
  return `<!doctype html>
<html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Діагностика креативу — ${h(a.file.name)}</title>
<style>
:root{--bg:#f8fafc;--card:#fff;--text:#0f172a;--muted:#64748b;--line:#e2e8f0;--accent:#7c3aed}
@media (prefers-color-scheme:dark){:root{--bg:#0f0f11;--card:#18181b;--text:#f4f4f5;--muted:#a1a1aa;--line:#27272a;--accent:#a78bfa}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.55 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:980px;margin:0 auto;padding:24px 16px 48px}
header{display:flex;gap:16px;align-items:center;margin-bottom:20px;flex-wrap:wrap}
header img{width:132px;height:132px;object-fit:contain;border-radius:16px;border:1px solid var(--line);background:repeating-conic-gradient(#e2e8f0 0 25%,#fff 0 50%) 0 0/16px 16px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--accent);margin:0 0 10px}
.sub{color:var(--muted);font-size:12px;margin:0}
section,details{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin:0 0 14px;overflow-x:auto}
summary{cursor:pointer;font-weight:700;font-size:13px;color:var(--accent)}
table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:7px 8px;border-top:1px solid var(--line);font-size:13px}
th{color:var(--muted);font-weight:600;width:34%}td{word-break:break-word}
ul{margin:6px 0;padding-left:20px}ul.f{list-style:none;padding:0}ul.f li{padding:8px 12px;border-radius:12px;margin:0 0 6px;font-weight:500}
ul.f li.err{background:#fee2e2;color:#991b1b}ul.f li.warn{background:#ffedd5;color:#9a3412}ul.f li.info{background:#ede9fe;color:#5b21b6}ul.f li.ok{background:#d1fae5;color:#065f46}
@media (prefers-color-scheme:dark){ul.f li.err{background:rgba(239,68,68,.14);color:#fca5a5}ul.f li.warn{background:rgba(249,115,22,.14);color:#fdba74}ul.f li.info{background:rgba(139,92,246,.16);color:#c4b5fd}ul.f li.ok{background:rgba(16,185,129,.14);color:#6ee7b7}}
pre{white-space:pre-wrap;word-break:break-word;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px;font-size:12.5px}
img.chart{max-width:100%;border-radius:12px;border:1px solid var(--line);margin:0 0 10px;display:block}
footer{color:var(--muted);font-size:12px;text-align:center;margin-top:24px}
</style></head><body><main>
<header>${images.preview ? `<img src="${images.preview}" alt="Прев'ю">` : ''}<div><h1>Діагностика креативу</h1><p class="sub">${h(a.file.name)} · ${h(a.format?.detected)} · ${a.image?.width ? `${a.image.width}×${a.image.height}` : ''} · ${h(fmtBytes(a.file.size))}</p><p class="sub">TopUniq 2.0 · ${h(new Date().toLocaleString('uk-UA'))} · аналіз виконано локально у браузері</p></div></header>
${sec}
<footer>Звіт згенеровано інструментом «Діагностика» TopUniq 2.0. C2PA: структурний розбір; криптографічна дійсність підпису підтверджується лише офіційною бібліотекою C2PA.</footer>
</main></body></html>`;
}
