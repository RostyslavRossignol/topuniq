// Діагностика: визначення формату за сигнатурою та розбір структури контейнера
// (JPEG-сегменти, PNG-чанки, RIFF/WebP, GIF-блоки, ISOBMFF/AVIF/HEIC, BMP, TIFF).
// Нічого не змінює у файлі — лише читає.
import {
  u16be, u16le, u32be, u32le, u24le, u64be, ascii, cstring, startsWith, indexOfBytes, latin1Decode, utf8Decode, inflate,
} from './binary.js';

export const FORMATS = {
  jpeg: { name: 'JPEG', mime: 'image/jpeg', exts: ['jpg', 'jpeg', 'jpe', 'jfif'] },
  png: { name: 'PNG', mime: 'image/png', exts: ['png', 'apng'] },
  webp: { name: 'WebP', mime: 'image/webp', exts: ['webp'] },
  gif: { name: 'GIF', mime: 'image/gif', exts: ['gif'] },
  avif: { name: 'AVIF', mime: 'image/avif', exts: ['avif'] },
  heic: { name: 'HEIC/HEIF', mime: 'image/heic', exts: ['heic', 'heif', 'hif'] },
  jxl: { name: 'JPEG XL', mime: 'image/jxl', exts: ['jxl'] },
  bmp: { name: 'BMP', mime: 'image/bmp', exts: ['bmp', 'dib'] },
  tiff: { name: 'TIFF', mime: 'image/tiff', exts: ['tif', 'tiff', 'dng'] },
  ico: { name: 'ICO', mime: 'image/x-icon', exts: ['ico', 'cur'] },
  svg: { name: 'SVG', mime: 'image/svg+xml', exts: ['svg'] },
  unknown: { name: 'Невідомий', mime: '', exts: [] },
};

const MIME_ALIASES = { 'image/jpg': 'image/jpeg', 'image/pjpeg': 'image/jpeg', 'image/x-png': 'image/png', 'image/heif': 'image/heic', 'image/vnd.microsoft.icon': 'image/x-icon' };

/** Визначає формат за «магічними» байтами. */
export function sniff(b) {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(b, 'RIFF') && startsWith(b, 'WEBP', 8)) return 'webp';
  if (startsWith(b, 'GIF87a') || startsWith(b, 'GIF89a')) return 'gif';
  if (startsWith(b, 'ftyp', 4)) {
    const major = ascii(b, 8, 4);
    const size = Math.min(u32be(b, 0), b.length);
    const brands = [major];
    for (let o = 16; o + 4 <= size; o += 4) brands.push(ascii(b, o, 4));
    if (brands.some((x) => x === 'avif' || x === 'avis')) return 'avif';
    if (brands.some((x) => ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(x))) return 'heic';
    if (major === 'jxl ') return 'jxl';
    return 'unknown';
  }
  if ((b[0] === 0xff && b[1] === 0x0a) || startsWith(b, [0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20])) return 'jxl';
  if (startsWith(b, 'BM') && b.length > 26) return 'bmp';
  if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a])) return 'tiff';
  if (startsWith(b, [0, 0, 1, 0]) || startsWith(b, [0, 0, 2, 0])) return 'ico';
  const head = latin1Decode(b.subarray(0, Math.min(512, b.length))).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'svg';
  return 'unknown';
}

/** Порівнює реальний формат із розширенням і MIME-типом. */
export function checkMismatch(id, fileName, fileType) {
  const ext = (String(fileName || '').match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const mime = MIME_ALIASES[fileType] || fileType || '';
  const fmt = FORMATS[id] || FORMATS.unknown;
  const extOk = !ext || id === 'unknown' || fmt.exts.includes(ext);
  const mimeOk = !mime || id === 'unknown' || mime === fmt.mime || (id === 'heic' && /hei[cf]/.test(mime));
  return { ext, mime: fileType || '', extOk, mimeOk };
}

// ---------------------------------------------------------------- JPEG
const SOF_NAMES = {
  0xc0: 'Baseline DCT', 0xc1: 'Extended sequential DCT', 0xc2: 'Progressive DCT', 0xc3: 'Lossless',
  0xc5: 'Differential sequential', 0xc6: 'Differential progressive', 0xc7: 'Differential lossless',
  0xc9: 'Extended sequential (arithmetic)', 0xca: 'Progressive (arithmetic)', 0xcb: 'Lossless (arithmetic)',
  0xcd: 'Differential sequential (arithmetic)', 0xce: 'Differential progressive (arithmetic)', 0xcf: 'Differential lossless (arithmetic)',
};
// Стандартні таблиці квантування IJG (Annex K) — для оцінки якості JPEG.
const STD_LUMA_SUM = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99].reduce((a, c) => a + c, 0);
const STD_CHROMA_SUM = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99].reduce((a, c) => a + c, 0) + 32 * 99;

