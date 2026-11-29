// Діагностика: власний структурний парсер C2PA (Content Credentials) / JUMBF.
// Знаходить маніфести в JPEG APP11, PNG caBX, WebP «C2PA», ISOBMFF uuid, а також «сирі» JUMBF-сигнатури.
// Розбирає дерево боксів, claim (CBOR), твердження (assertions), підпис COSE_Sign1 та сертифікат X.509.
// ВАЖЛИВО: це лише структурний аналіз — криптографічну дійсність підпису він НЕ підтверджує.
import { u32be, u64be, ascii, cstring, uuidString, utf8Decode, indexOfBytes, toHex, u16be } from './binary.js';

const ISO_SUFFIX = '-0011-0010-8000-00aa00389b71';
const UUID_NAMES = {
  c2pa: 'Сховище маніфестів C2PA', c2ma: 'Маніфест', c2um: 'Маніфест-оновлення', c2as: 'Сховище тверджень',
  c2cl: 'Claim', c2cs: 'Підпис claim', c2vc: 'Сховище облікових даних', json: 'JSON', cbor: 'CBOR',
  c2ai: 'Сховище інгредієнтів', c2db: 'Бази даних',
};
const EMBEDDED_FILE_UUID = '40cb0c32-bb8a-489d-a70b-2ad6f47f4369';
const COSE_ALGS = { '-7': 'ES256 (ECDSA P-256)', '-35': 'ES384 (ECDSA P-384)', '-36': 'ES512 (ECDSA P-521)', '-37': 'PS256 (RSA-PSS)', '-38': 'PS384 (RSA-PSS)', '-39': 'PS512 (RSA-PSS)', '-8': 'Ed25519 (EdDSA)', '-257': 'RS256' };

// ---------------------------------------------------------------- CBOR (RFC 8949), мінімальний безпечний декодер
export class CborTag { constructor(tag, value) { this.tag = tag; this.value = value; } }

export function decodeCbor(bytes, { maxItems = 200000 } = {}) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0; let items = 0;
  const need = (n) => { if (p + n > bytes.length) throw new Error('CBOR: несподіваний кінець даних'); };
  const readLen = (ai) => {
    if (ai < 24) return ai;
    if (ai === 24) { need(1); return bytes[p++]; }
    if (ai === 25) { need(2); const v = dv.getUint16(p); p += 2; return v; }
    if (ai === 26) { need(4); const v = dv.getUint32(p); p += 4; return v; }
    if (ai === 27) { need(8); const v = dv.getUint32(p) * 4294967296 + dv.getUint32(p + 4); p += 8; return v; }
    if (ai === 31) return -1;
    throw new Error('CBOR: некоректна довжина');
  };
  const half = (h) => {
    const s = h & 0x8000 ? -1 : 1; const e = (h >> 10) & 0x1f; const f = h & 0x3ff;
    if (e === 0) return s * 2 ** -14 * (f / 1024);
    if (e === 31) return f ? NaN : s * Infinity;
    return s * 2 ** (e - 15) * (1 + f / 1024);
  };
  const item = (depth) => {
    if (depth > 48) throw new Error('CBOR: занадто глибока вкладеність');
    if (++items > maxItems) throw new Error('CBOR: занадто багато елементів');
    need(1);
    const ib = bytes[p++]; const mt = ib >> 5; const ai = ib & 31;
    if (mt === 0) return readLen(ai);
    if (mt === 1) return -1 - readLen(ai);
    if (mt === 2 || mt === 3) {
      const len = readLen(ai);
      let raw;
      if (len === -1) {
        const parts = [];
        while (bytes[p] !== 0xff) { const v = item(depth + 1); parts.push(typeof v === 'string' ? new TextEncoder().encode(v) : v); }
        p++;
        const total = parts.reduce((s, x) => s + x.length, 0);
        raw = new Uint8Array(total); let q = 0;
        for (const x of parts) { raw.set(x, q); q += x.length; }
      } else { need(len); raw = bytes.subarray(p, p + len); p += len; }
      return mt === 2 ? raw : utf8Decode(raw);
    }
    if (mt === 4) {
      const len = readLen(ai); const arr = [];
      if (len === -1) { while (bytes[p] !== 0xff) arr.push(item(depth + 1)); p++; } else for (let i = 0; i < len; i++) arr.push(item(depth + 1));
      return arr;
    }
    if (mt === 5) {
      const len = readLen(ai); const obj = Object.create(null);
      const one = () => { const k = item(depth + 1); obj[typeof k === 'string' ? k : String(k)] = item(depth + 1); };
      if (len === -1) { while (bytes[p] !== 0xff) one(); p++; } else for (let i = 0; i < len; i++) one();
      return obj;
    }
    if (mt === 6) { const tag = readLen(ai); return new CborTag(tag, item(depth + 1)); }
    // mt === 7
    if (ai === 20) return false;
    if (ai === 21) return true;
    if (ai === 22) return null;
    if (ai === 23) return undefined;
    if (ai === 25) { need(2); const v = half(dv.getUint16(p)); p += 2; return v; }
    if (ai === 26) { need(4); const v = dv.getFloat32(p); p += 4; return v; }
    if (ai === 27) { need(8); const v = dv.getFloat64(p); p += 8; return v; }
    if (ai < 24) return `simple(${ai})`;
    if (ai === 24) { need(1); return `simple(${bytes[p++]})`; }
    throw new Error('CBOR: неочікуваний break');
  };
  return item(0);
}

