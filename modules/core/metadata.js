// TopUniq 2.0 — Automatic Metadata Engine.
// Нативний (без бібліотек) аналіз метаданих JPEG / PNG / WebP / GIF:
//   EXIF (IFD0, ExifIFD, GPS, IFD1-мініатюра), XMP, IPTC-IIM (Photoshop APP13), ICC, C2PA/JUMBF, коментарі PNG/JPEG.
// Класифікує поля на персональні (видаляються), технічні (видаляються разом з перекодуванням)
// та ті, що треба ЗБЕРЕГТИ: авторські права, автор, кредит/джерело, позначка AI-походження (DigitalSourceType).
// Запис збережених полів у вихідний файл: EXIF (JPEG/WebP) + XMP (JPEG/PNG/WebP) + iTXt Copyright/Author (PNG).

const td = new TextDecoder('utf-8');
const tdLatin1 = new TextDecoder('latin1');
const te = new TextEncoder();

// ---------------------------------------------------------------- формат за сигнатурою
export function detectFormat(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'bmp';
  const ftyp = String.fromCharCode(b[4], b[5], b[6], b[7]);
  if (ftyp === 'ftyp') {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (/avif|avis/.test(brand)) return 'avif';
    if (/heic|heix|hevc|heim|heis|mif1|msf1/.test(brand)) return 'heic';
  }
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)) return 'tiff';
  return null;
}

export const FORMAT_MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', tiff: 'image/tiff' };

// ---------------------------------------------------------------- EXIF / TIFF
const EXIF_TAGS = {
  0x010e: 'ImageDescription', 0x010f: 'Make', 0x0110: 'Model', 0x0112: 'Orientation', 0x0131: 'Software', 0x0132: 'DateTime',
  0x013b: 'Artist', 0x013c: 'HostComputer', 0x8298: 'Copyright', 0x8769: 'ExifIFDPointer', 0x8825: 'GPSInfoIFDPointer',
  0x9c9b: 'XPTitle', 0x9c9c: 'XPComment', 0x9c9d: 'XPAuthor', 0x9c9e: 'XPKeywords', 0x9c9f: 'XPSubject',
  0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x9286: 'UserComment', 0x927c: 'MakerNote',
  0xa420: 'ImageUniqueID', 0xa430: 'CameraOwnerName', 0xa431: 'BodySerialNumber', 0xa432: 'LensSpecification',
  0xa433: 'LensMake', 0xa434: 'LensModel', 0xa435: 'LensSerialNumber', 0xc62f: 'CameraSerialNumber', 0xfde8: 'OwnerName',
  0xa005: 'InteropIFDPointer', 0x0201: 'JPEGInterchangeFormat', 0x0202: 'JPEGInterchangeFormatLength',
};

// Категорії полів (людиночитані назви — для звіту)
const EXIF_CLASS = {
  ImageDescription: 'comment', XPTitle: 'comment', XPComment: 'comment', XPSubject: 'comment', XPKeywords: 'comment', UserComment: 'comment',
  CameraOwnerName: 'owner', OwnerName: 'owner', HostComputer: 'owner',
  BodySerialNumber: 'serial', LensSerialNumber: 'serial', CameraSerialNumber: 'serial', ImageUniqueID: 'serial', MakerNote: 'serial',
  DateTimeOriginal: 'datetime', DateTimeDigitized: 'datetime', DateTime: 'datetime',
  Make: 'device', Model: 'device', LensMake: 'device', LensModel: 'device', LensSpecification: 'device', Software: 'device',
  Artist: 'preserve', XPAuthor: 'preserve', Copyright: 'preserve',
};

