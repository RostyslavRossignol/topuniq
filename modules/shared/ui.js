// TopUniq 2.0 — спільні UI-хелпери для нових розділів.
// Класи повторюють існуючий дизайн застосунку (Tailwind CDN JIT підхоплює класи з динамічного HTML).

export const cls = {
  card: 'bg-surface dark:bg-dark-surface rounded-[20px] md:rounded-[24px] p-5 md:p-6 shadow-soft dark:shadow-soft-dark border border-slate-200 dark:border-zinc-800 transition-colors',
  cardTitle: 'text-xs md:text-sm font-semibold text-slate-800 dark:text-zinc-200 uppercase tracking-wider mb-4 md:mb-5 flex items-center gap-2',
  cardTitleIcon: 'w-4 h-4 text-violet-500',
  label: 'block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mb-1.5 uppercase tracking-wide',
  labelInline: 'flex items-center text-xs font-semibold text-slate-500 dark:text-zinc-400 mb-1.5',
  input: 'w-full bg-input dark:bg-dark-input border border-slate-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-slate-800 dark:text-zinc-100 text-sm',
  select: 'w-full bg-input dark:bg-dark-input border border-slate-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-slate-800 dark:text-zinc-100 text-sm appearance-none',
  textarea: 'w-full bg-input dark:bg-dark-input border border-slate-300 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-slate-800 dark:text-zinc-100 text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500',
  range: 'w-full accent-violet-500 cursor-pointer',
  checkbox: 'w-4 h-4 accent-violet-500 cursor-pointer',
  toggle: 'toggle-switch',
  // Кнопки
  btnPrimary: 'relative overflow-hidden bg-slate-900 dark:bg-zinc-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-zinc-900 font-bold text-sm py-3 px-5 rounded-xl md:rounded-[14px] transition-all flex items-center justify-center gap-2 shadow-md hover:shadow-lg disabled:opacity-50 disabled:pointer-events-none',
  btnGradient: 'bg-gradient-to-r from-violet-600 to-pink-600 hover:from-violet-500 hover:to-pink-500 text-white font-bold text-sm py-3 px-5 rounded-xl md:rounded-[14px] transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none',
  btnSecondary: 'bg-white dark:bg-zinc-800 hover:bg-violet-50 dark:hover:bg-violet-600 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:text-violet-600 dark:hover:text-white text-xs md:text-sm font-semibold py-2 px-3 rounded-lg md:rounded-[10px] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none',
  btnGhost: 'text-xs font-bold text-slate-500 dark:text-zinc-400 hover:text-violet-600 dark:hover:text-violet-400 px-2.5 py-1.5 rounded-lg hover:bg-violet-50 dark:hover:bg-violet-500/10 transition-colors flex items-center gap-1.5',
  btnIcon: 'p-2 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-500/10 transition-colors',
  chip: 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700',
  chipActive: 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30',
  badgeOk: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] md:text-xs font-bold bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  badgeWarn: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] md:text-xs font-bold bg-orange-100 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400',
  badgeErr: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] md:text-xs font-bold bg-red-100 dark:bg-red-500/10 text-red-700 dark:text-red-400',
  badgeInfo: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] md:text-xs font-bold bg-violet-100 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400',
  muted: 'text-[10px] md:text-xs text-slate-500 dark:text-zinc-500',
  text: 'text-sm text-slate-700 dark:text-zinc-300',
  panelInset: 'p-3 bg-slate-50 dark:bg-zinc-800/50 rounded-xl border border-slate-200 dark:border-zinc-700',
  grid2: 'grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6',
  colSide: 'lg:col-span-4 flex flex-col gap-4 md:gap-5',
  colMain: 'lg:col-span-8 flex flex-col gap-4 md:gap-5',
  dropZone: 'drop-zone border-2 border-dashed border-slate-300 dark:border-zinc-700 rounded-[20px] md:rounded-[24px] p-6 md:p-8 text-center cursor-pointer flex flex-col items-center justify-center gap-2 hover:border-violet-500 hover:bg-slate-50 dark:hover:bg-dark-surface bg-white/50 dark:bg-transparent transition-colors',
};

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Заголовок розділу в стилі шапки застосунку. */
export function sectionHeader({ icon, title, subtitle, badge }) {
  return `
    <div class="flex items-center gap-3 mb-4 md:mb-6">
      <div class="w-10 h-10 md:w-12 md:h-12 rounded-xl md:rounded-2xl bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center shadow-glow shrink-0">
        <i data-lucide="${escapeHtml(icon)}" class="text-white w-5 h-5 md:w-6 md:h-6"></i>
      </div>
      <div class="min-w-0">
        <h2 class="text-lg md:text-2xl font-bold tracking-tight text-slate-900 dark:text-zinc-100 flex items-center gap-2 flex-wrap">${escapeHtml(title)}${badge ? `<span class="${cls.badgeInfo}">${escapeHtml(badge)}</span>` : ''}</h2>
        ${subtitle ? `<p class="text-xs md:text-sm text-slate-500 dark:text-zinc-400">${escapeHtml(subtitle)}</p>` : ''}
      </div>
    </div>`;
}