/** Перетворює CBOR-значення на JSON-безпечну форму для звіту (байти → короткий опис). */
export function cborToPlain(v, depth = 0) {
  if (depth > 12) return '…';
  if (v instanceof Uint8Array) return v.length <= 32 ? `bytes:${toHex(v)}` : `[${v.length} байт]`;
  if (v instanceof CborTag) return v.tag === 0 || v.tag === 1 ? cborToPlain(v.value, depth + 1) : { [`tag(${v.tag})`]: cborToPlain(v.value, depth + 1) };
  if (Array.isArray(v)) return v.slice(0, 200).map((x) => cborToPlain(x, depth + 1));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).slice(0, 200)) o[k] = cborToPlain(v[k], depth + 1);
    return o;
  }
  if (typeof v === 'number' && !Number.isFinite(v)) return String(v);
  return v;
}

// ---------------------------------------------------------------- DER / X.509 (лише читання імен і дат)
function derRead(b, o, end) {
  if (o + 2 > end) throw new Error('DER: кінець даних');
  const tag = b[o]; let len = b[o + 1]; let hdr = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n > 4) throw new Error('DER: завелика довжина');
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[o + 2 + i];
    hdr += n;
  }
  if (o + hdr + len > end) throw new Error('DER: вихід за межі');
  return { tag, start: o, dataStart: o + hdr, end: o + hdr + len };
}
function derKids(b, node) {
  const out = []; let o = node.dataStart;
  while (o < node.end && out.length < 500) { const c = derRead(b, o, node.end); out.push(c); o = c.end; }
  return out;
}
function oidString(b, n) {
  const d = b.subarray(n.dataStart, n.end);
  if (!d.length) return '';
  const parts = [Math.floor(d[0] / 40), d[0] % 40];
  let v = 0;
  for (let i = 1; i < d.length; i++) { v = v * 128 + (d[i] & 0x7f); if (!(d[i] & 0x80)) { parts.push(v); v = 0; } }
  return parts.join('.');
}
const NAME_OIDS = { '2.5.4.3': 'CN', '2.5.4.10': 'O', '2.5.4.11': 'OU', '2.5.4.6': 'C', '2.5.4.7': 'L', '2.5.4.8': 'ST', '1.2.840.113549.1.9.1': 'E', '2.5.4.5': 'serialNumber' };
function derName(b, node) {
  const parts = [];
  for (const set of derKids(b, node)) {
    for (const seq of derKids(b, set)) {
      const [oid, val] = derKids(b, seq);
      if (!oid || !val) continue;
      const key = NAME_OIDS[oidString(b, oid)] || oidString(b, oid);
      const raw = b.subarray(val.dataStart, val.end);
      const text = val.tag === 0x1e ? String.fromCharCode(...Array.from({ length: raw.length / 2 }, (_, i) => u16be(raw, i * 2))) : utf8Decode(raw);
      parts.push({ key, text });
    }
  }
  return parts;
}
function derTime(b, n) {
  const s = ascii(b, n.dataStart, n.end - n.dataStart);
  const m = n.tag === 0x17 ? s.match(/^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/) : s.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)/);
  if (!m) return s;
  let y = +m[1];
  if (n.tag === 0x17) y += y < 50 ? 2000 : 1900;
  return `${y}-${m[2]}-${m[3]} ${m[4]}:${m[5]} UTC`;
}
export function parseCertificate(bytes) {
  const cert = derRead(bytes, 0, bytes.length);
  const [tbs] = derKids(bytes, cert);
  const k = derKids(bytes, tbs);
  let i = 0;
  if (k[0] && k[0].tag === 0xa0) i++;
  const serial = k[i++]; i++; // алгоритм підпису
  const issuer = k[i++]; const validity = k[i++]; const subject = k[i++];
  const fmt = (parts) => parts.map((x) => `${x.key}=${x.text}`).join(', ');
  const subj = derName(bytes, subject); const iss = derName(bytes, issuer);
  const [nb, na] = derKids(bytes, validity);
  return {
    subject: fmt(subj), issuer: fmt(iss),
    subjectOrg: (subj.find((x) => x.key === 'O') || subj.find((x) => x.key === 'CN') || {}).text || '',
    subjectCN: (subj.find((x) => x.key === 'CN') || {}).text || '',
    serial: toHex(bytes.subarray(serial.dataStart, Math.min(serial.end, serial.dataStart + 20))),
    notBefore: nb ? derTime(bytes, nb) : '', notAfter: na ? derTime(bytes, na) : '',
    selfSigned: fmt(subj) === fmt(iss),
  };
}