function readTiff(t) {
  const out = { tags: {}, gps: {}, hasThumbnail: false, errors: [] };
  if (t.length < 8) return out;
  const le = t[0] === 0x49;
  const u16 = (o) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = (o) => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16) | (t[o + 3] << 24)) >>> 0 : ((t[o] << 24) | (t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]) >>> 0);
  const SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  const seen = new Set();
  const readIfd = (off, target, isGps) => {
    if (!off || off + 2 > t.length || seen.has(off)) return 0;
    seen.add(off);
    const n = u16(off);
    if (n > 1000) { out.errors.push('IFD: занадто багато записів'); return 0; }
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      if (e + 12 > t.length) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      const size = (SIZES[type] || 1) * count;
      const vOff = size <= 4 ? e + 8 : u32(e + 8);
      if (vOff + size > t.length) continue;
      let value;
      if (type === 2) value = td.decode(t.subarray(vOff, vOff + count)).replace(/\0+$/, '');
      else if (type === 3) value = count === 1 ? u16(vOff) : Array.from({ length: Math.min(count, 64) }, (_, k) => u16(vOff + k * 2));
      else if (type === 4 || type === 9) value = count === 1 ? u32(vOff) : Array.from({ length: Math.min(count, 64) }, (_, k) => u32(vOff + k * 4));
      else if (type === 5 || type === 10) value = Array.from({ length: Math.min(count, 16) }, (_, k) => { const d = u32(vOff + k * 8 + 4); return d ? u32(vOff + k * 8) / d : 0; });
      else value = t.subarray(vOff, vOff + Math.min(size, 4096));
      if (isGps) { target[`GPS_${tag}`] = value; continue; }
      const name = EXIF_TAGS[tag] || `0x${tag.toString(16).padStart(4, '0')}`;
      if (name === 'XPTitle' || name === 'XPComment' || name === 'XPAuthor' || name === 'XPKeywords' || name === 'XPSubject') {
        const bytes = t.subarray(vOff, vOff + size);
        value = new TextDecoder('utf-16le').decode(bytes).replace(/\0+$/, '');
      } else if (name === 'UserComment' && value instanceof Uint8Array) {
        const prefix = tdLatin1.decode(value.subarray(0, 8));
        const body = value.subarray(8);
        value = (prefix.startsWith('UNICODE') ? new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(body) : td.decode(body)).replace(/\0+$/, '').trim();
      } else if (name === 'MakerNote') {
        value = `<${size} байт>`;
      }
      target[name] = value;
      if (name === 'ExifIFDPointer') readIfd(Number(value), target, false);
      if (name === 'GPSInfoIFDPointer') readIfd(Number(value), out.gps, true);
    }
    return u32(off + 2 + n * 12);
  };
  const ifd0 = u32(4);
  const ifd1 = readIfd(ifd0, out.tags, false);
  if (ifd1 && ifd1 < t.length) {
    const thumb = {};
    readIfd(ifd1, thumb, false);
    out.hasThumbnail = !!(thumb.JPEGInterchangeFormat || thumb['0x0111']);
  }
  delete out.tags.ExifIFDPointer; delete out.tags.GPSInfoIFDPointer; delete out.tags.InteropIFDPointer;
  return out;
}

// ---------------------------------------------------------------- XMP
const NS = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  dc: 'http://purl.org/dc/elements/1.1/',
  xmpRights: 'http://ns.adobe.com/xap/1.0/rights/',
  photoshop: 'http://ns.adobe.com/photoshop/1.0/',
  exif: 'http://ns.adobe.com/exif/1.0/',
  aux: 'http://ns.adobe.com/exif/1.0/aux/',
  exifEX: 'http://cipa.jp/exif/1.0/',
  iptcCore: 'http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/',
  iptcExt: 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/',
  xmp: 'http://ns.adobe.com/xap/1.0/',
  xmpMM: 'http://ns.adobe.com/xap/1.0/mm/',
  tiff: 'http://ns.adobe.com/tiff/1.0/',
};

function classifyXmp(ns, local) {
  if (ns === NS.exif && /^GPS/.test(local)) return 'gps';
  if ((ns === NS.aux && /SerialNumber/.test(local)) || (ns === NS.exifEX && /SerialNumber/.test(local)) || (ns === NS.exif && local === 'ImageUniqueID')) return 'serial';
  if ((ns === NS.aux && local === 'OwnerName') || (ns === NS.exifEX && local === 'CameraOwnerName')) return 'owner';
  if (ns === NS.iptcCore && (local === 'CreatorContactInfo' || /^Ci/.test(local))) return 'contact';
  if ((ns === NS.iptcCore && /^(Location|CountryCode|SubLocation)$/.test(local)) || (ns === NS.photoshop && /^(City|State|Country)$/.test(local)) || (ns === NS.iptcExt && /^Location(Created|Shown)$/.test(local))) return 'location';
  if ((ns === NS.dc && local === 'description') || (ns === NS.exif && local === 'UserComment') || (ns === NS.photoshop && /^(Instructions|CaptionWriter)$/.test(local))) return 'comment';
  if ((ns === NS.dc && local === 'creator') || (ns === NS.dc && local === 'rights') || ns === NS.xmpRights || (ns === NS.photoshop && /^(Credit|Source)$/.test(local)) || (ns === NS.iptcExt && local === 'DigitalSourceType')) return 'preserve';
  if (ns === NS.tiff || ns === NS.exif || ns === NS.aux || ns === NS.exifEX || (ns === NS.xmp && /CreatorTool/.test(local))) return 'device';
  return 'other';
}

