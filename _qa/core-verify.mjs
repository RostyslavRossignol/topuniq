// Перевірки Automatic Core Engine / Metadata Engine (STEP 6–7).
// Вихідні файли розбираються НЕЗАЛЕЖНОЮ бібліотекою ExifReader (не кодом застосунку).
import fs from 'node:fs';
import path from 'node:path';
import ExifReader from 'exifreader';
import { QA_DIR } from './lib.mjs';

export const CORE = (f) => path.join(QA_DIR, 'fixtures', 'core', f);
const readMeta = (outDir, name) => ExifReader.load(fs.readFileSync(path.join(outDir, name.replace(/[<>:"/\\|?*]/g, '_'))), { expanded: true, includeUnknown: true });
const chk = (name, ok, detail = '') => ({ name, ok: !!ok, detail: ok ? '' : String(detail) });
const firstOut = (r) => (r.outputs || [])[0];
const xmpText = (t) => (t.xmp && t.xmp._raw) || '';

export const pixelAt = (page, name, fx, fy) => page.evaluate(async ([n, fx, fy]) => {
  const b = window.generatedBlobs[n];
  const bmp = await createImageBitmap(b);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const x = c.getContext('2d');
  x.drawImage(bmp, 0, 0);
  const px = Math.min(bmp.width - 1, Math.round(fx * (bmp.width - 1)));
  const py = Math.min(bmp.height - 1, Math.round(fy * (bmp.height - 1)));
  return Array.from(x.getImageData(px, py, 1, 1).data);
}, [name, fx, fy]);

export async function verifyMetadataJpeg(page, r, outDir) {
  const o = firstOut(r);
  if (!o) return [chk('Є вихідний файл', false, 'немає')];
  const t = readMeta(outDir, o.name);
  const ex = t.exif || {};
  const raw = xmpText(t);
  const iptc = t.iptc || {};
  return [
    chk('GPS видалено (EXIF і XMP)', !t.gps && !ex.GPSLatitude && !/GPSLatitude/.test(raw), JSON.stringify(t.gps || ex.GPSLatitude)),
    chk('Серійні номери видалено', !ex.BodySerialNumber && !ex.LensSerialNumber, ex.BodySerialNumber && ex.BodySerialNumber.description),
    chk('Власника пристрою видалено', !ex.CameraOwnerName),
    chk('Особистий опис/коментарі видалено', !ex.ImageDescription && !ex.UserComment && !/Приватний опис/.test(raw)),
    chk('Контактні дані (email/телефон) видалено', !/ivan@example\.com|380000000000/.test(raw + JSON.stringify(iptc))),
    chk('Make/Model/Software видалено', !ex.Make && !ex.Model && !ex.Software),
    chk('Copyright збережено в EXIF', ex.Copyright && /2026 TopUniq Test Studio/.test(ex.Copyright.description), ex.Copyright && ex.Copyright.description),
    chk('Автора збережено в EXIF', ex.Artist && /Петренко/.test(ex.Artist.description), ex.Artist && ex.Artist.description),
    chk('dc:rights / dc:creator збережено в XMP', /2026 TopUniq Test Studio/.test(raw) && /Петренко/.test(raw), raw.slice(0, 200)),
    chk('WebStatement (ліцензія) збережено', /example\.com\/license/.test(raw)),
    chk('Розмір не змінено (1200×800)', o.width === 1200 && o.height === 800, `${o.width}×${o.height}`),
    chk('Формат не змінено (JPEG)', o.type === 'image/jpeg', o.type),
    chk('Звіт Core на картці', (r.coreLines || []).some((l) => /GPS видалено/.test(l)), (r.coreLines || []).join(' | ')),
  ];
}

export async function verifyOrientation(page, r) {
  const o = firstOut(r);
  if (!o) return [chk('Є вихідний файл', false)];
  const tl = await pixelAt(page, o.name, 0.02, 0.02);
  const tr = await pixelAt(page, o.name, 0.98, 0.02);
  return [
    chk('Орієнтацію застосовано: 800×1200', o.width === 800 && o.height === 1200, `${o.width}×${o.height}`),
    chk('Пікселі повернуті правильно (верх-праворуч = небо оригіналу)', tr[2] > 100 && tl[2] < 80, `TL=${tl} TR=${tr}`),
  ];
}

export async function verifyWebpAlpha(page, r) {
  const o = firstOut(r);
  if (!o) return [chk('Є вихідний файл', false)];
  const corner = await pixelAt(page, o.name, 0.01, 0.01);
  return [
    chk('WebP лишився WebP (формат не змінено)', o.type === 'image/webp' && /\.webp$/.test(o.name), `${o.type} ${o.name}`),
    chk('Прозорість збережено', corner[3] === 0, corner),
    chk('Розмір 640×480', o.width === 640 && o.height === 480, `${o.width}×${o.height}`),
  ];
}

export async function verifyPngText(page, r, outDir) {
  const o = firstOut(r);
  if (!o) return [chk('Є вихідний файл', false)];
  const t = readMeta(outDir, o.name);
  const raw = xmpText(t);
  const png = t.png || {};
  const corner = await pixelAt(page, o.name, 0.99, 0.01);
  return [
    chk('PNG-коментар видалено', !png.Comment, png.Comment && png.Comment.description),
    chk('GPS з XMP видалено', !/GPSLatitude/.test(raw)),
    chk('© збережено (XMP + iTXt Copyright)', /Олена Коваль 2026/.test(raw) && png.Copyright && /Олена/.test(png.Copyright.description), raw.slice(0, 120)),
    chk('Автора збережено (iTXt Author)', png.Author && /Олена Коваль/.test(png.Author.description)),
    chk('Прозорість PNG збережено', corner[3] === 0, corner),
  ];
}

export async function verifyFlatten(page, r) {
  const o = (r.outputs || []).find((x) => /portrait/.test(x.name));
  if (!o) return [chk('Є вихідний файл', false)];
  const corner = await pixelAt(page, o.name, 0.99, 0.01);
  return [chk('Прозорий кут PNG→JPEG став білим (не чорним)', corner[0] > 245 && corner[1] > 245 && corner[2] > 245, corner)];
}

export async function verifyC2pa(page, r, outDir) {
  const o = firstOut(r);
  if (!o) return [chk('Є вихідний файл', false)];
  const raw = xmpText(readMeta(outDir, o.name));
  return [
    chk('AI-походження (DigitalSourceType) перенесено в XMP', /trainedAlgorithmicMedia/.test(raw), raw.slice(0, 200)),
    chk('Звіт згадує C2PA', (r.coreDetails || []).some((d) => /C2PA/.test(d)), (r.coreDetails || []).join(' | ')),
  ];
}

export async function verifyUnsupported(page, r) {
  const toast = (r.toasts || []).join(' ');
  return [
    chk('Оброблено лише коректний файл (1 з 3)', (r.outputs || []).length === 1, (r.outputs || []).length),
    chk('Повідомлення про HEIC', /HEIC/.test(toast), toast),
    chk('Повідомлення про завеликий файл', /завелике/.test(toast), toast),
    chk('Кнопка обробки розблокована', r.processBtnDisabled === false),
  ];
}

export async function verifyP3(page, r, outDir) {
  const o = firstOut(r);
  if (!o) return [chk('Є вихідний файл', false)];
  const t = readMeta(outDir, o.name);
  const desc = t.icc && t.icc['ICC Description'] ? t.icc['ICC Description'].description : '';
  return [chk('Профіль Display P3 збережено у виході', /P3/.test(desc), desc || 'немає ICC')];
}

export async function verifyNoMetaChange(page, r, outDir) {
  // Для файлів без метаданих Core нічого не дописує (вихід як у v1)
  return (r.outputs || []).filter((o) => /\.(jpe?g|png)$/.test(o.name)).map((o) => {
    const t = readMeta(outDir, o.name);
    return chk(`${o.name}: без зайвих EXIF/XMP`, !t.exif && !t.xmp, Object.keys(t.exif || {}).concat(Object.keys(t.xmp || {})).join(','));
  });
}
