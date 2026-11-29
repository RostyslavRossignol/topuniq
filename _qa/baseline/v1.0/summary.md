# Регресійний прогін TopUniq

- Сайт: `git:v1.0-stable` (оригінальна версія до модернізації)
- Дата: 2026-11-29T10:31:04.996Z
- Браузер: Chrome 158.0.8127.88

## Інтерфейс

Скріншотів: 20. Помилки JS на сторінці: 0. Помилки консолі: 14.

| Екран | Ширина документа / вікна | Горизонтальний скрол |
|---|---|---|
| dark-desktop-home | 1440 / 1440 | ні |
| dark-desktop-expanded | 1440 / 1440 | ні |
| dark-desktop-gallery | 1440 / 1440 | ні |
| dark-tablet-home | 768 / 768 | ні |
| dark-tablet-expanded | 768 / 768 | ні |
| dark-mobile-home | 399 / 390 | ⚠️ так |
| dark-mobile-expanded | 399 / 390 | ⚠️ так |
| dark-mobile-gallery | 399 / 390 | ⚠️ так |
| light-desktop-home | 1440 / 1440 | ні |
| light-desktop-expanded | 1440 / 1440 | ні |
| light-desktop-gallery | 1440 / 1440 | ні |
| light-tablet-home | 768 / 768 | ні |
| light-tablet-expanded | 768 / 768 | ні |
| light-mobile-home | 399 / 390 | ⚠️ так |
| light-mobile-expanded | 399 / 390 | ⚠️ так |
| light-mobile-gallery | 399 / 390 | ⚠️ так |

## Функціональні сценарії