function textOf(el) {
  const lis = el.getElementsByTagNameNS(NS.rdf, 'li');
  if (lis.length) return Array.from(lis).map((li) => li.textContent.trim()).filter(Boolean);
  return el.textContent.trim();
}

export function parseXmp(xml) {
  const res = { fields: [], preserved: {} };
  if (typeof DOMParser === 'undefined') return res;
  let doc;
  try { doc = new DOMParser().parseFromString(xml.replace(/^[^<]+/, ''), 'application/xml'); } catch (e) { return res; }
  if (!doc || doc.getElementsByTagName('parsererror').length) return res;
  const descs = doc.getElementsByTagNameNS(NS.rdf, 'Description');
  const push = (ns, local, value) => {
    const cls = classifyXmp(ns, local);
    res.fields.push({ ns, name: local, cls, value: Array.isArray(value) ? value.join('; ') : String(value).slice(0, 300) });
    if (cls === 'preserve') {
      const key = `${Object.keys(NS).find((k) => NS[k] === ns) || ns}:${local}`;
      res.preserved[key] = value;
    }
  };
  for (const d of Array.from(descs)) {
    for (const a of Array.from(d.attributes)) {
      if (!a.namespaceURI || a.namespaceURI === NS.rdf || a.namespaceURI === 'http://www.w3.org/2000/xmlns/') continue;
      push(a.namespaceURI, a.localName, a.value);
    }
    for (const child of Array.from(d.children)) {
      if (!child.namespaceURI) continue;
      push(child.namespaceURI, child.localName, textOf(child));
    }
  }
  return res;
}

// ---------------------------------------------------------------- IPTC-IIM (APP13)
const IPTC_FIELDS = {
  80: ['By-line', 'preserve'], 116: ['CopyrightNotice', 'preserve'], 110: ['Credit', 'preserve'], 115: ['Source', 'preserve'],
  120: ['Caption', 'comment'], 122: ['Writer', 'contact'], 118: ['Contact', 'contact'], 90: ['City', 'location'], 92: ['Sublocation', 'location'],
  95: ['Province', 'location'], 100: ['CountryCode', 'location'], 101: ['Country', 'location'], 25: ['Keywords', 'other'], 5: ['ObjectName', 'other'],
  55: ['DateCreated', 'datetime'], 60: ['TimeCreated', 'datetime'], 40: ['SpecialInstructions', 'comment'],
};
function parseIptc(app13) {
  const fields = [];
  // Photoshop 3.0\0 + 8BIM ресурси
  let i = 14;
  while (i + 12 <= app13.length) {
    if (app13[i] !== 0x38 || app13[i + 1] !== 0x42 || app13[i + 2] !== 0x49 || app13[i + 3] !== 0x4d) break;
    const id = (app13[i + 4] << 8) | app13[i + 5];
    const nameLen = app13[i + 6];
    let p = i + 7 + nameLen; if ((nameLen + 1) % 2) p++;
    const size = (app13[p] << 24) | (app13[p + 1] << 16) | (app13[p + 2] << 8) | app13[p + 3];
    const data = app13.subarray(p + 4, p + 4 + size);
    if (id === 0x0404) {
      let k = 0;
      while (k + 5 <= data.length && data[k] === 0x1c) {
        const rec = data[k + 1], ds = data[k + 2], len = (data[k + 3] << 8) | data[k + 4];
        const val = td.decode(data.subarray(k + 5, k + 5 + len));
        if (rec === 2 && IPTC_FIELDS[ds]) fields.push({ name: IPTC_FIELDS[ds][0], cls: IPTC_FIELDS[ds][1], value: val });
        k += 5 + len;
      }
    }
    i = p + 4 + size + (size % 2);
  }
  return fields;
}

