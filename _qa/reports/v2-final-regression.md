# Порівняння прогонів

- Еталон: `runs/baseline-v1.0` (git:v1.0-stable, Chrome 158.0.8127.88)
- Новий: `runs/final-regression` (., Chrome 158.0.8127.88)
**Підсумок:** регресій — 0, виправлень — 4.


## Функціональні сценарії

| Сценарій | Еталон | Новий | Вихідні файли | Оцінка |
|---|---|---|---|---|
| img-default | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-jpeg-q100 | ok | ok | 1/2 байт-у-байт однакові<br>photo-portrait_uniq_584661.jpg: відрізняється 3.0537% пікселів (макс. Δ 255) | ⚠️ змінився результат |
| img-png-q10 | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-suffix-custom | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-suffix-empty | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-borders-a | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-borders-b | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-resize-smart-smear-916 | ok | ok | 2/2 байт-у-байт однакові<br>⚠️ пам'ять +22.0 MB | ✅ без змін |
| img-resize-cover-45 | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-resize-blur-11 | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-resize-blurbw-191 | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-resize-echo-675 | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-resize-shadow | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-resize-gradient | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-resize-color-custom | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-hard-defaults | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-hard-rotate | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-hard-zoom | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-hard-color | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-hard-grain | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-hard-vignette | hang | ok | 0 → 2 файлів | 🟢 виправлено |
| img-hard-all | hang | ok | 0 → 2 файлів | 🟢 виправлено |
| img-watermark | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-eraser-blur | ok | ok | 0/2 байт-у-байт однакові<br>photo-landscape_uniq_521259.jpg: відрізняється 0.0721% пікселів (макс. Δ 26)<br>photo-portrait_uniq_584661.png: відрізняється 0.3348% пікселів (макс. Δ 77) | ⚠️ змінився результат |
| img-eraser-inpaint | ok | ok | 0/2 байт-у-байт однакові<br>photo-landscape_uniq_521259.jpg: відрізняється 0.2452% пікселів (макс. Δ 81)<br>photo-portrait_uniq_584661.png: відрізняється 0.2265% пікселів (макс. Δ 164) | ⚠️ змінився результат |
| img-combo | ok-with-errors | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-batch-12 | ok | ok | 12/12 байт-у-байт однакові | ✅ без змін |
| downloads | ok | ok | 2/2 байт-у-байт однакові<br>скачування: один ✅, ZIP ✅ | ✅ без змін |
| video-default | ok | ok | 0/1 байт-у-байт однакові<br>clip_uniq_441196.mp4: відео 640×360, 2.48 с (еталон 2.51 с) | ✅ без змін |
| video-hard-all | ok | ok | 0/1 байт-у-байт однакові<br>clip_uniq_358582.mp4: відео 1080×1920, 2.48 с (еталон 2.51 с) | ✅ без змін |
| video-endslate | ok | ok | 0/1 байт-у-байт однакові<br>clip_uniq_472296.mp4: відео 640×360, 17.49 с (еталон 17.49 с) | ✅ без змін |
| mixed-batch | ok | ok | 2/3 байт-у-байт однакові<br>clip_uniq_115857.mp4: відео 640×360, 2.52 с (еталон 2.53 с) | ✅ без змін |
| img-corrupt-file | hang | partial | 0 → 1 файлів | 🟢 виправлено |
| video-corrupt-file | hang | partial | 0 → 1 файлів | 🟢 виправлено |
| core-metadata-jpeg | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| core-orientation | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| core-webp-alpha | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| core-png-text | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| core-png-to-jpeg-flatten | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| core-c2pa-ai | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| core-unsupported | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| core-p3 | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| core-no-extra-metadata | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-noop-identical | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-tone-detail | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-curves-texture | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-resize-lanczos | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-resize-bicubic-percent | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-perspective | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-reference-palette | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-transparency-black | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| adj-preset-persist | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| eraser2-tools-undo-redo | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| eraser2-multisize-inpaint | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| eraser2-soft-blur | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| eraser2-soft-inpaint-ns | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| batch-1 | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| batch-10 | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| batch-30 | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| batch-50 | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| batch-100 | — | ok | | ℹ️ сценарій є лише в одному прогоні |
| filename-special-chars | — | ok | | ℹ️ сценарій є лише в одному прогоні |

## Інтерфейс (скріншоти)

Поріг: зміна > 0.1% пікселів вважається візуальною зміною.
Суворо порівнюються блоки існуючого інтерфейсу (`--el-*`). Повні сторінки — довідково: нова навігація зсуває вміст вниз.

