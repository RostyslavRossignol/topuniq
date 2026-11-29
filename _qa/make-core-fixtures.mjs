// Генерує фікстури для перевірки Core Engine / Metadata Engine → _qa/fixtures/core/
// Метадані збираються НЕЗАЛЕЖНИМ кодом (big-endian TIFF), а не модулем застосунку, щоб тест не був циклічним.
import fs from 'node:fs';
import path from 'node:path';
import { FIX_DIR, startServer, launchBrowser } from './lib.mjs';

const OUT = path.join(FIX_DIR, 'core');
fs.mkdirSync(OUT, { recursive: true });
const te = new TextEncoder();
const cat = (...p) => Buffer.concat(p.map((x) => Buffer.from(x)));

// ---------- TIFF (big-endian) ----------
function tiffBE(ifd0, exifIfd, gpsIfd) {
  // ifd: [{tag, type, values|string}] ; type 2 ASCII, 3 SHORT, 5 RATIONAL, 7 UNDEFINED
  const blocks = [];
  let cursor = 8;
  const layout = (entries, extraEntries = 0) => {
    const ifd = { entries, offset: cursor, size: 2 + (entries.length + extraEntries) * 12 + 4 };
    cursor += ifd.size;
    return ifd;
  };
  const i0 = layout(ifd0, (exifIfd ? 1 : 0) + (gpsIfd ? 1 : 0));
  const ie = exifIfd ? layout(exifIfd) : null;
  const ig = gpsIfd ? layout(gpsIfd) : null;
  const data = [];
  const dataOf = (e) => {
    if (e.type === 2) return Buffer.from(e.value + '\0', 'utf8');
    if (e.type === 7) return Buffer.from(e.value);
    if (e.type === 3) { const b = Buffer.alloc(2 * e.value.length); e.value.forEach((v, k) => b.writeUInt16BE(v, k * 2)); return b; }
    if (e.type === 5) { const b = Buffer.alloc(8 * e.value.length); e.value.forEach(([n, d], k) => { b.writeUInt32BE(n, k * 8); b.writeUInt32BE(d, k * 8 + 4); }); return b; }
    throw new Error('type');
  };
  const serialize = (ifd, extra) => {
    const all = [...ifd.entries, ...extra].sort((a, b) => a.tag - b.tag);
    const b = Buffer.alloc(ifd.size);
    b.writeUInt16BE(all.length, 0);
    all.forEach((e, k) => {
      const o = 2 + k * 12;
      b.writeUInt16BE(e.tag, o); b.writeUInt16BE(e.type, o + 2);
      if (e.type === 4) { b.writeUInt32BE(1, o + 4); b.writeUInt32BE(e.value, o + 8); return; }
      const d = dataOf(e);
      const count = e.type === 2 || e.type === 7 ? d.length : e.value.length;
      b.writeUInt32BE(count, o + 4);
      if (d.length <= 4) d.copy(b, o + 8);
      else { b.writeUInt32BE(cursor, o + 8); data.push(d); cursor += d.length + (d.length % 2); if (d.length % 2) data.push(Buffer.alloc(1)); }
    });
    b.writeUInt32BE(0, ifd.size - 4);
    return b;
  };
  const extra0 = [];
  if (ie) extra0.push({ tag: 0x8769, type: 4, value: ie.offset });
  if (ig) extra0.push({ tag: 0x8825, type: 4, value: ig.offset });
  const head = Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8]);
  const parts = [serialize(i0, extra0)];
  if (ie) parts.push(serialize(ie, []));
  if (ig) parts.push(serialize(ig, []));
  return Buffer.concat([head, ...parts, ...data]);
}

function jpegInsert(jpeg, segments) {
  // після SOI (+APP0)
  let pos = 2;
  if (jpeg[2] === 0xff && jpeg[3] === 0xe0) pos = 4 + jpeg.readUInt16BE(4);
  return Buffer.concat([jpeg.subarray(0, pos), ...segments, jpeg.subarray(pos)]);
}
function seg(marker, payload) { const h = Buffer.alloc(4); h[0] = 0xff; h[1] = marker; h.writeUInt16BE(payload.length + 2, 2); return Buffer.concat([h, payload]); }

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function pngChunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = cat(type, data); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return cat(len, td, c); }