// ---------------------------------------------------------------- ICC
export function parseIcc(icc) {
  if (!icc || icc.length < 132) return null;
  const cs = tdLatin1.decode(icc.subarray(16, 20)).trim();
  const u32 = (o) => ((icc[o] << 24) | (icc[o + 1] << 16) | (icc[o + 2] << 8) | icc[o + 3]) >>> 0;
  let description = '';
  const n = u32(128);
  for (let k = 0; k < Math.min(n, 100); k++) {
    const e = 132 + k * 12;
    if (e + 12 > icc.length) break;
    const sig = tdLatin1.decode(icc.subarray(e, e + 4));
    if (sig !== 'desc') continue;
    const off = u32(e + 4), size = u32(e + 8);
    const tag = icc.subarray(off, off + size);
    const type = tdLatin1.decode(tag.subarray(0, 4));
    if (type === 'desc') { const len = u32(off + 8); description = tdLatin1.decode(tag.subarray(12, 12 + len)).replace(/\0+$/, ''); }
    else if (type === 'mluc') {
      const recSize = u32(off + 12), rOff = u32(off + 16 + 4 + 4) /* перша мова */, rLen = u32(off + 16 + 4);
      void recSize;
      description = new TextDecoder('utf-16be').decode(tag.subarray(rOff, rOff + rLen)).replace(/\0+$/, '');
    }
  }
  let colorSpace = 'other';
  if (cs === 'CMYK') colorSpace = 'cmyk';
  else if (cs === 'GRAY') colorSpace = 'gray';
  else if (/display\s*p3|dci-?p3|\bp3\b/i.test(description)) colorSpace = 'display-p3';
  else if (/adobe\s*rgb/i.test(description)) colorSpace = 'adobe-rgb';
  else if (/srgb|iec\s*61966/i.test(description)) colorSpace = 'srgb';
  else if (/prophoto|romm/i.test(description)) colorSpace = 'prophoto';
  return { colorSpace, description, dataColorSpace: cs, size: icc.length };
}

async function inflate(bytes) {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('deflate');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (e) { return null; }
}

// ---------------------------------------------------------------- C2PA / JUMBF
const AI_SOURCE_RE = /(compositeWithTrainedAlgorithmicMedia|trainedAlgorithmicMedia|algorithmicMedia)/;
function scanC2pa(bytesList) {
  const res = { present: false, aiGenerated: null, size: 0 };
  for (const b of bytesList) {
    if (!b || !b.length) continue;
    const s = tdLatin1.decode(b);
    if (s.includes('jumb') && (s.includes('c2pa') || s.includes('jumd'))) {
      res.present = true;
      res.size += b.length;
      const m = s.match(AI_SOURCE_RE);
      if (m) res.aiGenerated = m[1];
      const cg = s.match(/claim_generator[^\x20-\x7e]{0,4}([\x20-\x7e]{3,80})/);
      if (cg && !res.claimGenerator) res.claimGenerator = cg[1];
    }
  }
  return res;
}

// ---------------------------------------------------------------- Головний аналіз
export async function analyze(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const format = detectFormat(b);
  const r = {
    format, width: null, height: null, hasAlpha: null, progressive: null, animated: false,
    exif: null, xmp: null, iptc: [], icc: null, c2pa: { present: false }, comments: [], textChunks: [],
    segments: [], errors: [],
  };
  try {
    if (format === 'jpeg') await analyzeJpeg(b, r);
    else if (format === 'png') await analyzePng(b, r);
    else if (format === 'webp') await analyzeWebp(b, r);
    else if (format === 'gif') { r.width = b[6] | (b[7] << 8); r.height = b[8] | (b[9] << 8); r.hasAlpha = null; }
  } catch (e) {
    r.errors.push(String(e && e.message || e));
  }
  r.summary = summarize(r);
  return r;
}

async function analyzeJpeg(b, r) {
  let i = 2;
  const icc = [];
  const app11 = [];
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) { r.errors.push(`JPEG: неочікуваний байт на позиції ${i}`); break; }
    let m = b[i + 1];
    while (m === 0xff && i + 2 < b.length) { i++; m = b[i + 1]; }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0xd9) break;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) { r.errors.push('JPEG: пошкоджений сегмент'); break; }
    const data = b.subarray(i + 4, i + 2 + len);
    const name = m >= 0xe0 && m <= 0xef ? `APP${m - 0xe0}` : m === 0xfe ? 'COM' : m === 0xda ? 'SOS' : `0x${m.toString(16)}`;
    r.segments.push({ marker: name, size: len });
    if (m === 0xe1) {
      const head = tdLatin1.decode(data.subarray(0, 40));
      if (head.startsWith('Exif\0')) r.exif = readTiff(data.subarray(6));
      else if (head.startsWith('http://ns.adobe.com/xap/1.0/\0')) r.xmp = (r.xmp || '') + td.decode(data.subarray(29));
      else if (head.startsWith('http://ns.adobe.com/xmp/extension/')) r.xmpExtended = true;
    } else if (m === 0xe2 && tdLatin1.decode(data.subarray(0, 12)) === 'ICC_PROFILE\0') {
      icc.push({ seq: data[12], bytes: data.subarray(14) });
    } else if (m === 0xed && tdLatin1.decode(data.subarray(0, 14)).startsWith('Photoshop 3.0')) {
      r.iptc.push(...parseIptc(data));
    } else if (m === 0xeb) {
      app11.push(data);
    } else if (m === 0xfe) {
      r.comments.push(td.decode(data).slice(0, 300));
    } else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      r.height = (data[1] << 8) | data[2];
      r.width = (data[3] << 8) | data[4];
      r.progressive = m === 0xc2 || m === 0xc6 || m === 0xca || m === 0xce;
      r.hasAlpha = false;
    }
    if (m === 0xda) break;
    i += 2 + len;
  }
  if (icc.length) {
    icc.sort((a, z) => a.seq - z.seq);
    const total = icc.reduce((s, x) => s + x.bytes.length, 0);
    const all = new Uint8Array(total);
    let o = 0; for (const x of icc) { all.set(x.bytes, o); o += x.bytes.length; }
    r.icc = parseIcc(all);
    r.iccBytes = all;
  }
  r.c2pa = scanC2pa(app11);
}

