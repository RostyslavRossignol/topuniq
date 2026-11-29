// Сценарії та перевірки покадрового Video Engine (стабілізація відео).
// Фікстури _qa/fixtures/video/frames-360p30.{mp4,webm}: 4 с, 30 кадрів/с, номер кадру — 16-бітний штрихкод угорі,
// біп 1 кГц і білий квадрат на початку кожної секунди. Вихід декодується в браузері (Mediabunny з modules/vendor)
// і перевіряється кадр за кадром: жодного втраченого, повтореного чи переставленого кадру, останній кадр на місці,
// звук закінчується разом з відео.
import fs from 'node:fs';
import path from 'node:path';
import { QA_DIR, setCheck, setValue, setResize, setBorders, setHardUniq } from './lib.mjs';

const chk = (name, ok, detail = '') => ({ name, ok: !!ok, detail: ok ? '' : String(detail) });
const FIX = (n) => path.join(QA_DIR, 'fixtures', 'video', n);
const MP4 = () => FIX('frames-360p30.mp4'), WEBM = () => FIX('frames-360p30.webm');
const SRC_FRAMES = 120;
const copy = (f, i) => ({ name: `clip-${String(i).padStart(2, '0')}${path.extname(f)}`, mimeType: f.endsWith('.webm') ? 'video/webm' : 'video/mp4', buffer: fs.readFileSync(f) });

/** Декодує вихідне відео в сторінці: розмір, тривалості, номери кадрів зі штрихкоду (якщо геометрія не змінювалась). */
export async function analyzeOutput(page, name, { barcode = true } = {}) {
  return page.evaluate(async ([name, barcode]) => {
    const MB = await import('/modules/vendor/mediabunny/mediabunny-1.65.2.min.mjs');
    const input = new MB.Input({ source: new MB.BlobSource(window.generatedBlobs[name]), formats: MB.ALL_FORMATS });
    try {
      const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
      const res = { width: v.displayWidth, height: v.displayHeight, codec: v.codec, vDur: +(await v.computeDuration()).toFixed(3),
        audio: a ? { codec: a.codec, dur: +(await a.computeDuration()).toFixed(3), start: +(await a.getFirstTimestamp()).toFixed(3) } : null, frames: 0, idx: [] };
      const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d', { willReadFrequently: true });
      if (!barcode) { for await (const p of new MB.EncodedPacketSink(v).packets(undefined, undefined, { metadataOnly: true })) res.frames++; return res; }
      for await (const s of new MB.VideoSampleSink(v).samples()) {
        res.frames++;
        if (barcode) {
          s.drawWithFit(x, { fit: 'fill' });
          const d = x.getImageData(0, 1, 64, 1).data; let n = 0, ok = true;
          for (let b = 0; b < 16; b++) { const l = d[(b * 4 + 2) * 4 + 1]; if (l > 170) n |= 1 << b; else if (l > 85) ok = false; }
          res.idx.push(ok ? n : -1);
        }
        s.close();
      }
      return res;
    } finally { input.dispose(); }
  }, [name, barcode]);
}

function frameChecks(a, srcFrames = SRC_FRAMES) {
  const idx = a.idx, bad = idx.filter((n) => n < 0).length;
  let repeats = 0, skips = 0, back = 0;
  for (let i = 1; i < idx.length; i++) { const d = idx[i] - idx[i - 1]; if (d === 0) repeats++; else if (d < 0) back++; else if (d > 1) skips += d - 1; }
  return [
    chk(`Усі ${srcFrames} кадрів джерела у виході`, a.frames === srcFrames && new Set(idx).size === srcFrames, `кадрів ${a.frames}, унікальних ${new Set(idx).size}`),
    chk('Немає повторених («застиглих») кадрів', repeats === 0, repeats),
    chk('Немає пропущених кадрів і порушення порядку', skips === 0 && back === 0 && bad === 0, `пропусків ${skips}, назад ${back}, нечитаних ${bad}`),
    chk('Перший і останній кадри на місці', idx[0] === 0 && idx[idx.length - 1] === srcFrames - 1, `${idx[0]}…${idx[idx.length - 1]}`),
  ];
}
const audioChecks = (a, hasAudio = true) => hasAudio ? [
  chk('Звукова доріжка є', !!a.audio, 'немає'),
  chk('Звук починається з 0 і закінчується разом з відео (±50 мс)', a.audio && Math.abs(a.audio.start) < 0.02 && Math.abs(a.audio.dur - a.vDur) <= 0.05, a.audio ? `start ${a.audio.start}, audio ${a.audio.dur} vs video ${a.vDur}` : '—'),
] : [chk('Відео без звуку не отримує зайвої доріжки', !a.audio, JSON.stringify(a.audio))];
const qcLine = async (page) => {
  const t = await page.$$eval('#galleryGrid [data-v2-video-qc]', (els) => els.map((e) => e.textContent));
  return chk('На картці показано результат перевірки відео', t.length > 0 && t.every((s) => /^перевірено/.test(s)), t.join(' | ') || 'немає рядка');
};

