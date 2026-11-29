// TopUniq 2.0 — каталог локальних моделей AI Лаб (спільний для головного потоку та воркера).
// Усі моделі — відкриті ваги з Hugging Face Hub у форматі ONNX із дозвільними ліцензіями
// (Apache-2.0 / MIT / CC-BY-4.0). Розміри — у мегабайтах (MiB) для обраного типу ваг.

export const TRANSFORMERS_VERSION = '3.8.1';
export const TRANSFORMERS_URL = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS_VERSION}/dist/transformers.min.js`;
/** ONNX Runtime Web (WASM + JSEP), що підвантажує Transformers.js під час першої ініціалізації моделі. */
export const RUNTIME_MB = 22.5;

export const TESSERACT = {
  version: '5.1.1',
  url: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js',
  workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
  corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
  coreMB: 3.8,
  // Мовні дані Tesseract (4.0.0_best_int) з jsDelivr: @tesseract.js-data/<мова>
  langs: {
    ukr: { name: 'Українська', mb: 2.0 },
    eng: { name: 'English', mb: 2.8 },
    rus: { name: 'Русский', mb: 2.5 },
    pol: { name: 'Polski', mb: 2.4 },
    deu: { name: 'Deutsch', mb: 2.6 },
  },
  license: 'Apache-2.0',
};

const HF = 'https://huggingface.co/';

/**
 * Опис моделі:
 *  id       — репозиторій на HF Hub
 *  task     — задача pipeline() Transformers.js
 *  devices  — варіанти ваг: webgpu / webgpuF16 (якщо GPU підтримує shader-f16) / wasm
 *             { dtype, files: [ваги ONNX], mb }
 *  small    — невеликі конфіги/токенізатор (МБ, додаються до розміру)
 */
export const MODELS = {
  modnet: {
    id: 'Xenova/modnet', name: 'MODNet', license: 'Apache-2.0', task: 'image-segmentation',
    note: 'Портретне матування (люди, обличчя)',
    devices: {
      webgpu: { dtype: 'fp32', files: ['onnx/model.onnx'], mb: 24.7 },
      wasm: { dtype: 'q8', files: ['onnx/model_quantized.onnx'], mb: 6.3 },
    },
  },
  // U²-Net-p: виділення головного (салієнтного) об'єкта. Запускається як «сирий» ONNX через AutoModel
  // з препроцесингом як у rembg (вхід 320×320, нормалізація ImageNet). BiRefNet lite не підходить:
  // його граф містить Concat на 65 входів (перевищує ліміти WebGPU) і вичерпує пам'ять WASM при 1024².
  u2netp: {
    id: 'BritishWerewolf/U-2-Netp', name: 'U²-Net-p', license: 'Apache-2.0', task: 'raw', input: 320,
    mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225],
    note: 'Головний об\'єкт кадру: товари, тварини, предмети, логотипи',
    // Лише CPU: MaxPool з ceil_mode не підтримується WebGPU-ядрами ONNX Runtime (на CPU ~1–3 с на фото)
    devices: { wasm: { dtype: 'fp32', files: ['onnx/model.onnx'], mb: 4.4 } },
  },
  detr: {
    id: 'Xenova/detr-resnet-50-panoptic', name: 'DETR ResNet-50 panoptic', license: 'Apache-2.0', task: 'image-segmentation',
    note: '133 класи COCO: люди, транспорт, тварини, меблі, небо, дорога…',
    devices: { wasm: { dtype: 'q8', files: ['onnx/model_quantized.onnx'], mb: 42.4 } },
  },
  sr2: {
    id: 'Xenova/swin2SR-lightweight-x2-64', name: 'Swin2SR lightweight ×2', license: 'Apache-2.0', task: 'image-to-image', scale: 2,
    autoDevice: 'wasm', // у режимі «Авто» — CPU: на інтегрованих GPU WebGPU-версія Swin2SR повільніша
    devices: {
      webgpu: { dtype: 'fp32', files: ['onnx/model.onnx'], mb: 7.7 },
      wasm: { dtype: 'fp32', files: ['onnx/model.onnx'], mb: 7.7 },
    },
  },
  sr4: {
    id: 'Xenova/swin2SR-classical-sr-x4-64', name: 'Swin2SR classical ×4', license: 'Apache-2.0', task: 'image-to-image', scale: 4,
    autoDevice: 'wasm',
    heavyOnCpu: true,
    // q8 на CPU: PSNR відносно fp32 ≈ 39 дБ (візуально ідентично), у 2.5 раза менше завантаження
    devices: {
      webgpu: { dtype: 'fp32', files: ['onnx/model.onnx'], mb: 52.5 },
      wasm: { dtype: 'q8', files: ['onnx/model_quantized.onnx'], mb: 20.6 },
    },
  },
  jpeg: {
    id: 'Xenova/swin2SR-compressed-sr-x4-48', name: 'Swin2SR compressed (JPEG) ×4', license: 'Apache-2.0', task: 'image-to-image', scale: 4,
    autoDevice: 'wasm',
    note: 'Прибирає артефакти JPEG-стиснення, «квадратики» та шум',
    heavyOnCpu: true,
    // q8 на CPU: PSNR відносно fp32 ≈ 40 дБ
    devices: {
      webgpu: { dtype: 'fp32', files: ['onnx/model.onnx'], mb: 52.5 },
      wasm: { dtype: 'q8', files: ['onnx/model_quantized.onnx'], mb: 20.6 },
    },
  },
  convnext: {
    id: 'Xenova/convnext-tiny-224', name: 'ConvNeXt tiny (ImageNet-1k)', license: 'Apache-2.0', task: 'image-classification',
    devices: { wasm: { dtype: 'q8', files: ['onnx/model_quantized.onnx'], mb: 27.9 } },
    small: 0.1,
  },
  caption: {
    id: 'Xenova/vit-gpt2-image-captioning', name: 'ViT-GPT2 image captioning', license: 'Apache-2.0', task: 'image-to-text',
    devices: { wasm: { dtype: 'q8', files: ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'], mb: 234.7 } },
    small: 2.8,
  },
  flant5: {
    id: 'Xenova/flan-t5-small', name: 'Flan-T5 small', license: 'Apache-2.0', task: 'text2text-generation',
    devices: { wasm: { dtype: 'q8', files: ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'], mb: 90.7 } },
    small: 2.4,
  },
};

// ---------- Переклад: OPUS-MT (Helsinki-NLP, конвертовано у ONNX Xenova) ----------
export const LANGS = {
  uk: 'Українська',
  en: 'English',
  ru: 'Русский',
  pl: 'Polski',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
};

// [пара, енкодер МБ, декодер МБ, токенізатор+конфіги МБ, ліцензія]
const OPUS = [
  ['uk-en', 48.8, 55.7, 9.0, 'Apache-2.0'], ['en-uk', 48.8, 55.7, 9.0, 'Apache-2.0'],
  ['ru-en', 49.2, 56.2, 9.5, 'CC-BY-4.0'], ['en-ru', 49.2, 56.2, 9.5, 'Apache-2.0'],
  ['uk-ru', 46.9, 53.9, 10.6, 'Apache-2.0'], ['ru-uk', 46.9, 53.9, 10.6, 'Apache-2.0'],
  ['pl-en', 49.7, 56.7, 7.4, 'Apache-2.0'],
  ['de-en', 47.1, 54.0, 6.6, 'Apache-2.0'], ['en-de', 47.1, 54.0, 6.6, 'CC-BY-4.0'],
  ['es-en', 50.4, 57.4, 7.6, 'Apache-2.0'], ['en-es', 50.4, 57.4, 7.6, 'Apache-2.0'],
  ['fr-en', 47.8, 54.7, 6.8, 'Apache-2.0'], ['en-fr', 47.8, 54.7, 6.8, 'Apache-2.0'],
];
for (const [pair, enc, dec, small, license] of OPUS) {
  MODELS[`opus-${pair}`] = {
    id: `Xenova/opus-mt-${pair}`, name: `OPUS-MT ${pair}`, license, task: 'translation',
    devices: { wasm: { dtype: 'q8', files: ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'], mb: +(enc + dec).toFixed(1) } },
    small,
  };
}

/** Маршрут перекладу: пряма модель або через англійську. Повертає масив ключів моделей або null. */
export function translationRoute(from, to) {
  if (from === to) return [];
  if (MODELS[`opus-${from}-${to}`]) return [`opus-${from}-${to}`];
  if (from !== 'en' && to !== 'en' && MODELS[`opus-${from}-en`] && MODELS[`opus-en-${to}`]) return [`opus-${from}-en`, `opus-en-${to}`];
  return null;
}

/** Мови, для яких можливе перефразування (потрібні моделі X→en і en→X). */
export const PARAPHRASE_LANGS = Object.keys(LANGS).filter((l) => l === 'en' || (translationRoute(l, 'en') && translationRoute('en', l)));

/** Обирає пристрій і варіант ваг моделі. caps — результат capabilities(). pref — 'auto' | 'webgpu' | 'wasm'. */
export function pickVariant(key, caps, pref = 'auto') {
  const m = MODELS[key];
  if (!m) throw new Error(`Невідома модель: ${key}`);
  // Для деяких моделей у режимі «Авто» CPU швидший за WebGPU (виміряно на інтегрованих GPU)
  const gpuOk = caps && caps.webgpu && pref !== 'wasm' && !(pref === 'auto' && m.autoDevice === 'wasm');
  if (gpuOk) {
    if (caps.fp16 && m.devices.webgpuF16) return { device: 'webgpu', ...m.devices.webgpuF16 };
    if (m.devices.webgpu) return { device: 'webgpu', ...m.devices.webgpu };
  }
  if (m.devices.wasm) return { device: 'wasm', ...m.devices.wasm };
  // Модель лише для GPU
  if (caps && caps.webgpu && m.devices.webgpu) return { device: 'webgpu', ...m.devices.webgpu };
  return null;
}

export function modelUrl(key) { return HF + MODELS[key].id; }

/** URL-адреси файлів ваг (ключі Cache Storage «transformers-cache»). */
export function weightUrls(key, variant) {
  return variant.files.map((f) => `${HF}${MODELS[key].id}/resolve/main/${f}`);
}

export function variantMB(key, variant) {
  return +(variant.mb + (MODELS[key].small || 0.05)).toFixed(1);
}
