// Rebus Studio — піктограми Lucide з даних, що вже є на сторінці (window.lucide.icons).
// На canvas іконки малюються векторно (Path2D з тих самих вузлів), тому залишаються чіткими
// за будь-якої роздільної здатності експорту. Для рідкісних вузлів без Path2D — запасний шлях
// через SVG data URL → Image.

export const toPascal = (kebab) => String(kebab || '').split('-').map((p) => (p ? p[0].toUpperCase() + p.slice(1) : '')).join('');
export const toKebab = (name) => String(name || '')
  .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
  .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
  .replace(/([a-zA-Z])([0-9])/g, '$1-$2')
  .toLowerCase();

function lucideIcons() { return (window.lucide && window.lucide.icons) || null; }

/** Вузли іконки у форматі Lucide: [[tag, attrs], ...] або null. */
export function iconNodes(name) {
  const icons = lucideIcons();
  if (!icons || !name) return null;
  let n = icons[toPascal(name)];
  if (!n) return null;
  // Старі версії Lucide: ['svg', attrs, children]
  if (n.length === 3 && n[0] === 'svg' && Array.isArray(n[2])) n = n[2];
  return Array.isArray(n) ? n : null;
}

export const iconExists = (name) => !!iconNodes(name);

const num = (v, d = 0) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };
function parsePoints(s) {
  const a = String(s || '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
  const pts = [];
  for (let i = 0; i + 1 < a.length; i += 2) pts.push([a[i], a[i + 1]]);
  return pts;
}

const pathCache = new Map();
/** Список {p: Path2D, fill: bool} або null, якщо вузол не підтримується. */
function iconPaths(name) {
  if (pathCache.has(name)) return pathCache.get(name);
  const nodes = iconNodes(name);
  let out = null;
  if (nodes && typeof Path2D === 'function') {
    out = [];
    try {
      for (const [tag, at = {}] of nodes) {
        const p = new Path2D();
        if (tag === 'path') p.addPath(new Path2D(at.d || ''));
        else if (tag === 'circle') p.arc(num(at.cx), num(at.cy), num(at.r), 0, Math.PI * 2);
        else if (tag === 'ellipse') p.ellipse(num(at.cx), num(at.cy), num(at.rx), num(at.ry), 0, 0, Math.PI * 2);
        else if (tag === 'line') { p.moveTo(num(at.x1), num(at.y1)); p.lineTo(num(at.x2), num(at.y2)); }
        else if (tag === 'rect') {
          const x = num(at.x), y = num(at.y), w = num(at.width), h = num(at.height);
          const r = Math.min(num(at.rx, num(at.ry)), w / 2, h / 2);
          if (r > 0 && p.roundRect) p.roundRect(x, y, w, h, r); else p.rect(x, y, w, h);
        } else if (tag === 'polyline' || tag === 'polygon') {
          parsePoints(at.points).forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
          if (tag === 'polygon') p.closePath();
        } else { out = null; break; }
        out.push({ p, fill: at.fill && at.fill !== 'none' });
      }
    } catch (e) { out = null; }
  }
  pathCache.set(name, out);
  return out;
}

function attrsToString(at) {
  return Object.entries(at || {}).map(([k, v]) => `${k}="${String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}"`).join(' ');
}

/** SVG-розмітка іконки (для каталогу та data URL). */
export function iconSvg(name, { size = 24, color = 'currentColor', stroke = 2, cls = '' } = {}) {
  const nodes = iconNodes(name);
  if (!nodes) return '';
  const inner = nodes.map(([tag, at]) => `<${tag} ${attrsToString(at)}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"${cls ? ` class="${cls}"` : ''} aria-hidden="true">${inner}</svg>`;
}

export function iconDataUrl(name, opts) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg(name, opts));
}

// Запасний растровий шлях (SVG → Image), кешується за назвою/кольором/товщиною/розміром.
const imgCache = new Map();
let onAsyncReady = null;
export function setIconReadyCallback(fn) { onAsyncReady = fn; }
function iconImage(name, color, stroke, px) {
  const bucket = Math.min(2048, Math.max(32, 2 ** Math.ceil(Math.log2(Math.max(1, px)))));
  const key = `${name}|${color}|${stroke}|${bucket}`;
  let rec = imgCache.get(key);
  if (!rec) {
    const img = new Image();
    rec = { img, ready: false };
    img.onload = () => { rec.ready = true; if (onAsyncReady) onAsyncReady(); };
    img.src = iconDataUrl(name, { size: bucket, color, stroke });
    imgCache.set(key, rec);
  }
  return rec.ready ? rec.img : null;
}

/** Малює іконку з центром у (0,0) і розміром size×size (поточна трансформація ctx враховується). */
export function drawIcon(ctx, name, size, color, stroke = 2) {
  const paths = iconPaths(name);
  if (paths) {
    ctx.save();
    const k = size / 24;
    ctx.scale(k, k);
    ctx.translate(-12, -12);
    ctx.lineWidth = stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    for (const { p, fill } of paths) {
      if (fill) ctx.fill(p);
      ctx.stroke(p);
    }
    ctx.restore();
    return true;
  }
  const t = ctx.getTransform();
  const img = iconImage(name, color, stroke, size * Math.hypot(t.a, t.b));
  if (img) { ctx.drawImage(img, -size / 2, -size / 2, size, size); return true; }
  return false;
}

let allCache = null;
/** Усі іконки без дублікатів-аліасів: [{ name, aliases }] у kebab-case. */
export function allIcons() {
  if (allCache) return allCache;
  const icons = lucideIcons();
  if (!icons) return [];
  const byShape = new Map();
  for (const key of Object.keys(icons)) {
    const sig = JSON.stringify(icons[key]);
    const kebab = toKebab(key);
    const rec = byShape.get(sig);
    if (rec) rec.aliases.push(kebab);
    else byShape.set(sig, { name: kebab, aliases: [kebab] });
  }
  // Як основну назву беремо найкоротшу/найновішу (CircleAlert замість AlertCircle — однаково валідні).
  allCache = [...byShape.values()].map((r) => ({ name: r.aliases.slice().sort((a, b) => a.length - b.length || a.localeCompare(b))[0], aliases: r.aliases }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return allCache;
}
