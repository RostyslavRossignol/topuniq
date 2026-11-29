// Діагностика: розбір ICC-профілю (заголовок, теги desc/mluc/cprt, первинні кольори) та класифікація колірного простору.
import { u32be, ascii, utf16beDecode, latin1Decode, toHex } from './binary.js';

const CLASSES = { scnr: 'Сканер (input)', mntr: 'Дисплей', prtr: 'Принтер (output)', link: 'DeviceLink', spac: 'ColorSpace', abst: 'Abstract', nmcl: 'Named color' };
const PLATFORMS = { APPL: 'Apple', MSFT: 'Microsoft', 'SGI ': 'Silicon Graphics', SUNW: 'Sun', TGNT: 'Taligent' };

function s15(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) / 65536; }

/** Текст тегу: типи 'desc' (ICC v2), 'mluc' (ICC v4) і 'text'. */
function readText(b, off, size) {
  const type = ascii(b, off, 4);
  if (type === 'desc') {
    const n = u32be(b, off + 8);
    return latin1Decode(b.subarray(off + 12, off + 12 + Math.max(0, n - 1))).replace(/\0+$/, '');
  }
  if (type === 'mluc') {
    const count = u32be(b, off + 8);
    const recSize = u32be(b, off + 12);
    let best = null;
    for (let i = 0; i < count && i < 100; i++) {
      const r = off + 16 + i * recSize;
      const lang = ascii(b, r, 2); const country = ascii(b, r + 2, 2);
      const len = u32be(b, r + 4); const o2 = u32be(b, r + 8);
      const text = utf16beDecode(b, off + o2, len);
      if (!best || (lang === 'en' && (country === 'US' || !best.en))) best = { text, en: lang === 'en' };
    }
    return best ? best.text : '';
  }
  if (type === 'text') return latin1Decode(b.subarray(off + 8, off + size)).replace(/\0+$/, '');
  return '';
}

// Первинні кольори (XYZ, адаптовані до D50) типових RGB-профілів
const KNOWN_PRIMARIES = [
  { id: 'srgb', name: 'sRGB', r: [0.4361, 0.2225, 0.0139], g: [0.3851, 0.7169, 0.0971], b: [0.1431, 0.0606, 0.7141] },
  { id: 'p3', name: 'Display P3', r: [0.5151, 0.2412, -0.0011], g: [0.2920, 0.6922, 0.0419], b: [0.1571, 0.0666, 0.7841] },
  { id: 'adobergb', name: 'Adobe RGB (1998)', r: [0.6097, 0.3111, 0.0195], g: [0.2053, 0.6257, 0.0609], b: [0.1492, 0.0632, 0.7446] },
  { id: 'prophoto', name: 'ProPhoto RGB', r: [0.7977, 0.2880, 0.0000], g: [0.1352, 0.7119, 0.0000], b: [0.0313, 0.0001, 0.8249] },
  { id: 'rec2020', name: 'Rec. 2020', r: [0.6734, 0.2790, -0.0019], g: [0.1656, 0.6753, 0.0300], b: [0.1251, 0.0457, 0.7973] },
];

export function parseIcc(b) {
  if (!b || b.length < 132) return { error: 'Профіль занадто короткий' };
  const out = {
    size: u32be(b, 0),
    cmm: ascii(b, 4, 4).replace(/\0/g, '').trim(),
    version: `${b[8]}.${b[9] >> 4}.${b[9] & 15}`,
    deviceClass: CLASSES[ascii(b, 12, 4)] || ascii(b, 12, 4),
    colorSpace: ascii(b, 16, 4).trim(),
    pcs: ascii(b, 20, 4).trim(),
    platform: PLATFORMS[ascii(b, 40, 4)] || ascii(b, 40, 4).replace(/\0/g, '').trim() || '—',
    creator: ascii(b, 80, 4).replace(/\0/g, '').trim(),
    profileId: toHex(b.subarray(84, 100)),
    valid: ascii(b, 36, 4) === 'acsp',
    tags: [],
  };
  const y = (b[24] << 8) | b[25];
  if (y > 1900) out.date = `${y}-${String((b[26] << 8) | b[27]).padStart(2, '0')}-${String((b[28] << 8) | b[29]).padStart(2, '0')}`;
  if (/^0+$/.test(out.profileId)) out.profileId = '';
  const count = Math.min(u32be(b, 128), 200);
  const tagMap = {};
  for (let i = 0; i < count; i++) {
    const e = 132 + i * 12;
    if (e + 12 > b.length) break;
    const sig = ascii(b, e, 4); const off = u32be(b, e + 4); const size = u32be(b, e + 8);
    if (off + size > b.length) continue;
    tagMap[sig] = { off, size };
    out.tags.push(sig);
  }
  const txt = (sig) => (tagMap[sig] ? readText(b, tagMap[sig].off, tagMap[sig].size) : '');
  out.description = txt('desc');
  out.copyright = txt('cprt');
  out.manufacturer = txt('dmnd');
  out.model = txt('dmdd');
  const xyz = (sig) => {
    const t = tagMap[sig];
    if (!t || ascii(b, t.off, 4) !== 'XYZ ') return null;
    return [s15(b, t.off + 8), s15(b, t.off + 12), s15(b, t.off + 16)];
  };
  const r = xyz('rXYZ'); const g = xyz('gXYZ'); const bl = xyz('bXYZ');
  if (r && g && bl) out.primaries = { r, g, b: bl };
  out.classification = classify(out);
  return out;
}

