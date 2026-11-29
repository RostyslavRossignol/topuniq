// Діагностика: необов'язкова перевірка C2PA офіційною бібліотекою c2pa-js (Content Authenticity Initiative).
// Завантажується лише після натискання кнопки. WASM (~6 МБ) і воркер — з jsDelivr, версія закріплена.
// Файл обробляється локально у воркері; на сервери він не надсилається.

const VERSION = '0.30.17';
const BASE = `https://cdn.jsdelivr.net/npm/c2pa@${VERSION}/dist`;
const SDK_URL = `${BASE}/c2pa.esm.min.js`;
const WASM_URL = `${BASE}/assets/wasm/toolkit_bg.wasm`;
const WORKER_URL = `${BASE}/c2pa.worker.min.js`;

const CODES = {
  'claimSignature.mismatch': 'Підпис claim не відповідає даним — маніфест змінено або підпис підроблено',
  'claimSignature.missing': 'Підпис claim відсутній',
  'signingCredential.untrusted': 'Сертифікат підписанта не входить до довірених списків',
  'signingCredential.invalid': 'Сертифікат підписанта недійсний',
  'signingCredential.revoked': 'Сертифікат підписанта відкликано',
  'signingCredential.expired': 'Термін дії сертифіката минув (на момент підпису)',
  'assertion.dataHash.mismatch': 'Хеш вмісту не збігається — зображення змінено після підписання',
  'assertion.hashedURI.mismatch': 'Хеш твердження не збігається — маніфест змінено',
  'assertion.missing': 'Твердження, на яке посилається claim, відсутнє',
  'assertion.multipleHardBindings': 'Кілька жорстких прив’язок (hard bindings)',
  'claim.missing': 'Claim відсутній',
  'claim.multiple': 'Кілька claim в одному маніфесті',
  'manifest.inaccessible': 'Маніфест недоступний',
  'timeStamp.mismatch': 'Мітка часу не відповідає підпису',
  'timeStamp.untrusted': 'Мітка часу від недовіреного джерела',
  'general.error': 'Загальна помилка перевірки',
};

let c2paPromise = null;
async function getC2pa() {
  if (!c2paPromise) {
    c2paPromise = (async () => {
      const mod = await import(/* webpackIgnore: true */ SDK_URL);
      return mod.createC2pa({ wasmSrc: WASM_URL, workerSrc: WORKER_URL });
    })().catch((e) => { c2paPromise = null; throw new Error(`Бібліотеку c2pa-js не завантажено (${e && e.message ? e.message : e})`); });
  }
  return c2paPromise;
}

/** Повертає {level, title, summary, items[]} для показу в UI та звіті. */
export async function verifyWithSdk(file) {
  const c2pa = await getC2pa();
  let result;
  try {
    result = await c2pa.read(file);
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    return { level: 'err', title: 'Маніфест не пройшов офіційну перевірку', summary: `c2pa-js ${VERSION} не зміг прочитати маніфест: ${msg}. Структура є, але вона пошкоджена, неповна або підроблена.`, items: [] };
  }
  const store = result && result.manifestStore;
  if (!store) return { level: 'warn', title: 'Офіційна бібліотека не знайшла маніфест', summary: `c2pa-js ${VERSION} не виявив маніфест у файлі, хоча структурний розбір його бачить — імовірно, маніфест некоректний.`, items: [] };
  const statuses = store.validationStatus || [];
  const am = store.activeManifest || {};
  const sig = am.signatureInfo || {};
  const items = statuses.map((s) => `${CODES[s.code] || s.code}${s.url ? ` (${String(s.url).replace(/^self#jumbf=/, '')})` : ''}`);
  const signer = [sig.issuer, sig.time ? `підписано ${new Date(sig.time).toLocaleString('uk-UA')}` : ''].filter(Boolean).join(', ');
  const onlyTrust = statuses.length > 0 && statuses.every((s) => /untrusted/i.test(s.code));
  const testCert = /test|for testing/i.test(`${sig.issuer || ''} ${sig.cert_serial_number || ''}`);
  if (!statuses.length && testCert) {
    return { level: 'warn', title: 'Криптографічно цілісний, але сертифікат тестовий', summary: `Офіційна бібліотека ${VERSION} не знайшла помилок у підписі й хешах, проте підписант — тестовий сертифікат (${signer || 'невідомо'}). Такий підпис не підтверджує реальне походження.`, items, valid: true };
  }
  if (!statuses.length) {
    return { level: 'ok', title: 'Підпис і хеші дійсні (c2pa-js)', summary: `Офіційна бібліотека ${VERSION} не знайшла помилок перевірки.${signer ? ` Підписант: ${signer}.` : ''} Довіру до видавця сертифіката оцінюйте окремо (списки довіри CAI/C2PA).`, items, valid: true };
  }
  if (onlyTrust) {
    return { level: 'warn', title: 'Криптографічно цілісний, але видавець не довірений', summary: `Підпис і хеші коректні, проте сертифікат не входить до довірених списків.${signer ? ` Підписант: ${signer}.` : ''}`, items, valid: true };
  }
  return { level: 'err', title: 'Перевірку не пройдено', summary: `c2pa-js ${VERSION} повідомив про ${statuses.length} проблем(и).${signer ? ` Підписант: ${signer}.` : ''}`, items, valid: false };
}