function markerName(m) {
  if (m >= 0xe0 && m <= 0xef) return `APP${m - 0xe0}`;
  if (SOF_NAMES[m]) return `SOF${m - 0xc0}`;
  return { 0xc4: 'DHT', 0xcc: 'DAC', 0xd8: 'SOI', 0xd9: 'EOI', 0xda: 'SOS', 0xdb: 'DQT', 0xdc: 'DNL', 0xdd: 'DRI', 0xde: 'DHP', 0xdf: 'EXP', 0xfe: 'COM' }[m] || `0x${m.toString(16).toUpperCase()}`;
}

function appIdentifier(b, o, len, m) {
  const s = ascii(b, o, Math.min(len, 40));
  if (m === 0xe0 && s.startsWith('JFIF')) return 'JFIF';
  if (m === 0xe0 && s.startsWith('JFXX')) return 'JFIF extension (мініатюра)';
  if (m === 0xe1 && s.startsWith('Exif')) return 'Exif';
  if (m === 0xe1 && s.startsWith('http://ns.adobe.com/xap/1.0/')) return 'XMP';
  if (m === 0xe1 && s.startsWith('http://ns.adobe.com/xmp/extension/')) return 'XMP (розширений)';
  if (m === 0xe2 && s.startsWith('ICC_PROFILE')) return 'ICC-профіль';
  if (m === 0xe2 && s.startsWith('MPF')) return 'MPF (кілька зображень)';
  if (m === 0xe2 && s.startsWith('FPXR')) return 'FlashPix';
  if (m === 0xeb && s.startsWith('JP')) return 'JUMBF (C2PA / JPEG 360)';
  if (m === 0xec && s.startsWith('Ducky')) return 'Ducky (Photoshop «Save for Web»)';
  if (m === 0xed && s.startsWith('Photoshop 3.0')) return 'Photoshop IRB / IPTC';
  if (m === 0xee && s.startsWith('Adobe')) return 'Adobe (колірне перетворення)';
  const id = (s.match(/^[\x20-\x7e]{3,}/) || [])[0];
  return id ? id.slice(0, 32) : '';
}

/** Мінімальний розбір TIFF/Exif: орієнтація та наявність мініатюри (IFD1). Решту дає ExifReader. */
function quickExif(b, start, len) {
  try {
    const t = start + 6; // після "Exif\0\0"
    const le = b[t] === 0x49;
    const r16 = (o) => (le ? u16le(b, t + o) : u16be(b, t + o));
    const r32 = (o) => (le ? u32le(b, t + o) : u32be(b, t + o));
    const end = start + len;
    const ifd0 = r32(4);
    if (t + ifd0 + 2 > end) return null;
    const n0 = r16(ifd0);
    let orientation = null;
    for (let i = 0; i < n0; i++) {
      const e = ifd0 + 2 + i * 12;
      if (r16(e) === 0x0112) orientation = r16(e + 8);
    }
    const ifd1 = r32(ifd0 + 2 + n0 * 12);
    let thumb = null;
    if (ifd1 && t + ifd1 + 2 <= end) {
      const n1 = r16(ifd1);
      let off = 0; let ln = 0;
      for (let i = 0; i < n1 && i < 64; i++) {
        const e = ifd1 + 2 + i * 12;
        const tag = r16(e);
        if (tag === 0x0201) off = r32(e + 8);
        if (tag === 0x0202) ln = r32(e + 8);
      }
      thumb = { present: true, bytes: ln || 0, offset: off ? t + off : null };
    }
    return { byteOrder: le ? 'Intel (II)' : 'Motorola (MM)', orientation, thumbnail: thumb };
  } catch (e) {
    return null;
  }
}

