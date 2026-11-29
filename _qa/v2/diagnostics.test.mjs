// Тест розділу «Діагностика креативу» (TopUniq 2.0).
// Запуск: cd _qa && node v2-run.mjs --only diagnostics [--no-shots]
//
// Фікстури (генеруються один раз у _qa/fixtures/v2/, якщо їх немає):
//   diag-exif.jpg   — JPEG з EXIF (GPS, серійні номери, власник, Copyright, мініатюра IFD1) + XMP (dc:creator, dc:rights,
//                     DigitalSourceType=trainedAlgorithmicMedia, контакти Ci*, xmpMM:History). TIFF-байти зібрано вручну.
//   diag-alpha.png  — 400×200 PNG: 50% повністю прозорих, 25% напівпрозорих (α=128), 25% непрозорих пікселів.
//   diag-c2pa.jpg   — JPEG з мінімальним «фейковим» C2PA-маніфестом у APP11/JUMBF (лише структура, без справжнього підпису),
//                     хеш c2pa.hash.data — коректний SHA-256 файлу без APP11.
//   diag-ocr.png    — 1200×628 з великим текстом «TOPUNIQ 2025».
//   diag-blur.png   — пейзаж L, злегка розмитий (для SSIM < 1).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ---------------------------------------------------------------- TIFF/EXIF (little-endian)
const T = { BYTE: 1, ASCII: 2, SHORT: 3, LONG: 4, RATIONAL: 5, UNDEFINED: 7 };
const asciiVal = (s) => ({ type: T.ASCII, count: Buffer.byteLength(s, 'latin1') + 1, data: Buffer.from(`${s}\0`, 'latin1') });
const shortVal = (v) => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return { type: T.SHORT, count: 1, data: b }; };
const longVal = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return { type: T.LONG, count: 1, data: b }; };
const rationalVal = (pairs) => { const b = Buffer.alloc(8 * pairs.length); pairs.forEach(([n, d], i) => { b.writeUInt32LE(n, i * 8); b.writeUInt32LE(d, i * 8 + 4); }); return { type: T.RATIONAL, count: pairs.length, data: b }; };
const bytesVal = (arr, type = T.BYTE) => ({ type, count: arr.length, data: Buffer.from(arr) });

function ifdSize(entries) {
  return 2 + entries.length * 12 + 4 + entries.reduce((s, [, v]) => s + (v.data.length > 4 ? v.data.length + (v.data.length & 1) : 0), 0);
}
function buildIfd(entries, offset, next) {
  entries = [...entries].sort((a, z) => a[0] - z[0]);
  const head = Buffer.alloc(2 + entries.length * 12 + 4);
  head.writeUInt16LE(entries.length, 0);
  let dataOff = offset + head.length;
  const blobs = [];
  entries.forEach(([tag, v], i) => {
    const e = 2 + i * 12;
    head.writeUInt16LE(tag, e); head.writeUInt16LE(v.type, e + 2); head.writeUInt32LE(v.count, e + 4);
    if (v.data.length <= 4) v.data.copy(head, e + 8);
    else {
      head.writeUInt32LE(dataOff, e + 8);
      const padded = v.data.length & 1 ? Buffer.concat([v.data, Buffer.alloc(1)]) : v.data;
      blobs.push(padded); dataOff += padded.length;
    }
  });
  head.writeUInt32LE(next, 2 + entries.length * 12);
  return Buffer.concat([head, ...blobs]);
}

