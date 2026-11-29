// Діагностика: метадані через ExifReader (MPL-2.0, ліниве підключення з jsDelivr) +
// класифікація тегів: чутливі (особисті дані), особисті, важливі для походження/авторства.
import { printable } from './binary.js';
import { describeDigitalSourceType } from './c2pa.js';

export const EXIFREADER_URL = 'https://cdn.jsdelivr.net/npm/exifreader@4.57.0/dist/exif-reader.js';

const GROUP_TITLES = {
  exif: 'EXIF', gps: 'GPS (обчислено)', iptc: 'IPTC', xmp: 'XMP', icc: 'ICC-профіль', makerNotes: 'MakerNote (дані виробника камери)',
  photoshop: 'Photoshop', mpf: 'MPF', file: 'Файл', jfif: 'JFIF', png: 'PNG', pngFile: 'PNG (заголовок)', pngText: 'PNG (текстові чанки)',
  riff: 'WebP (RIFF)', gif: 'GIF', composite: 'Обчислені', Thumbnail: 'Мініатюра EXIF', thumbnail: 'Мініатюра EXIF',
};
const GROUP_ORDER = ['gps', 'exif', 'xmp', 'iptc', 'makerNotes', 'photoshop', 'pngText', 'png', 'riff', 'gif', 'icc', 'mpf', 'composite', 'jfif', 'file', 'pngFile'];

const SENSITIVE = [
  [/^GPS|Latitude|Longitude|Altitude|^Location(Shown|Created)?$|^Sub-?location$|^City$|^Province-?State$|^State$|^Country(Code)?$|^Country-?PrimaryLocation|^Destination|^PositionGPS/i, 'Геолокація'],
  [/Serial\s*Number|SerialNumber|InternalSerial|^Serial$/i, 'Серійний номер'],
  [/OwnerName|CameraOwner|^Owner$/i, 'Власник пристрою'],
  [/^Ci[A-Z]|CreatorContactInfo|Contact|E-?mail|Phone|^Tel|Address|^PostalCode$|^Writer-?Editor$|CaptionWriter/i, 'Контактні дані'],
  [/UserComment|XPComment|ImageDescription|^Caption|^description$|^Description$|XPSubject|XPTitle|XPKeywords|^Headline$|Caption-Abstract|^Comment$|^comment$|SpecialInstructions|^Instructions$/i, 'Коментар / опис'],
  [/ImageUniqueID|^DocumentID$|^InstanceID$|^OriginalDocumentID$|^DerivedFrom|UniqueCameraModel|^ImageNumber$|ShutterCount|RawDataUniqueID|^PreservedFileName$|^RawFileName$|OriginalRawFileName/i, 'Унікальний ідентифікатор'],
  [/^History$|^Ancestors$|DocumentAncestors|HostComputer|^ProcessingSoftware$|^Pantry$/i, 'Історія редагування / ПК'],
  [/PersonInImage|^RegionInfo|^Regions$|RegionList|FaceRegion|^Faces/i, 'Люди / обличчя на фото'],
];
const PERSONAL = [
  [/^Artist$|XPAuthor|^creator$|^Creator$|^By-?line$|^Author$|^AuthorsPosition$|^By-lineTitle$/i, 'Ім’я людини'],
  [/^Software$|CreatorTool/i, 'Слід ПЗ / редагування'],
];
const PROVENANCE = [
  [/^Copyright$|CopyrightNotice|^rights$|^Rights$|UsageTerms|WebStatement|^Marked$|^Licensor|CopyrightOwner|CopyrightStatus/i, 'Авторські права'],
  [/^Artist$|^creator$|^Creator$|^By-?line$|XPAuthor|^Credit$|^Source$|^Author$/i, 'Автор / джерело'],
  [/DigitalSourceType/i, 'Тип джерела (IPTC)'],
  [/provenance|^Credentials$/i, 'Походження (C2PA)'],
];

