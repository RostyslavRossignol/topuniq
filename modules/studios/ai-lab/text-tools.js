// AI Лаб — текстові інструменти: переклад (OPUS-MT) і перефразування (Flan-T5 + півот через англійську).
import { h, modelInfoHtml, fmtMB, fmtMs } from './widgets.js';

export function createTextTool({ tool, mountEl, ui, ai, shared, opts, setOpts, setBusy }) {
  const { cls } = ui;
  const esc = ui.escapeHtml;
  const isTr = tool.id === 'translate';
  const LANGS = ai.LANGS;
  let abort = null;
  let running = false;
  let destroyed = false;
  let info = null;
  const progress = ui.createProgress();
  const textKey = isTr ? 'translate' : 'paraphrase';
  const placeholder = isTr
    ? 'Введіть або вставте текст для перекладу…'
    : 'Введіть речення або короткий текст, який потрібно переформулювати…';
  const sample = isTr
    ? 'Привіт, світ! Це локальний переклад прямо у браузері.'
    : 'Наш новий застосунок допомагає швидко створювати унікальні рекламні креативи.';

  const langOptions = (sel, allowed) => Object.entries(LANGS)
    .map(([code, name]) => `<option value="${code}" ${code === sel ? 'selected' : ''} ${allowed && !allowed.includes(code) ? 'disabled' : ''}>${esc(name)}</option>`).join('');

  const panel = h(`
    <div class="${cls.card}">
      <div class="flex items-start gap-3 mb-4 md:mb-5">
        <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white flex items-center justify-center shrink-0 shadow-glow"><i data-lucide="${tool.icon}" class="w-5 h-5"></i></div>
        <div class="min-w-0">
          <h3 class="text-base md:text-lg font-bold text-slate-900 dark:text-zinc-100">${esc(tool.title)}</h3>
          <p class="text-xs md:text-sm text-slate-500 dark:text-zinc-400 leading-relaxed">${esc(tool.desc)}</p>
        </div>
      </div>
      <div data-role="info" class="flex flex-col gap-2"></div>
      <div class="mt-4" data-role="langs"></div>
      <div class="mt-4">
        <div class="flex items-center justify-between gap-2 mb-1.5">
          <label class="${cls.label} !mb-0" for="ail-${tool.id}-input">Текст</label>
          <div class="flex items-center gap-1">
            <button type="button" data-act="sample" class="${cls.btnGhost}"><i data-lucide="text-quote" class="w-3.5 h-3.5"></i>Приклад</button>
            <button type="button" data-act="clear" class="${cls.btnGhost}"><i data-lucide="x" class="w-3.5 h-3.5"></i>Очистити</button>
          </div>
        </div>
        <textarea id="ail-${tool.id}-input" rows="6" class="${cls.textarea}" placeholder="${esc(placeholder)}" maxlength="${ai.LIMITS.textChars}"></textarea>
        <div class="flex justify-between gap-2 mt-1"><span class="${cls.muted}">Ctrl+Enter — запустити</span><span class="${cls.muted}" data-role="counter">0 / ${ai.LIMITS.textChars}</span></div>
      </div>
      <div class="mt-4 flex flex-col sm:flex-row gap-2">
        <button type="button" data-act="run" class="${cls.btnGradient} sm:flex-1"></button>
        <button type="button" data-act="cancel" class="${cls.btnSecondary} hidden !py-3"><i data-lucide="square" class="w-4 h-4"></i>Скасувати</button>
      </div>
      <div data-role="progress" class="mt-3"></div>
    </div>`);
  const resultsCard = h(`
    <div class="${cls.card} hidden">
      <div class="flex items-center justify-between gap-2 flex-wrap mb-4">
        <h2 class="${cls.cardTitle} !mb-0"><i data-lucide="${isTr ? 'languages' : 'repeat-2'}" class="${cls.cardTitleIcon}"></i> ${isTr ? 'Переклад' : 'Варіанти'}</h2>
        <span class="${cls.muted}" data-role="meta"></span>
      </div>
      <div data-role="out" class="flex flex-col gap-3"></div>
    </div>`);
  panel.querySelector('[data-role=progress]').appendChild(progress.el);
  mountEl.append(panel, resultsCard);

  const $ = (sel, el = panel) => el.querySelector(sel);
  const input = $('textarea');
  const runBtn = $('[data-act=run]');
  const cancelBtn = $('[data-act=cancel]');
  const counter = $('[data-role=counter]');
  const outEl = resultsCard.querySelector('[data-role=out]');

  input.value = shared.texts[textKey] || '';
  const updateCounter = () => { counter.textContent = `${input.value.length} / ${ai.LIMITS.textChars}`; };
  updateCounter();
  input.addEventListener('input', () => { shared.texts[textKey] = input.value; updateCounter(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  $('[data-act=sample]').addEventListener('click', () => { input.value = sample; shared.texts[textKey] = sample; updateCounter(); input.focus(); });
  $('[data-act=clear]').addEventListener('click', () => { input.value = ''; shared.texts[textKey] = ''; updateCounter(); input.focus(); });

  function renderLangs() {
    const el = $('[data-role=langs]');
    if (isTr) {
      const toAllowed = Object.keys(LANGS).filter((l) => l === opts.from || ai.translationRoute(opts.from, l));
      el.innerHTML = `
        <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
          <div class="min-w-0"><label class="${cls.label}" for="ailTrFrom">З мови</label><select id="ailTrFrom" class="${cls.select}" data-input="from">${langOptions(opts.from)}</select></div>
          <button type="button" data-act="swap" class="${cls.btnIcon} border border-slate-200 dark:border-zinc-700 !p-2.5" title="Поміняти мови місцями" aria-label="Поміняти мови місцями"><i data-lucide="arrow-left-right" class="w-4 h-4"></i></button>
          <div class="min-w-0"><label class="${cls.label}" for="ailTrTo">На мову</label><select id="ailTrTo" class="${cls.select}" data-input="to">${langOptions(opts.to, toAllowed)}</select></div>
        </div>
        ${opts.from === opts.to ? `<p class="mt-2 text-xs text-orange-600 dark:text-orange-400">Оберіть різні мови.</p>` : ''}
        ${ai.translationRoute(opts.from, opts.to) && ai.translationRoute(opts.from, opts.to).length > 1 ? `<p class="mt-2 ${cls.muted}">Прямої моделі для цієї пари немає — переклад піде через англійську (дві моделі).</p>` : ''}
        ${!ai.translationRoute(opts.from, opts.to) ? `<p class="mt-2 text-xs text-orange-600 dark:text-orange-400">Цей напрямок недоступний локально (немає відкритої моделі). Польська підтримується лише як мова оригіналу.</p>` : ''}`;
      const from = el.querySelector('[data-input=from]');
      const to = el.querySelector('[data-input=to]');
      from.addEventListener('change', () => {
        const patch = { from: from.value };
        if (!ai.translationRoute(from.value, opts.to) || from.value === opts.to) patch.to = from.value === 'en' ? 'uk' : 'en';
        setOpts(patch); renderLangs(); refreshInfo();
      });
      to.addEventListener('change', () => { setOpts({ to: to.value }); renderLangs(); refreshInfo(); });
      el.querySelector('[data-act=swap]').addEventListener('click', () => {
        if (!ai.translationRoute(opts.to, opts.from)) { ui.toast('Зворотний напрямок недоступний локально', 'warning'); return; }
        const out = outEl.querySelector('textarea');
        if (out && out.value) { input.value = out.value; shared.texts[textKey] = out.value; updateCounter(); }
        setOpts({ from: opts.to, to: opts.from }); renderLangs(); refreshInfo();
      });
    } else {
      el.innerHTML = `
        <div class="grid grid-cols-2 gap-2">
          <div class="min-w-0"><label class="${cls.label}" for="ailPpLang">Мова тексту</label><select id="ailPpLang" class="${cls.select}" data-input="lang">${langOptions(opts.lang, ai.PARAPHRASE_LANGS)}</select></div>
          <div class="min-w-0"><label class="${cls.label}" for="ailPpCount">Варіантів</label><select id="ailPpCount" class="${cls.select}" data-input="count">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === Number(opts.count) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        </div>
        <p class="mt-2 ${cls.muted} leading-relaxed">${opts.lang === 'en'
          ? 'Англійський текст перефразовує модель Flan-T5 (кілька семплів з різними формулюваннями).'
          : `Як це працює для мови «${esc(LANGS[opts.lang])}»: переклад англійською (OPUS-MT) → перефразування англійською (Flan-T5) → зворотний переклад. Варто перечитати результат: локальні моделі невеликі й іноді помиляються.`}</p>`;
      el.querySelector('[data-input=lang]').addEventListener('change', (e) => { setOpts({ lang: e.target.value }); renderLangs(); refreshInfo(); });
      el.querySelector('[data-input=count]').addEventListener('change', (e) => { setOpts({ count: Number(e.target.value) }); refreshInfo(); });
    }
    ui.refreshIcons();
  }

  async function refreshInfo() {
    try {
      info = await ai.toolInfo(tool.id, opts);
      if (destroyed) return;
      $('[data-role=info]').innerHTML = info.models.length ? modelInfoHtml(info, ui) : '';
      updateRunLabel();
      ui.refreshIcons();
    } catch (e) {
      $('[data-role=info]').innerHTML = `<p class="text-xs text-red-600 dark:text-red-400">${esc(e.message)}</p>`;
    }
  }

  function updateRunLabel() {
    const ready = info && info.cached && !info.runtimeMB;
    const verb = isTr ? 'Перекласти' : 'Перефразувати';
    const text = ready ? verb : `Завантажити модель та ${verb.toLowerCase()}${info && info.models.length ? ` (~${fmtMB(info.downloadMB + (info.runtimeMB || 0))})` : ''}`;
    runBtn.innerHTML = `<i data-lucide="${ready ? 'play' : 'cloud-download'}" class="w-4 h-4 shrink-0"></i><span class="min-w-0 text-center leading-tight">${esc(text)}</span>`;
    runBtn.disabled = running || (isTr && (!ai.translationRoute(opts.from, opts.to) || opts.from === opts.to));
    ui.refreshIcons();
  }

  function setRunning(b) {
    running = b;
    setBusy(b);
    cancelBtn.classList.toggle('hidden', !b);
    input.readOnly = b;
    updateRunLabel();
  }

  function copyBtn(getText, label = 'Копіювати') {
    const b = h(`<button type="button" class="${cls.btnSecondary}"><i data-lucide="copy" class="w-4 h-4"></i>${label}</button>`);
    b.addEventListener('click', async () => ui.toast((await ui.copyText(getText())) ? 'Скопійовано' : 'Не вдалося скопіювати', 'info'));
    return b;
  }

  async function run() {
    if (running) return;
    const text = input.value.trim();
    if (!text) { ui.toast('Введіть текст', 'warning'); input.focus(); return; }
    setRunning(true);
    abort = new AbortController();
    const t0 = performance.now();
    progress.set(0, 'Підготовка…');
    try {
      const common = { signal: abort.signal, onProgress: (p) => { if (!destroyed) progress.set(p.progress || 0, p.message || ''); } };
      if (isTr) {
        const res = await ai.translate(text, { from: opts.from, to: opts.to, ...common });
        if (destroyed) return;
        outEl.innerHTML = '';
        const block = h(`<div class="min-w-0"><label class="${cls.label}">${esc(LANGS[opts.from])} → ${esc(LANGS[opts.to])}</label><textarea rows="6" class="${cls.textarea}" readonly></textarea><div class="mt-2 flex flex-wrap gap-2" data-role="acts"></div></div>`);
        block.querySelector('textarea').value = res;
        const acts = block.querySelector('[data-role=acts]');
        acts.appendChild(copyBtn(() => res));
        const txt = h(`<button type="button" class="${cls.btnSecondary}"><i data-lucide="file-text" class="w-4 h-4"></i>TXT</button>`);
        txt.addEventListener('click', () => ui.downloadText(res, `переклад_${opts.from}-${opts.to}_${ui.timestamp()}.txt`));
        acts.appendChild(txt);
        outEl.appendChild(block);
      } else {
        const res = await ai.paraphrase(text, { lang: opts.lang, count: opts.count, ...common });
        if (destroyed) return;
        outEl.innerHTML = '';
        if (!res.length) outEl.innerHTML = `<p class="${cls.muted}">Не вдалося отримати відмінні варіанти. Спробуйте довше речення або ще раз.</p>`;
        res.forEach((v, i) => {
          const row = h(`
            <div class="${cls.panelInset} flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-3 min-w-0">
              <span class="${cls.badgeInfo} self-start shrink-0">#${i + 1}</span>
              <p class="text-sm text-slate-800 dark:text-zinc-100 flex-1 min-w-0 break-words leading-relaxed" data-role="variant"></p>
            </div>`);
          row.querySelector('[data-role=variant]').textContent = v;
          const b = copyBtn(() => v);
          b.classList.add('self-start', 'shrink-0');
          row.appendChild(b);
          outEl.appendChild(row);
        });
        if (res.length > 1) {
          const all = h(`<div class="flex justify-end"></div>`);
          all.appendChild(copyBtn(() => res.join('\n\n'), 'Копіювати всі'));
          outEl.appendChild(all);
        }
      }
      resultsCard.classList.remove('hidden');
      resultsCard.querySelector('[data-role=meta]').textContent = `за ${fmtMs(performance.now() - t0)} · локально`;
      progress.set(1, 'Готово');
      ui.refreshIcons();
    } catch (e) {
      if (destroyed) return;
      if (e && e.name === 'AbortError') { progress.set(0, 'Скасовано'); ui.toast('Скасовано', 'warning'); } else {
        progress.set(0, `Помилка: ${e.message}`);
        ui.toast(e.message, 'warning');
        console.error('[AI Лаб]', e);
      }
    } finally {
      abort = null;
      if (!destroyed) { setRunning(false); refreshInfo(); }
    }
  }

  runBtn.addEventListener('click', run);
  cancelBtn.addEventListener('click', () => { if (abort) { progress.set(0, 'Скасовуємо…'); abort.abort(); } });

  renderLangs();
  ui.refreshIcons();

  return {
    async refresh() { renderLangs(); await refreshInfo(); },
    destroy() {
      destroyed = true;
      if (abort) abort.abort();
      if (running) setBusy(false);
      mountEl.innerHTML = '';
    },
  };
}
