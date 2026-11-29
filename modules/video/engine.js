// TopUniq 2.0 — Video Engine: покадрова обробка відео через WebCodecs.
//
// Чому так: попередній двигун грав <video> у реальному часі, малював кадри через requestAnimationFrame
// і записував canvas.captureStream() у MediaRecorder. Коли браузер пригальмовує або зупиняє відмальовування
// (фонова вкладка, згорнуте вікно, перевантажений процесор), відео й звук продовжували йти, а кадри — ні:
// у файлі застигала картинка під звук. Тут кожен кадр декодується з файлу за його власною часовою міткою,
// проходить ті самі ефекти (рендерер з index.html) і кодується з тією самою міткою. Реальний час і частота
// оновлення екрана на результат не впливають: якщо браузер призупинить вкладку, обробка просто зачекає.
//
// Демультиплексування, кодування й збирання MP4/WebM — бібліотека Mediabunny (MPL-2.0, modules/vendor/mediabunny),
// завантажується лише під час обробки відео. Нічого не надсилається на сервери.

const MB_URL = new URL('../vendor/mediabunny/mediabunny-1.65.2.min.mjs', import.meta.url).href;
let mbPromise = null;
export const loadMediabunny = () => (mbPromise ??= import(MB_URL).catch((e) => { mbPromise = null; throw e; }));

/** Помилка двигуна. fallback=true — можна спробувати запасний двигун (MediaRecorder). */
export class VideoEngineError extends Error {
  constructor(code, message, { fallback = false, details = null } = {}) {
    super(message);
    this.name = 'VideoEngineError'; this.code = code; this.fallback = fallback; this.details = details;
  }
}

export const isSupported = () => typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function'
  && typeof VideoFrame === 'function' && typeof AudioDecoder === 'function' && typeof AudioEncoder === 'function';

const SLATE_FPS = 30;          // фінальна заставка — 30 кадрів/с, як і раніше
const MAX_FPS = 60;            // джерела 120/240 кадрів/с проріджуються до 60
const QC_POINTS = 24;          // контрольні точки для перевірки «застиглих» кадрів
const STALL_MS = 120000;       // 2 хв без жодного кадру при видимій вкладці — вважаємо, що декодер завис

/**
 * Обробляє відео.
 * @param {File} file
 * @param {object} settings — налаштування з index.html (ті самі, що й для зображень)
 * @param {object} hooks — createRenderer(settings, w, h, paintFirst) → {canvas,width,height,drawFrame(paint),drawEndSlate()},
 *                          onProgress(fraction), onNotice(text)
 * @returns {Promise<{blob, extension, video: object}>}
 */
export async function processVideo(file, settings, hooks, attempt = 1) {
  if (!isSupported()) throw new VideoEngineError('no-webcodecs', 'Браузер не підтримує WebCodecs', { fallback: true });
  let MB;
  try { MB = await loadMediabunny(); } catch (e) { throw new VideoEngineError('lib', 'Не вдалося завантажити модуль відео', { fallback: true }); }

  const job = new Job(MB, file, settings, hooks, attempt);
  const release = await holdLock();
  try {
    const out = await job.run();
    const qc = await (await import('./qc.js')).verifyOutput(MB, out.blob, out.expect);
    out.video.qc = qc;
    if (!qc.ok) {
      if (attempt < 2) {
        hooks.onNotice?.('Контроль якості виявив проблему — обробляємо файл повторно…');
        return processVideo(file, settings, hooks, attempt + 1);
      }
      throw new VideoEngineError('qc', 'Результат не пройшов перевірку: ' + qc.problems.join('; '), { details: qc });
    }
    return out;
  } finally {
    job.dispose();
    release();
  }
}

// Web Lock на час обробки: сигнал браузеру, що сторінка виконує важливу роботу (менше шансів, що вкладку заморозять)
async function holdLock() {
  if (!navigator.locks || !navigator.locks.request) return () => {};
  let release;
  const held = new Promise((r) => { release = r; });
  navigator.locks.request('topuniq-video-processing', { mode: 'shared' }, () => held).catch(() => {});
  return () => release();
}

