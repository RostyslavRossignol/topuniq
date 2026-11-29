// Збирає компактний каталог емодзі для Emoji Studio з emojibase-data (MIT).
//
//   node build-emoji-data.mjs [<тека з розпакованим emojibase-data>]
//
// Без аргументу файли завантажуються з jsDelivr (зафіксована версія нижче).
// Результат: emoji-uk-en-<версія>.json поруч зі скриптом. Скрипт запускається вручну один раз
// при оновленні версії; у браузері використовується лише готовий JSON.
//
// Формат: { v, emojiVersion, subgroups: [[key, назва uk]], emoji: [[
//   emoji, мітка uk, теги uk ("a|b"), мітка en, теги en, група, підгрупа, версія Emoji,
//   скіни [[emoji, тон (1–5 або "1-2"), версія якщо відрізняється]] | 0, емотикони ("a|b") | 0
// ]] }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '18.0.0';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.argv[2];

async function readJson(rel) {
  if (SRC) return JSON.parse(fs.readFileSync(path.join(SRC, rel), 'utf8'));
  const res = await fetch(`https://cdn.jsdelivr.net/npm/emojibase-data@${VERSION}/${rel}`);
  if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
  return res.json();
}

const uk = await readJson('uk/data.json');
const en = await readJson('en/data.json');
const ukMsg = await readJson('uk/messages.json');
if (SRC) {
  const pkg = JSON.parse(fs.readFileSync(path.join(SRC, 'package.json'), 'utf8'));
  if (pkg.version !== VERSION) throw new Error(`Очікувалась версія ${VERSION}, а в теці ${pkg.version}`);
}

const enByHex = new Map(en.map((e) => [e.hexcode, e]));
const join = (arr) => (arr && arr.length ? arr.join('|') : '');
const emoticons = (e) => (e.emoticon ? (Array.isArray(e.emoticon) ? e.emoticon : [e.emoticon]).join('|') : 0);
const toneKey = (t) => (Array.isArray(t) ? (t.every((x) => x === t[0]) ? t[0] : t.join('-')) : t);

const out = [];
let maxVersion = 0;
for (const e of uk) {
  if (e.group === 2) continue; // компоненти (модифікатори тону, зачіски) — не самостійні емодзі
  const n = enByHex.get(e.hexcode);
  if (!n) throw new Error(`Немає англійського запису для ${e.hexcode}`);
  maxVersion = Math.max(maxVersion, e.version || 0);
  const skins = (e.skins || []).map((s) => {
    const row = [s.emoji, toneKey(s.tone)];
    if (s.version !== e.version) row.push(s.version);
    return row;
  });
  out.push([
    e.emoji,
    e.label,
    join(e.tags),
    n.label,
    join(n.tags),
    e.group ?? -1, // регіональні індикатори (окремі літери) не мають групи
    e.subgroup ?? -1,
    e.version || 0,
    skins.length ? skins : 0,
    emoticons(n),
  ]);
}

// Індекс у масиві = номер підгрупи в даних (meta/groups.json); назви — українські з uk/messages.json
const groupsMeta = await readJson('meta/groups.json');
const ukSub = new Map(ukMsg.subgroups.map((s) => [s.key, s.message]));
const maxSub = Math.max(...Object.keys(groupsMeta.subgroups).map(Number));
const subgroups = Array.from({ length: maxSub + 1 }, (_, i) => {
  const key = groupsMeta.subgroups[i] || '';
  return [key, ukSub.get(key) || key];
});
const data = {
  v: VERSION,
  source: `emojibase-data@${VERSION} (MIT, © Miles Johnson); мітки та ключові слова — Unicode CLDR (Unicode License V3)`,
  emojiVersion: maxVersion,
  subgroups,
  emoji: out,
};
const file = path.join(HERE, `emoji-uk-en-${VERSION}.json`);
fs.writeFileSync(file, JSON.stringify(data));
console.log(`${path.basename(file)}: ${out.length} записів, ${(fs.statSync(file).size / 1024).toFixed(1)} KB, Emoji ${maxVersion}`);
