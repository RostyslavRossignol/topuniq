// Unicode Studio — вбудована бібліотека шаблонів рекламних текстів (UA та EN) з плейсхолдерами {ключ}.

export const PLACEHOLDER_RE = /\{([\p{L}\p{N}_]{1,40})\}/gu;

export const PLACEHOLDER_LABELS = {
  product: 'Продукт / послуга', discount: 'Знижка', date: 'Дата', cta: 'Заклик до дії', review: 'Текст відгуку', name: 'Ім’я',
  city: 'Місто', event: 'Подія', time: 'Час', place: 'Місце', link: 'Посилання', company: 'Компанія', position: 'Посада',
  condition1: 'Умова 1', condition2: 'Умова 2', condition3: 'Умова 3', contact: 'Контакт', benefit: 'Перевага', price: 'Ціна',
  brand: 'Бренд', audience: 'Аудиторія', promo: 'Промокод',
};

export const BUILTIN_TEMPLATES = [
  {
    id: 'b-sale-uk', name: 'Знижка', lang: 'uk',
    body: '🔥 {product} зі знижкою {discount}!\nПропозиція діє до {date} — встигніть оформити замовлення.\n👉 {cta}',
    defaults: { product: 'Кросівки Air Run', discount: '30%', date: '31 грудня', cta: 'Замовляйте на сайті' },
  },
  {
    id: 'b-launch-uk', name: 'Анонс', lang: 'uk',
    body: '✨ Скоро: {product}!\nСтарт продажів — {date}. Будьте серед перших, хто спробує.\n👉 {cta}',
    defaults: { product: 'нова колекція', date: '1 березня', cta: 'Підпишіться, щоб не пропустити' },
  },
  {
    id: 'b-review-uk', name: 'Відгук', lang: 'uk',
    body: '⭐⭐⭐⭐⭐\n«{review}»\n— {name}, {city}\n\nСпробуйте {product} — і переконайтеся самі.',
    defaults: { review: 'Замовила вперше — доставили за день, якість чудова!', name: 'Олена', city: 'Львів', product: 'наш сервіс' },
  },
  {
    id: 'b-invite-uk', name: 'Запрошення', lang: 'uk',
    body: 'Запрошуємо на {event}! 🎉\n📅 {date} о {time}\n📍 {place}\nРеєстрація: {link}',
    defaults: { event: 'безкоштовний вебінар', date: '12 квітня', time: '19:00', place: 'онлайн', link: 'example.com/reg' },
  },
  {
    id: 'b-job-uk', name: 'Вакансія', lang: 'uk',
    body: '💼 {company} шукає: {position}\n✅ {condition1}\n✅ {condition2}\n✅ {condition3}\nНадсилайте резюме: {contact}',
    defaults: { company: 'Наша команда', position: 'SMM-менеджер', condition1: 'віддалена робота', condition2: 'гнучкий графік', condition3: 'конкурентна оплата', contact: 'hr@example.com' },
  },
  {
    id: 'b-promo-uk', name: 'Промокод', lang: 'uk',
    body: '🎁 Ваш промокод {promo} — мінус {discount} на {product}.\nДіє до {date}.\n👉 {cta}',
    defaults: { promo: 'HELLO10', discount: '10%', product: 'перше замовлення', date: 'кінця місяця', cta: 'Використайте його на сайті' },
  },
  {
    id: 'b-sale-en', name: 'Discount', lang: 'en',
    body: '🔥 {discount} off {product}!\nOffer ends {date} — don’t miss out.\n👉 {cta}',
    defaults: { discount: '30%', product: 'Air Run sneakers', date: 'December 31', cta: 'Shop now' },
  },
  {
    id: 'b-launch-en', name: 'Announcement', lang: 'en',
    body: '✨ Coming soon: {product}!\nLaunching {date}. Be among the first to try it.\n👉 {cta}',
    defaults: { product: 'our new collection', date: 'March 1', cta: 'Subscribe for early access' },
  },
  {
    id: 'b-review-en', name: 'Review', lang: 'en',
    body: '⭐⭐⭐⭐⭐\n“{review}”\n— {name}, {city}\n\nTry {product} and see for yourself.',
    defaults: { review: 'Ordered for the first time — delivered next day, great quality!', name: 'Emma', city: 'London', product: 'our service' },
  },
  {
    id: 'b-invite-en', name: 'Invitation', lang: 'en',
    body: 'You’re invited to {event}! 🎉\n📅 {date} at {time}\n📍 {place}\nRegister: {link}',
    defaults: { event: 'a free webinar', date: 'April 12', time: '7 PM', place: 'online', link: 'example.com/reg' },
  },
  {
    id: 'b-job-en', name: 'Job opening', lang: 'en',
    body: '💼 {company} is hiring: {position}\n✅ {condition1}\n✅ {condition2}\n✅ {condition3}\nSend your CV: {contact}',
    defaults: { company: 'Our team', position: 'SMM Manager', condition1: 'Remote work', condition2: 'Flexible hours', condition3: 'Competitive pay', contact: 'hr@example.com' },
  },
];

/** Унікальні ключі плейсхолдерів у порядку появи. */
export function placeholdersOf(body) {
  const keys = [];
  for (const m of String(body || '').matchAll(PLACEHOLDER_RE)) if (!keys.includes(m[1])) keys.push(m[1]);
  return keys;
}

/** Підставляє значення. Незаповнені плейсхолдери залишаються як є. */
export function fillTemplate(body, values) {
  return String(body || '').replace(PLACEHOLDER_RE, (m, k) => {
    const v = values && values[k];
    return v != null && String(v).trim() !== '' ? String(v) : m;
  });
}

export function placeholderLabel(key) {
  return PLACEHOLDER_LABELS[key] || key;
}
