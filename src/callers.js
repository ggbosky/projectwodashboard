/* Cold calleři.
   Každý caller má vlastní šifrovací klíč a vlastní soubor `callers/<id>.json` v samostatném
   repozitáři. Do něj zapisuje tokenem, který vidí jen tento repozitář — k webu ani k datům týmu
   se nedostane. Admini mají klíče callerů zašifrované hlavním klíčem (pole `ck` v users.json). */
import { decryptData, encryptData } from './auth';

const OWNER = (import.meta.env.VITE_APP_REPO || '').split('/')[0];
export const CALLER_REPO = import.meta.env.VITE_CALLER_REPO || (OWNER ? `${OWNER}/projectwo-callers` : '');
export const CALLER_STAGES = ['proposal', 'meeting'];

export const REGIONS = [
  'Hlavní město Praha', 'Středočeský kraj', 'Jihočeský kraj', 'Plzeňský kraj', 'Karlovarský kraj', 'Ústecký kraj',
  'Liberecký kraj', 'Královéhradecký kraj', 'Pardubický kraj', 'Kraj Vysočina', 'Jihomoravský kraj',
  'Olomoucký kraj', 'Zlínský kraj', 'Moravskoslezský kraj', 'Slovensko', 'Jinde',
];

const API = 'https://api.github.com';
const enc = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (ch) => ch.charCodeAt(0)));

function gh(token, path, opts = {}) {
  return fetch(API + path, {
    cache: 'no-store',
    ...opts,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...opts.headers },
  });
}

const fileUrl = (id) => `/repos/${CALLER_REPO}/contents/callers/${encodeURIComponent(id)}.json`;
const NO_ACCESS = `Token nemá přístup k repozitáři ${CALLER_REPO}. Na GitHubu v nastavení tokenu přidejte tento repozitář do „Repository access“ s právem „Contents: Read and write“.`;

/* Ověří přístup k repozitáři callerů (zápis). */
export async function verifyCallerAccess(token) {
  let res;
  try { res = await gh(token, `/repos/${CALLER_REPO}`); } catch { throw new Error('Nepodařilo se spojit s GitHubem. Zkontrolujte připojení.'); }
  if (res.status === 401) throw new Error('Přístup vypršel. Požádejte admina o nové heslo.');
  if (!res.ok) throw new Error(NO_ACCESS);
  const repo = await res.json();
  if (repo.permissions && !repo.permissions.push) throw new Error(NO_ACCESS);
}

const empty = () => ({ profile: {}, clients: [] });

/* Načte a rozšifruje soubor callera. Neexistující soubor = prázdný profil. */
export async function loadCaller(token, id, key) {
  const res = await gh(token, fileUrl(id));
  if (res.status === 404) return { data: empty(), sha: null };
  if (res.status === 401) throw Object.assign(new Error('revoked'), { revoked: true });
  if (!res.ok) throw new Error(res.status === 403 ? NO_ACCESS : 'Data se nepodařilo načíst.');
  const file = await res.json();
  try {
    const data = JSON.parse(await decryptData(key, dec(file.content)));
    return { data: { ...empty(), ...data }, sha: file.sha };
  } catch {
    throw Object.assign(new Error('revoked'), { revoked: true });
  }
}

/* Načte aktuální stav, aplikuje změnu a uloží. Při souběžném zápisu (admin předává klienta) to zopakuje. */
export async function saveCaller(token, id, key, change) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data, sha } = await loadCaller(token, id, key);
    const next = change(data);
    const res = await gh(token, fileUrl(id), {
      method: 'PUT',
      body: JSON.stringify({ message: `CRM caller: ${id}`, content: enc(await encryptData(key, JSON.stringify(next))), ...(sha ? { sha } : {}) }),
    });
    if (res.ok) return next;
    if (res.status === 401) throw Object.assign(new Error('revoked'), { revoked: true });
    if (res.status !== 409 && res.status !== 422) throw new Error(res.status === 403 || res.status === 404 ? NO_ACCESS : 'Uložení se nepodařilo.');
  }
  throw new Error('Uložení se nepodařilo, zkuste to znovu.');
}

/* Klíč callera pro admina (zašifrovaný hlavním klíčem v users.json). */
export const callerKey = (entry, mainKey) => decryptData(mainKey, entry.ck);

/* ——— Profil ——— */
export const fullName = (p, fallback = '') => [p?.first, p?.last].filter(Boolean).join(' ') || fallback;

/* České číslo účtu (předčíslí-číslo/kód banky s kontrolou modulo 11) nebo IBAN. Vrací chybu, nebo ''. */
export function accountProblem(raw) {
  const v = (raw || '').replace(/\s/g, '').toUpperCase();
  if (!v) return '';
  if (/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) {
    const moved = v.slice(4) + v.slice(0, 4);
    const digits = moved.replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
    let rest = 0;
    for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
    return rest === 1 ? '' : 'IBAN nemá platný kontrolní součet.';
  }
  const m = v.match(/^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/);
  if (!m) return 'Zadejte účet ve tvaru 123456789/0800 nebo 19-123456789/0100, případně IBAN.';
  const check = (num, weights) => [...num.padStart(weights.length, '0')].reduce((s, d, i) => s + Number(d) * weights[i], 0) % 11 === 0;
  if (m[1] && !check(m[1], [10, 5, 8, 4, 2, 1])) return 'Předčíslí účtu nemá platný kontrolní součet.';
  if (!check(m[2], [6, 3, 7, 9, 10, 5, 8, 4, 2, 1])) return 'Číslo účtu nemá platný kontrolní součet — zkontrolujte překlep.';
  return '';
}

export function profileMissing(p) {
  const need = { first: 'jméno', last: 'příjmení', age: 'věk', region: 'kraj', account: 'číslo účtu' };
  return Object.entries(need).filter(([k]) => !p?.[k]).map(([, v]) => v);
}

/* Fotka: oříznout na čtverec a zmenšit na 256 px JPEG (pár desítek kB), ať se vejde do souboru. */
export function resizePhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Vyberte obrázek (JPG, PNG…).'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Obrázek se nepodařilo načíst.')); };
    img.src = url;
    return undefined;
  });
}
