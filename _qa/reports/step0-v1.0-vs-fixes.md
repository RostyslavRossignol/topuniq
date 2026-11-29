# Порівняння прогонів

- Еталон: `runs/baseline-v1.0` (git:v1.0-stable, Chrome 158.0.8127.88)
- Новий: `runs/v2-fixes` (., Chrome 158.0.8127.88)
**Підсумок:** регресій — 0, виправлень — 4.


## Функціональні сценарії

| Сценарій | Еталон | Новий | Вихідні файли | Оцінка |
|---|---|---|---|---|
| img-default | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-jpeg-q100 | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-png-q10 | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-suffix-custom | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-suffix-empty | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-borders-a | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-borders-b | ok | ok | 1/1 байт-у-байт однакові | ✅ без змін |
| img-resize-smart-smear-916 | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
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
| img-eraser-blur | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-eraser-inpaint | ok | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-combo | ok-with-errors | ok | 2/2 байт-у-байт однакові | ✅ без змін |
| img-batch-12 | ok | ok | 12/12 байт-у-байт однакові | ✅ без змін |
| downloads | ok | ok | 2/2 байт-у-байт однакові<br>скачування: один ✅, ZIP ✅ | ✅ без змін |
| video-default | ok | ok | 0/1 байт-у-байт однакові<br>clip_uniq_441196.mp4: відео 640×360, 2.5 с (еталон 2.51 с) | ✅ без змін |
| video-hard-all | ok | ok | 0/1 байт-у-байт однакові<br>clip_uniq_358582.mp4: відео 1080×1920, 2.44 с (еталон 2.51 с) | ✅ без змін |
| video-endslate | ok | ok | 0/1 байт-у-байт однакові<br>новий файл clip_uniq_321223.mp4<br>зникли файли: clip_uniq_665311.mp4 | ✅ без змін |
| mixed-batch | ok | ok | 2/3 байт-у-байт однакові<br>clip_uniq_115857.mp4: відео 640×360, 2.47 с (еталон 2.53 с) | ✅ без змін |
| img-corrupt-file | hang | partial | 0 → 1 файлів | 🟢 виправлено |
| video-corrupt-file | hang | partial | 0 → 1 файлів | 🟢 виправлено |

## Інтерфейс (скріншоти)

Поріг: зміна > 0.1% пікселів вважається візуальною зміною.

| Скріншот | Результат |
|---|---|
| dark-desktop-home.png | ✅ 0% |
| dark-desktop-expanded.png | ✅ 0% |
| dark-desktop-faq.png | ✅ 0% |
| dark-desktop-gallery.png | ✅ 0% |
| dark-tablet-home.png | ✅ 0% |
| dark-tablet-expanded.png | ✅ 0% |
| dark-mobile-home.png | ✅ 0.0779% |
| dark-mobile-expanded.png | ✅ 0.0634% |
| dark-mobile-faq.png | ✅ 0% |
| dark-mobile-gallery.png | ✅ 0.0573% |
| light-desktop-home.png | ✅ 0% |
| light-desktop-expanded.png | ✅ 0% |
| light-desktop-faq.png | ✅ 0% |
| light-desktop-gallery.png | ✅ 0% |
| light-tablet-home.png | ✅ 0% |
| light-tablet-expanded.png | ✅ 0% |
| light-mobile-home.png | ✅ 0% |
| light-mobile-expanded.png | ✅ 0% |
| light-mobile-faq.png | ✅ 0% |
| light-mobile-gallery.png | ✅ 0% |