async function analyzePng(b, r) {
  let i = 8;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let colorType = null, hasTrns = false;
  while (i + 8 <= b.length) {
    const len = dv.getUint32(i);
    const type = tdLatin1.decode(b.subarray(i + 4, i + 8));
    if (i + 12 + len > b.length) { r.errors.push('PNG: обрізаний chunk ' + type); break; }
    const data = b.subarray(i + 8, i + 8 + len);
    r.segments.push({ marker: type, size: len });
    if (type === 'IHDR') { r.width = dv.getUint32(i + 8); r.height = dv.getUint32(i + 12); r.bitDepth = data[8]; colorType = data[9]; }
    else if (type === 'tRNS') hasTrns = true;
    else if (type === 'acTL') r.animated = true;
    else if (type === 'eXIf') r.exif = readTiff(data);
    else if (type === 'iCCP') {
      const z = data.indexOf(0);
      const prof = await inflate(data.subarray(z + 2));
      if (prof) { r.icc = parseIcc(prof); r.iccBytes = prof; } else r.icc = { colorSpace: 'other', description: tdLatin1.decode(data.subarray(0, z)) };
    } else if (type === 'sRGB') { if (!r.icc) r.icc = { colorSpace: 'srgb', description: 'sRGB (chunk sRGB)' }; }
    else if (type === 'tEXt' || type === 'zTXt') {
      const z = data.indexOf(0);
      const keyword = tdLatin1.decode(data.subarray(0, z));
      let text = '';
      if (type === 'tEXt') text = tdLatin1.decode(data.subarray(z + 1));
      else { const inf = await inflate(data.subarray(z + 2)); text = inf ? tdLatin1.decode(inf) : '<стиснено>'; }
      r.textChunks.push({ keyword, text: text.slice(0, 300), cls: classifyPngText(keyword) });
    } else if (type === 'iTXt') {
      const z = data.indexOf(0);
      const keyword = tdLatin1.decode(data.subarray(0, z));
      const compressed = data[z + 1] === 1;
      let p = z + 3;
      const lz = data.indexOf(0, p); p = lz + 1;
      const tz = data.indexOf(0, p); p = tz + 1;
      let textBytes = data.subarray(p);
      if (compressed) textBytes = (await inflate(textBytes)) || new Uint8Array();
      const text = td.decode(textBytes);
      if (keyword === 'XML:com.adobe.xmp') r.xmp = (r.xmp || '') + text;
      else r.textChunks.push({ keyword, text: text.slice(0, 300), cls: classifyPngText(keyword) });
    } else if (type === 'caBX') {
      r.c2pa = scanC2pa([data]);
      r.c2pa.present = true;
    } else if (type === 'IEND') break;
    i += 12 + len;
  }
  r.hasAlpha = colorType === 4 || colorType === 6 || hasTrns;
}

function classifyPngText(keyword) {
  const k = keyword.toLowerCase();
  if (k === 'copyright' || k === 'author') return 'preserve';
  if (k === 'comment' || k === 'description' || k === 'title' || k === 'disclaimer' || k === 'warning') return 'comment';
  if (k === 'creation time' || k === 'date:create' || k === 'date:modify') return 'datetime';
  if (k === 'software' || k === 'source') return 'device';
  if (/gps|location|latitude|longitude/.test(k)) return 'gps';
  return 'other';
}