function classify(p) {
  const d = `${p.description} ${p.model}`;
  if (p.colorSpace === 'CMYK') return { id: 'cmyk', name: 'CMYK', level: 'err', note: 'Друкарський профіль CMYK. Браузери й соцмережі часто показують такі файли з викривленими кольорами — конвертуйте в sRGB перед публікацією.' };
  if (p.colorSpace === 'GRAY') return { id: 'gray', name: 'Відтінки сірого (Gray)', level: 'ok', note: 'Монохромний профіль — коректно для чорно-білих зображень.' };
  if (p.colorSpace === 'Lab') return { id: 'lab', name: 'CIE Lab', level: 'warn', note: 'Lab-профіль — нетиповий для веб, можливі розбіжності кольорів.' };
  let id = null;
  if (/sRGB|IEC\s*61966-2[.-]1/i.test(d)) id = 'srgb';
  else if (/Display\s*P3|DCI[- ]?P3|\bP3\b/i.test(d)) id = 'p3';
  else if (/Adobe\s*RGB|AdobeRGB|Compatible with Adobe RGB/i.test(d)) id = 'adobergb';
  else if (/ProPhoto|ROMM/i.test(d)) id = 'prophoto';
  else if (/2020/.test(d)) id = 'rec2020';
  let matchedBy = 'опис профілю';
  if (!id && p.primaries) {
    let best = null; let bestErr = Infinity;
    for (const k of KNOWN_PRIMARIES) {
      const err = ['r', 'g', 'b'].reduce((s, c) => s + k[c].reduce((s2, v, i) => s2 + Math.abs(v - p.primaries[c][i]), 0), 0);
      if (err < bestErr) { bestErr = err; best = k; }
    }
    if (best && bestErr < 0.03) { id = best.id; matchedBy = 'первинні кольори'; }
  }
  const known = KNOWN_PRIMARIES.find((k) => k.id === id);
  const name = known ? known.name : (p.description || 'Невідомий RGB-профіль');
  if (id === 'srgb') return { id, name, level: 'ok', matchedBy, note: 'Стандарт для вебу та соцмереж — кольори відображаються передбачувано.' };
  if (id === 'p3') return { id, name, level: 'warn', matchedBy, note: 'Широкий колірний охоплення (Apple). На sRGB-екранах і після перекодування платформою кольори можуть стати тьмянішими або зсунутися.' };
  if (id === 'adobergb' || id === 'prophoto' || id === 'rec2020') return { id, name, level: 'warn', matchedBy, note: 'Широкий охоплення для друку/обробки. Якщо платформа видалить профіль, кольори стануть тьмяними — для реклами конвертуйте в sRGB.' };
  return { id: 'other', name, level: 'warn', matchedBy, note: 'Нестандартний профіль. Для передбачуваних кольорів у вебі краще sRGB.' };
}

/** Колірний простір із CICP/NCLX (AVIF, PNG cICP). */
export function describeCicp(c) {
  if (!c) return null;
  const prim = { 1: 'BT.709 / sRGB', 9: 'BT.2020', 12: 'Display P3 (SMPTE EG 432)', 11: 'DCI-P3' }[c.primaries] || `primaries=${c.primaries}`;
  const tr = { 1: 'BT.709', 13: 'sRGB', 16: 'PQ (HDR10)', 18: 'HLG (HDR)', 8: 'лінійна' }[c.transfer] || `transfer=${c.transfer}`;
  const hdr = c.transfer === 16 || c.transfer === 18;
  return { text: `${prim}, ${tr}`, hdr, wide: c.primaries === 9 || c.primaries === 12 || c.primaries === 11 };
}