const XMP = (body) => `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${body}</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

// ---------- 1. JPEG з GPS, серійником, власником, коментарем, © і автором (EXIF + XMP + IPTC) ----------
const base = fs.readFileSync(path.join(FIX_DIR, 'photo-landscape.jpg'));
{
  const tiff = tiffBE(
    [
      { tag: 0x010e, type: 2, value: 'Мій домашній опис: вул. Хрещатик 1' },
      { tag: 0x010f, type: 2, value: 'TestCam' },
      { tag: 0x0110, type: 2, value: 'X100 Pro' },
      { tag: 0x0131, type: 2, value: 'CameraFW 1.2' },
      { tag: 0x013b, type: 2, value: 'Іван Петренко' },
      { tag: 0x8298, type: 2, value: '© 2026 TopUniq Test Studio' },
    ],
    [
      { tag: 0x9003, type: 2, value: '2026:01:02 10:11:12' },
      { tag: 0x9286, type: 7, value: Buffer.concat([Buffer.from('ASCII\0\0\0'), Buffer.from('private note')]) },
      { tag: 0xa430, type: 2, value: 'Ivan Owner' },
      { tag: 0xa431, type: 2, value: 'SN-123456789' },
      { tag: 0xa435, type: 2, value: 'LENS-987654' },
    ],
    [
      { tag: 0x0001, type: 2, value: 'N' },
      { tag: 0x0002, type: 5, value: [[50, 1], [27, 1], [1234, 100]] },
      { tag: 0x0003, type: 2, value: 'E' },
      { tag: 0x0004, type: 5, value: [[30, 1], [31, 1], [4321, 100]] },
    ],
  );
  const xmp = XMP(`<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/" exif:GPSLatitude="50,27.2N" exif:GPSLongitude="30,31.7E" xmpRights:Marked="True" xmpRights:WebStatement="https://example.com/license">
<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">© 2026 TopUniq Test Studio</rdf:li></rdf:Alt></dc:rights>
<dc:creator><rdf:Seq><rdf:li>Іван Петренко</rdf:li></rdf:Seq></dc:creator>
<dc:description><rdf:Alt><rdf:li xml:lang="x-default">Приватний опис</rdf:li></rdf:Alt></dc:description>
<Iptc4xmpCore:CreatorContactInfo rdf:parseType="Resource"><Iptc4xmpCore:CiEmailWork>ivan@example.com</Iptc4xmpCore:CiEmailWork><Iptc4xmpCore:CiTelWork>+380000000000</Iptc4xmpCore:CiTelWork></Iptc4xmpCore:CreatorContactInfo>
</rdf:Description>`);
  // IPTC-IIM у Photoshop APP13
  const iim = (ds, s) => { const v = Buffer.from(s, 'utf8'); const h = Buffer.from([0x1c, 2, ds, (v.length >> 8) & 0xff, v.length & 0xff]); return Buffer.concat([h, v]); };
  const iptc = Buffer.concat([iim(116, '© 2026 TopUniq Test Studio'), iim(80, 'Іван Петренко'), iim(90, 'Київ'), iim(118, 'ivan@example.com')]);
  const res = Buffer.concat([Buffer.from('8BIM'), Buffer.from([0x04, 0x04, 0, 0]), (() => { const b = Buffer.alloc(4); b.writeUInt32BE(iptc.length); return b; })(), iptc, iptc.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
  const out = jpegInsert(base, [
    seg(0xe1, cat('Exif\0\0', tiff)),
    seg(0xe1, cat('http://ns.adobe.com/xap/1.0/\0', xmp)),
    seg(0xed, cat('Photoshop 3.0\0', res)),
    seg(0xfe, Buffer.from('JPEG comment: private')),
  ]);
  fs.writeFileSync(path.join(OUT, 'exif-gps-serial.jpg'), out);
}

// ---------- 2. Орієнтація 6 (поворот 90° за годинниковою) ----------
fs.writeFileSync(path.join(OUT, 'orient6.jpg'), jpegInsert(base, [seg(0xe1, cat('Exif\0\0', tiffBE([{ tag: 0x0112, type: 3, value: [6] }])))]));

// ---------- 3. C2PA (структурний JUMBF) з AI-позначкою ----------
{
  const label = Buffer.from('c2pa\0');
  const jumd = cat(Buffer.alloc(4), 'jumd', Buffer.from('6332706100110010800000aa00389b71', 'hex'), Buffer.from([0x03]), label);
  jumd.writeUInt32BE(jumd.length, 0);
  const payload = cat('claim_generator', Buffer.from([0x6d]), 'Test_AI_Gen/1.0', ' c2pa.actions digitalSourceType http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia c2pa.signature');
  const jumb = cat(Buffer.alloc(4), 'jumb', jumd, payload);
  jumb.writeUInt32BE(jumb.length, 0);
  const app11 = cat(Buffer.from([0x4a, 0x50, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01]), jumb);
  fs.writeFileSync(path.join(OUT, 'c2pa-ai.jpg'), jpegInsert(base, [seg(0xeb, app11)]));
}

// ---------- 4. PNG з текстовими chunk'ами та XMP (GPS + © + контакти) ----------
{
  const png = fs.readFileSync(path.join(FIX_DIR, 'photo-portrait.png'));
  const ihdrEnd = 8 + 12 + png.readUInt32BE(8);
  const itxt = (k, t) => pngChunk('iTXt', cat(k, Buffer.from([0, 0, 0, 0, 0]), Buffer.from(t, 'utf8')));
  const xmp = XMP(`<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="49,50.1N"><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">© Олена Коваль 2026</rdf:li></rdf:Alt></dc:rights></rdf:Description>`);
  const out = Buffer.concat([png.subarray(0, ihdrEnd), pngChunk('tEXt', cat('Comment\0', 'secret note about client')), itxt('Author', 'Олена Коваль'), itxt('XML:com.adobe.xmp', xmp), png.subarray(ihdrEnd)]);
  fs.writeFileSync(path.join(OUT, 'png-text.png'), out);
}