async function analyzeWebp(b, r) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 12;
  const c2 = [];
  while (i + 8 <= b.length) {
    const type = tdLatin1.decode(b.subarray(i, i + 4));
    const len = dv.getUint32(i + 4, true);
    const data = b.subarray(i + 8, i + 8 + len);
    r.segments.push({ marker: type.trim(), size: len });
    if (type === 'VP8X') {
      r.hasAlpha = !!(data[0] & 0x10);
      r.animated = !!(data[0] & 0x02);
      r.width = 1 + (data[4] | (data[5] << 8) | (data[6] << 16));
      r.height = 1 + (data[7] | (data[8] << 8) | (data[9] << 16));
    } else if (type === 'VP8 ' && r.width == null) {
      r.width = (data[6] | (data[7] << 8)) & 0x3fff; r.height = (data[8] | (data[9] << 8)) & 0x3fff; r.hasAlpha = false;
    } else if (type === 'VP8L' && r.width == null) {
      const bits = data[1] | (data[2] << 8) | (data[3] << 16) | (data[4] << 24);
      r.width = (bits & 0x3fff) + 1; r.height = ((bits >> 14) & 0x3fff) + 1; r.hasAlpha = !!((bits >> 28) & 1);
    } else if (type === 'ICCP') { r.icc = parseIcc(data); r.iccBytes = data; }
    else if (type === 'EXIF') { const off = tdLatin1.decode(data.subarray(0, 6)) === 'Exif\0\0' ? 6 : 0; r.exif = readTiff(data.subarray(off)); }
    else if (type === 'XMP ') r.xmp = td.decode(data);
    else if (type === 'C2PA') c2.push(data);
    i += 8 + len + (len % 2);
  }
  if (c2.length) { r.c2pa = scanC2pa(c2); r.c2pa.present = true; }
}

// ---------------------------------------------------------------- Підсумок: що видаляється, що зберігається
const CLASS_LABELS = {
  gps: 'Геолокація (GPS)', serial: 'Серійні номери / ідентифікатори пристрою', owner: 'Власник пристрою', contact: 'Контактні дані',
  location: 'Назви місць зйомки', comment: 'Особисті коментарі й описи', datetime: 'Дата й час зйомки', device: 'Технічні дані камери/ПЗ', other: 'Інші поля',
};
export { CLASS_LABELS };

function summarize(r) {
  const removed = {}; // cls -> [field names]
  const add = (cls, name) => { (removed[cls] = removed[cls] || []).push(name); };
  const preserved = {};
  if (r.exif) {
    for (const [name, value] of Object.entries(r.exif.tags)) {
      if (name === 'Orientation' || /^0x/.test(name) || name === 'JPEGInterchangeFormat' || name === 'JPEGInterchangeFormatLength') continue;
      const cls = EXIF_CLASS[name] || 'device';
      if (cls === 'preserve') {
        const v = typeof value === 'string' ? value.trim() : '';
        if (v) { if (name === 'Copyright') preserved.copyright = preserved.copyright || v; else preserved.creator = preserved.creator || v; }
      } else add(cls, name);
    }
    if (Object.keys(r.exif.gps).length) add('gps', `GPS (${Object.keys(r.exif.gps).length} полів)`);
    if (r.exif.hasThumbnail) add('other', 'Мініатюра EXIF (може містити оригінальний кадр)');
  }
  let xmpFields = [];
  if (r.xmp) {
    const x = parseXmp(r.xmp);
    xmpFields = x.fields;
    for (const f of x.fields) {
      if (f.cls === 'preserve') continue;
      add(f.cls, `XMP ${f.name}`);
    }
    const p = x.preserved;
    const first = (v) => (Array.isArray(v) ? v[0] : v);
    if (p['dc:rights']) preserved.copyright = preserved.copyright || first(p['dc:rights']);
    if (p['dc:creator']) preserved.creator = preserved.creator || (Array.isArray(p['dc:creator']) ? p['dc:creator'].join('; ') : p['dc:creator']);
    if (p['photoshop:Credit']) preserved.credit = first(p['photoshop:Credit']);
    if (p['photoshop:Source']) preserved.source = first(p['photoshop:Source']);
    if (p['xmpRights:WebStatement']) preserved.webStatement = first(p['xmpRights:WebStatement']);
    if (p['xmpRights:UsageTerms']) preserved.usageTerms = first(p['xmpRights:UsageTerms']);
    if (p['xmpRights:Marked']) preserved.marked = String(first(p['xmpRights:Marked']));
    if (p['iptcExt:DigitalSourceType']) preserved.digitalSourceType = first(p['iptcExt:DigitalSourceType']);
  }
  for (const f of r.iptc) {
    if (f.cls === 'preserve') {
      if (f.name === 'CopyrightNotice') preserved.copyright = preserved.copyright || f.value;
      else if (f.name === 'By-line') preserved.creator = preserved.creator || f.value;
      else if (f.name === 'Credit') preserved.credit = preserved.credit || f.value;
      else if (f.name === 'Source') preserved.source = preserved.source || f.value;
    } else add(f.cls, `IPTC ${f.name}`);
  }
  for (const t of r.textChunks) {
    if (t.cls === 'preserve') {
      if (t.keyword.toLowerCase() === 'copyright') preserved.copyright = preserved.copyright || t.text;
      else preserved.creator = preserved.creator || t.text;
    } else add(t.cls, `PNG ${t.keyword}`);
  }
  if (r.comments.length) add('comment', `Коментар JPEG (${r.comments.length})`);
  if (r.c2pa && r.c2pa.present) {
    preserved.c2paSource = true;
    if (r.c2pa.aiGenerated && !preserved.digitalSourceType) preserved.digitalSourceType = `http://cv.iptc.org/newscodes/digitalsourcetype/${r.c2pa.aiGenerated}`;
  }
  const personalClasses = ['gps', 'serial', 'owner', 'contact', 'location', 'comment'];
  const personalCount = personalClasses.reduce((s, c) => s + (removed[c] ? removed[c].length : 0), 0);
  const orientation = r.exif && r.exif.tags.Orientation ? Number(r.exif.tags.Orientation) : 1;
  return { removed, preserved, personalCount, hasGps: !!removed.gps, orientation, xmpFieldCount: xmpFields.length };
}