const AI_PATTERNS = [
  [/trainedAlgorithmicMedia/i, 'IPTC DigitalSourceType = trainedAlgorithmicMedia'],
  [/DALL[·\-\s]?E/i, 'DALL·E'], [/Midjourney/i, 'Midjourney'], [/Stable\s*Diffusion|\bSDXL\b/i, 'Stable Diffusion'],
  [/Adobe\s*Firefly|\bFirefly\b/i, 'Adobe Firefly'], [/Generative\s*Fill|Generative\s*Expand/i, 'Adobe Generative Fill'],
  [/ComfyUI/i, 'ComfyUI'], [/AUTOMATIC1111|Steps:\s*\d+.*Sampler:/is, 'Stable Diffusion WebUI (параметри генерації)'],
  [/NovelAI/i, 'NovelAI'], [/\bImagen\b/i, 'Google Imagen'], [/SynthID/i, 'Google SynthID'], [/Made with Google AI|Gemini/i, 'Google Gemini'],
  [/OpenAI|ChatGPT|GPT-4o|gpt-image/i, 'OpenAI'], [/Ideogram/i, 'Ideogram'], [/Leonardo\.?ai/i, 'Leonardo.ai'], [/Kandinsky/i, 'Kandinsky'],
  [/Bing Image Creator|Microsoft Designer/i, 'Microsoft Designer / Bing'], [/\bGrok\b|xAI Aurora/i, 'xAI Grok'], [/Runway(ML)?\b/i, 'Runway'], [/\bFLUX\.\d|Black Forest Labs/i, 'FLUX'],
];

let loading = null;
export function loadExifReader(lazy) {
  if (window.ExifReader) return Promise.resolve(window.ExifReader);
  if (!loading) loading = lazy.loadScript(EXIFREADER_URL, { globalName: 'ExifReader' }).catch((e) => { loading = null; throw e; });
  return loading;
}

function classify(name, group) {
  const flags = {};
  if (group === 'gps') flags.sensitive = 'Геолокація';
  for (const [re, why] of SENSITIVE) if (!flags.sensitive && re.test(name)) flags.sensitive = why;
  for (const [re, why] of PROVENANCE) if (!flags.provenance && re.test(name)) flags.provenance = why;
  for (const [re, why] of PERSONAL) if (!flags.personal && re.test(name)) flags.personal = why;
  if (group === 'icc' || group === 'file' || group === 'pngFile' || group === 'jfif' || group === 'composite') return {};
  // Технічні теги-вказівники та версія GPS не містять персональних даних
  if (/^GPSVersionID$|IFD Pointer$|^GPS Info IFD Pointer$/i.test(name)) delete flags.sensitive;
  return flags;
}

/** Рядкове представлення значення тегу ExifReader (з урахуванням XMP-структур). */
function display(tag, depth = 0) {
  if (tag == null) return '';
  if (depth > 4) return '…';
  if (typeof tag === 'number') return Number.isInteger(tag) ? String(tag) : String(+tag.toFixed(7));
  if (typeof tag !== 'object') return String(tag);
  if (tag instanceof ArrayBuffer || ArrayBuffer.isView(tag)) return `[${tag.byteLength} байт]`;
  const d = tag.description;
  if (typeof d === 'string' && d && d !== '[object Object]' && !/^\[object/.test(d)) return d;
  if (typeof d === 'number') return String(d);
  const v = 'value' in tag ? tag.value : tag;
  if (Array.isArray(v)) {
    if (v.length > 64 && v.every((x) => typeof x === 'number')) return `[${v.length} значень]`;
    return v.slice(0, 50).map((x) => display(x, depth + 1)).join(depth ? ', ' : '; ');
  }
  if (v && typeof v === 'object') {
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return `[${v.byteLength} байт]`;
    return Object.keys(v).slice(0, 30).map((k) => `${k}: ${display(v[k], depth + 1)}`).join(', ');
  }
  return v == null ? '' : String(v);
}

/** Імена вкладених полів (для XMP-структур на кшталт CreatorContactInfo). */
function nestedKeys(tag, out = [], depth = 0) {
  if (!tag || typeof tag !== 'object' || depth > 3) return out;
  const v = 'value' in tag ? tag.value : null;
  if (v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v)) for (const k of Object.keys(v)) { out.push(k); nestedKeys(v[k], out, depth + 1); }
  if (Array.isArray(v)) v.slice(0, 20).forEach((x) => nestedKeys(x, out, depth + 1));
  return out;
}

