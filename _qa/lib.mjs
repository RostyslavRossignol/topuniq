// Спільні утиліти регресійних тестів TopUniq.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const QA_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_DIR = path.resolve(QA_DIR, '..');
export const FIX_DIR = path.join(QA_DIR, 'fixtures');

// Аналітику під час тестів блокуємо, щоб не засмічувати статистику сайту.
export const BLOCK_RE = /google-analytics\.com|googletagmanager\.com|analytics\.google\.com|doubleclick\.net/;

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 390, height: 844 },
};

export function parseArgs(argv = process.argv.slice(2)) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const next = argv[i + 1];
      o[k] = next !== undefined && !next.startsWith('--') ? argv[++i] : true;
    } else o._.push(argv[i]);
  }
  return o;
}

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.wasm': 'application/wasm',
};

export function startServer(root, port = 0) {
  root = path.resolve(root);
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p === '/__qa_blank') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end('<!doctype html><meta charset="utf-8"><title>qa</title><body></body>');
      }
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(root, p);
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
        res.writeHead(404); return res.end('404');
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(port, '127.0.0.1', () => {
      srv.baseUrl = `http://127.0.0.1:${srv.address().port}/`;
      resolve(srv);
    });
  });
}

export async function launchBrowser({ headed = false } = {}) {
  return chromium.launch({
    channel: 'chrome', // встановлений Google Chrome — як у реальних користувачів (H.264, MP4-запис)
    headless: !headed,
    args: ['--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=user-gesture-required'],
  });
}

// Детермінований Math.random (mulberry32) — щоб результати старої та нової версії можна було порівнювати піксель-у-піксель.
const SEED_SCRIPT = `(() => {
  let s = 1337;
  Math.random = function () {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.__qaReseed = (n) => { s = n | 0; };
})();`;

export async function newContext(browser, { mobile = false } = {}) {
  const ctx = await browser.newContext({
    viewport: mobile ? VIEWPORTS.mobile : VIEWPORTS.desktop,
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    acceptDownloads: true,
    locale: 'uk-UA',
  });
  await ctx.route(BLOCK_RE, (r) => r.abort());
  await ctx.addInitScript(SEED_SCRIPT);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  return ctx;
}