| Скріншот | Результат |
|---|---|
| dark-desktop-home.png | ℹ️ розмір 1440×1369 → 1440×1607 (повна сторінка — довідково) |
| dark-desktop-home--el-header.png | ✅ 0% |
| dark-desktop-home--el-settings1.png | ✅ 0.0005% |
| dark-desktop-home--el-settings2.png | ✅ 0% |
| dark-desktop-home--el-dropzone.png | ✅ 0% |
| dark-desktop-expanded.png | ℹ️ розмір 1440×2011 → 1440×2249 (повна сторінка — довідково) |
| dark-desktop-expanded--el-settings1.png | ✅ 0.0005% |
| dark-desktop-expanded--el-settings2.png | ✅ 0% |
| dark-desktop-expanded--el-filelist.png | 🟡 очікувана зміна: розмір 792×1709 → 792×1857 |
| dark-desktop-faq.png | ℹ️ змінено 1.486% пікселів (повна сторінка — довідково) |
| dark-desktop-faq--el-faq.png | ✅ 0% |
| dark-desktop-gallery.png | ℹ️ розмір 1440×2010 → 1440×2271 (повна сторінка — довідково) |
| dark-desktop-gallery--el-gallery.png | 🟡 очікувана зміна: розмір 1200×609 → 1200×633 |
| dark-tablet-home.png | ℹ️ розмір 768×1557 → 768×1795 (повна сторінка — довідково) |
| dark-tablet-home--el-header.png | ✅ 0% |
| dark-tablet-home--el-settings1.png | ✅ 0% |
| dark-tablet-home--el-settings2.png | ✅ 0% |
| dark-tablet-home--el-dropzone.png | ✅ 0% |
| dark-tablet-expanded.png | ℹ️ розмір 768×2351 → 768×2589 (повна сторінка — довідково) |
| dark-tablet-expanded--el-settings1.png | ✅ 0% |
| dark-tablet-expanded--el-settings2.png | ✅ 0% |
| dark-tablet-expanded--el-filelist.png | ✅ 0.0014% |
| dark-mobile-home.png | ℹ️ розмір 399×1474 → 390×1679 (повна сторінка — довідково) |
| dark-mobile-home--el-header.png | ✅ 0% |
| dark-mobile-home--el-settings1.png | ✅ 0% |
| dark-mobile-home--el-settings2.png | ✅ 0% |
| dark-mobile-home--el-dropzone.png | ✅ 0% |
| dark-mobile-expanded.png | ℹ️ розмір 399×2235 → 390×2440 (повна сторінка — довідково) |
| dark-mobile-expanded--el-settings1.png | ✅ 0% |
| dark-mobile-expanded--el-settings2.png | ✅ 0% |
| dark-mobile-expanded--el-filelist.png | ✅ 0% |
| dark-mobile-faq.png | ℹ️ змінено 1.0818% пікселів (повна сторінка — довідково) |
| dark-mobile-faq--el-faq.png | ✅ 0% |
| dark-mobile-gallery.png | ℹ️ розмір 399×2496 → 390×2745 (повна сторінка — довідково) |
| dark-mobile-gallery--el-gallery.png | 🟡 очікувана зміна: розмір 366×857 → 366×901 |
| light-desktop-home.png | ℹ️ розмір 1440×1369 → 1440×1607 (повна сторінка — довідково) |
| light-desktop-home--el-header.png | ✅ 0% |
| light-desktop-home--el-settings1.png | ✅ 0.0005% |
| light-desktop-home--el-settings2.png | ✅ 0% |
| light-desktop-home--el-dropzone.png | ✅ 0% |
| light-desktop-expanded.png | ℹ️ розмір 1440×2011 → 1440×2249 (повна сторінка — довідково) |
| light-desktop-expanded--el-settings1.png | ✅ 0% |
| light-desktop-expanded--el-settings2.png | ✅ 0% |
| light-desktop-expanded--el-filelist.png | 🟡 очікувана зміна: розмір 792×1709 → 792×1857 |
| light-desktop-faq.png | ℹ️ змінено 1.2702% пікселів (повна сторінка — довідково) |
| light-desktop-faq--el-faq.png | ✅ 0% |
| light-desktop-gallery.png | ℹ️ розмір 1440×2010 → 1440×2271 (повна сторінка — довідково) |
| light-desktop-gallery--el-gallery.png | 🟡 очікувана зміна: розмір 1200×609 → 1200×633 |
| light-tablet-home.png | ℹ️ розмір 768×1557 → 768×1795 (повна сторінка — довідково) |
| light-tablet-home--el-header.png | ✅ 0% |
| light-tablet-home--el-settings1.png | ✅ 0% |
| light-tablet-home--el-settings2.png | ✅ 0% |
| light-tablet-home--el-dropzone.png | ✅ 0% |
| light-tablet-expanded.png | ℹ️ розмір 768×2351 → 768×2589 (повна сторінка — довідково) |
| light-tablet-expanded--el-settings1.png | ✅ 0% |
| light-tablet-expanded--el-settings2.png | ✅ 0% |
| light-tablet-expanded--el-filelist.png | ✅ 0.0007% |
| light-mobile-home.png | ℹ️ розмір 399×1474 → 390×1679 (повна сторінка — довідково) |
| light-mobile-home--el-header.png | ✅ 0% |
| light-mobile-home--el-settings1.png | ✅ 0% |
| light-mobile-home--el-settings2.png | ✅ 0% |
| light-mobile-home--el-dropzone.png | ✅ 0% |
| light-mobile-expanded.png | ℹ️ розмір 399×2235 → 390×2440 (повна сторінка — довідково) |
| light-mobile-expanded--el-settings1.png | ✅ 0% |
| light-mobile-expanded--el-settings2.png | ✅ 0% |
| light-mobile-expanded--el-filelist.png | ✅ 0% |
| light-mobile-faq.png | ℹ️ змінено 0.785% пікселів (повна сторінка — довідково) |
| light-mobile-faq--el-faq.png | ✅ 0% |
| light-mobile-gallery.png | ℹ️ розмір 399×2496 → 390×2745 (повна сторінка — довідково) |
| light-mobile-gallery--el-gallery.png | 🟡 очікувана зміна: розмір 366×857 → 366×901 |
