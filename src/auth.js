/* Přihlášení jménem a heslem bez serveru.
   V users.json je pro každého člena zašifrované „tajemství“ (GitHub token + klíč k datům),
   zamčené jeho vlastním heslem (PBKDF2-SHA256 + AES-GCM). Správné heslo ho odemkne, špatné ne.
   Samotná data CRM jsou zašifrovaná společným datovým klíčem (AES-256-GCM). */

// Nové a změněné účty: 1 000 000 iterací. Starší záznamy si nesou svůj počet v poli `it`.
const ITERATIONS = 1000000;
const LEGACY_ITERATIONS = 600000;

const b64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const unb64 = (s) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

export const userId = (name) =>
  name.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

async function keyFrom(password, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sealToken(name, password, secret) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt, ITERATIONS), new TextEncoder().encode(secret));
  return { name: name.trim(), it: ITERATIONS, salt: b64(salt), iv: b64(iv), data: b64(data) };
}

/* Vrátí tajemství, nebo vyhodí chybu při špatném hesle. */
export async function openToken(entry, password) {
  const key = await keyFrom(password, unb64(entry.salt), entry.it || LEGACY_ITERATIONS);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(entry.iv) }, key, unb64(entry.data));
  return new TextDecoder().decode(plain);
}

/* ——— Hesla ——— */
export const MIN_PASSWORD = 12;
const COMMON = ['heslo', 'password', 'projecttwo', 'projectwo', 'qwertz', 'qwerty', 'abc123', '123456', 'admin', 'letmein'];

/* Vrátí důvod, proč heslo nestačí, nebo prázdný řetězec. Soubor s účty je veřejný,
   takže slabé heslo jde uhodnout offline bez omezení pokusů. */
export function passwordProblem(name, password) {
  const p = password || '';
  const lower = p.toLowerCase();
  if (p.length < MIN_PASSWORD) return `Heslo musí mít alespoň ${MIN_PASSWORD} znaků.`;
  if (new Set(p).size < 6) return 'Heslo má příliš málo různých znaků.';
  const id = userId(name || '');
  if (id.length >= 3 && userId(p).includes(id)) return 'Heslo nesmí obsahovat jméno.';
  if (COMMON.some((w) => lower.includes(w))) return 'Heslo obsahuje běžné slovo (heslo, qwerty, 123456…). Zvolte jiné.';
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((re) => re.test(p)).length;
  if (p.length < 16 && classes < 3) return 'Kratší heslo (pod 16 znaků) musí kombinovat malá a velká písmena, číslice nebo symboly.';
  return '';
}

/* Náhodné silné heslo pro admina, který zakládá účet kolegovi. */
export function generatePassword() {
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = [...crypto.getRandomValues(new Uint8Array(20))].map((n) => alphabet[n % alphabet.length]).join('');
  return `${pick.slice(0, 5)}-${pick.slice(5, 10)}-${pick.slice(10, 15)}-${pick.slice(15, 20)}`;
}

/* ——— Data ——— */
export const newDataKey = () => b64(crypto.getRandomValues(new Uint8Array(32)));

const dataKey = (key) => crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function encryptData(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await dataKey(key), new TextEncoder().encode(text));
  return JSON.stringify({ v: 1, iv: b64(iv), data: b64(data) });
}

export async function decryptData(key, text) {
  const { iv, data } = JSON.parse(text);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await dataKey(key), unb64(data));
  return new TextDecoder().decode(plain);
}

/* ——— Zapamatované přihlášení ———
   Relace se ukládá zašifrovaná klíčem zařízení, který leží v IndexedDB jako nevyexportovatelný:
   zkopírováním úložiště prohlížeče se token ani datový klíč nedají přečíst. */
const DB = 'projectwo-crm';

function deviceKey() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const get = db.transaction('keys').objectStore('keys').get('device');
      get.onerror = () => reject(get.error);
      get.onsuccess = async () => {
        if (get.result) return resolve(get.result);
        try {
          const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
          const put = db.transaction('keys', 'readwrite').objectStore('keys').put(key, 'device');
          put.onsuccess = () => resolve(key);
          put.onerror = () => reject(put.error);
        } catch (err) {
          reject(err);
        }
        return undefined;
      };
    };
  });
}

export async function sealSession(obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deviceKey(), new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ iv: b64(iv), data: b64(data) });
}

export async function openSession(text) {
  const { iv, data } = JSON.parse(text);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await deviceKey(), unb64(data));
  return JSON.parse(new TextDecoder().decode(plain));
}

/* Smaže klíč zařízení — staré zapamatované relace se tím stanou nečitelnými. */
export function forgetDevice() {
  try { indexedDB.deleteDatabase(DB); } catch { /* nic */ }
}