class Job {
  constructor(MB, file, settings, hooks, attempt) {
    Object.assign(this, { MB, file, settings, hooks, attempt });
    this.input = null; this.output = null; this.firstSample = null; this.renderer = null; this.encodeCanvas = null;
    this.lastProgressAt = performance.now(); this.frozenEvents = 0; this.hiddenMs = 0; this.hiddenSince = null;
    this.onVisibility = () => {
      if (document.visibilityState === 'hidden') this.hiddenSince = performance.now();
      else { if (this.hiddenSince != null) this.hiddenMs += performance.now() - this.hiddenSince; this.hiddenSince = null; this.lastProgressAt = performance.now(); }
    };
    this.onFreeze = () => { this.frozenEvents++; };
    this.onResume = () => { this.lastProgressAt = performance.now(); };
  }

  async run() {
    const { MB, file, settings, hooks } = this;
    const t0Wall = performance.now();
    if (document.visibilityState === 'hidden') this.hiddenSince = t0Wall;
    document.addEventListener('visibilitychange', this.onVisibility);
    document.addEventListener('freeze', this.onFreeze);
    document.addEventListener('resume', this.onResume);

    // ---------- Вхід ----------
    this.input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
    let vTrack, aTrack;
    try {
      await this.input.getFormat();
      vTrack = await this.input.getPrimaryVideoTrack();
      aTrack = await this.input.getPrimaryAudioTrack();
    } catch (e) {
      const ext = (file.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
      throw new VideoEngineError('unreadable', `Не вдалося відкрити ${ext || 'файл'}: файл пошкоджений або формат не підтримується браузером (підходять MP4, MOV, WebM, MKV)`, { fallback: true });
    }
    if (!vTrack) {
      if (aTrack) throw new VideoEngineError('no-video', 'У файлі лише звук — немає відеодоріжки');
      throw new VideoEngineError('unreadable', 'Файл пошкоджений або обрізаний: не знайдено жодної доріжки', { fallback: true });
    }
    if (!(await vTrack.canDecode())) {
      throw new VideoEngineError('codec', `Браузер не може декодувати відеокодек ${vTrack.codec || 'невідомий'}. Збережіть відео у MP4 (H.264) або WebM (VP9) і спробуйте ще раз`, { fallback: true });
    }
    let audioOk = false;
    if (aTrack) {
      audioOk = await aTrack.canDecode();
      // Звук є, але WebCodecs його не декодує — запасний двигун збереже звук через Web Audio
      if (!audioOk) throw new VideoEngineError('audio-codec', `Браузер не може декодувати аудіокодек ${aTrack.codec || 'невідомий'}. Збережіть відео зі звуком AAC або Opus`, { fallback: true });
    }

    const t0 = await vTrack.getFirstTimestamp();                  // початок відеоряду → 0 у вихідному файлі
    const videoEnd = Math.max(0.04, (await vTrack.computeDuration()) - t0);
    const stats = await vTrack.computePacketStats(120).catch(() => null);
    const srcFps = stats && stats.averagePacketRate > 0 ? stats.averagePacketRate : 30;
    const slate = settings.endSlateEnabled ? Math.max(0, +settings.endSlateDuration || 0) : 0;
    const total = videoEnd + slate;

    // ---------- Перший кадр → рендерер (фон, оверлеї, параметри «Хард-унікалізації» — як і раніше, з першого кадру) ----------
    const vSink = new MB.VideoSampleSink(vTrack);
    this.frames = vSink.samples();
    let first;
    do {
      const n = await this.frames.next();
      if (n.done) throw new VideoEngineError('empty', 'У відео немає кадрів, які можна декодувати', { fallback: true });
      first = n.value;
      if (first.timestamp + (first.duration || 0) - t0 <= 0 && first.timestamp < t0) { first.close(); first = null; }
    } while (!first);
    this.firstSample = first;
    const srcW = first.displayWidth, srcH = first.displayHeight;
    this.renderer = hooks.createRenderer(settings, srcW, srcH, (c) => first.drawWithFit(c, { fit: 'fill' }));
    const W = this.renderer.width, H = this.renderer.height;
    // H.264/VP9 потребують парних розмірів (4:2:0) — непарний край обрізаємо на 1 px
    const encW = W - (W % 2), encH = H - (H % 2);
    if (encW < 2 || encH < 2) throw new VideoEngineError('size', 'Задуже малий розмір кадру');
    if (encW !== W || encH !== H) {
      this.encodeCanvas = document.createElement('canvas'); this.encodeCanvas.width = encW; this.encodeCanvas.height = encH;
      this.encodeCtx = this.encodeCanvas.getContext('2d');
    } else this.encodeCanvas = this.renderer.canvas;

    // ---------- Вихід: MP4 (H.264 + AAC) там, де браузер уміє, інакше WebM (VP9/VP8 + Opus) ----------
    const bitrate = settings.quality === 1.0 ? 7500000 : Math.round(5000000 * (settings.quality || 0.8)); // як у попередньому двигуні
    const outFps = Math.min(MAX_FPS, Math.round(srcFps) || 30);
    let vCodec = null, container = 'mp4';
    for (const [c, cont] of [['avc', 'mp4'], ['vp9', 'webm'], ['vp8', 'webm'], ['av1', 'webm']]) {
      if (await MB.canEncodeVideo(c, { width: encW, height: encH, bitrate, frameRate: outFps }).catch(() => false)) { vCodec = c; container = cont; break; }
    }
    if (!vCodec) throw new VideoEngineError('encoder', `Браузер не може закодувати відео ${encW}×${encH}`, { fallback: true });

    let aCodec = null, aRate = 48000, aCh = 2;
    if (audioOk) {
      aCh = Math.min(2, aTrack.numberOfChannels || 2);
      aRate = [44100, 48000].includes(aTrack.sampleRate) ? aTrack.sampleRate : 48000;
      const prefs = container === 'mp4' ? ['aac', 'opus'] : ['opus'];
      for (const c of prefs) {
        const rate = c === 'opus' ? 48000 : aRate;
        if (await MB.canEncodeAudio(c, { numberOfChannels: aCh, sampleRate: rate, bitrate: aCh > 1 ? 160000 : 96000 }).catch(() => false)) { aCodec = c; aRate = rate; break; }
      }
      if (!aCodec) throw new VideoEngineError('audio-encoder', 'Браузер не може закодувати звук', { fallback: true });
    }

    const target = new MB.BufferTarget();
    const format = container === 'mp4' ? new MB.Mp4OutputFormat({ fastStart: 'in-memory' }) : new MB.WebMOutputFormat();
    this.output = new MB.Output({ format, target });
    const hw = this.attempt > 1 ? 'prefer-software' : 'no-preference';
    const vSource = new MB.CanvasSource(this.encodeCanvas, { codec: vCodec, bitrate, keyFrameInterval: 2, latencyMode: 'quality', hardwareAcceleration: hw });
    // Без підказки frameRate: вона «прилипає» мітки до сітки й зливає кадри відео зі змінною частотою (VFR)
    this.output.addVideoTrack(vSource);
    let aSource = null;
    if (aCodec) {
      aSource = new MB.AudioSampleSource({ codec: aCodec, bitrate: aCh > 1 ? 160000 : 96000, transform: { sampleRate: aRate, numberOfChannels: aCh } });
      this.output.addAudioTrack(aSource);
    }
    await this.output.start();

    // ---------- Звук: декодуємо → обрізаємо до відеоряду → тиша під заставку → кодуємо ----------
    let audioWritten = 0, audioGaps = 0;
    if (aSource) {
      const r = await this.writeAudio(aTrack, aSource, t0, videoEnd, total, aRate, aCh);
      audioWritten = r.written; audioGaps = r.gaps;
    }

    // ---------- Відео: кадр за кадром за часовими мітками джерела ----------
    const qcPoints = Array.from({ length: QC_POINTS }, (_, i) => (videoEnd * (i + 0.5)) / QC_POINTS);
    const thumbs = []; let nextQc = 0;
    let lastTs = -1, frameCount = 0, skipped = 0, lastEnd = 0, lastUi = 0, maxStep = 0;
    const minStep = 1 / MAX_FPS - 1e-4;
    const stall = this.watchdog();
    try {
      let sample = first; this.firstSample = null;
      while (sample) {
        const ts = sample.timestamp - t0;
        const dur = sample.duration > 0 ? sample.duration : 1 / (srcFps || 30);
        if (ts >= 0 && ts < videoEnd + 1e-3 && ts - lastTs >= minStep) {
          this.renderer.drawFrame((c) => sample.drawWithFit(c, { fit: 'fill' }));
          if (this.encodeCanvas !== this.renderer.canvas) this.encodeCtx.drawImage(this.renderer.canvas, 0, 0);
          while (nextQc < qcPoints.length && qcPoints[nextQc] < ts + dur) { thumbs.push({ t: qcPoints[nextQc], at: ts, src: thumbOf(sample) }); nextQc++; }
          await vSource.add(ts, dur);
          if (lastTs >= 0) maxStep = Math.max(maxStep, ts - lastTs);
          lastTs = ts; lastEnd = ts + dur; frameCount++;
        } else skipped++;
        sample.close();
        this.lastProgressAt = performance.now();
        if (this.lastProgressAt - lastUi > 200) { lastUi = this.lastProgressAt; hooks.onProgress?.(Math.max(0, Math.min(1, (lastTs + 0.001) / total))); }
        const n = await Promise.race([this.frames.next(), stall.promise]);
        sample = n.done ? null : n.value;
      }
    } finally { stall.stop(); }
    if (!frameCount) throw new VideoEngineError('empty', 'Не вдалося декодувати жодного кадру', { fallback: true });

    // ---------- Фінальна заставка ----------
    let slateFrames = 0;
    if (slate > 0) {
      const n = Math.round(slate * SLATE_FPS);
      for (let i = 0; i < n; i++) {
        this.renderer.drawEndSlate();
        if (this.encodeCanvas !== this.renderer.canvas) this.encodeCtx.drawImage(this.renderer.canvas, 0, 0);
        await vSource.add(lastEnd + i / SLATE_FPS, 1 / SLATE_FPS);
        slateFrames++;
        if (i % 15 === 0) hooks.onProgress?.(Math.min(1, (lastEnd + i / SLATE_FPS) / total));
      }
    }

    vSource.close(); if (aSource) aSource.close();
    await this.output.finalize();
    hooks.onProgress?.(1);
    const mime = container === 'mp4' ? 'video/mp4' : 'video/webm';
    const blob = new Blob([target.buffer], { type: mime });
    const outEnd = lastEnd + (slate > 0 ? slateFrames / SLATE_FPS : 0);
    if (this.hiddenSince != null) { this.hiddenMs += performance.now() - this.hiddenSince; this.hiddenSince = performance.now(); }
    return {
      blob, extension: container === 'mp4' ? '.mp4' : '.webm',
      expect: { width: encW, height: encH, duration: outEnd, videoEnd: lastEnd, frames: frameCount + slateFrames, hasAudio: !!aSource,
        thumbs, slate, codec: vCodec, maxStep: Math.max(maxStep, 1 / SLATE_FPS) },
      video: {
        engine: 'webcodecs', codec: vCodec, audioCodec: aCodec, container, width: encW, height: encH,
        sourceDuration: +videoEnd.toFixed(3), outputDuration: +outEnd.toFixed(3), frames: frameCount, skipped, slateFrames,
        fps: +(frameCount / Math.max(lastEnd, 0.001)).toFixed(2), audio: aSource ? { rate: aRate, channels: aCh, written: +audioWritten.toFixed(3), gapsFilled: audioGaps } : null,
        wallSeconds: +((performance.now() - t0Wall) / 1000).toFixed(1), hiddenSeconds: +(this.hiddenMs / 1000).toFixed(1), frozenEvents: this.frozenEvents, attempt: this.attempt,
      },
    };
  }

  // Звук: зсуваємо до початку відеоряду, обрізаємо за його кінцем, дірки заповнюємо тишею, у кінці — тиша під заставку
  async writeAudio(aTrack, aSource, t0, videoEnd, total, rate, ch) {
    const { MB } = this;
    const sink = new MB.AudioSampleSink(aTrack);
    let written = 0, gaps = 0;
    const silence = async (from, to) => {
      for (let t = from; t < to - 1e-6;) {
        const frames = Math.max(1, Math.round(Math.min(1, to - t) * rate));
        const quiet = new MB.AudioSample({ data: new Float32Array(frames * ch), format: 'f32-planar', numberOfChannels: ch, sampleRate: rate, timestamp: t });
        try { await aSource.add(quiet); } finally { quiet.close(); }
        t += frames / rate;
      }
    };
    for await (const raw of sink.samples()) {
      let s = raw;
      try {
        const start = s.timestamp - t0, end = start + s.duration;
        if (end <= written + 1e-4) continue;                    // до початку відео або перекриття
        if (start >= videoEnd) break;
        let cutFront = Math.max(0, written - start);            // перекриття з уже записаним
        if (start < 0) cutFront = Math.max(cutFront, -start);
        const fr = s.numberOfFrames, sr = s.sampleRate;
        let a = Math.min(fr, Math.round(cutFront * sr)), b = fr;
        if (end > videoEnd) b = Math.max(a, Math.min(fr, Math.round((videoEnd - start) * sr)));
        if (b - a <= 0) continue;
        const sStart = start + a / sr;
        if (sStart > written + 0.005) { await silence(written, sStart); gaps++; }
        let piece = (a > 0 || b < fr) ? s.trim(a, b) : s.clone();
        const fadeOut = end > videoEnd;                         // м'яке завершення на межі обрізання (без клацання)
        if (fadeOut) piece = fadeTail(MB, piece, 0.015);
        piece.setTimestamp(sStart);
        await aSource.add(piece);
        written = sStart + (b - a) / sr;
        piece.close();
        if (fadeOut) break;
      } finally { s.close(); }
    }
    if (written < total - 1e-3) await silence(written, total);  // звук коротший за відео + тиша фінальної заставки
    return { written: Math.min(written, videoEnd), gaps };
  }

  // Якщо видима вкладка 2 хв не отримує кадрів — декодер завис; у фоні/при заморожуванні не спрацьовує
  watchdog() {
    let timer = null, reject;
    const promise = new Promise((_, r) => { reject = r; });
    promise.catch(() => {});
    timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (performance.now() - this.lastProgressAt > STALL_MS) {
        clearInterval(timer);
        reject(new VideoEngineError('stall', 'Декодування відео зупинилось і не відновилося'));
      }
    }, 5000);
    return { promise, stop: () => clearInterval(timer) };
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibility);
    document.removeEventListener('freeze', this.onFreeze);
    document.removeEventListener('resume', this.onResume);
    try { this.firstSample && this.firstSample.close(); } catch (e) { /* уже закрито */ }
    try { this.frames && this.frames.return && this.frames.return(); } catch (e) { /* ітератор уже завершено */ }
    if (this.output && !['finalized', 'canceled'].includes(this.output.state)) this.output.cancel().catch(() => {});
    try { this.input && this.input.dispose(); } catch (e) { /* уже звільнено */ }
    if (this.renderer && this.renderer.dispose) this.renderer.dispose();
    if (this.encodeCanvas && this.renderer && this.encodeCanvas !== this.renderer.canvas) { this.encodeCanvas.width = 0; this.encodeCanvas.height = 0; }
    this.renderer = null; this.encodeCanvas = null; this.input = null; this.output = null; this.frames = null;
  }
}

