// TopUniq 2.0 — просте сховище ключ-значення в IndexedDB (пресети, обране, шаблони).
// Якщо IndexedDB недоступна (приватний режим, заборона), використовується localStorage.

const DB_NAME = 'topuniq-v2';
const STORE = 'kv';
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (!('indexedDB' in window)) return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
  return dbPromise;
}

function lsKey(key) { return `topuniq-v2:${key}`; }

async function tx(mode, fn) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const req = fn(store);
    t.oncomplete = () => resolve(req && req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function get(key, fallback = null) {
  try {
    const db = await openDb();
    if (db) {
      const v = await tx('readonly', (s) => s.get(key));
      return v === undefined ? fallback : v;
    }
  } catch (e) { /* fallback нижче */ }
  try {
    const raw = localStorage.getItem(lsKey(key));
    return raw == null ? fallback : JSON.parse(raw);
  } catch (e) { return fallback; }
}

export async function set(key, value) {
  try {
    const db = await openDb();
    if (db) { await tx('readwrite', (s) => s.put(value, key)); return true; }
  } catch (e) { /* fallback нижче */ }
  try { localStorage.setItem(lsKey(key), JSON.stringify(value)); return true; } catch (e) { return false; }
}

export async function del(key) {
  try {
    const db = await openDb();
    if (db) { await tx('readwrite', (s) => s.delete(key)); return true; }
  } catch (e) { /* fallback нижче */ }
  try { localStorage.removeItem(lsKey(key)); return true; } catch (e) { return false; }
}

export async function keys(prefix = '') {
  try {
    const db = await openDb();
    if (db) {
      const all = await tx('readonly', (s) => s.getAllKeys());
      return (all || []).map(String).filter((k) => k.startsWith(prefix));
    }
  } catch (e) { /* fallback нижче */ }
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(lsKey(prefix))) out.push(k.slice(lsKey('').length));
    }
  } catch (e) { /* ignore */ }
  return out;
}