function parseJpeg(b) {
  const info = { container: 'JPEG', segments: [], warnings: [] };
  const iccChunks = [];
  const qTables = [];
  let o = 2;
  let scans = 0;
  let eoi = -1;
  while (o + 2 <= b.length) {
    if (b[o] !== 0xff) {
      // Пошкоджена структура — шукаємо наступний маркер
      const next = indexOfBytes(b, [0xff], o + 1);
      if (next < 0) break;
      info.warnings.push(`Неочікувані байти на позиції ${o}`);
      o = next;
      continue;
    }
    const m = b[o + 1];
    if (m === 0xff) { o++; continue; }
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { o += 2; continue; }
    if (m === 0xd9) { eoi = o + 2; info.segments.push({ marker: 'EOI', offset: o, length: 0 }); break; }
    if (o + 4 > b.length) break;
    const len = u16be(b, o + 2);
    if (len < 2 || o + 2 + len > b.length) { info.warnings.push(`Сегмент ${markerName(m)} виходить за межі файлу`); break; }
    const dataStart = o + 4;
    const seg = { marker: markerName(m), offset: o, length: len };
    if (m >= 0xe0 && m <= 0xef) seg.id = appIdentifier(b, dataStart, len - 2, m);
    if (m === 0xfe) seg.id = 'Коментар';
    info.segments.push(seg);
    if (SOF_NAMES[m]) {
      info.sof = SOF_NAMES[m];
      info.sofMarker = m;
      info.progressive = [0xc2, 0xc6, 0xca, 0xce].includes(m);
      info.arithmetic = m >= 0xc9;
      info.bitDepth = b[dataStart];
      info.height = u16be(b, dataStart + 1);
      info.width = u16be(b, dataStart + 3);
      const nc = b[dataStart + 5];
      info.components = nc;
      const comps = [];
      for (let i = 0; i < nc; i++) {
        const c = dataStart + 6 + i * 3;
        comps.push({ id: b[c], h: b[c + 1] >> 4, v: b[c + 1] & 15, tq: b[c + 2] });
      }
      info.sampling = comps.map((c) => `${c.h}×${c.v}`).join(', ');
      if (nc === 3) {
        const [y, cb] = comps;
        const hr = y.h / (cb.h || 1); const vr = y.v / (cb.v || 1);
        info.chroma = hr === 1 && vr === 1 ? '4:4:4' : hr === 2 && vr === 2 ? '4:2:0' : hr === 2 && vr === 1 ? '4:2:2' : hr === 1 && vr === 2 ? '4:4:0' : hr === 4 && vr === 1 ? '4:1:1' : `${y.h}×${y.v} / ${cb.h}×${cb.v}`;
      } else if (nc === 1) info.chroma = 'відтінки сірого (1 канал)';
      else if (nc === 4) info.chroma = '4 канали (CMYK/YCCK)';
    }
    if (m === 0xdb) {
      let q = dataStart;
      const end = o + 2 + len;
      while (q < end) {
        const pq = b[q] >> 4; const tq = b[q] & 15;
        const n = 64 * (pq ? 2 : 1);
        let sum = 0;
        for (let i = 0; i < 64; i++) sum += pq ? u16be(b, q + 1 + i * 2) : b[q + 1 + i];
        qTables[tq] = sum;
        q += 1 + n;
      }
    }
    if (m === 0xe2 && seg.id === 'ICC-профіль') {
      iccChunks.push({ seq: b[dataStart + 12], total: b[dataStart + 13], data: b.subarray(dataStart + 14, o + 2 + len) });
    }
    if (m === 0xe1 && seg.id === 'Exif') info.exif = quickExif(b, dataStart, len - 2);
    if (m === 0xee && seg.id?.startsWith('Adobe')) info.adobeTransform = b[dataStart + 11];
    if (m === 0xfe) info.comment = utf8Decode(b.subarray(dataStart, Math.min(o + 2 + len, dataStart + 500)));
    if (m === 0xda) {
      scans++;
      // Пропускаємо ентропійно-кодовані дані до наступного маркера
      let p = o + 2 + len;
      while (p + 1 < b.length) {
        if (b[p] === 0xff) {
          const n2 = b[p + 1];
          if (n2 !== 0x00 && !(n2 >= 0xd0 && n2 <= 0xd7) && n2 !== 0xff) break;
        }
        p++;
      }
      o = p;
      continue;
    }
    o += 2 + len;
  }
  info.scans = scans;
  if (iccChunks.length) {
    iccChunks.sort((a, z) => a.seq - z.seq);
    const total = iccChunks.reduce((s, c) => s + c.data.length, 0);
    const icc = new Uint8Array(total);
    let p = 0;
    for (const c of iccChunks) { icc.set(c.data, p); p += c.data.length; }
    info.icc = icc;
  }
  // Оцінка якості (метод IJG): середнє масштабування таблиць відносно стандартних
  if (qTables[0]) {
    const s = (100 * qTables[0]) / STD_LUMA_SUM;
    const q = s <= 100 ? (200 - s) / 2 : 5000 / s;
    info.quality = Math.max(1, Math.min(100, Math.round(q)));
    if (qTables[1]) {
      const sc = (100 * qTables[1]) / STD_CHROMA_SUM;
      info.qualityChroma = Math.max(1, Math.min(100, Math.round(sc <= 100 ? (200 - sc) / 2 : 5000 / sc)));
    }
  }
  if (eoi < 0) info.warnings.push('Немає маркера кінця файлу (EOI) — файл, можливо, обрізаний');
  else if (eoi < b.length) info.trailing = describeTrailing(b, eoi);
  if (info.components === 4) info.colorModel = info.adobeTransform === 2 ? 'YCCK' : 'CMYK';
  else if (info.components === 1) info.colorModel = 'Grayscale';
  else info.colorModel = 'YCbCr';
  info.hasAlpha = false;
  return info;
}