// 32×18 у відтінках сірого — для порівняння «джерело рухається, а результат ні»
let thumbCanvas = null;
export function thumbOf(sample) {
  thumbCanvas ??= Object.assign(document.createElement('canvas'), { width: 32, height: 18 });
  const c = thumbCanvas.getContext('2d', { willReadFrequently: true });
  sample.drawWithFit(c, { fit: 'fill' });
  const d = c.getImageData(0, 0, 32, 18).data, out = new Uint8Array(32 * 18);
  for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0;
  return out;
}

function fadeTail(MB, sample, seconds) {
  const ch = sample.numberOfChannels, fr = sample.numberOfFrames, sr = sample.sampleRate;
  const data = new Float32Array(fr * ch);
  for (let p = 0; p < ch; p++) sample.copyTo(data.subarray(p * fr, (p + 1) * fr), { planeIndex: p, format: 'f32-planar' });
  const n = Math.min(fr, Math.round(seconds * sr));
  for (let p = 0; p < ch; p++) for (let i = 0; i < n; i++) data[p * fr + fr - n + i] *= 1 - (i + 1) / n;
  const out = new MB.AudioSample({ data, format: 'f32-planar', numberOfChannels: ch, sampleRate: sr, timestamp: sample.timestamp });
  sample.close();
  return out;
}
