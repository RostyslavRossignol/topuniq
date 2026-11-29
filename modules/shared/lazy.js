// TopUniq 2.0 — ліниве підключення бібліотек (лише коли інструмент реально відкрито).

const scripts = new Map();

/** Підключає класичний <script> один раз. Якщо вказано globalName — чекає на появу глобального об'єкта. */
export function loadScript(src, { globalName, timeout = 60000 } = {}) {
  if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
  if (scripts.has(src)) return scripts.get(src);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.crossOrigin = 'anonymous';
    const timer = setTimeout(() => reject(new Error(`Бібліотека не завантажилась вчасно: ${src}`)), timeout);
    s.onload = () => { clearTimeout(timer); resolve(globalName ? window[globalName] : true); };
    s.onerror = () => { clearTimeout(timer); scripts.delete(src); reject(new Error(`Не вдалося завантажити бібліотеку: ${src}`)); };
    document.head.appendChild(s);
  });
  scripts.set(src, p);
  return p;
}

/**
 * Чекає, доки OpenCV.js (підключений у <head> асинхронно) буде готовий.
 * Повертає true/false — сам об'єкт читайте з window.cv.
 * УВАГА: не можна резолвити проміс об'єктом cv — у OpenCV.js 4.8 він «thenable» (має then()),
 * і проміс нескінченно намагається його розгорнути, що вішає вкладку.
 */
export function waitForOpenCV(timeout = 45000) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      if (typeof window.cv !== 'undefined' && window.cv && window.cv.Mat) return resolve(true);
      if (performance.now() - t0 > timeout) return resolve(false);
      setTimeout(tick, 200);
    };
    tick();
  });
}

/** Обмежувач паралельності: runLimited(items, 3, async (item, i) => ...) */
export async function runLimited(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      try { results[i] = { ok: true, value: await worker(items[i], i) }; } catch (error) { results[i] = { ok: false, error }; }
    }
  });
  await Promise.all(runners);
  return results;
}

/** Дає браузеру перемалювати інтерфейс між важкими кроками. */
export function yieldToUi() {
  return new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => setTimeout(r, 0)) : setTimeout(r, 0)));
}