/** Що лежить після кінця зображення (EOI / IEND)? */
function describeTrailing(b, from) {
  const bytes = b.length - from;
  let allZero = true;
  for (let i = from; i < b.length && i < from + 4096; i++) if (b[i] !== 0) { allZero = false; break; }
  if (allZero && bytes <= 4096) return { bytes, kind: 'Нульові байти (вирівнювання)' };
  const tail = b.subarray(from);
  if (indexOfBytes(tail, [0xff, 0xd8, 0xff]) >= 0 && indexOfBytes(tail, [0xff, 0xd8, 0xff]) < 64) return { bytes, kind: 'Ще одне JPEG-зображення (MPF / глибина / мініатюра)' };
  if (indexOfBytes(tail, 'ftyp') >= 0 && indexOfBytes(tail, 'ftyp') < 64) return { bytes, kind: 'Відео (Motion Photo / Live Photo)' };
  if (startsWith(tail, 'PK')) return { bytes, kind: 'ZIP-архів (прихований вміст!)' };
  if (indexOfBytes(tail, 'jumb') >= 0) return { bytes, kind: 'JUMBF-дані (C2PA?)' };
  return { bytes, kind: 'Невідомі дані' };
}

// ---------------------------------------------------------------- PNG
const PNG_COLOR_TYPES = { 0: 'Відтінки сірого', 2: 'RGB (Truecolor)', 3: 'Палітра (Indexed)', 4: 'Сірий + альфа', 6: 'RGBA (Truecolor + альфа)' };
const PNG_CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

