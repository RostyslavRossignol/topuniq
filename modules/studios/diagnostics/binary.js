// Діагностика: низькорівневі хелпери читання байтів (без залежностей).

const latin1 = new TextDecoder('latin1');
const utf8 = new TextDecoder('utf-8');

export const u16be = (b, o) => (b[o] << 8) | b[o + 1];
export const u16le = (b, o) => b[o] | (b[o + 1] << 8);
export const u32be = (b, o) => ((b[o] << 24) >>> 0) + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
export const u32le = (b, o) => ((b[o + 3] << 24) >>> 0) + ((b[o + 2] << 16) | (b[o + 1] << 8) | b[o]);
export const i32be = (b, o) => (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
export const u24le = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);

/** 64-бітне беззнакове BE як Number (достатньо для розмірів файлів). */
export const u64be = (b, o) => u32be(b, o) * 4294967296 + u32be(b, o + 4);

/** ASCII/latin1-рядок фіксованої довжини (без обрізання нулів). */
export function ascii(b, o, len) {
  const end = Math.min(b.length, o + len);
  return o >= end ? '' : latin1.decode(b.subarray(o, end));
}

/** Рядок до першого нуля (C-string). Повертає { text, end } (end — індекс після нуля). */
export function cstring(b, o, max = 4096, decoder = utf8) {
  const lim = Math.min(b.length, o + max);
  let i = o;
  while (i < lim && b[i] !== 0) i++;
  return { text: decoder.decode(b.subarray(o, i)), end: i + 1 };
}

export function utf8Decode(b) { return utf8.decode(b); }
export function latin1Decode(b) { return latin1.decode(b); }

export function utf16beDecode(b, o, len) {
  let s = '';
  const end = Math.min(b.length, o + len) - 1;
  for (let i = o; i < end; i += 2) {
    const c = (b[i] << 8) | b[i + 1];
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

/** Пошук послідовності байтів (needle — Uint8Array або рядок latin1). */
export function indexOfBytes(hay, needle, from = 0, to = hay.length) {
  const n = typeof needle === 'string' ? Uint8Array.from(needle, (c) => c.charCodeAt(0)) : needle;
  const first = n[0];
  const last = Math.min(hay.length, to) - n.length;
  outer: for (let i = Math.max(0, from); i <= last; i++) {
    if (hay[i] !== first) continue;
    for (let j = 1; j < n.length; j++) if (hay[i + j] !== n[j]) continue outer;
    return i;
  }
  return -1;
}

export function startsWith(b, sig, o = 0) {
  if (typeof sig === 'string') {
    for (let i = 0; i < sig.length; i++) if (b[o + i] !== sig.charCodeAt(i)) return false;
    return true;
  }
  for (let i = 0; i < sig.length; i++) if (b[o + i] !== sig[i]) return false;
  return true;
}

export function toHex(b, sep = '') {
  let s = '';
  for (let i = 0; i < b.length; i++) s += (i && sep ? sep : '') + b[i].toString(16).padStart(2, '0');
  return s;
}

/** UUID із 16 байтів у канонічному вигляді. */
export function uuidString(b, o = 0) {
  const h = toHex(b.subarray(o, o + 16));
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Розпакування zlib (PNG iCCP/zTXt) через Compression Streams API. */
export async function inflate(bytes, format = 'deflate') {
  if (typeof DecompressionStream === 'undefined') throw new Error('DecompressionStream недоступний');
  const ds = new DecompressionStream(format);
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Рядок, придатний для показу: обрізає та прибирає керівні символи. */
export function printable(s, max = 2000) {
  const clean = String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  return clean.length > max ? clean.slice(0, max) + '…' : clean;
}
