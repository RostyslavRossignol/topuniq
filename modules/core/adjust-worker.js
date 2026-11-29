// TopUniq 2.0 — Web Worker для «Корекції 2.0»: важкі піксельні операції не блокують інтерфейс.
import { processPixels } from './pixel-ops.js';

self.onmessage = (e) => {
  const { id, width, height, buffer, settings } = e.data;
  try {
    const img = { data: new Uint8ClampedArray(buffer), width, height };
    const out = processPixels(img, settings);
    const outBuf = out.data.buffer;
    self.postMessage({ id, ok: true, width: out.width, height: out.height, buffer: outBuf }, [outBuf]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