function buildExifApp1(thumbJpeg) {
  const ifd0 = [
    [0x010e, asciiVal('QA secret shoot location near home')], // ImageDescription
    [0x010f, asciiVal('TopUniqCam')], [0x0110, asciiVal('QA-1 Pro')], [0x0112, shortVal(1)],
    [0x0131, asciiVal('TopUniq QA Generator 1.0')], [0x0132, asciiVal('2025:01:02 10:00:00')],
    [0x013b, asciiVal('Ivan Testenko')], // Artist
    [0x8298, asciiVal('(c) 2025 TopUniq QA. All rights reserved.')], // Copyright
    [0x8769, longVal(0)], [0x8825, longVal(0)],
  ];
  const exif = [
    [0x9000, bytesVal([0x30, 0x32, 0x33, 0x32], T.UNDEFINED)], // ExifVersion 0232
    [0x9003, asciiVal('2025:01:02 10:00:00')],
    [0xa420, asciiVal('5f2b7c1e9a0d4e3f8b6a1c2d3e4f5a6b')], // ImageUniqueID
    [0xa430, asciiVal('Ivan Testenko')], // CameraOwnerName
    [0xa431, asciiVal('SN-1234567890')], // BodySerialNumber
    [0xa435, asciiVal('LENS-998877')], // LensSerialNumber
  ];
  const gps = [
    [0x0000, bytesVal([2, 3, 0, 0])], [0x0001, asciiVal('N')], [0x0002, rationalVal([[50, 1], [27, 1], [1234, 100]])],
    [0x0003, asciiVal('E')], [0x0004, rationalVal([[30, 1], [31, 1], [2456, 100]])],
  ];
  const ifd1 = [[0x0103, shortVal(6)], [0x0201, longVal(0)], [0x0202, longVal(thumbJpeg.length)]];
  const o0 = 8;
  const oExif = o0 + ifdSize(ifd0);
  const oGps = oExif + ifdSize(exif);
  const o1 = oGps + ifdSize(gps);
  const oThumb = o1 + ifdSize(ifd1);
  ifd0.find((x) => x[0] === 0x8769)[1] = longVal(oExif);
  ifd0.find((x) => x[0] === 0x8825)[1] = longVal(oGps);
  ifd1.find((x) => x[0] === 0x0201)[1] = longVal(oThumb);
  const tiff = Buffer.concat([
    Buffer.from([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]),
    buildIfd(ifd0, o0, o1), buildIfd(exif, oExif, 0), buildIfd(gps, oGps, 0), buildIfd(ifd1, o1, 0), thumbJpeg,
  ]);
  return segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]));
}

function buildXmpApp1() {
  const xmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"
    xmlns:stEvt="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#"
    xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/"
    xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
    xmp:CreatorTool="TopUniq QA Generator"
    xmpMM:DocumentID="xmp.did:0f3e4c2a-qa-doc"
    xmpMM:InstanceID="xmp.iid:7a1b9c-qa-inst"
    Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia">
   <dc:creator><rdf:Seq><rdf:li>Іван Тестенко</rdf:li></rdf:Seq></dc:creator>
   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">© 2025 TopUniq QA</rdf:li></rdf:Alt></dc:rights>
   <Iptc4xmpCore:CreatorContactInfo rdf:parseType="Resource">
    <Iptc4xmpCore:CiEmailWork>qa@example.com</Iptc4xmpCore:CiEmailWork>
    <Iptc4xmpCore:CiTelWork>+380000000000</Iptc4xmpCore:CiTelWork>
   </Iptc4xmpCore:CreatorContactInfo>
   <xmpMM:History><rdf:Seq>
    <rdf:li rdf:parseType="Resource"><stEvt:action>created</stEvt:action><stEvt:softwareAgent>TopUniq QA</stEvt:softwareAgent><stEvt:when>2025-01-02T10:00:00+02:00</stEvt:when></rdf:li>
    <rdf:li rdf:parseType="Resource"><stEvt:action>saved</stEvt:action><stEvt:softwareAgent>Adobe Photoshop 26.0 (Windows)</stEvt:softwareAgent><stEvt:when>2025-01-03T11:30:00+02:00</stEvt:when></rdf:li>
   </rdf:Seq></xmpMM:History>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
  return segment(0xe1, Buffer.concat([Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'latin1'), Buffer.from(xmp, 'utf8')]));
}

function segment(marker, payload) {
  if (payload.length + 2 > 0xffff) throw new Error('Сегмент завеликий');
  const h = Buffer.from([0xff, marker, 0, 0]);
  h.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([h, payload]);
}
/** Позиція вставки нових сегментів: після SOI та APP0 (JFIF). */
function insertPos(jpeg) {
  let p = 2;
  if (jpeg[2] === 0xff && jpeg[3] === 0xe0) p = 4 + jpeg.readUInt16BE(4);
  return p;
}

// ---------------------------------------------------------------- CBOR + JUMBF (мінімальний «фейковий» C2PA)
function cbor(v) {
  const out = [];
  const head = (mt, n) => {
    if (n < 24) out.push((mt << 5) | n);
    else if (n < 256) out.push((mt << 5) | 24, n);
    else if (n < 65536) out.push((mt << 5) | 25, n >> 8, n & 255);
    else out.push((mt << 5) | 26, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255);
  };
  const enc = (x) => {
    if (x === null) out.push(0xf6);
    else if (x === true) out.push(0xf5);
    else if (x === false) out.push(0xf4);
    else if (typeof x === 'number') { if (x >= 0) head(0, x); else head(1, -1 - x); }
    else if (typeof x === 'string') { const b = Buffer.from(x, 'utf8'); head(3, b.length); out.push(...b); }
    else if (x instanceof Uint8Array) { head(2, x.length); out.push(...x); }
    else if (Array.isArray(x)) { head(4, x.length); x.forEach(enc); }
    else if (x instanceof Map) { head(5, x.size); for (const [k, val] of x) { enc(k); enc(val); } }
    else if (x && x.__tag != null) { head(6, x.__tag); enc(x.value); }
    else { const ks = Object.keys(x); head(5, ks.length); for (const k of ks) { enc(k); enc(x[k]); } }
  };
  enc(v);
  return Buffer.from(out);
}
const box = (type, payload) => { const b = Buffer.alloc(8); b.writeUInt32BE(8 + payload.length); b.write(type, 4, 'latin1'); return Buffer.concat([b, payload]); };
const isoUuid = (four) => Buffer.concat([Buffer.from(four, 'latin1'), Buffer.from('00110010800000AA00389B71', 'hex')]);
const jumd = (four, label) => box('jumd', Buffer.concat([isoUuid(four), Buffer.from([0x03]), Buffer.from(`${label}\0`, 'utf8')]));
const jumb = (four, label, ...content) => box('jumb', Buffer.concat([jumd(four, label), ...content]));