function historyEntries(tag) {
  const v = tag?.value;
  if (!Array.isArray(v)) return null;
  return v.slice(0, 50).map((it) => {
    const f = it?.value || it || {};
    const g = (k) => display(f[`stEvt:${k}`] || f[k]);
    return { action: g('action'), softwareAgent: g('softwareAgent'), when: g('when'), changed: g('changed') };
  });
}

/**
 * Читає метадані. Повертає { ok, groups:[{key,title,tags:[{name,value,flags}]}], summary, thumbnail, xmpHistory, aiMarkers, error }
 */
export async function readMetadata(arrayBuffer, lazy, extraTexts = []) {
  const out = { ok: false, groups: [], sensitive: [], provenance: [], personal: [], aiMarkers: [], digitalSourceType: null, xmpHistory: [], thumbnail: null, xmpRaw: false, total: 0 };
  let ER;
  try { ER = await loadExifReader(lazy); } catch (e) { out.error = `ExifReader не завантажився: ${e.message}`; return out; }
  let tags;
  try { tags = await ER.load(arrayBuffer, { expanded: true, includeUnknown: true, async: true }); } catch (e) {
    out.error = /MetadataMissingError|No Exif data/i.test(`${e.name} ${e.message}`) ? null : `ExifReader: ${e.message}`;
    tags = {};
  }
  const thumb = tags.Thumbnail || tags.thumbnail;
  if (thumb && (thumb.image || thumb.base64)) {
    out.thumbnail = { type: thumb.type || 'image/jpeg', base64: thumb.base64 || null, bytes: thumb.image ? thumb.image.byteLength : 0, width: display(thumb['Image Width'] || thumb.ImageWidth) || '', height: display(thumb['Image Height'] || thumb.ImageLength) || '' };
  }
  const textsForAi = [...extraTexts];
  const keys = Object.keys(tags).filter((k) => !['Thumbnail', 'thumbnail'].includes(k));
  keys.sort((a, z) => (GROUP_ORDER.indexOf(a) + 1 || 99) - (GROUP_ORDER.indexOf(z) + 1 || 99));
  for (const gk of keys) {
    const group = tags[gk];
    if (!group || typeof group !== 'object') continue;
    const list = [];
    for (const name of Object.keys(group)) {
      if (name === '_raw') { out.xmpRaw = true; continue; }
      const tag = group[name];
      if (tag == null) continue;
      const value = printable(display(tag), 4000);
      const flags = classify(name, gk);
      if (!flags.sensitive && gk === 'xmp') {
        const nk = nestedKeys(tag);
        for (const [re, why] of SENSITIVE) if (nk.some((k) => re.test(k.replace(/^[^:]+:/, '')))) { flags.sensitive = why; break; }
      }
      // Порожні значення не вважаємо чутливими
      if (!String(value).trim() || /^(0|\[0 байт\])$/.test(value)) { delete flags.sensitive; delete flags.personal; }
      const entry = { name, value, flags };
      if (/DigitalSourceType/i.test(name)) {
        const dst = describeDigitalSourceType(value);
        if (dst) { entry.note = dst.text; out.digitalSourceType = { value, ...dst }; }
      }
      if (gk === 'xmp' && name === 'History') out.xmpHistory = historyEntries(tag) || [];
      list.push(entry);
      if (typeof value === 'string' && value.length > 1) textsForAi.push(`${name}=${value}`);
      const ref = { group: GROUP_TITLES[gk] || gk, name, value: value.slice(0, 200) };
      if (flags.sensitive) out.sensitive.push({ ...ref, reason: flags.sensitive });
      if (flags.provenance) out.provenance.push({ ...ref, reason: flags.provenance, note: entry.note || '' });
      if (flags.personal && !flags.sensitive) out.personal.push({ ...ref, reason: flags.personal });
    }
    if (list.length) {
      out.groups.push({ key: gk, title: GROUP_TITLES[gk] || gk, tags: list });
      out.total += list.length;
    }
  }
  const blob = textsForAi.join('\n');
  for (const [re, name] of AI_PATTERNS) if (re.test(blob)) out.aiMarkers.push(name);
  out.ok = true;
  return out;
}

/** Короткий перелік категорій чутливих даних. */
export function sensitiveCategories(meta) {
  const map = new Map();
  for (const s of meta.sensitive || []) map.set(s.reason, (map.get(s.reason) || 0) + 1);
  return [...map.entries()].map(([reason, count]) => ({ reason, count }));
}