export function refreshIcons() {
  try { if (window.lucide) window.lucide.createIcons(); } catch (e) { /* іконки не критичні */ }
}

/** Тост через існуючу систему сповіщень застосунку (текст екранується). */
export function toast(message, type = 'info') {
  const safe = escapeHtml(message);
  if (typeof window.showToast === 'function') window.showToast(safe, type === 'warning' || type === 'error' ? 'warning' : 'success');
  else console.log('[toast]', message);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e2) {
      return false;
    }
  }
}

export function downloadBlob(blob, filename) {
  if (typeof window.saveAs === 'function') return window.saveAs(blob, filename);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.style.display = 'none';
  document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
}

export function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
  // BOM для коректного відкриття UTF-8 CSV/TXT у Excel/Блокноті
  const needsBom = /csv|plain/.test(mime);
  downloadBlob(new Blob([needsBom ? '﻿' : '', text], { type: mime }), filename);
}

export function formatBytes(n) {
  if (n == null || isNaN(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

export function timestamp() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Прогрес-бар у стилі існуючого (#progressContainer). Повертає {el, set(fraction, text), hide()} */
export function createProgress() {
  const el = document.createElement('div');
  el.className = 'hidden bg-slate-50 dark:bg-dark-bg rounded-xl md:rounded-2xl p-3 md:p-4 border border-slate-200 dark:border-zinc-800';
  el.innerHTML = `
    <div class="flex justify-between text-[10px] md:text-xs font-semibold text-slate-500 dark:text-zinc-500 mb-2 gap-3">
      <span data-role="text" class="truncate">…</span><span data-role="pct">0%</span>
    </div>
    <div class="w-full bg-slate-200 dark:bg-zinc-800 rounded-full h-1.5 overflow-hidden">
      <div data-role="bar" class="bg-gradient-to-r from-violet-500 to-pink-500 h-full transition-all duration-300 rounded-full" style="width:0%"></div>
    </div>`;
  const bar = el.querySelector('[data-role=bar]');
  const txt = el.querySelector('[data-role=text]');
  const pct = el.querySelector('[data-role=pct]');
  return {
    el,
    set(fraction, text) {
      el.classList.remove('hidden');
      const p = Math.max(0, Math.min(1, fraction || 0));
      bar.style.width = `${Math.round(p * 100)}%`;
      pct.textContent = `${Math.round(p * 100)}%`;
      if (text != null) txt.textContent = text;
    },
    hide() { el.classList.add('hidden'); },
  };
}

/** Читання файлу як ImageBitmap/HTMLImageElement з урахуванням EXIF-орієнтації. */
export async function loadImage(fileOrBlob) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(fileOrBlob, { imageOrientation: 'from-image' }); } catch (e) { /* fallback нижче */ }
  }
  const url = URL.createObjectURL(fileOrBlob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Не вдалося закодувати зображення'))), type, quality));
}

export function isDark() { return document.documentElement.classList.contains('dark'); }