async function parsePng(b) {
  const info = { container: 'PNG', chunks: [], warnings: [], texts: [] };
  let o = 8;
  let idat = 0; let idatBytes = 0;
  let ended = -1;
  while (o + 12 <= b.length) {
    const len = u32be(b, o);
    const type = ascii(b, o + 4, 4);
    const d = o + 8;
    if (!/^[A-Za-z]{4}$/.test(type) || d + len > b.length) { info.warnings.push(`Пошкоджений чанк на позиції ${o}`); break; }
    if (type === 'IDAT') { idat++; idatBytes += len; } else info.chunks.push({ type, offset: o, length: len });
    if (type === 'IHDR') {
      info.width = u32be(b, d); info.height = u32be(b, d + 4);
      info.bitDepth = b[d + 8]; info.colorType = b[d + 9];
      info.colorTypeName = PNG_COLOR_TYPES[info.colorType] || `Тип ${info.colorType}`;
      info.interlace = b[d + 12] === 1 ? 'Adam7 (черезрядкова)' : 'Немає';
      info.channels = PNG_CHANNELS[info.colorType] || 0;
    } else if (type === 'PLTE') info.paletteSize = len / 3;
    else if (type === 'tRNS') info.tRNS = true;
    else if (type === 'gAMA') info.gamma = u32be(b, d) / 100000;
    else if (type === 'sRGB') info.srgbIntent = ['Perceptual', 'Relative colorimetric', 'Saturation', 'Absolute colorimetric'][b[d]] || String(b[d]);
    else if (type === 'cICP') info.cicp = { primaries: b[d], transfer: b[d + 1], matrix: b[d + 2], fullRange: b[d + 3] };
    else if (type === 'pHYs') {
      const ppuX = u32be(b, d);
      if (b[d + 8] === 1) info.dpi = Math.round(ppuX * 0.0254);
    } else if (type === 'acTL') info.frames = u32be(b, d);
    else if (type === 'iCCP') {
      const name = cstring(b, d, 80, new TextDecoder('latin1'));
      info.iccName = name.text;
      try { info.icc = await inflate(b.subarray(name.end + 1, d + len)); } catch (e) { info.warnings.push('Не вдалося розпакувати ICC-профіль'); }
    } else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const kw = cstring(b, d, 80, new TextDecoder('latin1'));
      let value = '';
      try {
        if (type === 'tEXt') value = latin1Decode(b.subarray(kw.end, d + len));
        else if (type === 'zTXt') value = latin1Decode(await inflate(b.subarray(kw.end + 1, d + len)));
        else {
          const compressed = b[kw.end]; let p = kw.end + 2;
          const lang = cstring(b, p, 200); p = lang.end;
          const tk = cstring(b, p, 1000); p = tk.end;
          value = compressed ? utf8Decode(await inflate(b.subarray(p, d + len))) : utf8Decode(b.subarray(p, d + len));
        }
      } catch (e) { value = '(не вдалося прочитати)'; }
      info.texts.push({ chunk: type, keyword: kw.text, value });
    } else if (type === 'eXIf') info.hasExifChunk = true;
    else if (type === 'caBX') info.cabx = { offset: d, length: len };
    else if (type === 'IEND') { ended = o + 12; break; }
    o = d + len + 4;
  }
  info.idat = { chunks: idat, bytes: idatBytes };
  if (ended < 0) info.warnings.push('Немає чанка IEND — файл, можливо, обрізаний');
  else if (ended < b.length) info.trailing = describeTrailing(b, ended);
  info.hasAlpha = info.colorType === 4 || info.colorType === 6 || !!info.tRNS;
  info.animated = !!info.frames && info.frames > 1;
  return info;
}

// ---------------------------------------------------------------- WebP (RIFF)
function parseWebp(b) {
  const info = { container: 'RIFF/WebP', chunks: [], warnings: [] };
  const riffSize = u32le(b, 4);
  if (riffSize + 8 < b.length) info.trailing = describeTrailing(b, riffSize + 8);
  let o = 12;
  let frames = 0;
  const end = Math.min(b.length, riffSize + 8);
  while (o + 8 <= end) {
    const type = ascii(b, o, 4);
    const len = u32le(b, o + 4);
    const d = o + 8;
    info.chunks.push({ type: type.trim() || type, offset: o, length: len });
    if (type === 'VP8X') {
      const f = b[d];
      info.vp8x = { icc: !!(f & 0x20), alpha: !!(f & 0x10), exif: !!(f & 0x08), xmp: !!(f & 0x04), animation: !!(f & 0x02) };
      info.width = u24le(b, d + 4) + 1; info.height = u24le(b, d + 7) + 1;
    } else if (type === 'VP8 ') {
      info.compression = info.compression || 'Lossy (VP8)';
      if (!info.width && b[d + 3] === 0x9d && b[d + 4] === 0x01 && b[d + 5] === 0x2a) {
        info.width = u16le(b, d + 6) & 0x3fff; info.height = u16le(b, d + 8) & 0x3fff;
      }
    } else if (type === 'VP8L') {
      info.compression = info.compression || 'Lossless (VP8L)';
      if (b[d] === 0x2f) {
        const bits = u32le(b, d + 1);
        if (!info.width) { info.width = (bits & 0x3fff) + 1; info.height = ((bits >> 14) & 0x3fff) + 1; }
        if ((bits >> 28) & 1) info.alphaUsed = true;
      }
    } else if (type === 'ALPH') info.alphaChunk = true;
    else if (type === 'ICCP') info.icc = b.slice(d, d + len);
    else if (type === 'ANMF') frames++;
    else if (type === 'C2PA') info.c2paChunk = { offset: d, length: len };
    o = d + len + (len & 1);
  }
  if (frames) info.frames = frames;
  info.animated = frames > 1 || !!info.vp8x?.animation;
  info.hasAlpha = !!(info.vp8x?.alpha || info.alphaChunk || info.alphaUsed);
  info.bitDepth = 8;
  return info;
}