// ---------------------------------------------------------------- JUMBF
function readBox(b, o, end) {
  if (o + 8 > end) return null;
  let size = u32be(b, o); const type = ascii(b, o + 4, 4); let hdr = 8;
  if (size === 1) { if (o + 16 > end) return null; size = u64be(b, o + 8); hdr = 16; } else if (size === 0) size = end - o;
  if (size < hdr || o + size > end) return null;
  return { type, start: o, size, dataStart: o + hdr, end: o + size };
}

function parseDescription(b, box) {
  const d = box.dataStart;
  const uuid = uuidString(b, d);
  const short = uuid.endsWith(ISO_SUFFIX) ? ascii(b, d, 4) : (uuid === EMBEDDED_FILE_UUID ? 'file' : '');
  const toggles = b[d + 16];
  let p = d + 17;
  const desc = { uuid, type: short, typeName: UUID_NAMES[short] || (short === 'file' ? 'Вбудований файл' : short || 'UUID'), toggles };
  if (toggles & 2) { const s = cstring(b, p, 1024); desc.label = s.text; p = s.end; }
  if (toggles & 4) { desc.id = u32be(b, p); p += 4; }
  if (toggles & 8) { desc.hasSignature = true; p += 32; }
  return desc;
}

function parseSuperbox(b, box, depth = 0, budget = { n: 0 }) {
  const node = { type: 'jumb', start: box.start, size: box.size, desc: null, children: [], content: [] };
  if (depth > 16 || ++budget.n > 5000) return node;
  let o = box.dataStart;
  while (o + 8 <= box.end) {
    const c = readBox(b, o, box.end);
    if (!c) break;
    if (c.type === 'jumd' && !node.desc) node.desc = parseDescription(b, c);
    else if (c.type === 'jumb') node.children.push(parseSuperbox(b, c, depth + 1, budget));
    else node.content.push({ type: c.type, start: c.start, size: c.size, data: b.subarray(c.dataStart, c.end) });
    o = c.end;
  }
  return node;
}

const label = (n) => n?.desc?.label || '';
const decodeContent = (node) => {
  for (const c of node.content) {
    try {
      if (c.type === 'cbor') return { kind: 'CBOR', value: decodeCbor(c.data) };
      if (c.type === 'json') return { kind: 'JSON', value: JSON.parse(utf8Decode(c.data)) };
    } catch (e) { return { kind: c.type.toUpperCase(), error: e.message }; }
  }
  const bfdb = node.content.find((c) => c.type === 'bfdb');
  const bidb = node.content.find((c) => c.type === 'bidb');
  if (bidb) {
    let mediaType = '';
    if (bfdb) mediaType = cstring(bfdb.data, 1, 256).text;
    return { kind: 'Файл', mediaType, bytes: bidb.data };
  }
  return { kind: node.content[0]?.type || '—' };
};