export const FAKE_GENERATOR = 'TopUniq-QA/1.0 fake-c2pa/0.0';
function buildC2paJumbf({ exclStart, exclLen, hash }) {
  const actions = jumb('cbor', 'c2pa.actions', box('cbor', cbor({ actions: [
    { action: 'c2pa.created', softwareAgent: 'TopUniq QA Generator', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia' },
    { action: 'c2pa.color_adjustments', softwareAgent: 'TopUniq QA Editor' },
  ] })));
  const cw = jumb('json', 'stds.schema-org.CreativeWork', box('json', Buffer.from(JSON.stringify({ '@context': 'https://schema.org', '@type': 'CreativeWork', author: [{ '@type': 'Person', name: 'QA Bot' }] }))));
  const training = jumb('cbor', 'c2pa.training-mining', box('cbor', cbor({ entries: { 'c2pa.ai_training': { use: 'notAllowed' }, 'c2pa.ai_generative_training': { use: 'notAllowed' }, 'c2pa.data_mining': { use: 'allowed' } } })));
  const hashData = jumb('cbor', 'c2pa.hash.data', box('cbor', cbor({ exclusions: [{ start: exclStart, length: exclLen }], name: 'jumbf manifest', alg: 'sha256', hash, pad: new Uint8Array(0) })));
  const store = jumb('c2as', 'c2pa.assertions', actions, cw, training, hashData);
  const claim = jumb('c2cl', 'c2pa.claim', box('cbor', cbor({
    claim_generator: FAKE_GENERATOR, claim_generator_info: [{ name: 'TopUniq-QA', version: '1.0' }],
    'dc:title': 'diag-c2pa.jpg', 'dc:format': 'image/jpeg', instanceID: 'xmp:iid:00000000-qa00-4000-8000-000000000001',
    signature: 'self#jumbf=c2pa.signature', alg: 'sha256',
    assertions: ['c2pa.actions', 'stds.schema-org.CreativeWork', 'c2pa.training-mining', 'c2pa.hash.data'].map((l) => ({ url: `self#jumbf=c2pa.assertions/${l}`, hash: new Uint8Array(32) })),
  })));
  const cose = cbor({ __tag: 18, value: [cbor(new Map([[1, -7]])), new Map(), null, new Uint8Array(64)] });
  const signature = jumb('c2cs', 'c2pa.signature', box('cbor', cose));
  const manifest = jumb('c2ma', 'urn:uuid:00000000-qa00-4000-8000-000000000001', store, claim, signature);
  return jumb('c2pa', 'c2pa', manifest);
}
function withC2pa(baseJpeg) {
  const p = insertPos(baseJpeg);
  const hash = crypto.createHash('sha256').update(baseJpeg).digest(); // файл без APP11 = базовий JPEG
  let len = 0;
  let seg;
  for (let i = 0; i < 4; i++) {
    const jumbf = buildC2paJumbf({ exclStart: p, exclLen: len, hash: new Uint8Array(hash) });
    const header = Buffer.from([0x4a, 0x50, 0x02, 0x11, 0, 0, 0, 1]); // 'JP', En, Z=1
    seg = segment(0xeb, Buffer.concat([header, jumbf]));
    if (seg.length === len) break;
    len = seg.length;
  }
  return Buffer.concat([baseJpeg.subarray(0, p), seg, baseJpeg.subarray(p)]);
}

// ---------------------------------------------------------------- Генерація фікстур
async function canvasImages(page) {
  return page.evaluate(async () => {
    const toB64 = async (blob) => {
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    const blobOf = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));
    const scene = (w, h, title) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0ea5e9'); g.addColorStop(1, '#7c3aed');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = '#fbbf24'; x.beginPath(); x.arc(w * 0.72, h * 0.32, h * 0.16, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#064e3b'; x.beginPath(); x.moveTo(0, h); x.lineTo(w * 0.3, h * 0.55); x.lineTo(w * 0.55, h * 0.8); x.lineTo(w * 0.8, h * 0.5); x.lineTo(w, h * 0.75); x.lineTo(w, h); x.fill();
      x.fillStyle = '#fff'; x.font = `bold ${Math.round(h * 0.08)}px Arial`; x.fillText(title, w * 0.05, h * 0.15);
      return c;
    };
    const exifBase = scene(960, 640, 'EXIF QA');
    const thumb = document.createElement('canvas'); thumb.width = 160; thumb.height = 107;
    thumb.getContext('2d').drawImage(exifBase, 0, 0, 160, 107);
    const c2paBase = scene(800, 600, 'C2PA QA');
    // Прозорість: 0–199 px — α=0, 200–299 — α=128, 300–399 — непрозоре
    const A = document.createElement('canvas'); A.width = 400; A.height = 200;
    const ax = A.getContext('2d');
    ax.fillStyle = 'rgba(236,72,153,0.5)'; ax.fillRect(200, 0, 100, 200);
    ax.fillStyle = 'rgb(16,185,129)'; ax.fillRect(300, 0, 100, 200);
    // OCR
    const O = document.createElement('canvas'); O.width = 1200; O.height = 628;
    const ox = O.getContext('2d');
    ox.fillStyle = '#ffffff'; ox.fillRect(0, 0, 1200, 628);
    ox.fillStyle = '#111827'; ox.font = 'bold 128px Arial'; ox.textAlign = 'center'; ox.textBaseline = 'middle';
    ox.fillText('TOPUNIQ 2025', 600, 260);
    ox.fillStyle = '#374151'; ox.font = '600 52px Arial'; ox.fillText('Діагностика креативів', 600, 420);
    // Розмитий пейзаж
    const L = await createImageBitmap(await (await fetch('/_qa/fixtures/photo-landscape.jpg')).blob());
    const B = document.createElement('canvas'); B.width = L.width; B.height = L.height;
    const bx = B.getContext('2d'); bx.filter = 'blur(1.5px)'; bx.drawImage(L, 0, 0);
    return {
      exifBase: await toB64(await blobOf(exifBase, 'image/jpeg', 0.9)),
      thumb: await toB64(await blobOf(thumb, 'image/jpeg', 0.7)),
      c2paBase: await toB64(await blobOf(c2paBase, 'image/jpeg', 0.9)),
      alpha: await toB64(await blobOf(A, 'image/png')),
      ocr: await toB64(await blobOf(O, 'image/png')),
      blur: await toB64(await blobOf(B, 'image/png')),
    };
  });
}