export function scenarios() {
  return [
    { name: 'video2-frames-mp4', files: () => [MP4()], timeout: 90000,
      verify: async (page, r) => { const a = await analyzeOutput(page, r.outputs[0].name); return [...frameChecks(a), ...audioChecks(a), chk('Тривалість 4,0 с', Math.abs(a.vDur - 4) < 0.02, a.vDur), await qcLine(page)]; } },
    { name: 'video2-frames-webm', files: () => [WEBM()], timeout: 90000,
      verify: async (page, r) => { const a = await analyzeOutput(page, r.outputs[0].name); return [...frameChecks(a), ...audioChecks(a)]; } },
    // Фонова вкладка: браузер не малює кадри (requestAnimationFrame не викликається), сторінка прихована
    { name: 'video2-background-no-render', files: () => [MP4()], timeout: 120000, setup: async (page) => {
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        window.requestAnimationFrame = () => 0; // як у фоновій вкладці: жодного кадру відмальовування
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }, verify: async (page, r) => { const a = await analyzeOutput(page, r.outputs[0].name); return [...frameChecks(a), ...audioChecks(a)]; } },
    // Заморожування сторінки браузером (Page Lifecycle «frozen») посеред обробки і відновлення
    { name: 'video2-freeze-resume', files: () => [MP4(), WEBM()], timeout: 120000, during: async (page, ctx) => {
      const cdp = await ctx.newCDPSession(page);
      await page.waitForFunction(() => /Рендеримо відео/.test(document.getElementById('progressText').textContent), null, { timeout: 30000 });
      await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
      await new Promise((r) => setTimeout(r, 4000));
      await cdp.send('Page.setWebLifecycleState', { state: 'active' });
      await cdp.detach();
    }, verify: async (page, r) => {
      const out = [];
      for (const o of r.outputs) { const a = await analyzeOutput(page, o.name); out.push(...frameChecks(a).map((c) => ({ ...c, name: `${o.name}: ${c.name}` })), ...audioChecks(a)); }
      return out;
    } },
    // Повільний комп'ютер: процесор ×6
    { name: 'video2-cpu-throttle', files: () => [MP4()], timeout: 180000, during: async (page, ctx) => {
      const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 }); page.__cdp = cdp;
    }, verify: async (page, r) => { if (page.__cdp) await page.__cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); const a = await analyzeOutput(page, r.outputs[0].name); return [...frameChecks(a), ...audioChecks(a)]; } },
    // Пакети: кожне наступне відео — у чистому стані; пошкоджений файл не зупиняє чергу
    ...[2, 5, 10].map((n) => ({
      name: `video2-batch-${n}`, timeout: 60000 + n * 20000,
      files: () => Array.from({ length: n }, (_, i) => copy(i % 2 ? WEBM() : MP4(), i + 1)).concat(n === 5 ? [{ name: 'broken-in-queue.mp4', mimeType: 'video/mp4', buffer: fs.readFileSync(MP4()).subarray(0, 40000) }] : []),
      expectCards: n,
      setup: async (page) => page.evaluate(() => { window.__qaToasts = []; new MutationObserver(() => document.querySelectorAll('#toastContainer > div').forEach((d) => { const t = d.innerText.trim(); if (t && !window.__qaToasts.includes(t)) window.__qaToasts.push(t); })).observe(document.getElementById('toastContainer'), { childList: true, subtree: true }); }),
      verify: async (page, r) => {
        const out = [chk(`Оброблено ${n} відео з ${n}`, r.outputs.length === n, r.outputs.length)];
        let allExact = true, details = [];
        for (const o of r.outputs) {
          const a = await analyzeOutput(page, o.name);
          const fails = [...frameChecks(a), ...audioChecks(a)].filter((c) => !c.ok);
          if (fails.length) { allExact = false; details.push(`${o.name}: ${fails.map((f) => f.name + ' (' + f.detail + ')').join('; ')}`); }
        }
        out.push(chk('Кожне відео пакета — кадр у кадр зі звуком (стан не переноситься між файлами)', allExact, details.join(' || ')));
        if (n === 5) {
          const toasts = await page.evaluate(() => (window.__qaToasts || []).join(' '));
          out.push(chk('Пошкоджений файл у черзі пропущено з поясненням', /broken-in-queue\.mp4/.test(toasts), toasts.slice(0, 200)));
        }
        if (r.heapAfterMB != null) out.push(chk('Пам\'ять JS після пакета < 400 MB', r.heapAfterMB < 400, r.heapAfterMB));
        return out;
      },
    })),
    // Фінальна заставка: тривалість, звук до кінця, перехід без втрати останніх кадрів
    { name: 'video2-endslate', files: () => [MP4()], timeout: 120000, setup: async (page) => {
      await setCheck(page, 'enableEndSlate', true);
      await setValue(page, 'endSlateDuration', '15');
      await setValue(page, 'endSlateType', 'preset-ocean');
    }, verify: async (page, r) => {
      const a = await analyzeOutput(page, r.outputs[0].name);
      const src = { ...a, idx: a.idx.slice(0, SRC_FRAMES), frames: SRC_FRAMES };
      return [
        chk('Тривалість = відео 4 с + заставка 15 с', Math.abs(a.vDur - 19) < 0.05, a.vDur),
        chk('Кадрів заставки 450 (15 с × 30)', a.frames - SRC_FRAMES === 450, a.frames - SRC_FRAMES),
        ...frameChecks(src),
        ...audioChecks(a),
      ];
    } },
    // Непідтримуваний кодек (ProRes: браузер грає лише звук) — зрозуміле повідомлення, черга не висить
    { name: 'video2-unsupported-codec', files: () => [{ name: 'prores.mov', mimeType: 'application/octet-stream', buffer: fs.readFileSync(FIX('unsupported-prores.mov')) }, copy(MP4(), 1)],
      expectCards: 1, timeout: 90000,
      setup: async (page) => page.evaluate(() => { window.__qaToasts = []; new MutationObserver(() => document.querySelectorAll('#toastContainer > div').forEach((d) => { const t = d.innerText.trim(); if (t && !window.__qaToasts.includes(t)) window.__qaToasts.push(t); })).observe(document.getElementById('toastContainer'), { childList: true, subtree: true }); }),
      verify: async (page, r) => {
        const toasts = await page.evaluate(() => (window.__qaToasts || []).join(' '));
        return [
          chk('MOV з типом application/octet-stream прийнято як відео', r.inputCount === 2, r.inputCount),
          chk('Пояснення українською з порадою (MP4/H.264)', /prores\.mov[^;]*prores[^;]*MP4 \(H\.264\)/i.test(toasts), toasts.slice(0, 200)),
          chk('Наступне відео в черзі оброблено', r.outputs.length === 1, r.outputs.length),
        ];
      } },
    // Браузер без WebCodecs → запасний двигун MediaRecorder; результат теж проходить контроль якості
    { name: 'video2-fallback-mediarecorder', files: () => [MP4()], timeout: 120000, setup: async (page) => {
      await page.evaluate(() => { window.VideoEncoder = undefined; });
    }, verify: async (page, r) => {
      const a = await analyzeOutput(page, r.outputs[0].name, { barcode: false });
      return [chk('Запасний режим створив відео ~4 с', Math.abs(a.vDur - 4) < 0.4, a.vDur), chk('Звук записано', !!a.audio, 'немає'), await qcLine(page)];
    } },
    // Усі ефекти відео разом (розмір, фон, рамка, хард-унікалізація) — результат проходить перевірку
    { name: 'video2-effects', files: () => [MP4()], timeout: 120000, setup: async (page) => {
      await setResize(page, '1080x1920', 'blur');
      await setBorders(page, [{ width: 12, shape: 'straight', color: '#ec4899' }]);
      await setHardUniq(page, { uniqRotate: true, uniqZoom: true, uniqColor: true, uniqGrain: true, uniqVignette: true });
    }, verify: async (page, r) => {
      const a = await analyzeOutput(page, r.outputs[0].name, { barcode: false });
      return [chk('Кадрів 120 (ефекти не гублять кадри)', a.frames === SRC_FRAMES, a.frames), ...audioChecks(a), await qcLine(page)];
    } },
  ];
}