/** Підсумок одного твердження для показу. */
function summarizeAssertion(lbl, dec) {
  const v = dec.value;
  try {
    if (/^c2pa\.actions/.test(lbl) && v?.actions) {
      return { actions: v.actions.slice(0, 50).map((a) => ({ action: String(a.action || ''), softwareAgent: typeof a.softwareAgent === 'string' ? a.softwareAgent : (a.softwareAgent?.name || ''), digitalSourceType: a.digitalSourceType || '', when: a.when instanceof CborTag ? String(a.when.value) : (a.when || ''), description: a.description || '' })) };
    }
    if (/training-mining/.test(lbl) && v?.entries) {
      return { training: Object.keys(v.entries).map((k) => ({ entry: k, use: String(v.entries[k]?.use || '') })) };
    }
    if (/^stds\.schema-org\.CreativeWork/.test(lbl) && v) {
      const authors = [].concat(v.author || []).map((a) => (typeof a === 'string' ? a : a?.name)).filter(Boolean);
      return { authors, copyright: v.copyrightNotice || v.copyrightHolder?.name || '' };
    }
    if (/^c2pa\.ingredient/.test(lbl) && v) {
      return { ingredient: { title: v['dc:title'] || v.title || '', format: v['dc:format'] || v.format || '', relationship: v.relationship || '' } };
    }
    if (/^c2pa\.hash\.data/.test(lbl) && v) {
      return { hash: { alg: v.alg || '', exclusions: (v.exclusions || []).map((e) => ({ start: Number(e.start), length: Number(e.length) })), value: v.hash instanceof Uint8Array ? v.hash : null, pad: v.pad instanceof Uint8Array ? v.pad.length : 0 } };
    }
  } catch (e) { /* ігноруємо — це лише зведення */ }
  return {};
}

function interpretManifest(m) {
  const out = { label: label(m), kind: m.desc?.type === 'c2um' ? 'Оновлення' : 'Стандартний', assertions: [], actions: [], ingredients: [], training: [], authors: [], signature: { present: false }, claim: null, thumbnail: null, hashBinding: null };
  for (const child of m.children) {
    const l = label(child); const t = child.desc?.type;
    if (t === 'c2as' || l === 'c2pa.assertions') {
      for (const a of child.children) {
        const al = label(a);
        const dec = decodeContent(a);
        const sum = summarizeAssertion(al, dec);
        out.assertions.push({ label: al, kind: dec.kind, error: dec.error || null, size: a.size });
        if (sum.actions) out.actions.push(...sum.actions);
        if (sum.training) out.training.push(...sum.training);
        if (sum.authors) out.authors.push(...sum.authors);
        if (sum.ingredient) out.ingredients.push(sum.ingredient);
        if (sum.hash && !out.hashBinding) out.hashBinding = sum.hash;
        if (/thumbnail\.claim/.test(al) && dec.bytes && !out.thumbnail) out.thumbnail = { mediaType: dec.mediaType || 'image/jpeg', bytes: dec.bytes };
      }
    } else if (t === 'c2cl' || /^c2pa\.claim/.test(l)) {
      const dec = decodeContent(child);
      const v = dec.value || {};
      const info = [].concat(v.claim_generator_info || []).map((g) => [g?.name, g?.version].filter(Boolean).join(' ')).filter(Boolean);
      out.claim = {
        version: /v2$/.test(l) ? 2 : 1,
        generator: typeof v.claim_generator === 'string' ? v.claim_generator : '',
        generatorInfo: info,
        title: v['dc:title'] || v.title || '',
        format: v['dc:format'] || '',
        instanceID: v.instanceID || '',
        alg: v.alg || '',
        signatureRef: v.signature || '',
        assertionRefs: [].concat(v.assertions || [], v.created_assertions || [], v.gathered_assertions || []).map((r) => r?.url).filter(Boolean),
        error: dec.error || null,
      };
    } else if (t === 'c2cs' || l === 'c2pa.signature') {
      out.signature = { present: true };
      try {
        const dec = decodeContent(child);
        let cose = dec.value;
        if (cose instanceof CborTag) cose = cose.value;
        if (Array.isArray(cose) && cose.length === 4) {
          const prot = cose[0] instanceof Uint8Array && cose[0].length ? decodeCbor(cose[0]) : {};
          const unprot = cose[1] || {};
          const alg = prot['1'] ?? unprot['1'];
          out.signature.alg = COSE_ALGS[String(alg)] || (alg != null ? String(alg) : '');
          out.signature.bytes = cose[3] instanceof Uint8Array ? cose[3].length : 0;
          let chain = prot['33'] ?? unprot['33'] ?? prot.x5chain ?? unprot.x5chain;
          if (chain instanceof Uint8Array) chain = [chain];
          out.signature.certificates = [];
          if (Array.isArray(chain)) {
            for (const c of chain.slice(0, 5)) {
              if (!(c instanceof Uint8Array)) continue;
              try { out.signature.certificates.push(parseCertificate(c)); } catch (e) { out.signature.certificates.push({ error: `Сертифікат не розібрано: ${e.message}` }); }
            }
          }
          out.signature.timestamp = !!(unprot.sigTst || unprot.sigTst2 || prot.sigTst || prot.sigTst2);
          out.signature.ocsp = !!(unprot.rVals || prot.rVals);
        } else out.signature.error = 'Структура COSE_Sign1 не розпізнана';
      } catch (e) { out.signature.error = e.message; }
    }
  }
  return out;
}

