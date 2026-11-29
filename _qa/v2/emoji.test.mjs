// Тест Emoji Studio: реальні сценарії через інтерфейс (Playwright).
import path from 'node:path';

const P = '#panel-emoji';
const COPY_ALL_SEP = '\n\n— — —\n\n';
const SAMPLE = 'Чорна пʼятниця в нашому магазині\nЗнижки до 50% на всі товари\nБезкоштовна доставка по Україні\n\nПодарунок до кожного замовлення\nПиши нам у Direct, щоб замовити';
const cps = (s) => [...s].map((c) => c.codePointAt(0));
const hex = (s) => cps(s).map((c) => c.toString(16).toUpperCase()).join(' ');

export default async function run({ page, outDir }) {
  const checks = [];
  const step = async (name, fn) => {
    try {
      const r = await fn();
      checks.push({ name, ok: !!(r && r.ok), detail: String((r && r.detail) ?? '') });
    } catch (e) {
      checks.push({ name, ok: false, detail: String((e && e.message) || e).split('\n')[0].slice(0, 300) });
    }
  };
  const q = (sel) => `${P} ${sel}`;
  const input = q('[data-role="input"]');
  const setText = async (text) => {
    await page.fill(input, text);
    await page.waitForTimeout(50);
  };
  const variantTexts = () => page.$$eval(q('[data-variant] [data-role="variant-text"]'), (els) => els.map((e) => e.textContent));
  // Windows зберігає текст у буфері з CRLF — порівнюємо з нормалізованими кінцями рядків
  const clipboard = async () => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  const waitClipboard = async (expected) => {
    for (let i = 0; i < 20; i++) {
      const v = await clipboard();
      if (v === expected) return v;
      await page.waitForTimeout(50);
    }
    return clipboard();
  };
  const openGroup = async (g) => {
    await page.click(q(`[data-role="tabs"] [data-group="${g}"]`));
    await page.waitForFunction(([sel, g]) => {
      const grid = document.querySelector(sel);
      return grid && grid.dataset.group === g && grid.dataset.query === '';
    }, [q('[data-role="grid"]'), String(g)]);
  };
  const search = async (text) => {
    await page.fill(q('[data-role="search"]'), text);
    await page.waitForFunction(([sel, t]) => document.querySelector(sel)?.dataset.query === t, [q('[data-role="grid"]'), text], { timeout: 5000 });
  };

  // 0) Дані не завантажені до відкриття вкладки
  const before = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /emoji-uk-en|studios\/emoji/.test(n)));

  await page.evaluate(() => window.TopUniqV2.activate('emoji'));
  await page.waitForSelector(q('[data-emj="catalog"][data-total]'), { timeout: 90000 });
  await page.waitForSelector(q('[data-variant]'), { timeout: 10000 });

  await step('Каталог і модуль завантажуються лише при відкритті вкладки', async () => {
    const after = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /emoji-uk-en/.test(n)));
    return { ok: before.length === 0 && after.length === 1, detail: `до: ${before.length}, після: ${after.map((n) => n.split('/').pop()).join(', ')}` };
  });

  await step('Каталог містить > 1800 стандартних емодзі (усі групи відмальовуються)', async () => {
    const total = await page.$eval(q('[data-emj="catalog"]'), (el) => Number(el.dataset.total));
    let rendered = 0;
    const perGroup = [];
    for (const g of [0, 1, 3, 4, 5, 6, 7, 8, 9]) {
      await openGroup(g);
      const n = await page.$$eval(q('[data-role="grid"] .emj-cell[data-e]'), (els) => els.length);
      perGroup.push(`${g}:${n}`);
      rendered += n;
    }
    return { ok: total > 1800 && rendered === total, detail: `у даних ${total}, відмальовано ${rendered} (${perGroup.join(' ')})` };
  });

  await step('Перемикання категорій (Їжа та напої)', async () => {
    await openGroup(4);
    const r = await page.evaluate((sel) => {
      const cells = [...document.querySelectorAll(`${sel} [data-role="grid"] .emj-cell[data-e]`)].map((c) => c.dataset.e);
      return { label: document.querySelector(`${sel} [data-role="group-label"]`).textContent, pizza: cells.includes('🍕'), smile: cells.includes('😀'), n: cells.length };
    }, P);
    return { ok: r.label.startsWith('Їжа') && r.pizza && !r.smile, detail: `${r.label}; 🍕=${r.pizza}; 😀=${r.smile}` };
  });

  await step('Пошук українською «серце» знаходить ❤️', async () => {
    await search('серце');
    const cells = await page.$$eval(q('[data-role="grid"] .emj-cell[data-e]'), (els) => els.map((c) => c.dataset.e));
    const i = cells.indexOf('\u{2764}\u{FE0F}');
    return { ok: i >= 0 && i < 10, detail: `результатів ${cells.length}, ❤️ на позиції ${i + 1}: ${cells.slice(0, 8).join(' ')}` };
  });

  await step('Пошук англійською «heart» знаходить ❤️', async () => {
    await search('heart');
    const cells = await page.$$eval(q('[data-role="grid"] .emj-cell[data-e]'), (els) => els.map((c) => c.dataset.e));
    const i = cells.indexOf('\u{2764}\u{FE0F}');
    return { ok: i >= 0 && i < 10, detail: `результатів ${cells.length}, ❤️ на позиції ${i + 1}: ${cells.slice(0, 8).join(' ')}` };
  });

  await step('Клік на емодзі вставляє його в позицію курсора + «Нещодавні»', async () => {
    await setText('Привіт світ');
    await page.evaluate((sel) => document.querySelector(sel).setSelectionRange(6, 6), input);
    await search('вогонь');
    await page.click(q('[data-role="grid"] .emj-cell[data-e="🔥"]'));
    const v = await page.inputValue(input);
    await page.fill(q('[data-role="search"]'), '');
    await openGroup('recent');
    const recent = await page.$$eval(q('[data-role="grid"] .emj-cell[data-e]'), (els) => els.map((c) => c.dataset.e));
    return { ok: v === 'Привіт🔥 світ' && recent[0] === '🔥', detail: `«${v}», нещодавні: ${recent.join(' ')}` };
  });

  await step('Тон шкіри застосовується до емодзі, що його підтримують', async () => {
    await page.click(q('[data-tone="3"]'));
    await openGroup(1);
    const r = await page.$$eval(q('[data-role="grid"] .emj-cell[data-e]'), (els) => els.map((c) => c.dataset.e));
    await page.click(q('[data-tone="0"]'));
    return { ok: r.includes('👋🏽') && !r.includes('👋'), detail: `перші: ${r.slice(0, 6).join(' ')}` };
  });

  await step('Цифри → клавіші: «2025» → 2️⃣0️⃣2️⃣5️⃣ (цифра + U+FE0F + U+20E3)', async () => {
    await setText('Розпродаж 2025');
    await page.click(q('[data-act="keycaps"]'));
    const v = await page.inputValue(input);
    const expected = [...'2025'].flatMap((d) => [d.codePointAt(0), 0xfe0f, 0x20e3]);
    const tail = cps(v).slice(-expected.length);
    const ok = v.startsWith('Розпродаж ') && JSON.stringify(tail) === JSON.stringify(expected) && v === 'Розпродаж 2️⃣0️⃣2️⃣5️⃣';
    return { ok, detail: `${v} → ${hex(v.slice('Розпродаж '.length))}` };
  });

  await step('Латиниця → 🇸 🇦 🇱 🇪 без випадкових прапорів; кирилиця без змін', async () => {
    await setText('SALE знижка');
    await page.click(q('[data-act="letters"]'));
    const v = await page.inputValue(input);
    const expected = [0x1f1f8, 0x20, 0x1f1e6, 0x20, 0x1f1f1, 0x20, 0x1f1ea];
    const head = cps(v).slice(0, expected.length);
    const r = await page.evaluate((s) => {
      const seg = [...new Intl.Segmenter('uk', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment);
      const ri = (c) => c >= 0x1f1e6 && c <= 0x1f1ff;
      return seg.filter((g) => [...g].filter((c) => ri(c.codePointAt(0))).length > 1);
    }, v);
    const ok = JSON.stringify(head) === JSON.stringify(expected) && r.length === 0 && v.endsWith(' знижка');
    return { ok, detail: `«${v}» → ${hex(v)}; прапорів: ${r.length}` };
  });

  await step('Палітра: 🇸 і 🇦 поспіль не зливаються у прапор 🇸🇦', async () => {
    await setText('');
    await page.click(q('[data-role="regional"] [data-insert="🇸"]'));
    await page.click(q('[data-role="regional"] [data-insert="🇦"]'));
    const v = await page.inputValue(input);
    return { ok: v === '🇸 🇦', detail: hex(v) };
  });

  await step('«Згенерувати» → рівно 5 варіантів', async () => {
    await setText(SAMPLE);
    await page.click(q('[data-act="generate"]'));
    await page.waitForFunction((sel) => document.querySelectorAll(sel).length === 5, q('[data-variant]'));
    const texts = await variantTexts();
    const styles = await page.$$eval(q('[data-variant]'), (els) => els.map((e) => e.dataset.style));
    const ok = texts.length === 5 && texts.every((t) => t.trim().length > 20) && new Set(texts).size === 5 && new Set(styles).size === 5;
    return { ok, detail: `стилі: ${styles.join(', ')}` };
  });

  await step('Кожна кнопка «Копіювати» кладе в буфер саме свій варіант', async () => {
    const texts = await variantTexts();
    const bad = [];
    for (let i = 0; i < 5; i++) {
      await page.click(q(`[data-variant="${i}"] [data-act="copy"]`));
      const c = await waitClipboard(texts[i]);
      if (c !== texts[i]) bad.push(i + 1);
    }
    return { ok: bad.length === 0, detail: bad.length ? `не збіглися: ${bad.join(', ')}` : '5/5 збіглися' };
  });

  await step('«Копіювати все» — усі 5 варіантів', async () => {
    const texts = await variantTexts();
    await page.click(q('[data-act="copy-all"]'));
    const expected = texts.join(COPY_ALL_SEP);
    const c = await waitClipboard(expected);
    return { ok: c === expected, detail: `${c.length} симв.` };
  });

  await step('Варіанти містять лише стандартні повністю кваліфіковані емодзі', async () => {
    const r = await page.evaluate(async () => {
      const data = await import('/modules/studios/emoji/data.js');
      const deco = await import('/modules/studios/emoji/decorate.js');
      const chk = await import('/modules/studios/emoji/check.js');
      const db = await data.loadEmojiData();
      const texts = [...document.querySelectorAll('#panel-emoji [data-role="variant-text"]')].map((e) => e.textContent);
      const bad = texts.flatMap((t) => chk.analyzeEmoji(t, db).filter((row) => !row.known || !row.rgi || row.issues.length).map((row) => row.seq));
      return { decorBad: deco.selfCheck(db), bad, n: deco.allDecorEmoji().length };
    });
    return { ok: !r.decorBad.length && !r.bad.length, detail: `перевірено ${r.n} емодзі декораторів; нестандартні: ${[...r.decorBad, ...r.bad].join(' ') || 'немає'}` };
  });

  await step('«Згенерувати ще» змінює варіанти', async () => {
    const before = await variantTexts();
    const stylesBefore = await page.$$eval(q('[data-variant]'), (els) => els.map((e) => e.dataset.style));
    await page.click(q('[data-act="regen"]'));
    await page.waitForFunction(([sel, prev]) => [...document.querySelectorAll(sel)].map((e) => e.textContent).join('\u{1}') !== prev, [q('[data-variant] [data-role="variant-text"]'), before.join('\u{1}')]);
    const after = await variantTexts();
    const stylesAfter = await page.$$eval(q('[data-variant]'), (els) => els.map((e) => e.dataset.style));
    const changed = after.filter((t, i) => t !== before[i]).length;
    return { ok: after.length === 5 && changed >= 4, detail: `змінилось ${changed}/5; стилі ${stylesBefore.join(',')} → ${stylesAfter.join(',')}` };
  });

  await step('Компактний режим: коротше і без порожніх рядків', async () => {
    const normal = await variantTexts();
    await page.click(q('[data-set="compact"]'));
    await page.waitForFunction(([sel, prev]) => [...document.querySelectorAll(sel)].map((e) => e.textContent).join('\u{1}') !== prev, [q('[data-variant] [data-role="variant-text"]'), normal.join('\u{1}')]);
    const compact = await variantTexts();
    await page.click(q('[data-set="compact"]'));
    const len = (a) => a.reduce((s, t) => s + t.length, 0);
    const noBlank = compact.every((t) => !/\n\s*\n/.test(t));
    const each = compact.every((t, i) => t.length < normal[i].length);
    return { ok: len(compact) < len(normal) && noBlank && each, detail: `${len(normal)} → ${len(compact)} симв.; без порожніх рядків: ${noBlank}` };
  });

  await step('Перегляд шрифтами платформ (Windows)', async () => {
    await page.click(q('[data-font="windows"]'));
    const ok = await page.$$eval(q('[data-role="variant-text"]'), (els) => els.length === 5 && els.every((e) => e.classList.contains('v2-font-windows')));
    await page.click(q('[data-font="system"]'));
    return { ok, detail: '' };
  });

  await step('Довжина відомого рядка: графеми / кодові точки / UTF-16 / байти', async () => {
    const s = 'Ok👍🏽👨‍👩‍👧1️⃣ї';
    await setText(s);
    await page.waitForFunction((sel) => document.querySelector(sel).textContent === '6', q('[data-stat="graphemes"]'), { timeout: 3000 }).catch(() => {});
    const st = await page.evaluate((p) => Object.fromEntries(['graphemes', 'codepoints', 'utf16', 'bytes'].map((k) => [k, document.querySelector(`${p} [data-stat="${k}"]`).textContent])), P);
    const ok = st.graphemes === '6' && st.codepoints === '13' && st.utf16 === '18' && st.bytes === '37';
    return { ok, detail: JSON.stringify(st) };
  });

  await step('Ліміт: перевищення підсвічується', async () => {
    await page.selectOption(q('[data-set="unit"]'), 'graphemes');
    await page.fill(q('[data-set="limit"]'), '4');
    await page.waitForSelector(q('[data-role="over-part"]'), { timeout: 3000 });
    const r = await page.evaluate((p) => ({
      over: document.querySelector(`${p} [data-role="over-part"]`).textContent,
      badge: document.querySelector(`${p} [data-role="limit-badge"]`).textContent,
      visible: !document.querySelector(`${p} [data-role="overflow"]`).classList.contains('hidden'),
    }), P);
    await page.selectOption(q('[data-set="preset"]'), 'x');
    return { ok: r.over === '1️⃣ї' && r.visible && /Перевищено на 2/.test(r.badge), detail: `виділено «${r.over}», ${r.badge}` };
  });

  await step('Сумісність: нові версії Emoji, не-RGI та відсутній FE0F позначаються', async () => {
    await setText('Тест 🫩 🪿 ❤️ 🇽🇽 ❤ 👨‍🦰‍👩');
    await page.waitForFunction((sel) => document.querySelectorAll(sel).length >= 6, q('[data-compat-row]'), { timeout: 3000 });
    const rows = await page.$$eval(q('[data-compat-row]'), (els) => els.map((e) => ({ seq: e.dataset.seq, v: e.dataset.version, level: e.dataset.level, known: e.dataset.known, render: e.dataset.render, text: e.textContent })));
    const by = (s) => rows.find((r) => r.seq === s) || {};
    const recent = by('🫩');
    const goose = by('🪿');
    const heart = by('❤️');
    const flag = by('🇽🇽');
    const zwj = by('👨‍🦰‍👩');
    const fixVisible = await page.isVisible(q('[data-act="fix-fe0f"]'));
    const ok = recent.v === '16' && recent.level === 'err' && goose.v === '15' && goose.level === 'warn'
      && heart.level === 'ok' && flag.known === 'false' && zwj.known === 'false' && /не RGI/.test(zwj.text) && fixVisible;
    await page.click(q('[data-act="fix-fe0f"]'));
    const fixed = await page.inputValue(input);
    const fixedOk = fixed.includes(' ❤️ 🇽🇽 ❤️ ') && !/❤(?!\u{FE0F})/u.test(fixed);
    await page.locator(q('[data-emj="checks"]')).screenshot({ path: path.join(outDir, 'emoji-flow-checks.png') }).catch(() => {});
    return {
      ok: ok && fixedOk,
      detail: `🫩 v${recent.v} ${recent.level}, у браузері: ${recent.render}; 🪿 v${goose.v} ${goose.level} (${goose.render}); ❤️ ${heart.level}; 🇽🇽 відомий=${flag.known}; ZWJ відомий=${zwj.known}; FE0F виправлено=${fixedOk}`,
    };
  });

  await step('Обране та шаблони зберігаються після перезавантаження (ключі emoji:*)', async () => {
    // Позначити 🚀 зірочкою
    await search('ракета');
    await page.click(q('[data-role="grid"] .emj-cell[data-e="🚀"]'));
    await page.click(q('[data-act="detail-fav"]'));
    await page.waitForSelector(q('[data-role="fav-list"] [data-e="🚀"]'));
    // Зберегти варіант 2 як шаблон і перейменувати
    await setText(SAMPLE);
    await page.click(q('[data-act="generate"]'));
    await page.waitForFunction((sel) => document.querySelectorAll(sel).length === 5, q('[data-variant]'));
    await page.click(q('[data-variant="1"] [data-act="save"]'));
    await page.waitForSelector(q('[data-tpl]'));
    await page.click(q('[data-tpl] [data-act="tpl-rename"]'));
    await page.fill(q('[data-role="tpl-rename-input"]'), 'Мій шаблон QA');
    await page.press(q('[data-role="tpl-rename-input"]'), 'Enter');
    await page.waitForFunction((sel) => document.querySelector(sel)?.textContent === 'Мій шаблон QA', q('[data-tpl] [data-role="tpl-name"]'));
    await page.waitForTimeout(300);

    // Чекаємо лише DOM (застосунок і модулі вже працюють); важкі сторонні ресурси (OpenCV.js, GIF-iframe) не потрібні
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForFunction(() => window.TopUniqV2 && document.querySelector('[data-v2-tab="emoji"]'), null, { timeout: 120000 });
    await page.evaluate(() => window.TopUniqV2.activate('emoji'));
    await page.waitForSelector(q('[data-emj="catalog"][data-total]'), { timeout: 90000 });
    const r = await page.evaluate(async (p) => ({
      fav: [...document.querySelectorAll(`${p} [data-role="fav-list"] [data-e]`)].map((e) => e.dataset.e),
      tpl: [...document.querySelectorAll(`${p} [data-tpl] [data-role="tpl-name"]`)].map((e) => e.textContent),
      keys: (await window.TopUniqV2.ctx.store.keys('emoji:')).sort(),
    }), P);
    // Застосувати шаблон до нового тексту
    await setText('Новий курс з дизайну\nСтарт 1 грудня\nЗапишись за посиланням');
    await page.click(q('[data-tpl] [data-act="tpl-apply"]'));
    await page.waitForSelector(q('[data-emj="tpl-result"]:not(.hidden)'));
    const applied = await page.$eval(q('[data-role="tpl-result-text"]'), (e) => e.textContent);
    // Видалити шаблон
    await page.click(q('[data-tpl] [data-act="tpl-delete"]'));
    await page.waitForFunction((sel) => !document.querySelector(sel), q('[data-tpl]'));
    const left = await page.evaluate(async () => (await window.TopUniqV2.ctx.store.get('emoji:templates', [])).length);
    // Стиль шаблону може вставляти емодзі-акценти між словами («Новий 🆕 курс») — порівнюємо текст без емодзі
    const plain = applied.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{20E3}\u{200D}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/[ \t]+/g, ' ');
    const ok = r.fav.includes('🚀') && r.tpl.includes('Мій шаблон QA') && r.keys.includes('emoji:favorites') && r.keys.includes('emoji:templates')
      && /Новий ?курс ?з ?дизайну/.test(plain) && applied !== 'Новий курс з дизайну\nСтарт 1 грудня\nЗапишись за посиланням' && left === 0;
    return { ok, detail: `обрані: ${r.fav.join(' ')}; шаблони: ${r.tpl.join(', ')}; ключі: ${r.keys.join(', ')}; застосовано: ${JSON.stringify(applied.slice(0, 60))}; після видалення: ${left}` };
  });

  await page.locator(P).screenshot({ path: path.join(outDir, 'emoji-flow-final.png') }).catch(() => {});
  return { checks };
}