| Сценарій | Статус | Файлів (вхід → вихід) | Розміри | Час обробки | Heap до → після, MB | Помилки JS |
|---|---|---|---|---|---|---|
| img-default | ✅ ok | 2 → 2 | 1200×800 jpg<br>600×900 png | 4.8 с | 33.5 → 34.6 |  |
| img-jpeg-q100 | ✅ ok | 2 → 2 | 1200×800 jpg<br>600×900 jpg | 4.7 с | 33.5 → 39.6 |  |
| img-png-q10 | ✅ ok | 2 → 2 | 1200×800 png<br>600×900 png | 4.8 с | 33.6 → 40.9 |  |
| img-suffix-custom | ✅ ok | 1 → 1 | 1200×800 jpg | 4.8 с | 33.5 → 37.5 |  |
| img-suffix-empty | ✅ ok | 1 → 1 | 1200×800 jpg | 4.8 с | 33.5 → 37.5 |  |
| img-borders-a | ✅ ok | 2 → 2 | 1200×800 jpg<br>600×900 png | 4.8 с | 33.7 → 40.5 |  |
| img-borders-b | ✅ ok | 1 → 1 | 1200×800 jpg | 4.8 с | 33.6 → 37.6 |  |
| img-resize-smart-smear-916 | ✅ ok | 2 → 2 | 1080×1920 jpg<br>1080×1920 png | 4.8 с | 33.5 → 35.8 |  |
| img-resize-cover-45 | ✅ ok | 2 → 2 | 1080×1350 jpg<br>1080×1350 png | 4.8 с | 33.6 → 40.9 |  |
| img-resize-blur-11 | ✅ ok | 2 → 2 | 1080×1080 jpg<br>1080×1080 png | 4.8 с | 33.6 → 35 |  |
| img-resize-blurbw-191 | ✅ ok | 2 → 2 | 1080×566 jpg<br>1080×566 png | 4.8 с | 33.6 → 34.2 |  |
| img-resize-echo-675 | ✅ ok | 2 → 2 | 675×675 jpg<br>675×675 png | 4.8 с | 33.5 → 34.3 |  |
| img-resize-shadow | ✅ ok | 2 → 2 | 1080×1080 jpg<br>1080×1080 png | 4.7 с | 33.6 → 34.9 |  |
| img-resize-gradient | ✅ ok | 2 → 2 | 1080×1350 jpg<br>1080×1350 png | 4.7 с | 33.5 → 41.1 |  |
| img-resize-color-custom | ✅ ok | 2 → 2 | 500×700 jpg<br>500×700 png | 4.8 с | 33.6 → 36.9 |  |
| img-hard-defaults | ✅ ok | 2 → 2 | 1200×800 jpg<br>600×900 png | 5.0 с | 33.6 → 41.8 |  |
| img-hard-rotate | ✅ ok | 1 → 1 | 1200×800 jpg | 4.9 с | 33.5 → 37.4 |  |
| img-hard-zoom | ✅ ok | 1 → 1 | 1200×800 jpg | 4.8 с | 33.6 → 37.5 |  |
| img-hard-color | ✅ ok | 1 → 1 | 1200×800 jpg | 4.8 с | 33.6 → 37.5 |  |
| img-hard-grain | ✅ ok | 1 → 1 | 1200×800 jpg | 4.8 с | 33.6 → 37.7 |  |
| img-hard-vignette | ❌ hang | 2 → 0 |  | 30.1 с | 40.5 → 33.5 | overlayCtx is not defined |
| img-hard-all | ❌ hang | 2 → 0 |  | 30.1 с | 40.5 → 33.5 | overlayCtx is not defined |
| img-watermark | ✅ ok | 2 → 2 | 1200×800 jpg<br>600×900 png | 4.9 с | 33.5 → 40.4 |  |
| img-eraser-blur | ✅ ok | 2 → 2 | 1200×800 jpg<br>600×900 png | 4.9 с | 33.6 → 40.4 |  |
| img-eraser-inpaint | ✅ ok | 2 → 2 | 1200×800 jpg<br>600×900 png | 5.0 с | 33.7 → 67.1 |  |
| img-combo | ⚠️ ok-with-errors | 2 → 2 | 1080×1350 png<br>1080×1350 png | 5.0 с | 33.9 → 47.2 | abort(CompileError: WebAssembly.instantiate(): section (code 10, "Code") extends past end of the module (length 18701042, remaining bytes 8087766) @+62330). Build with -s ASSERTIONS=1 for more info. |
| img-batch-12 | ✅ ok | 12 → 12 | 1200×800 jpg<br>600×900 png<br>1200×800 jpg<br>600×900 png<br>1200×800 jpg<br>600×900 png<br>1200×800 jpg<br>600×900 png<br>1200×800 jpg<br>600×900 png<br>1200×800 jpg<br>600×900 png | 5.9 с | 41.4 → 49.1 |  |
| downloads | ✅ ok | 2 → 2 | 1200×800 jpg<br>600×900 png | 4.8 с | 33.5 → 40.4 |  |
| video-default | ✅ ok | 1 → 1 | 640×360 2.51s mp4 | 7.3 с | 33.5 → 34 |  |
| video-hard-all | ✅ ok | 1 → 1 | 1080×1920 2.51s mp4 | 7.3 с | 33.4 → 34.6 |  |
| video-endslate | ✅ ok | 1 → 1 | 640×360 17.49s mp4 | 22.9 с | 33.5 → 34.3 |  |
| mixed-batch | ✅ ok | 3 → 3 | 1200×800 jpg<br>640×360 2.53s mp4<br>600×900 png | 7.7 с | 33.5 → 38.6 |  |
| img-corrupt-file | ❌ hang | 2 → 0 |  | 30.0 с | 33.7 → 33.6 |  |
| video-corrupt-file | ❌ hang | 2 → 0 |  | 30.0 с | 33.7 → 33.7 | audioCtx is not defined |

### Примітки

- **img-hard-vignette**: Обробка не завершилась за 30 с; кнопка обробки заблокована
- **img-hard-all**: Обробка не завершилась за 30 с; кнопка обробки заблокована
- **downloads**: скачування одного файлу — ✅ (photo-landscape_uniq_521259.jpg); ZIP — ✅ (2 файлів), модалка успіху — ✅
- **img-corrupt-file**: Обробка не завершилась за 30 с; кнопка обробки заблокована
- **video-corrupt-file**: Обробка не завершилась за 30 с; кнопка обробки заблокована