// ---------------------------------------------------------------- GIF
function parseGif(b) {
  const info = { container: 'GIF', version: ascii(b, 0, 6), warnings: [], extensions: [] };
  info.width = u16le(b, 6); info.height = u16le(b, 8);
  const packed = b[10];
  let o = 13;
  if (packed & 0x80) o += 3 * (1 << ((packed & 7) + 1));
  info.globalPalette = packed & 0x80 ? 1 << ((packed & 7) + 1) : 0;
  let frames = 0; let transparent = false;
  const skipSub = (p) => { while (p < b.length && b[p] !== 0) p += b[p] + 1; return p + 1; };
  while (o < b.length) {
    const t = b[o];
    if (t === 0x3b) { o++; break; }
    if (t === 0x21) {
      const label = b[o + 1];
      if (label === 0xf9) { if (b[o + 3] & 1) transparent = true; }
      else if (label === 0xff) {
        const app = ascii(b, o + 3, 11);
        info.extensions.push(app.replace(/[^\x20-\x7e]/g, ''));
        if (app.startsWith('NETSCAPE2.0')) info.loop = u16le(b, o + 16) || 'нескінченно';
      } else if (label === 0xfe) info.extensions.push('Коментар');
      o = skipSub(o + 2);
    } else if (t === 0x2c) {
      frames++;
      const lp = b[o + 9];
      o += 10;
      if (lp & 0x80) o += 3 * (1 << ((lp & 7) + 1));
      o = skipSub(o + 1);
    } else { info.warnings.push(`Невідомий блок 0x${t.toString(16)} на позиції ${o}`); break; }
  }
  if (o < b.length) info.trailing = describeTrailing(b, o);
  info.frames = frames;
  info.animated = frames > 1;
  info.hasAlpha = transparent;
  info.bitDepth = 8;
  return info;
}

// ---------------------------------------------------------------- ISOBMFF (AVIF / HEIC)
const C2PA_BMFF_UUID = 'd8fec3d61b0e483c92975828877ec481';
function parseBmff(b, id) {
  const info = { container: 'ISOBMFF (HEIF)', boxes: [], warnings: [] };
  info.majorBrand = ascii(b, 8, 4);
  const sizes = [];
  const walk = (start, end, depth, path) => {
    let o = start;
    let guard = 0;
    while (o + 8 <= end && guard++ < 5000) {
      let size = u32be(b, o);
      const type = ascii(b, o + 4, 4);
      let hdr = 8;
      if (size === 1) { size = u64be(b, o + 8); hdr = 16; } else if (size === 0) size = end - o;
      if (size < hdr || o + size > end) break;
      const d = o + hdr;
      if (depth === 0) info.boxes.push({ type, offset: o, length: size });
      if (type === 'meta') walk(d + 4, o + size, depth + 1, path + '/meta');
      else if (type === 'iprp' || type === 'ipco') walk(d, o + size, depth + 1, path + '/' + type);
      else if (type === 'ispe') sizes.push([u32be(b, d + 4), u32be(b, d + 8)]);
      else if (type === 'pixi') { const n = b[d + 4]; info.bitDepth = b[d + 5]; info.channelsPixi = n; }
      else if (type === 'colr') {
        const ct = ascii(b, d, 4);
        if (ct === 'nclx') info.nclx = { primaries: u16be(b, d + 4), transfer: u16be(b, d + 6), matrix: u16be(b, d + 8), fullRange: !!(b[d + 10] & 0x80) };
        else if (ct === 'prof' || ct === 'rICC') info.icc = b.slice(d + 4, o + size);
      } else if (type === 'auxC') {
        const urn = cstring(b, d + 4, 200).text;
        if (/alpha/i.test(urn)) info.hasAlpha = true;
        if (/depth/i.test(urn)) info.hasDepth = true;
      } else if (type === 'uuid' && depth === 0) {
        const hex = Array.from(b.subarray(d, d + 16), (x) => x.toString(16).padStart(2, '0')).join('');
        if (hex === C2PA_BMFF_UUID) info.c2paUuid = { offset: d + 16, end: o + size };
      }
      o += size;
    }
  };
  walk(0, b.length, 0, '');
  if (sizes.length) {
    sizes.sort((a, z) => z[0] * z[1] - a[0] * a[1]);
    [info.width, info.height] = sizes[0];
  }
  info.hasAlpha = !!info.hasAlpha;
  info.codec = id === 'avif' ? 'AV1' : 'HEVC (H.265)';
  return info;
}