async function ensureFixtures(page, dir) {
  const names = ['diag-exif.jpg', 'diag-alpha.png', 'diag-c2pa.jpg', 'diag-ocr.png', 'diag-blur.png'];
  if (names.every((n) => fs.existsSync(path.join(dir, n)))) return { generated: false };
  fs.mkdirSync(dir, { recursive: true });
  const b = await canvasImages(page);
  const buf = (k) => Buffer.from(b[k], 'base64');
  const exifBase = buf('exifBase');
  const p = insertPos(exifBase);
  const exifJpeg = Buffer.concat([exifBase.subarray(0, p), buildExifApp1(buf('thumb')), buildXmpApp1(), exifBase.subarray(p)]);
  fs.writeFileSync(path.join(dir, 'diag-exif.jpg'), exifJpeg);
  fs.writeFileSync(path.join(dir, 'diag-alpha.png'), buf('alpha'));
  fs.writeFileSync(path.join(dir, 'diag-c2pa.jpg'), withC2pa(buf('c2paBase')));
  fs.writeFileSync(path.join(dir, 'diag-ocr.png'), buf('ocr'));
  fs.writeFileSync(path.join(dir, 'diag-blur.png'), buf('blur'));
  return { generated: true };
}

// ---------------------------------------------------------------- Хелпери UI
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png' };
async function upload(page, which, filePath, { name, mimeType, buffer } = {}) {
  const fileName = name || path.basename(filePath);
  await page.setInputFiles(`[data-dgn="file-${which}"]`, {
    name: fileName, mimeType: mimeType || MIME[path.extname(fileName).toLowerCase()] || 'application/octet-stream', buffer: buffer || fs.readFileSync(filePath),
  });
  await page.waitForFunction(([w, n]) => {
    const root = document.getElementById('panel-diagnostics');
    if (!root || root.dataset.dgnBusy !== '0') return false;
    const chip = root.querySelector(`[data-dgn="chip-${w}"] p`);
    return chip && chip.textContent.trim() === n && (w !== 'main' || root.querySelector('[data-dgn="summary"]'));
  }, [which, fileName], { timeout: 90000 });
  return fileName;
}
const metrics = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#panel-diagnostics [data-dgn-metric]')].map((el) => [el.dataset.dgnMetric, el.dataset.value])));
const near = (a, b, tol) => Math.abs(Number(a) - Number(b)) <= tol;