// ---------- 5. Непідтримуваний HEIC і «завеликий» PNG (лише заголовок) ----------
fs.writeFileSync(path.join(OUT, 'fake.heic'), cat(Buffer.from([0, 0, 0, 24]), 'ftypheic', Buffer.from([0, 0, 0, 0]), 'mif1heic', Buffer.alloc(64)));
{
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(20000, 0); ihdr.writeUInt32BE(20000, 4); ihdr[8] = 8; ihdr[9] = 6;
  fs.writeFileSync(path.join(OUT, 'huge.png'), cat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), pngChunk('IEND', Buffer.alloc(0))));
}

// ---------- 6. Браузерні фікстури: WebP з альфою, P3 JPEG ----------
const server = await startServer(FIX_DIR);
const browser = await launchBrowser();
const page = await (await browser.newContext()).newPage();
await page.goto(server.baseUrl + '__qa_blank');
const res = await page.evaluate(async () => {
  const toB64 = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const c = document.createElement('canvas'); c.width = 640; c.height = 480;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 640, 0); g.addColorStop(0, '#22c55e'); g.addColorStop(1, '#3b82f6');
  x.fillStyle = g; x.beginPath(); x.arc(320, 240, 220, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 56px Arial'; x.fillText('WebP α', 220, 260);
  const webp = await new Promise((r) => c.toBlob(r, 'image/webp', 0.9));
  const p = document.createElement('canvas'); p.width = 400; p.height = 300;
  const px = p.getContext('2d', { colorSpace: 'display-p3' });
  const p3ok = px.getContextAttributes().colorSpace === 'display-p3';
  px.fillStyle = 'color(display-p3 1 0 0)'; px.fillRect(0, 0, 200, 300);
  px.fillStyle = 'color(display-p3 0 1 0)'; px.fillRect(200, 0, 200, 300);
  const p3 = await new Promise((r) => p.toBlob(r, 'image/jpeg', 0.95));
  return { webp: await toB64(webp), webpType: webp.type, p3: await toB64(p3), p3ok };
});
fs.writeFileSync(path.join(OUT, 'alpha.webp'), Buffer.from(res.webp, 'base64'));
const p3buf = Buffer.from(res.p3, 'base64');
fs.writeFileSync(path.join(OUT, 'p3.jpg'), p3buf);
const hasIcc = p3buf.includes(Buffer.from('ICC_PROFILE'));
console.log(`webp: ${res.webpType}; P3 canvas: ${res.p3ok}; ICC у P3 JPEG від Chrome: ${hasIcc}`);
await browser.close(); server.close();
console.log('Фікстури Core:', fs.readdirSync(OUT).join(', '));