// ---------------------------------------------------------------- BMP / TIFF / JXL
function parseBmp(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = dv.getInt32(18, true);
  const h = dv.getInt32(22, true);
  const bpp = u16le(b, 28);
  return { container: 'BMP', width: Math.abs(w), height: Math.abs(h), bitDepth: bpp, hasAlpha: bpp === 32, compression: ['BI_RGB', 'RLE8', 'RLE4', 'BITFIELDS', 'JPEG', 'PNG', 'ALPHABITFIELDS'][u32le(b, 30)] || '—', warnings: [] };
}

function parseTiff(b) {
  const le = b[0] === 0x49;
  const r16 = (o) => (le ? u16le(b, o) : u16be(b, o));
  const r32 = (o) => (le ? u32le(b, o) : u32be(b, o));
  const info = { container: 'TIFF', warnings: [] };
  try {
    const ifd = r32(4);
    const n = r16(ifd);
    for (let i = 0; i < n && i < 512; i++) {
      const e = ifd + 2 + i * 12;
      const tag = r16(e); const type = r16(e + 2);
      const val = type === 3 ? r16(e + 8) : r32(e + 8);
      if (tag === 256) info.width = val;
      if (tag === 257) info.height = val;
      if (tag === 258) info.bitDepth = type === 3 && r32(e + 4) === 1 ? val : 8;
      if (tag === 262) info.photometric = val;
      if (tag === 338) info.hasAlpha = true;
    }
    if (info.photometric === 5) info.colorModel = 'CMYK';
  } catch (e) { info.warnings.push('Не вдалося розібрати TIFF'); }
  return info;
}

/** Повний технічний розбір файлу. */
export async function analyzeContainer(bytes) {
  const id = sniff(bytes);
  let info;
  try {
    if (id === 'jpeg') info = parseJpeg(bytes);
    else if (id === 'png') info = await parsePng(bytes);
    else if (id === 'webp') info = parseWebp(bytes);
    else if (id === 'gif') info = parseGif(bytes);
    else if (id === 'avif' || id === 'heic') info = parseBmff(bytes, id);
    else if (id === 'bmp') info = parseBmp(bytes);
    else if (id === 'tiff') info = parseTiff(bytes);
    else info = { container: FORMATS[id]?.name || '—', warnings: [] };
  } catch (e) {
    info = { container: FORMATS[id]?.name || '—', warnings: [`Помилка розбору структури: ${e.message}`] };
  }
  info.id = id;
  info.formatName = FORMATS[id]?.name || 'Невідомий';
  info.mime = FORMATS[id]?.mime || '';
  return info;
}

// ---------------------------------------------------------------- Пропорції
export const STANDARD_RATIOS = [
  { label: '1:1', v: 1, use: 'стрічка Instagram/Facebook' },
  { label: '4:5', v: 4 / 5, use: 'вертикальний пост Instagram/Facebook' },
  { label: '9:16', v: 9 / 16, use: 'Stories / Reels / TikTok' },
  { label: '16:9', v: 16 / 9, use: 'YouTube, горизонтальне відео' },
  { label: '1.91:1', v: 1.91, use: 'посилання/реклама Facebook, OG-зображення' },
  { label: '4:3', v: 4 / 3, use: 'класичне фото' },
  { label: '3:4', v: 3 / 4, use: 'вертикальне фото' },
  { label: '3:2', v: 3 / 2, use: 'фото з камери' },
  { label: '2:3', v: 2 / 3, use: 'Pinterest' },
  { label: '2:1', v: 2, use: 'банер' },
  { label: '21:9', v: 21 / 9, use: 'панорама' },
];

function gcd(a, z) { return z ? gcd(z, a % z) : a; }

export function aspectInfo(w, h) {
  if (!w || !h) return null;
  const g = gcd(w, h);
  const exact = `${w / g}:${h / g}`;
  const r = w / h;
  let best = STANDARD_RATIOS[0]; let bestErr = Infinity;
  for (const s of STANDARD_RATIOS) {
    const err = Math.abs(Math.log(r / s.v));
    if (err < bestErr) { bestErr = err; best = s; }
  }
  const deviationPct = (Math.exp(bestErr) - 1) * 100;
  return { ratio: +r.toFixed(4), exact: w / g <= 100 ? exact : `${r.toFixed(3)}:1`, nearest: best.label, nearestUse: best.use, deviationPct: +deviationPct.toFixed(2), matches: deviationPct < 1 };
}