// ---------------------------------------------------------------- Запис збережених полів
function xmlEsc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

export function hasPreserved(p) {
  return !!(p && (p.copyright || p.creator || p.credit || p.source || p.webStatement || p.usageTerms || p.digitalSourceType));
}

export function buildXmp(p) {
  const attrs = [];
  if (p.marked || p.copyright) attrs.push(`xmpRights:Marked="${p.marked && /false/i.test(p.marked) ? 'False' : 'True'}"`);
  if (p.webStatement) attrs.push(`xmpRights:WebStatement="${xmlEsc(p.webStatement)}"`);
  if (p.credit) attrs.push(`photoshop:Credit="${xmlEsc(p.credit)}"`);
  if (p.source) attrs.push(`photoshop:Source="${xmlEsc(p.source)}"`);
  if (p.digitalSourceType) attrs.push(`Iptc4xmpExt:DigitalSourceType="${xmlEsc(p.digitalSourceType)}"`);
  const body = [];
  if (p.creator) body.push(`   <dc:creator><rdf:Seq>${String(p.creator).split(/;\s*/).map((c) => `<rdf:li>${xmlEsc(c)}</rdf:li>`).join('')}</rdf:Seq></dc:creator>`);
  if (p.copyright) body.push(`   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(p.copyright)}</rdf:li></rdf:Alt></dc:rights>`);
  if (p.usageTerms) body.push(`   <xmpRights:UsageTerms><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(p.usageTerms)}</rdf:li></rdf:Alt></xmpRights:UsageTerms>`);
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="TopUniq 2.0">
 <rdf:RDF xmlns:rdf="${NS.rdf}">
  <rdf:Description rdf:about=""
    xmlns:dc="${NS.dc}"
    xmlns:xmpRights="${NS.xmpRights}"
    xmlns:photoshop="${NS.photoshop}"
    xmlns:Iptc4xmpExt="${NS.iptcExt}"${attrs.length ? '\n    ' + attrs.join('\n    ') : ''}>
${body.join('\n')}
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

/** Мінімальний EXIF (TIFF LE): IFD0 з Orientation=1, Artist, Copyright. */
export function buildExif(p) {
  const entries = [];
  entries.push({ tag: 0x0112, type: 3, count: 1, value: 1 });
  if (p.creator) entries.push({ tag: 0x013b, type: 2, bytes: te.encode(String(p.creator) + '\0') });
  if (p.copyright) entries.push({ tag: 0x8298, type: 2, bytes: te.encode(String(p.copyright) + '\0') });
  entries.sort((a, z) => a.tag - z.tag);
  const ifdSize = 2 + entries.length * 12 + 4;
  let dataOff = 8 + ifdSize;
  const extra = [];
  for (const e of entries) {
    if (e.bytes) { e.count = e.bytes.length; if (e.bytes.length > 4) { e.offset = dataOff; extra.push(e.bytes); dataOff += e.bytes.length + (e.bytes.length % 2); } }
  }
  const out = new Uint8Array(dataOff);
  const dv = new DataView(out.buffer);
  out.set([0x49, 0x49, 0x2a, 0x00]); dv.setUint32(4, 8, true);
  dv.setUint16(8, entries.length, true);
  entries.forEach((e, k) => {
    const o = 10 + k * 12;
    dv.setUint16(o, e.tag, true); dv.setUint16(o + 2, e.type, true); dv.setUint32(o + 4, e.count, true);
    if (e.type === 3) dv.setUint16(o + 8, e.value, true);
    else if (e.bytes.length <= 4) out.set(e.bytes, o + 8);
    else dv.setUint32(o + 8, e.offset, true);
  });
  dv.setUint32(10 + entries.length * 12, 0, true);
  let w = 8 + ifdSize;
  for (const x of extra) { out.set(x, w); w += x.length + (x.length % 2); }
  return out;
}

function concat(parts) {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function jpegSegment(marker, payload) {
  if (payload.length + 2 > 0xffff) throw new Error('Сегмент метаданих завеликий');
  const h = new Uint8Array([0xff, marker, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff]);
  return concat([h, payload]);
}

export function injectJpeg(bytes, p) {
  let pos = 2;
  if (bytes[2] === 0xff && bytes[3] === 0xe0) pos = 4 + ((bytes[4] << 8) | bytes[5]); // після APP0 JFIF
  const segs = [];
  segs.push(jpegSegment(0xe1, concat([te.encode('Exif\0\0'), buildExif(p)])));
  segs.push(jpegSegment(0xe1, concat([te.encode('http://ns.adobe.com/xap/1.0/\0'), te.encode(buildXmp(p))])));
  return concat([bytes.subarray(0, pos), ...segs, bytes.subarray(pos)]);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function pngChunk(type, data) {
  const head = new Uint8Array(8);
  const dv = new DataView(head.buffer);
  dv.setUint32(0, data.length);
  head.set(te.encode(type), 4);
  const typeAndData = concat([te.encode(type), data]);
  const crc = new Uint8Array(4); new DataView(crc.buffer).setUint32(0, crc32(typeAndData));
  return concat([head, data, crc]);
}
function iTXt(keyword, text) { return pngChunk('iTXt', concat([te.encode(keyword), new Uint8Array([0, 0, 0, 0, 0]), te.encode(text)])); }

export function injectPng(bytes, p) {
  const ihdrEnd = 8 + 12 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(8);
  const chunks = [iTXt('XML:com.adobe.xmp', buildXmp(p))];
  if (p.copyright) chunks.push(iTXt('Copyright', String(p.copyright)));
  if (p.creator) chunks.push(iTXt('Author', String(p.creator)));
  return concat([bytes.subarray(0, ihdrEnd), ...chunks, bytes.subarray(ihdrEnd)]);
}

export function injectWebp(bytes, p, { width, height, hasAlpha }) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffChunk = (type, data) => {
    const h = new Uint8Array(8); h.set(te.encode(type)); new DataView(h.buffer).setUint32(4, data.length, true);
    return concat([h, data, data.length % 2 ? new Uint8Array(1) : new Uint8Array(0)]);
  };
  let body = bytes.subarray(12);
  let vp8x;
  if (tdLatin1.decode(body.subarray(0, 4)) === 'VP8X') {
    const len = dv.getUint32(16, true);
    vp8x = new Uint8Array(body.subarray(8, 8 + len));
    body = body.subarray(8 + len + (len % 2));
  } else {
    vp8x = new Uint8Array(10);
    if (hasAlpha) vp8x[0] |= 0x10;
    const w = width - 1, h = height - 1;
    vp8x[4] = w & 0xff; vp8x[5] = (w >> 8) & 0xff; vp8x[6] = (w >> 16) & 0xff;
    vp8x[7] = h & 0xff; vp8x[8] = (h >> 8) & 0xff; vp8x[9] = (h >> 16) & 0xff;
  }
  vp8x[0] |= 0x08 | 0x04; // EXIF + XMP
  const parts = [riffChunk('VP8X', vp8x), body, riffChunk('EXIF', buildExif(p)), riffChunk('XMP ', te.encode(buildXmp(p)))];
  const payload = concat([te.encode('WEBP'), ...parts]);
  const head = new Uint8Array(8); head.set(te.encode('RIFF')); new DataView(head.buffer).setUint32(4, payload.length, true);
  return concat([head, payload]);
}

/** Записує збережені поля у закодований файл. Повертає новий Blob (або вихідний, якщо зберігати нічого). */
export async function writePreserved(blob, mime, preserved, dims = {}) {
  if (!hasPreserved(preserved)) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let out;
  if (mime === 'image/jpeg') out = injectJpeg(bytes, preserved);
  else if (mime === 'image/png') out = injectPng(bytes, preserved);
  else if (mime === 'image/webp') out = injectWebp(bytes, preserved, dims);
  else return blob;
  return new Blob([out], { type: mime });
}