function treeLines(node, depth = 0, lines = []) {
  if (lines.length > 300) return lines;
  const pad = '  '.repeat(depth);
  lines.push(`${pad}▸ ${label(node) || '(без мітки)'}  [${node.desc?.typeName || 'jumb'}, ${node.size} B]`);
  for (const c of node.content) lines.push(`${pad}  · ${c.type} (${c.size} B)`);
  for (const ch of node.children) treeLines(ch, depth + 1, lines);
  return lines;
}

// ---------------------------------------------------------------- Пошук JUMBF у контейнерах
function jpegApp11(b, segments) {
  const groups = new Map();
  for (const s of segments || []) {
    if (s.marker !== 'APP11') continue;
    const d = s.offset + 4; const end = s.offset + 2 + s.length;
    if (b[d] !== 0x4a || b[d + 1] !== 0x50) continue; // 'JP'
    const en = u16be(b, d + 2); const z = u32be(b, d + 4);
    if (!groups.has(en)) groups.set(en, []);
    groups.get(en).push({ z, data: b.subarray(d + 8, end) });
  }
  const out = [];
  for (const [en, parts] of groups) {
    parts.sort((a, z) => a.z - z.z);
    const chunks = [parts[0].data];
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i].data;
      const hdr = u32be(p, 0) === 1 ? 16 : 8; // повторений заголовок суперборксу
      chunks.push(p.subarray(hdr));
    }
    const total = chunks.reduce((s, c) => s + c.length, 0);
    const buf = new Uint8Array(total); let q = 0;
    for (const c of chunks) { buf.set(c, q); q += c.length; }
    out.push({ where: `JPEG APP11 (${parts.length} сегм., екземпляр ${en})`, bytes: buf });
  }
  return out;
}

function rawScan(b) {
  const out = [];
  let from = 0;
  for (let guard = 0; guard < 20; guard++) {
    const i = indexOfBytes(b, 'jumb', from);
    if (i < 4) { if (i < 0) break; from = i + 4; continue; }
    from = i + 4;
    if (ascii(b, i + 8, 4) !== 'jumd') continue;
    const size = u32be(b, i - 4);
    const end = size > 8 ? Math.min(b.length, i - 4 + size) : b.length;
    out.push({ where: `Сира JUMBF-сигнатура (зсув ${i - 4})`, bytes: b.subarray(i - 4, end) });
    from = end;
  }
  return out;
}

/**
 * Основна функція: шукає та розбирає C2PA. Повертає зведення для UI/звіту.
 * @param {Uint8Array} b — байти файлу
 * @param {object} container — результат analyzeContainer()
 */