// Відкриває застосунок у новій вкладці з потрібною темою.
// За замовчуванням чекаємо DOMContentLoaded (усі потрібні скрипти в <head> синхронні) + шрифти + іконки:
// подія load залежить від сторонніх вбудувань і OpenCV (~10 MB) і при повільній мережі може не настати хвилинами.
export async function openApp(ctx, baseUrl, { theme = 'dark', faqSeen = true, viewport, waitUntil = 'domcontentloaded' } = {}) {
  const page = await ctx.newPage();
  if (viewport) await page.setViewportSize(viewport);
  const log = { consoleErrors: [], pageErrors: [], warnings: [] };
  page.on('console', (m) => {
    const url = (m.location() && m.location().url) || '';
    if (BLOCK_RE.test(url) || BLOCK_RE.test(m.text())) return;
    if (m.type() === 'error') log.consoleErrors.push(m.text() + (url && /Failed to load resource/.test(m.text()) ? ` [${url}]` : ''));
  });
  page.on('pageerror', (e) => log.pageErrors.push(String((e && e.message) || e)));
  await page.addInitScript(([theme, faqSeen]) => {
    try {
      localStorage.theme = theme;
      if (faqSeen) localStorage.faqSeen = 'true'; else localStorage.removeItem('faqSeen');
    } catch (e) {}
  }, [theme, faqSeen]);
  await page.goto(baseUrl, { waitUntil, timeout: 180000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.querySelectorAll('svg.lucide, svg[data-lucide]').length > 5, null, { timeout: 30000 }).catch(() => {});
  // Модулі 2.0 (якщо є): дочекатись Core Engine і картки «Корекція 2.0»
  await page.evaluate(() => Promise.all([window.TopUniqCoreReady, window.TopUniqAdjustReady].filter(Boolean))).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  return { page, log };
}

// ---------- Хелпери керування UI (через ті ж події, що й користувач) ----------
export const setCheck = (page, id, val) => page.evaluate(([id, val]) => {
  const el = document.getElementById(id);
  if (!el) throw new Error('Немає елемента #' + id);
  if (el.checked !== val) { el.checked = val; el.dispatchEvent(new Event('change', { bubbles: true })); }
}, [id, val]);

export const setValue = (page, id, val, evt = 'change') => page.evaluate(([id, val, evt]) => {
  const el = document.getElementById(id);
  if (!el) throw new Error('Немає елемента #' + id);
  el.value = val; el.dispatchEvent(new Event(evt, { bubbles: true }));
}, [id, val, evt]);

export async function setBorders(page, list) {
  for (let i = 1; i < list.length; i++) {
    await page.click('#addBorderBtn');
    await page.waitForTimeout(5);
  }
  await page.evaluate((list) => {
    const ids = borderLayers.map((b) => b.id); // eslint-disable-line no-undef
    list.forEach((b, i) => {
      window.setBorderWidth(ids[i], b.width);
      window.setBorderShape(ids[i], b.shape);
      window.setBorderColor(ids[i], b.color);
    });
  }, list);
}

export async function setResize(page, preset, bgMode, extra = {}) {
  await setCheck(page, 'enableResize', true);
  await setValue(page, 'presetSize', preset);
  if (preset === 'custom') {
    await setValue(page, 'targetWidth', String(extra.w), 'input');
    await setValue(page, 'targetHeight', String(extra.h), 'input');
  }
  await setValue(page, 'bgMode', bgMode);
  if (extra.bgColor) await setValue(page, 'bgColor', extra.bgColor, 'input');
}

export async function setHardUniq(page, subs) {
  await setCheck(page, 'hardUniq', true);
  for (const k of ['uniqRotate', 'uniqZoom', 'uniqColor', 'uniqGrain', 'uniqVignette']) {
    if (subs[k] !== undefined) await setCheck(page, k, subs[k]);
  }
}

export async function drawEraserMask(page, mode) {
  await setCheck(page, 'enableEraser', true);
  await setValue(page, 'eraserMode', mode);
  await page.click('#openEraserBtn');
  await page.waitForFunction(() => {
    const m = document.getElementById('eraserModal');
    return !m.classList.contains('hidden') && !m.classList.contains('opacity-0') && document.getElementById('eraserPreviewCanvas').width > 0;
  });
  await page.waitForTimeout(400);
  const box = await page.locator('#eraserPreviewCanvas').boundingBox();
  const p = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  await page.mouse.move(...p(0.30, 0.35));
  await page.mouse.down();
  await page.mouse.move(...p(0.55, 0.40), { steps: 15 });
  await page.mouse.move(...p(0.60, 0.55), { steps: 10 });
  await page.mouse.up();
  await page.click('#saveEraserBtn');
  await page.waitForTimeout(400);
}

// turn — поворот логотипа в градусах (за годинниковою стрілкою); без нього повзунок не чіпаємо.
export async function placeWatermark(page, fx, fy, turn) {
  await setCheck(page, 'enableWatermark', true);
  await page.setInputFiles('#watermarkFileInput', path.join(FIX_DIR, 'logo.png'));
  await page.waitForFunction(() => !document.getElementById('openWatermarkBtn').disabled);
  await page.click('#openWatermarkBtn');
  await page.waitForFunction(() => {
    const m = document.getElementById('watermarkModal');
    return !m.classList.contains('hidden') && !m.classList.contains('opacity-0');
  });
  await page.waitForTimeout(400);
  if (turn !== undefined) {
    await page.evaluate((t) => {
      const el = document.getElementById('modalWatermarkRotation');
      el.value = String(t);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, turn);
  }
  const box = await page.locator('#watermarkPreviewCanvas').boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await page.click('#saveWatermarkPosBtn');
  await page.waitForTimeout(400);
}

// ---------- Фікстури (генеруються один раз і комітяться, щоб вхідні дані були однаковими) ----------
export async function ensureFixtures(browser, baseUrl) {
  const need = ['photo-landscape.jpg', 'photo-portrait.png', 'logo.png'];
  const hasVideo = fs.existsSync(FIX_DIR) && fs.readdirSync(FIX_DIR).some((f) => /^clip\.(mp4|webm)$/.test(f));
  if (need.every((f) => fs.existsSync(path.join(FIX_DIR, f))) && hasVideo) return;
  fs.mkdirSync(FIX_DIR, { recursive: true });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(baseUrl + '__qa_blank');
  const out = await page.evaluate(async () => {
    const toB64 = async (blob) => {
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    const canvasBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));

    // Пейзаж 1200x800 JPEG
    const L = document.createElement('canvas'); L.width = 1200; L.height = 800;
    let x = L.getContext('2d');
    let g = x.createLinearGradient(0, 0, 0, 800); g.addColorStop(0, '#1e3a8a'); g.addColorStop(0.6, '#f97316'); g.addColorStop(1, '#7c2d12');
    x.fillStyle = g; x.fillRect(0, 0, 1200, 800);
    x.fillStyle = '#fde047'; x.beginPath(); x.arc(900, 250, 120, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#0f172a'; x.beginPath(); x.moveTo(0, 800); x.lineTo(0, 560); x.lineTo(220, 420); x.lineTo(430, 600); x.lineTo(640, 380); x.lineTo(900, 620); x.lineTo(1200, 470); x.lineTo(1200, 800); x.fill();
    for (let yy = 0; yy < 160; yy += 10) for (let xx = 0; xx < 160; xx += 10) { x.fillStyle = ((xx + yy) / 10) % 2 ? '#ffffff' : '#111827'; x.fillRect(1010 + xx, 610 + yy, 10, 10); }
    x.fillStyle = '#ffffff'; x.font = 'bold 64px Arial'; x.fillText('TopUniq QA • Landscape', 60, 120);
    x.fillStyle = '#ff00ff'; x.font = 'bold 72px Arial'; x.fillText('ERASE ME', 380, 360);

    // Портрет 600x900 PNG з прозорою зоною
    const P = document.createElement('canvas'); P.width = 600; P.height = 900;
    x = P.getContext('2d');
    g = x.createLinearGradient(0, 0, 600, 900); g.addColorStop(0, '#10b981'); g.addColorStop(1, '#3b82f6');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(420, 0); x.lineTo(600, 180); x.lineTo(600, 900); x.lineTo(0, 900); x.closePath(); x.fill();
    x.fillStyle = 'rgba(236,72,153,0.85)'; x.beginPath(); x.arc(300, 520, 160, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#ffffff'; x.font = 'bold 48px Arial'; x.fillText('Portrait PNG', 140, 140);
    x.strokeStyle = '#111827'; x.lineWidth = 6; x.strokeRect(60, 720, 480, 120);
    x.fillStyle = '#111827'; x.font = 'bold 40px Arial'; x.fillText('CTA BUTTON', 170, 795);

    // Логотип 320x120 PNG із прозорістю
    const W = document.createElement('canvas'); W.width = 320; W.height = 120;
    x = W.getContext('2d');
    x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.roundRect(4, 4, 312, 112, 24); x.fill();
    x.fillStyle = '#7c3aed'; x.font = 'bold 64px Arial'; x.fillText('LOGO', 82, 84);

    // Відео 640x360, 2.5 c, з аудіо
    const V = document.createElement('canvas'); V.width = 640; V.height = 360;
    const vx = V.getContext('2d');
    const stream = V.captureStream(30);
    const ac = new AudioContext();
    const osc = ac.createOscillator(); osc.frequency.value = 440;
    const gain = ac.createGain(); gain.gain.value = 0.1;
    const dest = ac.createMediaStreamDestination();
    osc.connect(gain); gain.connect(dest); osc.start();
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    const candidates = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus'];
    const mime = candidates.find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1500000 });
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    const t0 = performance.now();
    rec.start();
    await new Promise((resolve) => {
      const frame = () => {
        const t = (performance.now() - t0) / 1000;
        const gg = vx.createLinearGradient(0, 0, 640, 360); gg.addColorStop(0, '#312e81'); gg.addColorStop(1, '#be185d');
        vx.fillStyle = gg; vx.fillRect(0, 0, 640, 360);
        vx.fillStyle = '#fde047'; vx.beginPath(); vx.arc(80 + (t / 2.5) * 480, 180, 50, 0, Math.PI * 2); vx.fill();
        vx.fillStyle = '#fff'; vx.font = 'bold 36px Arial'; vx.fillText('QA clip ' + t.toFixed(2) + 's', 20, 50);
        if (t < 2.5) requestAnimationFrame(frame); else resolve();
      };
      frame();
    });
    rec.stop(); await done; osc.stop(); ac.close();
    const vblob = new Blob(chunks, { type: mime });

    return {
      landscape: await toB64(await canvasBlob(L, 'image/jpeg', 0.92)),
      portrait: await toB64(await canvasBlob(P, 'image/png')),
      logo: await toB64(await canvasBlob(W, 'image/png')),
      video: await toB64(vblob),
      videoExt: mime.includes('mp4') ? 'mp4' : 'webm',
    };
  });
  fs.writeFileSync(path.join(FIX_DIR, 'photo-landscape.jpg'), Buffer.from(out.landscape, 'base64'));
  fs.writeFileSync(path.join(FIX_DIR, 'photo-portrait.png'), Buffer.from(out.portrait, 'base64'));
  fs.writeFileSync(path.join(FIX_DIR, 'logo.png'), Buffer.from(out.logo, 'base64'));
  fs.writeFileSync(path.join(FIX_DIR, 'clip.' + out.videoExt), Buffer.from(out.video, 'base64'));
  await ctx.close();
}

export function fixturePath(kind) {
  if (kind === 'video') {
    const f = fs.readdirSync(FIX_DIR).find((n) => /^clip\.(mp4|webm)$/.test(n));
    return path.join(FIX_DIR, f);
  }
  return path.join(FIX_DIR, { L: 'photo-landscape.jpg', P: 'photo-portrait.png' }[kind]);
}

// Порівняння двох зображень у браузері (без сторонніх npm-залежностей).
export async function pixelDiff(page, aPath, bPath, threshold = 8) {
  const mime = (p) => (/\.png$/i.test(p) ? 'image/png' : 'image/jpeg');
  return page.evaluate(async ([a, b, ta, tb, thr]) => {
    const load = async (b64, t) => createImageBitmap(await (await fetch(`data:${t};base64,${b64}`)).blob());
    const A = await load(a, ta), B = await load(b, tb);
    if (A.width !== B.width || A.height !== B.height) return { sameSize: false, a: [A.width, A.height], b: [B.width, B.height] };
    const c = new OffscreenCanvas(A.width, A.height);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(A, 0, 0); const da = x.getImageData(0, 0, A.width, A.height).data;
    x.clearRect(0, 0, A.width, A.height); x.drawImage(B, 0, 0); const db = x.getImageData(0, 0, A.width, A.height).data;
    let diff = 0, max = 0;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]), Math.abs(da[i + 3] - db[i + 3]));
      if (d > max) max = d;
      if (d > thr) diff++;
    }
    const total = A.width * A.height;
    return { sameSize: true, diffPixels: diff, total, diffPct: +(diff / total * 100).toFixed(4), maxDelta: max };
  }, [fs.readFileSync(aPath).toString('base64'), fs.readFileSync(bPath).toString('base64'), mime(aPath), mime(bPath), threshold]);
}
