// AI Лаб — дрібні UI-компоненти: порівняння «до/після», блок інформації про моделі, утиліти.

/** Створює елемент з HTML-рядка. */
export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function fmtMB(mb) {
  if (mb == null || isNaN(mb)) return '—';
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} ГБ`;
  if (mb >= 100) return `${Math.round(mb)} МБ`;
  return `${(+mb).toFixed(1).replace(/\.0$/, '')} МБ`;
}

export function fmtMs(ms) {
  if (ms < 1000) return `${Math.round(ms)} мс`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} с`;
  return `${Math.floor(s / 60)} хв ${Math.round(s % 60)} с`;
}

export function baseName(name) {
  return String(name || 'image').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || 'image';
}

/** Реєстр object URL, щоб гарантовано звільняти пам'ять. */
export function urlBag() {
  const urls = new Set();
  return {
    add(blob) { const u = URL.createObjectURL(blob); urls.add(u); return u; },
    revoke(u) { if (urls.has(u)) { URL.revokeObjectURL(u); urls.delete(u); } },
    clear() { for (const u of urls) URL.revokeObjectURL(u); urls.clear(); },
    get size() { return urls.size; },
  };
}

/**
 * Слайдер «до/після». before/after — URL зображень. w/h — пропорції результату.
 * Повертає елемент; фон — шахова сітка (.v2-checker), щоб було видно прозорість.
 */
export function compareSlider({ before, after, w, h: hh, labelBefore = 'До', labelAfter = 'Після', pixelated = false }) {
  const el = h(`
    <div class="ail-compare v2-checker relative w-full overflow-hidden rounded-xl border border-slate-200 dark:border-zinc-700 select-none" style="aspect-ratio:${w}/${hh}">
      <img class="ail-cmp-after absolute inset-0 w-full h-full object-contain" alt="Після" draggable="false">
      <div class="ail-cmp-before absolute inset-0" style="clip-path:inset(0 50% 0 0)">
        <img class="absolute inset-0 w-full h-full object-contain ${pixelated ? 'ail-pixelated' : ''}" alt="До" draggable="false">
      </div>
      <div class="ail-cmp-line absolute top-0 bottom-0 pointer-events-none" style="left:50%">
        <div class="ail-cmp-knob"><i data-lucide="chevrons-left-right" class="w-4 h-4"></i></div>
      </div>
      <span class="ail-cmp-tag left-2">${labelBefore}</span>
      <span class="ail-cmp-tag right-2">${labelAfter}</span>
      <input type="range" min="0" max="100" value="50" step="0.5" class="ail-cmp-range" aria-label="Порівняння: ${labelBefore} / ${labelAfter}">
    </div>`);
  el.querySelector('.ail-cmp-after').src = after;
  el.querySelector('.ail-cmp-before img').src = before;
  const range = el.querySelector('.ail-cmp-range');
  const clip = el.querySelector('.ail-cmp-before');
  const line = el.querySelector('.ail-cmp-line');
  const set = (v) => { clip.style.clipPath = `inset(0 ${100 - v}% 0 0)`; line.style.left = `${v}%`; };
  range.addEventListener('input', () => set(Number(range.value)));
  return el;
}

