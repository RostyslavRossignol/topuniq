// TopUniq 2.0 — контроль якості відео перед тим, як показати результат як успішний.
// Відкриває готовий файл так само, як його відкриє програвач, і перевіряє: контейнер, відео- та аудіодоріжки,
// розмір, тривалість, часові мітки (без розривів і повторів), відповідність кількості кадрів, синхронність
// кінця звуку й відео, а також «застиглі» кадри: якщо в джерелі між контрольними точками є рух, а в результаті
// картинка не змінюється — файл вважається пошкодженим. Статичні сцени й фінальна заставка помилкою не є:
// порівнюється саме зміна джерела, а заставка в перевірку руху не входить.
import { thumbOf } from './engine.js';

export async function verifyOutput(MB, blob, expect) {
  const problems = [], info = {};
  const input = new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS });
  try {
    try { info.format = (await input.getFormat()).name; } catch (e) { return fail('файл не відкривається як відео'); }
    const v = await input.getPrimaryVideoTrack();
    if (!v) return fail('немає відеодоріжки');
    info.width = v.displayWidth; info.height = v.displayHeight;
    if (expect.width && (v.displayWidth !== expect.width || v.displayHeight !== expect.height)) {
      problems.push(`розмір ${v.displayWidth}×${v.displayHeight} замість ${expect.width}×${expect.height}`);
    }
    // Запасний режим працює саме там, де WebCodecs недоступні, — там перевірку декодування пропускаємо
    if (!expect.skipDecode && !(await v.canDecode())) problems.push('відеодоріжку не можна декодувати');

    // Часові мітки всіх кадрів (лише метадані, без декодування)
    const sink = new MB.EncodedPacketSink(v);
    const ts = [];
    for await (const p of sink.packets(undefined, undefined, { metadataOnly: true })) ts.push(p.timestamp);
    ts.sort((a, b) => a - b);
    info.frames = ts.length;
    const vEnd = await v.computeDuration();
    info.duration = +vEnd.toFixed(3);
    if (!ts.length) return fail('у відео немає кадрів');
    if (Math.abs(ts[0]) > 0.05) problems.push(`відео починається з ${ts[0].toFixed(2)} с`);
    let maxGap = 0, dup = 0;
    for (let i = 1; i < ts.length; i++) { const g = ts[i] - ts[i - 1]; if (g > maxGap) maxGap = g; if (g < 1e-6) dup++; }
    info.maxGap = +maxGap.toFixed(3);
    const allowedGap = Math.max(0.12, (expect.maxStep || 0) + 0.02);
    if (maxGap > allowedGap) problems.push(`розрив відеоряду ${maxGap.toFixed(2)} с`);
    if (dup) problems.push(`кадрів з однаковою міткою часу: ${dup}`);
    if (expect.frames && Math.abs(ts.length - expect.frames) > 1) problems.push(`кадрів ${ts.length} замість ${expect.frames}`);
    if (expect.duration && Math.abs(vEnd - expect.duration) > (expect.durationTolerance || 0.1)) problems.push(`тривалість ${vEnd.toFixed(2)} с замість ${expect.duration.toFixed(2)} с`);

    // Звук: є, якщо був у джерелі; закінчується разом з відео
    const a = await input.getPrimaryAudioTrack();
    info.audio = !!a;
    if (expect.hasAudio && !a) problems.push('немає звукової доріжки');
    if (a) {
      if (!expect.skipDecode && !(await a.canDecode())) problems.push('звук не можна декодувати');
      const aStart = await a.getFirstTimestamp(), aEnd = await a.computeDuration();
      info.audioDuration = +aEnd.toFixed(3);
      info.avEndDiffMs = Math.round((aEnd - vEnd) * 1000);
      if (Math.abs(aStart) > 0.05) problems.push(`звук починається з ${aStart.toFixed(2)} с`);
      if (Math.abs(aEnd - vEnd) > (expect.avTolerance || 0.1)) problems.push(`звук і відео закінчуються по-різному (${info.avEndDiffMs} мс)`);
    }

    // «Застиглі» кадри: результат у контрольних точках декодується й порівнюється з рухом у джерелі
    const thumbs = (expect.thumbs || []).filter((p) => p.t < (expect.videoEnd || Infinity));
    if (thumbs.length >= 3) {
      const vs = new MB.VideoSampleSink(v);
      const outThumbs = [];
      for await (const s of vs.samplesAtTimestamps(thumbs.map((p) => p.at + 1e-4))) {
        outThumbs.push(s ? thumbOf(s) : null);
        if (s) s.close();
      }
      let suspicious = 0, worstRun = 0, run = 0;
      for (let i = 1; i < thumbs.length; i++) {
        if (!outThumbs[i] || !outThumbs[i - 1]) { problems.push('кадр у контрольній точці не декодується'); break; }
        const srcMove = diff(thumbs[i].src, thumbs[i - 1].src), outMove = diff(outThumbs[i], outThumbs[i - 1]);
        if (srcMove > 3 && outMove < srcMove * 0.08) { suspicious++; run++; worstRun = Math.max(worstRun, run); } else run = 0;
      }
      info.motionChecks = thumbs.length - 1; info.frozenChecks = suspicious;
      if (worstRun >= 2 || suspicious > Math.max(2, thumbs.length * 0.15)) problems.push(`картинка застигає, хоча в джерелі є рух (${suspicious} з ${thumbs.length - 1} точок)`);
    }
  } catch (e) {
    problems.push('помилка перевірки: ' + ((e && e.message) || e));
  } finally {
    input.dispose();
  }
  return { ok: problems.length === 0, problems, info };

  function fail(msg) { input.dispose(); return { ok: false, problems: [msg], info }; }
}

function diff(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}