async function download(page, selector) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(selector)]);
  const p = await dl.path();
  return { name: dl.suggestedFilename(), text: fs.readFileSync(p, 'utf8').replace(/^﻿/, '') };
}

// ---------------------------------------------------------------- Тест
export default async function run({ page, outDir, helpers }) {
  const checks = [];
  const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail ?? '').slice(0, 400) });
  const step = async (name, fn) => {
    try { await fn(); } catch (e) { check(name, false, `виняток: ${String((e && e.message) || e).split('\n')[0]}`); }
  };
  const FIX = path.join(helpers.QA_DIR, 'fixtures', 'v2');
  const L = helpers.fixturePath('L'); const P = helpers.fixturePath('P');

  await page.evaluate(() => window.TopUniqV2.activate('diagnostics'));
  await page.waitForSelector('#panel-diagnostics [data-dgn="file-main"]', { state: 'attached', timeout: 30000 });
  check('Розділ «Діагностика» відкривається', await page.locator('#panel-diagnostics [data-dgn="empty"]').isVisible());

  const gen = await ensureFixtures(page, FIX);
  check('Фікстури готові (_qa/fixtures/v2)', ['diag-exif.jpg', 'diag-alpha.png', 'diag-c2pa.jpg', 'diag-ocr.png', 'diag-blur.png'].every((n) => fs.existsSync(path.join(FIX, n))), gen.generated ? 'згенеровано зараз' : 'використано наявні');

  // 1) Пейзаж L: розмір, формат, вага, хеш, прозорість, різкість, гістограма, C2PA немає
  await step('L: базовий аналіз', async () => {
    await upload(page, 'main', L);
    const m = await metrics(page);
    const size = fs.statSync(L).size;
    check('L: розміри 1200×800, формат JPEG, вага', m.width === '1200' && m.height === '800' && m.format === 'JPEG' && m.fileSize === String(size), `${m.width}×${m.height} ${m.format} ${m.fileSize}/${size} B`);
    const nodeHash = sha(fs.readFileSync(L));
    check('L: SHA-256 збігається з node:crypto', m.sha256 === nodeHash, `${m.sha256} vs ${nodeHash}`);
    check('L: прозорості немає', m.hasTransparency === 'no' && m.alphaChannel === 'no' && Number(m.transparentPct) === 0, `transparent=${m.transparentPct} alpha=${m.alphaChannel}`);
    const sharp = Number(m.sharpness);
    check('L: різкість — число з вердиктом', Number.isFinite(sharp) && sharp > 0 && ['blurry', 'normal', 'sharp'].includes(m.sharpnessVerdict) && Number(m.edgeStrength) > 0, `дисперсія ${sharp}, контури ${m.edgeStrength} (${m.sharpnessVerdict})`);
    const hist = await page.evaluate(() => {
      const c = document.querySelector('#panel-diagnostics [data-dgn="histogram"]');
      if (!c || !c.width) return { ok: false };
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let painted = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) painted++;
      return { ok: c.dataset.drawn === '1', painted, w: c.width, h: c.height };
    });
    check('L: гістограма намальована на canvas', hist.ok && hist.painted > 1000, `${hist.w}×${hist.h}, пікселів: ${hist.painted}`);
    check('L: C2PA-маніфест не знайдено', m.c2pa === 'none', m.c2pa);
    check('L: є метрики тону (яскравість/контраст)', Number.isFinite(Number(m.brightness)) && Number.isFinite(Number(m.contrast)), `яскравість ${m.brightness}, σ ${m.contrast}`);
  });

  // 2) Портрет P (PNG з прозорістю)
  await step('P: прозорість', async () => {
    await upload(page, 'main', P);
    const m = await metrics(page);
    check('P: 600×900 PNG, прозорість виявлено', m.width === '600' && m.height === '900' && m.format === 'PNG' && m.hasTransparency === 'yes' && m.alphaChannel === 'yes' && Number(m.transparentPct) > 1, `${m.width}×${m.height} ${m.format}, прозорих ${m.transparentPct}%`);
  });

  // 3) Точна частка прозорих/напівпрозорих пікселів
  await step('Альфа: точні частки', async () => {
    await upload(page, 'main', path.join(FIX, 'diag-alpha.png'));
    const m = await metrics(page);
    check('Альфа-фікстура: 50% прозорих і 25% напівпрозорих', near(m.transparentPct, 50, 0.01) && near(m.semiPct, 25, 0.01), `прозорих ${m.transparentPct}%, напівпрозорих ${m.semiPct}%`);
    const checker = await page.locator('#panel-diagnostics [data-dgn="summary"] .v2-checker').count();
    check('Прев’ю прозорості на шаховому фоні', checker > 0, `елементів .v2-checker: ${checker}`);
  });

  // 4) EXIF/XMP: чутливі дані та авторство
  await step('EXIF: метадані', async () => {
    await upload(page, 'main', path.join(FIX, 'diag-exif.jpg'));
    const info = await page.evaluate(() => {
      const r = document.getElementById('panel-diagnostics');
      return {
        sensitive: [...r.querySelectorAll('[data-dgn-sensitive]')].map((x) => x.dataset.dgnSensitive),
        provenance: [...r.querySelectorAll('[data-dgn-provenance]')].map((x) => x.dataset.dgnProvenance),
        redRows: [...r.querySelectorAll('[data-dgn-tag][data-sensitive="1"]')].map((x) => x.dataset.dgnTag),
        thumb: !!r.querySelector('[data-dgn="exif-thumb"]'),
        text: r.querySelector('[data-dgn="metadata"]')?.innerText || '',
        findings: [...r.querySelectorAll('[data-dgn="findings"] li')].map((li) => `${li.dataset.level}:${li.textContent.trim()}`),
      };
    });
    const gps = info.sensitive.filter((n) => /^GPS|Latitude|Longitude/.test(n));
    check('EXIF: GPS позначено як чутливе', gps.length >= 2 && info.redRows.some((n) => /^GPS/.test(n)), gps.join(', '));
    check('EXIF: серійні номери позначено як чутливі', info.sensitive.includes('BodySerialNumber') && info.sensitive.includes('LensSerialNumber'), info.sensitive.filter((n) => /Serial/.test(n)).join(', '));
    check('EXIF: власник, контакти, унікальний ID — чутливі', ['CameraOwnerName', 'ImageUniqueID'].every((n) => info.sensitive.includes(n)) && info.sensitive.some((n) => /CreatorContactInfo|Ci(Email|Tel)/.test(n)), info.sensitive.join(', '));
    check('EXIF: Copyright показано як «важливо/збережено»', info.provenance.includes('Copyright') && info.provenance.some((n) => /rights/i.test(n)), info.provenance.join(', '));
    check('XMP: DigitalSourceType = trainedAlgorithmicMedia пояснено як ШІ', /trainedAlgorithmicMedia/.test(info.text) && /Згенеровано ШІ/.test(info.text), '');
    check('EXIF: вбудовану мініатюру виявлено', info.thumb, '');
    check('Висновки: чутливі дані у списку проблем', info.findings.some((f) => f.startsWith('err:') && /Чутливі метадані/.test(f)), info.findings[0] || '');
  });

  // 5) C2PA-фікстура: структура, підпис, хеш вмісту
  await step('C2PA: структура', async () => {
    const f = path.join(FIX, 'diag-c2pa.jpg');
    await upload(page, 'main', f);
    const m = await metrics(page);
    const labels = await page.evaluate(() => [...document.querySelectorAll('#panel-diagnostics [data-dgn-assertion]')].map((x) => x.dataset.dgnAssertion));
    check('C2PA: маніфест знайдено у фікстурі', m.c2pa === 'found', m.c2pa);
    check('C2PA: claim_generator прочитано з CBOR', m.claimGenerator === FAKE_GENERATOR, m.claimGenerator);
    check('C2PA: твердження (assertions) перелічено', ['c2pa.actions', 'stds.schema-org.CreativeWork', 'c2pa.training-mining', 'c2pa.hash.data'].every((l) => labels.includes(l)), labels.join(', '));
    check('C2PA: бокс підпису c2pa.signature виявлено', m.c2paSignature === 'present', m.c2paSignature);
    check('C2PA: хеш вмісту (c2pa.hash.data) збігається', m.c2paHash === 'match', m.c2paHash);
    const honest = await page.locator('#panel-diagnostics [data-dgn="c2pa"]').innerText();
    check('C2PA: чесне застереження про структурну перевірку', /Структурна перевірка/.test(honest) && /не доводить дійсність підпису/.test(honest), '');
    // Пошкоджена копія: змінюємо байт у даних зображення → хеш не збігається
    const bytes = Buffer.from(fs.readFileSync(f));
    bytes[bytes.length - 40] ^= 0x01;
    await upload(page, 'main', f, { name: 'diag-c2pa-tampered.jpg', buffer: bytes });
    const m2 = await metrics(page);
    check('C2PA: зміну файлу після «підписання» виявлено', m2.c2pa === 'found' && m2.c2paHash === 'mismatch', m2.c2paHash);
    // Офіційна бібліотека: фейковий підпис не повинен бути «дійсним»
    await upload(page, 'main', f, { name: 'diag-c2pa.jpg' });
    await page.click('#panel-diagnostics [data-dgn="c2pa-verify"]');
    await page.waitForFunction(() => document.getElementById('panel-diagnostics').dataset.dgnC2paVerify === 'done', null, { timeout: 240000 });
    const vtext = await page.locator('#panel-diagnostics [data-dgn="c2pa-verify-result"]').innerText();
    check('C2PA: офіційна перевірка не визнає фейковий підпис дійсним', vtext.trim().length > 0 && !/дійсні \(c2pa-js\)|Криптографічно цілісний/.test(vtext), vtext.replace(/\s+/g, ' ').slice(0, 200));
  });

  // 6) Невідповідність розширення
  await step('Розширення', async () => {
    await upload(page, 'main', P, { name: 'png-as-jpg.jpg', mimeType: 'image/jpeg' });
    const f = await page.evaluate(() => [...document.querySelectorAll('#panel-diagnostics [data-dgn="findings"] li')].map((li) => li.textContent.trim()));
    const m = await metrics(page);
    check('Формат за сигнатурою: PNG під виглядом .jpg виявлено', m.format === 'PNG' && f.some((t) => /Розширення «\.jpg» не відповідає/.test(t)), f.join(' | ').slice(0, 200));
  });

  // 7) Порівняння: L з L (ідентичні) та L з розмитою L
  await step('Порівняння', async () => {
    await upload(page, 'main', L);
    await upload(page, 'cmp', L, { name: 'photo-landscape-copy.jpg' });
    const m = await metrics(page);
    check('SSIM(L, L) = 1 і PSNR = ∞', Number(m.ssim) === 1 && m.psnr === 'Infinity', `SSIM ${m.ssim}, PSNR ${m.psnr}`);
    await upload(page, 'cmp', path.join(FIX, 'diag-blur.png'));
    const m2 = await metrics(page);
    const s = Number(m2.ssim); const p = Number(m2.psnr);
    check('SSIM(L, розмита L) < 1, PSNR скінченний', s < 1 && s > 0.5 && Number.isFinite(p) && p > 15, `SSIM ${s.toFixed(4)}, PSNR ${p.toFixed(2)} dB, змінено ${m2.changedPct}%`);
    const heat = await page.evaluate(() => { const c = document.querySelector('#panel-diagnostics [data-dgn="heatmap"]'); return c ? { drawn: c.dataset.drawn, w: c.width, h: c.height } : null; });
    check('Теплова карта різниці намальована', heat && heat.drawn === '1' && heat.w > 100, JSON.stringify(heat));
    const tableScroll = await page.evaluate(() => !!document.querySelector('#panel-diagnostics [data-dgn="compare"] .overflow-x-auto table'));
    check('Порівняльна таблиця у власному контейнері зі скролом', tableScroll, '');
  });

  // 8) OCR і читабельність
  await step('OCR', async () => {
    await upload(page, 'main', path.join(FIX, 'diag-ocr.png'));
    await page.click('#panel-diagnostics [data-dgn="ocr-run-inline"]');
    await page.waitForFunction(() => ['done', 'error'].includes(document.getElementById('panel-diagnostics').dataset.dgnOcr), null, { timeout: 180000 });
    const state = await page.evaluate(() => document.getElementById('panel-diagnostics').dataset.dgnOcr);
    const text = state === 'done' ? await page.inputValue('#panel-diagnostics [data-dgn="ocr-text"]') : '';
    const norm = text.toUpperCase().replace(/\s+/g, '');
    check('OCR розпізнає «TOPUNIQ»', /T[O0]PUN[I1L|]Q/.test(norm), `стан: ${state}; текст: ${text.replace(/\s+/g, ' ').slice(0, 80)}`);
    const verdict = await page.locator('#panel-diagnostics [data-dgn="readability-verdict"]').innerText().catch(() => '');
    const m = await metrics(page);
    check('Читабельність: вердикт і метрики показано', verdict.trim().length > 0 && Number(m.textHeight) > 20 && Number(m.textContrast) > 4.5 && Number(m.textCoverage) > 0, `${verdict} · висота ${m.textHeight}px · контраст ${m.textContrast} · площа ${m.textCoverage}%`);
    const boxes = await page.evaluate(() => document.querySelector('#panel-diagnostics [data-dgn="ocr-canvas"]')?.dataset.drawn === '1');
    check('Рамки слів намальовані поверх зображення', boxes, `рушій: ${m.ocrEngine}`);
  });

  // 8б) Резервний шлях: AI-рушій недоступний → Tesseract.js, який модуль підвантажує сам
  await step('OCR (резервний)', async () => {
    await page.evaluate(() => { window.__dgnAi = window.TopUniqV2.ctx.ai; window.TopUniqV2.ctx.ai = () => Promise.reject(new Error('AI-рушій вимкнено тестом')); });
    try {
      await page.click('#panel-diagnostics [data-dgn="ocr-run-inline"]');
      await page.waitForFunction(() => document.getElementById('panel-diagnostics').dataset.dgnOcr === 'busy', null, { timeout: 10000 }).catch(() => {});
      await page.waitForFunction(() => ['done', 'error'].includes(document.getElementById('panel-diagnostics').dataset.dgnOcr), null, { timeout: 180000 });
      const m = await metrics(page);
      const text = await page.inputValue('#panel-diagnostics [data-dgn="ocr-text"]').catch(() => '');
      check('OCR без AI-рушія: резервний Tesseract.js розпізнає «TOPUNIQ»', /Tesseract/.test(m.ocrEngine || '') && /T[O0]PUN[I1L|]Q/.test(text.toUpperCase().replace(/s+/g, '')), `${m.ocrEngine}: ${text.replace(/s+/g, ' ').slice(0, 80)}`);
      check('Резервний OCR (PSM 3) знаходить і менший український рядок', /Д[іi]агностик/i.test(text), text.replace(/s+/g, ' ').slice(0, 80));
    } finally {
      await page.evaluate(() => { window.TopUniqV2.ctx.ai = window.__dgnAi; delete window.__dgnAi; });
    }
  });

  // 9) Експорт звіту
  await step('Експорт', async () => {
    await upload(page, 'main', L);
    await upload(page, 'cmp', path.join(FIX, 'diag-blur.png'));
    const j = await download(page, '#panel-diagnostics [data-dgn="export-json"]');
    let data = null; try { data = JSON.parse(j.text); } catch (e) { /* перевірка нижче */ }
    check('Експорт JSON: валідний, з хешем і порівнянням', data && data.main?.file?.name === 'photo-landscape.jpg' && data.main?.hashes?.fileSha256 === sha(fs.readFileSync(L)) && typeof data.comparison?.ssim === 'number' && /\.json$/.test(j.name), `${j.name}, ${j.text.length} символів`);
    const h = await download(page, '#panel-diagnostics [data-dgn="export-html"]');
    check('Експорт HTML: повна сторінка звіту', /^<!doctype html>/i.test(h.text) && h.text.includes('photo-landscape.jpg') && h.text.includes('Діагностика креативу') && h.text.includes('data:image/png;base64') && /<\/html>\s*$/.test(h.text), `${h.name}, ${(h.text.length / 1024).toFixed(0)} КБ`);
    const md = await download(page, '#panel-diagnostics [data-dgn="export-md"]');
    check('Експорт Markdown', md.text.startsWith('# Діагностика креативу') && md.text.includes('| SSIM |') && /\.md$/.test(md.name), `${md.name}, ${md.text.length} символів`);
    fs.writeFileSync(path.join(outDir, 'diagnostics-report.html'), h.text);
    fs.writeFileSync(path.join(outDir, 'diagnostics-report.md'), md.text);
    await page.click('#panel-diagnostics [data-dgn="copy-report"]');
    await page.waitForTimeout(300);
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    check('«Копіювати звіт» кладе Markdown у буфер', clip.startsWith('# Діагностика креативу'), clip.slice(0, 60));
  });

  // 10) Скріншот заповненого звіту (обидві теми) — для візуальної перевірки
  try {
    await page.screenshot({ path: path.join(outDir, 'diagnostics-report-dark-desktop.png'), fullPage: true });
    await page.evaluate(() => document.getElementById('themeToggle')?.click());
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(outDir, 'diagnostics-report-light-desktop.png'), fullPage: true });
    const lightHist = await page.evaluate(() => document.documentElement.classList.contains('dark') === false && document.querySelector('#panel-diagnostics [data-dgn="histogram"]')?.dataset.drawn === '1');
    check('Світла тема: графіки перемальовано', lightHist, '');
    await page.evaluate(() => document.getElementById('themeToggle')?.click());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    check('Заповнений звіт без горизонтального скролу на 390 px', ov.sw <= ov.iw + 1, `${ov.sw}/${ov.iw}`);
    await page.screenshot({ path: path.join(outDir, 'diagnostics-report-dark-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  } catch (e) {
    check('Скріншоти звіту', false, String(e.message || e));
  }
  return { checks };
}
