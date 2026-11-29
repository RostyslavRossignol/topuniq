// Тест розділу Unicode Studio (TopUniq 2.0): справжні сценарії через інтерфейс у Chrome.
// Запуск: cd _qa && node v2-run.mjs --only unicode
import fs from 'node:fs';
import path from 'node:path';

const SAMPLE = 'Black Friday у TopUniq: знижка 30% на всі тарифи! Встигніть до 30 листопада. Купуйте зараз — кількість обмежена.';
const FAMILY = '👨‍👩‍👧';
const INVISIBLE_TEXT = `Te\u200Bxt \u202Eabc\u202C soft\u00ADhyphen ${FAMILY} end\u00A0x`;
const INVISIBLE_CLEAN = `Text abc softhyphen ${FAMILY} end x`;

// Незалежний мінімальний парсер CSV (RFC 4180) для перевірки експорту
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' && text[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export default async function run({ page, outDir }) {
  const checks = [];
  const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 400) });
  const step = async (name, fn) => {
    try { await fn(); } catch (e) { check(name, false, `виняток: ${String((e && e.message) || e).split('\n')[0]}`); }
  };
  const $text = (sel) => page.locator(sel).first().textContent();
  // Буфер обміну Windows повертає переноси як CRLF — порівнюємо з нормалізованими LF.
  const clip = async () => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  const fieldValue = () => page.inputValue('#uniInput');
  const setInput = async (text) => { await page.fill('#uniInput', text); await page.waitForTimeout(350); };
  const tool = async (id) => { await page.click(`[data-tool="${id}"]`); await page.waitForTimeout(150); };
  const download = async (sel, name) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(sel)]);
    const file = path.join(outDir, name);
    await dl.saveAs(file);
    return { file, suggested: dl.suggestedFilename(), raw: fs.readFileSync(file) };
  };
  const decodeUtf8 = (buf) => buf.toString('utf8');
  const hasBom = (buf) => buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF;
  const variantTexts = () => page.$$eval('[data-uni-variant] [data-role=variant-text]', (els) => els.map((e) => e.textContent));
  const openStudio = async () => {
    await page.evaluate(() => window.TopUniqV2.activate('unicode'));
    await page.waitForSelector('#uniInput', { state: 'visible', timeout: 90000 });
    await page.waitForTimeout(300);
  };

  await openStudio();
  check('Розділ Unicode Studio відкривається', await page.isVisible('#uniGenerate'));

  // ---------- Поля, лічильник, ліміти ----------
  await step('Поля й ліміти', async () => {
    const tabs = await page.$$eval('[data-field]', (els) => els.map((e) => e.dataset.field));
    check('Є 4 поля: Primary Text, Headline, Description, Довільний', tabs.join(',') === 'primary,headline,description,custom', tabs.join(','));
    await page.click('[data-field="primary"]');
    await setInput(SAMPLE);
    const expected = await page.evaluate((s) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].length, SAMPLE);
    const counter = (await $text('[data-role=counter]')).trim();
    check('Живий лічильник графем для Primary Text', counter === `${expected} / 125`, counter);
    // Перевищення рекомендованого ліміту → підсвітка
    await setInput(SAMPLE + ' Додатковий текст, щоб перевищити рекомендований ліміт.');
    const over = await page.evaluate(() => ({
      overflowVisible: !document.querySelector('[data-role=overflow]').classList.contains('hidden'),
      mark: (document.querySelector('[data-role=overflow] mark.uni-over') || {}).textContent || '',
      counterClass: document.querySelector('[data-role=counter]').className,
      border: document.getElementById('uniInput').style.borderColor,
    }));
    check('Перевищення ліміту підсвічується (лічильник, рамка, хвіст тексту)', over.overflowVisible && over.mark.length > 0 && /orange/.test(over.counterClass) && over.border !== '', JSON.stringify(over));
    // Користувач змінює ліміт
    await page.fill('#uniLimitRec', '300');
    await page.waitForTimeout(150);
    const afterLimit = await page.evaluate(() => ({ hidden: document.querySelector('[data-role=overflow]').classList.contains('hidden'), counter: document.querySelector('[data-role=counter]').textContent }));
    check('Ліміт поля змінюється користувачем', afterLimit.hidden && /\/ 300$/.test(afterLimit.counter), JSON.stringify(afterLimit));
    await page.fill('#uniLimitRec', '125');
    await page.waitForTimeout(100);
    // Headline має власний ліміт 40
    await page.click('[data-field="headline"]');
    await setInput('Знижка 30% на всі тарифи');
    const hl = (await $text('[data-role=counter]')).trim();
    check('Headline має власний рекомендований ліміт (40)', hl === '24 / 40', hl);
    await page.click('[data-field="primary"]');
    check('Перемикання полів зберігає текст кожного поля', (await fieldValue()).startsWith(SAMPLE));
    await setInput(SAMPLE);
  });

  // ---------- 5 варіантів ----------
  let set1 = [], set2 = [];
  await step('Генерація варіантів', async () => {
    await page.click('#uniGenerate');
    await page.waitForFunction(() => document.querySelectorAll('[data-uni-variant]').length === 5, null, { timeout: 10000 });
    const n = await page.locator('[data-uni-variant]').count();
    check('«Згенерувати варіанти» → рівно 5 варіантів', n === 5, `знайдено ${n}`);
    set1 = await variantTexts();
    const titles = await page.$$eval('[data-uni-variant] h4', (els) => els.map((e) => e.textContent.trim()));
    check('Варіанти: Чистий, Акцентний, Компактний, Структурований, Перефразований', titles.join('|') === 'Чистий|Акцентний|Компактний|Структурований|Перефразований', titles.join('|'));
    check('Усі 5 варіантів непорожні й різні', set1.every((t) => t.trim()) && new Set(set1).size === 5, JSON.stringify(set1));
    const metrics = await page.$$eval('[data-uni-variant] [data-role=variant-metrics]', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    check('Кожен варіант має метрики (графеми / ліміт, UTF-16, UTF-8)', metrics.length === 5 && metrics.every((m) => /\d+ \/ 125/.test(m) && /UTF-16/.test(m)), metrics.join(' || '));
    check('Акцентний варіант: жирна латиниця, кирилиця без змін', /𝐁|𝗕|𝑩|𝘽/u.test(set1[1]) && /знижка/.test(set1[1]), set1[1]);
    check('Структурований варіант має маркери й переноси рядків', set1[3].split('\n').length >= 3, set1[3]);
    // Кнопка «Копіювати» кожного варіанта
    const copyRes = [];
    for (let i = 1; i <= 5; i++) {
      await page.click(`[data-uni-variant="${i}"] [data-action=copy-variant]`);
      await page.waitForTimeout(120);
      const c = await clip();
      copyRes.push(c === set1[i - 1]);
    }
    check('«Копіювати» кожного з 5 варіантів кладе в буфер саме його текст', copyRes.every(Boolean), copyRes.join(','));
  });

  await step('Згенерувати ще', async () => {
    await page.click('#uniRegenerate');
    await page.waitForFunction((prev) => {
      const now = [...document.querySelectorAll('[data-uni-variant] [data-role=variant-text]')].map((e) => e.textContent);
      return now.length === 5 && now.join('\u0001') !== prev;
    }, set1.join('\u0001'), { timeout: 10000 });
    set2 = await variantTexts();
    const differ = set2.filter((t, i) => t !== set1[i]).length;
    check('«Згенерувати ще» дає інший набір (≥3 варіанти змінились)', set2.length === 5 && differ >= 3, `змінилось ${differ}`);
    await page.click('#uniCopyAll');
    await page.waitForTimeout(150);
    const all = await clip();
    check('«Копіювати все» містить усі 5 варіантів', set2.every((t) => all.includes(t)), all.slice(0, 200));
  });

  // ---------- Декоративне оформлення ----------
  await step('Оформлення', async () => {
    await tool('format');
    await setInput('Ab1');
    const bold = await $text('[data-style="bold"] [data-role=style-out]');
    check('Жирний: «Ab1» → «𝐀𝐛𝟏»', bold === '𝐀𝐛𝟏', bold);
    await setInput('BEH ego');
    const script = await $text('[data-style="script"] [data-role=style-out]');
    check('Script з «дірками» блоку: B→ℬ, E→ℰ, H→ℋ, e→ℯ, g→ℊ, o→ℴ', script === 'ℬℰℋ ℯℊℴ', script);
    await setInput('CHNPQRZ 0');
    const ds = await $text('[data-style="doubleStruck"] [data-role=style-out]');
    check('Double-struck: C→ℂ, H→ℍ, N→ℕ, P→ℙ, Q→ℚ, R→ℝ, Z→ℤ, 0→𝟘', ds === 'ℂℍℕℙℚℝℤ 𝟘', ds);
    await setInput('CHIRZ h');
    const fr = await $text('[data-style="fraktur"] [data-role=style-out]');
    const it = await $text('[data-style="italic"] [data-role=style-out]');
    check('Fraktur (ℭℌℑℜℨ) та курсив h→ℎ', fr === 'ℭℌℑℜℨ 𝔥' && it === '𝐶𝐻𝐼𝑅𝑍 ℎ', `${fr} | ${it}`);
    // Повна перевірка всіх таблиць: кожен символ призначений у Unicode і NFKC повертає вихідну літеру
    const table = await page.evaluate(async () => {
      const core = await import('/modules/studios/unicode/core.js');
      const bad = [];
      let n = 0;
      for (const st of core.STYLES) {
        if (!st.map) continue;
        for (const [plain, styled] of st.map) {
          n++;
          if (/\p{Cn}/u.test(styled)) bad.push(`${st.id}:${plain} не призначено`);
          if (st.group === 'math' && styled.normalize('NFKC') !== plain) bad.push(`${st.id}:${plain}→${styled}`);
          const back = core.resetDecor(styled);
          if (back !== (st.id === 'squared' ? plain.toUpperCase() : plain)) bad.push(`reset ${st.id}:${plain}`);
        }
      }
      return { n, bad };
    });
    check(`Усі ${table.n} декоративних відповідностей коректні (призначені, NFKC/скидання → вихідна літера)`, table.n > 900 && table.bad.length === 0, table.bad.slice(0, 5).join('; '));
    // Застосування до поля
    await setInput('Ab1');
    await page.click('[data-action=apply-style][data-style="bold"]');
    await page.waitForTimeout(200);
    check('Кнопка «Застосувати» стилю змінює текст поля', (await fieldValue()) === '𝐀𝐛𝟏', await fieldValue());
    // Кирилиця залишається без змін + примітка
    await setInput('Привіт Sale 50%');
    const cyr = await page.evaluate(() => ({ note: !!document.querySelector('[data-role=cyr-note]'), out: document.querySelector('[data-style="bold"] [data-role=style-out]').textContent }));
    check('Кирилиця без змін і показано примітку «лише латиниця/цифри»', cyr.note && cyr.out === 'Привіт 𝐒𝐚𝐥𝐞 𝟓𝟎%', JSON.stringify(cyr));
    // Скинути оформлення
    await setInput('𝐁𝐨𝐥𝐝 ⓒⓘⓡⓒⓛⓔ T̲e̲s̲t̲ ꜱᴍᴀʟʟ');
    await page.click('[data-action=reset-decor]');
    await page.waitForTimeout(200);
    check('«Скинути оформлення» повертає звичайний текст (вкл. підкреслення й капітель)', (await fieldValue()) === 'Bold circle Test small', await fieldValue());
    // Виділений фрагмент
    await setInput('Super знижка');
    await page.evaluate(() => { const t = document.getElementById('uniInput'); t.focus(); t.setSelectionRange(0, 5); t.dispatchEvent(new Event('select')); });
    await page.click('[data-action=apply-style][data-style="sansBold"]');
    await page.waitForTimeout(200);
    check('Стиль застосовується лише до виділеного фрагмента', (await fieldValue()) === '𝗦𝘂𝗽𝗲𝗿 знижка', await fieldValue());
    // Скасування
    await page.click('[data-action=undo]');
    await page.waitForTimeout(150);
    check('«Скасувати» повертає попередній текст', (await fieldValue()) === 'Super знижка', await fieldValue());
  });

  // ---------- Нормалізація ----------
  await step('Нормалізація', async () => {
    await setInput('𝐀𝐛𝟏 ﬁ Ｈ');
    await tool('normalize');
    const forms = await page.$$eval('#panel-unicode div[data-form]', (els) => els.map((e) => e.dataset.form));
    check('Показано NFC, NFD, NFKC, NFKD', forms.join(',') === 'NFC,NFD,NFKC,NFKD', forms.join(','));
    const nfkc = await $text('[data-form="NFKC"] [data-role=norm-out]');
    const marks = await page.locator('[data-form="NFKC"] mark.uni-chg').count();
    check('NFKC: «𝐀𝐛𝟏 ﬁ Ｈ» → «Ab1 fi H» з підсвіткою змін', nfkc === 'Ab1 fi H' && marks === 5, `${nfkc} (${marks} змін)`);
    const nfcUnchanged = await $text('[data-form="NFC"] .rounded-md');
    check('NFC показує «без змін» для вже нормалізованого тексту', /без змін/.test(nfcUnchanged), nfcUnchanged);
    await page.click('[data-action=apply-norm][data-form="NFKC"]');
    await page.waitForTimeout(200);
    check('NFKC «Застосувати» скидає оформлення в полі', (await fieldValue()) === 'Ab1 fi H', await fieldValue());
    await setInput('é й');
    const nfc = await $text('[data-form="NFC"] [data-role=norm-out]');
    const nfd = await page.evaluate(() => document.querySelector('[data-form="NFD"] [data-role=norm-out]').textContent);
    check('NFC складає «e + ◌́» → «é», NFD розкладає «й»', nfc === 'é й' && nfd === 'é й', `${JSON.stringify(nfc)} ${JSON.stringify(nfd)}`);
  });

  // ---------- Невидимі символи ----------
  await step('Невидимі символи', async () => {
    await setInput(INVISIBLE_TEXT);
    await tool('invisible');
    const info = await page.evaluate(() => ({
      n: Number(document.querySelector('[data-role=inv-count]').dataset.n),
      legit: (document.querySelector('[data-role=inv-legit]') || {}).textContent || '',
      tokens: [...document.querySelectorAll('[data-role=inv-visual] .uni-tok')].map((e) => e.textContent),
      rows: [...document.querySelectorAll('[data-inv-row]')].map((r) => `${r.children[1].textContent.trim()}@${r.children[0].textContent.trim()}:${r.dataset.legit}`),
    }));
    check('Знайдено ZWSP, RLO, PDF, SHY, NBSP з позиціями', info.n === 5 && ['ZWSP', 'RLO', 'PDF', 'SHY', 'NBSP'].every((c) => info.tokens.includes(c)), JSON.stringify(info));
    check('ZWJ всередині 👨‍👩‍👧 визнано легітимним', /легітимних.*2/.test(info.legit) && info.rows.filter((r) => r.startsWith('ZWJ') && r.endsWith(':true')).length === 2, JSON.stringify(info.rows));
    check('Позиції вказано як рядок:графема', info.rows.some((r) => r === 'ZWSP@1:3:false') && info.rows.some((r) => r === 'RLO@1:7:false'), info.rows.join(' '));
    const rloInDom = await page.evaluate(() => document.querySelector('[data-role=inv-visual]').textContent.includes('\u202E'));
    check('RLO не потрапляє у візуалізацію (не перевертає інтерфейс)', !rloInDom);
    await page.click('#uniInvClean');
    await page.waitForTimeout(250);
    const v = await fieldValue();
    check('«Очистити» прибирає ZWSP/RLO/PDF/SHY, NBSP → пробіл', v === INVISIBLE_CLEAN, JSON.stringify(v));
    check('Емодзі-послідовність 👨‍👩‍👧 залишилась цілою (ZWJ збережено)', v.includes(FAMILY));
    // Варіант без заміни пробілів
    await setInput('a\u00A0b\u200Bc');
    await page.uncheck('#uniInvSpaces');
    await page.waitForTimeout(150);
    await page.click('#uniInvClean');
    await page.waitForTimeout(200);
    check('Опція «Незвичні пробіли → звичайні» вимикається (NBSP залишається)', (await fieldValue()) === 'a\u00A0bc', JSON.stringify(await fieldValue()));
    await page.check('#uniInvSpaces');
  });

  // ---------- Змішані скрипти ----------
  await step('Змішані скрипти', async () => {
    await setInput('T\u0435st Привіт');
    await tool('mixed');
    const m = await page.evaluate(() => ({
      n: document.querySelectorAll('[data-mixed]').length,
      text: (document.querySelector('[data-mixed]') || {}).textContent || '',
      foreign: [...document.querySelectorAll('[data-mixed] .uni-foreign')].map((e) => e.textContent),
      fixed: (document.querySelector('[data-role=mixed-fixed]') || {}).textContent || '',
    }));
    check('«T\u0435st» (кирилична е) виявлено як змішане слово, домінує латиниця', m.n === 1 && /Домінує: Латиниця/.test(m.text) && m.foreign.join('') === 'е' && m.fixed === 'Test', JSON.stringify(m));
    await page.click('[data-action=mixed-fix]');
    await page.waitForTimeout(200);
    const v = await fieldValue();
    check('«Виправити» замінює схожу літеру на латинську: «Test Привіт»', v === 'Test Привіт' && /^[A-Za-z]+$/.test(v.split(' ')[0]), v);
    await setInput('Привіт сьогоднi B\u0430nk');
    await page.click('[data-action=mixed-fix-all]');
    await page.waitForTimeout(200);
    check('«Виправити всі»: напрям за домінантною писемністю слова', (await fieldValue()) === 'Привіт сьогодні Bank', await fieldValue());
  });

  // ---------- Лічильники ----------
  await step('Лічильники', async () => {
    await setInput(`${FAMILY} Привіт`);
    const c = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-count]')].map((e) => [e.dataset.count, e.textContent.trim()])));
    check('«👨‍👩‍👧 Привіт»: 8 графем, 12 кодових точок, 15 UTF-16, 31 байт UTF-8, 1 слово, 1 рядок',
      c.graphemes === '8' && c.codePoints === '12' && c.utf16 === '15' && c.utf8 === '31' && c.words === '1' && c.lines === '1', JSON.stringify(c));
    const w = await page.evaluate(() => [...document.querySelectorAll('#panel-unicode [data-font-width]')].map((e) => ({ id: e.dataset.fontWidth, px: Number(e.querySelector('[data-role=px]').textContent), lines: Number(e.querySelector('[data-role=lines]').textContent) })));
    check('Візуальна ширина (Canvas measureText) для 4 шрифтів і ~рядків у прев’ю', w.length === 4 && w.every((x) => x.px > 20 && x.lines === 1), JSON.stringify(w));
    await setInput(SAMPLE + '\n' + SAMPLE + '\n' + SAMPLE);
    const lines = await page.evaluate(() => Number(document.querySelector('#panel-unicode [data-font-width="system"] [data-role=lines]').textContent));
    check('Довгий текст переноситься на кілька рядків у прев’ю', lines >= 6, String(lines));
    const more = await page.locator('[data-role=mock-primary] [data-action=more-toggle]').count();
    check('Прев’ю згортає Primary Text після ліміту («… ще»)', more === 1);
    await tool('inspect');
    await setInput(`${FAMILY} é`);
    const rows = await page.$$eval('[data-insp-row]', (els) => els.map((e) => e.dataset.flag));
    const ename = await page.evaluate(() => [...document.querySelectorAll('[data-insp-row]')].map((r) => r.textContent).join(' '));
    check('Інспектор: таблиця кодових точок (ZWJ, назви, категорії, писемність)', rows.length === 7 && /ZERO WIDTH JOINER/.test(ename) && /LATIN SMALL LETTER E WITH ACUTE/.test(ename) && /Мала літера \(Ll\) · Латиниця/.test(ename), `${rows.length} ${ename.slice(0, 160)}`);
  });

  // ---------- Компактний режим ----------
  await step('Компактний режим', async () => {
    await setInput('Для того, щоб    отримати знижку!!!\n\n\nПоспішайте... Акція до 30 листопада');
    await tool('compact');
    const r = await page.evaluate(() => ({ saved: Number(document.querySelector('[data-role=cmp-saved]').dataset.n), out: document.querySelector('[data-role=cmp-out]').textContent }));
    check('Компактний режим показує зекономлені символи', r.saved > 10 && r.out === 'Щоб отримати знижку!\nПоспішайте… Акція до 30.11', JSON.stringify(r));
    await page.click('[data-action=cmp-apply]');
    await page.waitForTimeout(200);
    check('Компактний режим застосовується до поля', (await fieldValue()) === r.out);
  });

  // ---------- Шаблони ----------
  const savedBody = '🔥 {product} зі знижкою {discount}!\nВід {brand} — до {date}.';
  await step('Шаблони', async () => {
    await page.selectOption('#uniTplSelect', 'b-sale-uk');
    await page.fill('[data-ph="product"]', 'Кросівки QA');
    await page.fill('[data-ph="discount"]', '25%');
    const prev = await $text('[data-role=tpl-preview]');
    check('Плейсхолдери заповнюються, результат оновлюється', prev.includes('Кросівки QA зі знижкою 25%!') && !prev.includes('{product}'), prev);
    await page.click('[data-action=tpl-insert]');
    await page.waitForTimeout(250);
    const v = await fieldValue();
    check('«Вставити в поле» підставляє значення у текст поля', v.startsWith('🔥 Кросівки QA зі знижкою 25%!') && v.includes('31 грудня'), v);
    const opts = await page.$$eval('#uniTplSelect option', (els) => els.map((e) => e.textContent));
    check('Бібліотека шаблонів: Знижка, Анонс, Відгук, Запрошення, Вакансія (UA і EN)', ['Знижка', 'Анонс', 'Відгук', 'Запрошення', 'Вакансія', 'Discount', 'Announcement', 'Review', 'Invitation', 'Job opening'].every((n) => opts.includes(n)), opts.join(','));
    // Власний шаблон
    await page.fill('#uniTplBody', savedBody);
    await page.waitForTimeout(100);
    const phs = await page.$$eval('[data-ph]', (els) => els.map((e) => e.dataset.ph));
    check('Плейсхолдери визначаються з тексту шаблону', phs.join(',') === 'product,discount,brand,date', phs.join(','));
    await page.fill('[data-ph="brand"]', 'TopUniq');
    await page.fill('#uniTplName', 'Мій QA шаблон');
    await page.click('[data-action=tpl-save]');
    await page.waitForTimeout(400);
    const hasOpt = await page.$$eval('#uniTplSelect option', (els) => els.some((e) => e.textContent === 'Мій QA шаблон'));
    check('Власний шаблон зберігається', hasOpt);
  });

  await step('Шаблон після перезавантаження', async () => {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForFunction(() => window.TopUniqV2 && document.querySelectorAll('svg.lucide, svg[data-lucide]').length > 5, null, { timeout: 60000 }).catch(() => {});
    await openStudio();
    await page.waitForFunction(() => [...document.querySelectorAll('#uniTplSelect option')].some((o) => o.textContent === 'Мій QA шаблон'), null, { timeout: 10000 });
    const id = await page.$eval('#uniTplSelect', (s) => [...s.options].find((o) => o.textContent === 'Мій QA шаблон').value);
    await page.selectOption('#uniTplSelect', id);
    await page.waitForTimeout(150);
    const body = await page.inputValue('#uniTplBody');
    const brand = await page.inputValue('[data-ph="brand"]');
    check('Власний шаблон зберігся після перезавантаження сторінки (IndexedDB)', body === savedBody && brand === 'TopUniq', `${JSON.stringify(body)} brand=${brand}`);
    check('Чернетка поля зберігається локально після перезавантаження', (await fieldValue()).length > 0);
  });

  // ---------- Масова обробка ----------
  await step('Масова обробка', async () => {
    // Завантаження CSV: колонка з текстом, заголовок пропускається, коми й лапки всередині значень
    await page.setInputFiles('#uniMassFile', { name: 'texts.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFFid,text\r\n1,"Привіт, світ"\r\n2,"Він сказав ""так"""\r\n', 'utf8') });
    await page.waitForFunction(() => document.getElementById('uniMassInput').value.length > 0, null, { timeout: 10000 });
    const fromCsv = await page.inputValue('#uniMassInput');
    check('Завантаження .csv у масову обробку (колонка тексту, лапки, без заголовка)', fromCsv === 'Привіт, світ\nВін сказав "так"', JSON.stringify(fromCsv));
    const lines = ['Перший\u200B текст', '𝐒𝐚𝐥𝐞 50% T\u0435st', 'Дуже довгий текст для перевірки ліміту, який точно перевищує двадцять символів'];
    await page.fill('#uniMassInput', lines.join('\n'));
    await page.selectOption('#uniMassNorm', 'NFKC');
    await page.fill('#uniMassLimit', '20');
    const count = await $text('[data-role=mass-count]');
    check('Масова обробка рахує тексти (3)', /^3 тексти$/.test(count.trim()), count);
    await page.click('#uniMassRun');
    await page.waitForSelector('[data-mass-row]');
    const res = await page.evaluate(() => [...document.querySelectorAll('[data-mass-row]')].map((r) => ({ out: r.querySelector('[data-role=mass-out]').textContent, over: r.className.includes('bg-red') })));
    check('Масова обробка: 3 рядки результатів', res.length === 3, JSON.stringify(res));
    check('Операції застосовано до всіх: невидимі прибрано, NFKC, змішані скрипти виправлено',
      res[0].out === 'Перший текст' && res[1].out === 'Sale 50% Test' && res[2].out === lines[2], JSON.stringify(res));
    check('Перевірка ліміту позначає задовгий текст', !res[0].over && !res[1].over && res[2].over, JSON.stringify(res.map((r) => r.over)));
  });

  // ---------- Експорт ----------
  await step('Експорт варіантів', async () => {
    await page.click('[data-field="primary"]');
    await setInput(SAMPLE);
    await page.click('#uniGenerate');
    await page.waitForFunction(() => document.querySelectorAll('[data-uni-variant]').length === 5);
    const texts = await variantTexts();
    const txt = await download('[data-action=export-variants][data-format=txt]', 'unicode-variants.txt');
    const t = decodeUtf8(txt.raw);
    check('Експорт TXT варіантів (UTF-8 з BOM, усі 5 текстів)', hasBom(txt.raw) && texts.every((x) => t.includes(x)) && /\.txt$/.test(txt.suggested), txt.suggested);
    const csv = await download('[data-action=export-variants][data-format=csv]', 'unicode-variants.csv');
    const rows = parseCsv(decodeUtf8(csv.raw).replace(/^\uFEFF/, ''));
    check('Експорт CSV варіантів (BOM, заголовок, лапки, 5 рядків з точним текстом)', hasBom(csv.raw) && rows.length === 6 && rows[0][2] === 'Текст' && rows.slice(1).every((r, i) => r[2] === texts[i] && r[3] === String([...new Intl.Segmenter().segment(texts[i])].length)), JSON.stringify(rows.slice(0, 2)).slice(0, 300));
    const json = await download('[data-action=export-variants][data-format=json]', 'unicode-variants.json');
    const j = JSON.parse(decodeUtf8(json.raw));
    check('Експорт JSON варіантів (5 варіантів, метрики)', j.variants.length === 5 && j.variants.every((v, i) => v.text === texts[i] && typeof v.utf8Bytes === 'number') && j.limit.recommended === 125, JSON.stringify(j).slice(0, 200));
  });

  await step('Експорт масової обробки', async () => {
    const csv = await download('[data-action=export-mass][data-format=csv]', 'unicode-batch.csv');
    const rows = parseCsv(decodeUtf8(csv.raw).replace(/^\uFEFF/, ''));
    check('Експорт CSV масової обробки (3 рядки + заголовок, статус ліміту)', hasBom(csv.raw) && rows.length === 4 && rows[1][2] === 'Перший текст' && rows[3][5] === 'понад ліміт' && rows[1][1] === 'Перший\u200B текст', JSON.stringify(rows).slice(0, 300));
    const json = await download('[data-action=export-mass][data-format=json]', 'unicode-batch.json');
    const j = JSON.parse(decodeUtf8(json.raw));
    check('Експорт JSON масової обробки', j.items.length === 3 && j.items[1].output === 'Sale 50% Test' && j.items[2].withinLimit === false, JSON.stringify(j.items).slice(0, 200));
    const txt = await download('[data-action=export-mass][data-format=txt]', 'unicode-batch.txt');
    const lines = decodeUtf8(txt.raw).replace(/^\uFEFF/, '').trimEnd().split('\n');
    check('Експорт TXT масової обробки (по рядку на текст)', lines.length === 3 && lines[0] === 'Перший текст', JSON.stringify(lines));
  });

  // ---------- Локальний AI (без завантаження моделей у тесті) ----------
  await step('Локальний AI', async () => {
    const present = await page.evaluate(() => !!document.querySelector('[data-action=ai-translate]') && !!document.querySelector('[data-action=ai-paraphrase]'));
    const warn = await $text('[data-role=ai-card]');
    check('Панель локального AI: «Перекласти», «Перефразувати (AI)», попередження про завантаження моделей', present && /сотні МБ/.test(warn));
    const engineExists = await page.evaluate(async () => { try { const r = await fetch('/modules/ai/engine.js', { method: 'HEAD' }); return r.ok; } catch (e) { return false; } });
    if (!engineExists) {
      await page.click('[data-action=ai-translate]');
      await page.waitForSelector('[data-role=ai-status]:not(.hidden)', { timeout: 10000 });
      const st = await $text('[data-role=ai-status]');
      check('Без AI-рушія показується дружнє повідомлення, решта працює', /недоступний/.test(st) && await page.isEnabled('[data-action=ai-translate]'), st);
    } else {
      check('AI-рушій присутній — у тесті не запускаємо (моделі важать сотні МБ)', true);
    }
  });

  // ---------- Верстка із заповненим вмістом ----------
  await step('Верстка', async () => {
    await page.click('[data-field="primary"]');
    await setInput(SAMPLE + ' https://example.com/very/long/url/without/any/breaks/' + 'x'.repeat(80));
    await tool('inspect');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(outDir, 'unicode-filled-dark-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    for (const t of ['format', 'normalize', 'invisible', 'mixed', 'compact', 'inspect']) { await tool(t); }
    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    check('Mobile 390 px із заповненим вмістом: без горизонтального скролу', ov.sw <= ov.iw + 1, `${ov.sw}/${ov.iw}`);
    await page.screenshot({ path: path.join(outDir, 'unicode-filled-dark-mobile.png'), fullPage: true });
    await page.click('#themeToggle');
    await page.waitForTimeout(400);
    await tool('format');
    await page.screenshot({ path: path.join(outDir, 'unicode-filled-light-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, 'unicode-filled-light-desktop.png'), fullPage: true });
    await page.click('#themeToggle');
  });

  return { checks };
}