/** Компактний блок «модель · ліцензія · розмір · пристрій · кеш». */
export function modelInfoHtml(info, ui, { extraNote = '' } = {}) {
  const { cls, escapeHtml: esc } = ui;
  if (!info) return '';
  const rows = info.models.map((m) => `
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
      <a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" class="text-xs font-bold text-slate-700 dark:text-zinc-200 hover:text-violet-600 dark:hover:text-violet-400 break-all">${esc(m.id)}</a>
      <span class="${cls.chip}">${esc(m.license)}</span>
      <span class="${cls.chip}"><i data-lucide="hard-drive-download" class="w-3 h-3"></i>${fmtMB(m.mb)}</span>
      <span class="${m.device === 'webgpu' ? cls.badgeInfo : cls.chip}">${m.device === 'webgpu' ? 'GPU' : 'CPU'}${m.dtype ? ` · ${esc(m.dtype)}` : ''}</span>
      ${m.cached ? `<span class="${cls.badgeOk}"><i data-lucide="check" class="w-3 h-3"></i>у кеші</span>` : ''}
    </div>
    ${m.note ? `<p class="${cls.muted} -mt-0.5">${esc(m.note)}</p>` : ''}`).join('');
  const total = info.cached
    ? `<span class="${cls.badgeOk}"><i data-lucide="circle-check" class="w-3.5 h-3.5"></i>Модель вже завантажена — працює офлайн</span>`
    : `<span class="${cls.badgeWarn}"><i data-lucide="cloud-download" class="w-3.5 h-3.5"></i>Перший запуск завантажить ~${fmtMB(info.downloadMB + (info.runtimeMB || 0))}${info.runtimeMB ? ` (з них рушій ONNX ~${fmtMB(info.runtimeMB)})` : ''}</span>`;
  return `
    <div class="${cls.panelInset} flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="${cls.label} !mb-0">Модель${info.models.length > 1 ? 'і' : ''}</span>
        ${total}
      </div>
      ${rows}
      ${extraNote ? `<p class="${cls.muted}">${extraNote}</p>` : ''}
    </div>`;
}

export const STYLE = `
  .ail-root .ail-pixelated { image-rendering: pixelated; }
  .ail-root .ail-cmp-range { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:ew-resize; margin:0; -webkit-appearance:none; appearance:none; touch-action: pan-y; }
  .ail-root .ail-cmp-line { width:2px; margin-left:-1px; background:#fff; box-shadow:0 0 0 1px rgba(15,23,42,.25), 0 0 12px rgba(0,0,0,.35); }
  .ail-root .ail-cmp-knob { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); width:32px; height:32px; border-radius:9999px; background:#fff; color:#7c3aed; display:flex; align-items:center; justify-content:center; box-shadow:0 4px 14px rgba(0,0,0,.3); }
  .ail-root .ail-cmp-range:focus-visible ~ .ail-cmp-line .ail-cmp-knob, .ail-root .ail-compare:focus-within .ail-cmp-knob { outline:2px solid #8b5cf6; outline-offset:2px; }
  .ail-root .ail-cmp-tag { position:absolute; top:.5rem; font-size:10px; font-weight:800; letter-spacing:.06em; text-transform:uppercase; padding:3px 7px; border-radius:7px; background:rgba(15,23,42,.62); color:#fff; pointer-events:none; backdrop-filter: blur(4px); }
  .ail-root .ail-tool[aria-pressed="true"] { border-color: rgba(139,92,246,.55); background: linear-gradient(135deg, rgba(124,58,237,.10), rgba(219,39,119,.08)); box-shadow: 0 6px 18px -10px rgba(139,92,246,.7); }
  .dark .ail-root .ail-tool[aria-pressed="true"] { border-color: rgba(167,139,250,.45); background: linear-gradient(135deg, rgba(124,58,237,.22), rgba(219,39,119,.12)); }
  .ail-root .ail-tool[aria-pressed="true"] .ail-tool-icon { background: linear-gradient(135deg, #7c3aed, #db2777); color:#fff; }
  .ail-root .ail-thumb { aspect-ratio: 1 / 1; }
  .ail-root .ail-bar { transition: width .25s ease; }
  .ail-root .ail-seg-canvas { width:100%; height:auto; display:block; }
  .ail-root .ail-ocr-box { position:absolute; border:1.5px solid rgba(236,72,153,.9); background: rgba(236,72,153,.12); border-radius:2px; pointer-events:none; }
  .ail-root input[type="color"].ail-color { -webkit-appearance:none; appearance:none; padding:0; border:none; width:38px; height:38px; border-radius:10px; overflow:hidden; cursor:pointer; background:none; }
  .ail-root input[type="color"].ail-color::-webkit-color-swatch-wrapper { padding:0; }
  .ail-root input[type="color"].ail-color::-webkit-color-swatch { border:1px solid rgba(100,116,139,.35); border-radius:10px; }
  .ail-root .ail-seg-chip[aria-pressed="true"] { outline:2px solid currentColor; outline-offset:1px; }
  .ail-root textarea { min-height: 8rem; }
`;