export async function analyzeC2pa(b, container) {
  const res = { found: false, jumbfFound: false, sources: [], manifests: [], activeManifest: null, tree: [], errors: [], notes: [] };
  let sources = [];
  try {
    if (container.id === 'jpeg') sources = jpegApp11(b, container.segments);
    else if (container.id === 'png' && container.cabx) sources = [{ where: 'PNG-чанк caBX', bytes: b.subarray(container.cabx.offset, container.cabx.offset + container.cabx.length) }];
    else if (container.id === 'webp' && container.c2paChunk) sources = [{ where: 'WebP-чанк C2PA', bytes: b.subarray(container.c2paChunk.offset, container.c2paChunk.offset + container.c2paChunk.length) }];
    else if ((container.id === 'avif' || container.id === 'heic') && container.c2paUuid) {
      // uuid-бокс C2PA: версія/прапорці (4), призначення (C-рядок), зсув (8), далі JUMBF
      let p = container.c2paUuid.offset + 4;
      const purpose = cstring(b, p, 64); p = purpose.end + 8;
      sources = [{ where: `ISOBMFF uuid-бокс (${purpose.text || 'manifest'})`, bytes: b.subarray(p, container.c2paUuid.end) }];
    }
    if (!sources.length) sources = rawScan(b);
  } catch (e) { res.errors.push(`Пошук JUMBF: ${e.message}`); }

  for (const src of sources) {
    const box = readBox(src.bytes, 0, src.bytes.length);
    if (!box || box.type !== 'jumb') { res.errors.push(`${src.where}: не схоже на JUMBF`); continue; }
    res.jumbfFound = true;
    let store;
    try { store = parseSuperbox(src.bytes, box); } catch (e) { res.errors.push(`${src.where}: ${e.message}`); continue; }
    res.sources.push({ where: src.where, bytes: src.bytes.length, label: label(store), type: store.desc?.typeName || '' });
    res.tree.push(...treeLines(store));
    const isC2pa = store.desc?.type === 'c2pa' || label(store) === 'c2pa';
    if (!isC2pa) { res.notes.push(`${src.where}: JUMBF з міткою «${label(store) || '—'}» — не C2PA`); continue; }
    res.found = true;
    for (const m of store.children) {
      try { res.manifests.push(interpretManifest(m)); } catch (e) { res.errors.push(`Маніфест ${label(m)}: ${e.message}`); }
    }
  }
  if (res.manifests.length) res.activeManifest = res.manifests[res.manifests.length - 1].label; // за специфікацією активний — останній
  // Перевірка жорсткої прив'язки c2pa.hash.data (SHA-256 файлу без виключених діапазонів)
  const am = res.manifests[res.manifests.length - 1];
  if (am?.hashBinding?.value && /sha256|^$/.test(am.hashBinding.alg || am.claim?.alg || 'sha256')) {
    try {
      const ex = am.hashBinding.exclusions.filter((e) => e.length > 0).sort((x, y) => x.start - y.start);
      const parts = []; let pos = 0;
      for (const e of ex) { if (e.start > pos) parts.push(b.subarray(pos, e.start)); pos = Math.max(pos, e.start + e.length); }
      if (pos < b.length) parts.push(b.subarray(pos));
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer()));
      am.hashBinding.matches = toHex(digest) === toHex(am.hashBinding.value);
      am.hashBinding.computed = toHex(digest);
    } catch (e) { am.hashBinding.matches = null; }
  }
  for (const m of res.manifests) if (m.hashBinding) { m.hashBinding.expected = m.hashBinding.value ? toHex(m.hashBinding.value) : ''; delete m.hashBinding.value; }
  return res;
}

/** Розшифровка IPTC Digital Source Type (у т. ч. маркер ШІ). */
const DST = {
  trainedAlgorithmicMedia: { text: 'Згенеровано ШІ (навчена модель)', ai: true },
  compositeWithTrainedAlgorithmicMedia: { text: 'Композит з елементами, згенерованими ШІ', ai: true },
  algorithmicMedia: { text: 'Створено алгоритмічно (без навчання на даних)', ai: false },
  algorithmicallyEnhanced: { text: 'Покращено алгоритмічно', ai: false },
  digitalCapture: { text: 'Цифрова зйомка (камера)', ai: false },
  computationalCapture: { text: 'Обчислювальна фотографія (смартфон)', ai: false },
  digitalArt: { text: 'Цифрове мистецтво (створено людиною)', ai: false },
  compositeSynthetic: { text: 'Синтетичний композит', ai: false },
  composite: { text: 'Композит', ai: false },
  compositeCapture: { text: 'Композит знімків', ai: false },
  minorHumanEdits: { text: 'Незначні правки людиною', ai: false },
  humanEdits: { text: 'Правки людиною', ai: false },
  screenCapture: { text: 'Знімок екрана', ai: false },
  virtualRecording: { text: 'Віртуальний запис', ai: false },
  dataDrivenMedia: { text: 'Медіа на основі даних', ai: false },
  negativeFilm: { text: 'Скан негативу', ai: false },
  positiveFilm: { text: 'Скан слайда', ai: false },
  print: { text: 'Скан відбитка', ai: false },
};
export function describeDigitalSourceType(v) {
  const key = String(v || '').split('/').pop().trim();
  return DST[key] ? { key, ...DST[key] } : (key ? { key, text: key, ai: /algorithmic/i.test(key) } : null);
}
