# Mediabunny 1.65.2

Бібліотека для читання й запису медіафайлів у браузері (MP4/MOV, WebM/MKV та інші) поверх WebCodecs.
Використовується покадровим відеодвигуном TopUniq (`modules/video/engine.js`) і контролем якості (`modules/video/qc.js`).
Завантажується лише під час обробки відео (динамічний `import()`), на першому відкритті сайту не вантажиться.

- Файл: `mediabunny-1.65.2.min.mjs` — без змін, з npm-пакета `mediabunny@1.65.2` (`dist/bundles/mediabunny.min.mjs`),
  SHA-256 `08149edcc8cf980da65d94a0a54a8fc0fa85a65f89b66f55c906f33618363919`.
- Ліцензія: Mozilla Public License 2.0 (`LICENSE`). Вихідний код: https://github.com/Vanilagy/mediabunny,
  пакет: https://www.npmjs.com/package/mediabunny/v/1.65.2.
- Розміщено в репозиторії, щоб робота не залежала від доступності CDN.
