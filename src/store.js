import { useCallback, useEffect, useRef, useState } from 'react';
import { SEED_CLIENTS, TEAM } from './data';
import { today } from './lib';
import { verifyCallerAccess } from './callers';
import { decryptData, encryptData, forgetDevice, newDataKey, openSession, openToken, sealSession, sealToken, userId } from './auth';

/* Týmový režim: data žijí zašifrovaná v souboru crm.json na samostatné větvi tohoto repozitáře.
   Členové se hlásí jménem a heslem; heslo odemkne token a datový klíč z users.json. */
export const APP_REPO = import.meta.env.VITE_APP_REPO || '';
// Větev, ze které se web nasazuje — sem se ukládá seznam účtů.
export const APP_BRANCH = import.meta.env.VITE_APP_BRANCH || 'main';
export const DATA_BRANCH = 'crm-data';
export const remote = Boolean(APP_REPO);

const API = 'https://api.github.com';
const FILE = 'crm.json';
const SESSION_KEY = 'projectwo-crm.session';
const REMEMBER_KEY = 'projectwo-crm.remember';
const REMEMBER_DAYS = 30;
const LOCAL_KEY = 'projectwo-crm.v1';
export const PALETTE = ['#FF5A0F', '#38BDF8', '#34D399', '#FBBF24', '#F472B6', '#A3E635', '#22D3EE', '#F87171'];

function gh(token, path, opts = {}) {
  return fetch(API + path, {
    cache: 'no-store',
    ...opts,
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'X-GitHub-Api-Version': '2022-11-28',
      ...opts.headers,
    },
  });
}

const encode = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (ch) => ch.charCodeAt(0)));

const repoName = APP_REPO.split('/')[1] || APP_REPO;
const NO_WRITE = `Token nemá právo zápisu do repozitáře ${repoName}. V nastavení tokenu na GitHubu zvolte „Repository access → Only select repositories → ${repoName}“ a „Permissions → Repository permissions → Contents → Read and write“. Pak token vygenerujte znovu a vložte sem.`;

async function call(token, path, opts) {
  let res;
  try {
    res = await gh(token, path, opts);
  } catch {
    throw new Error('Nepodařilo se spojit s GitHubem. Zkontrolujte připojení.');
  }
  if (res.status === 401) throw new Error('Token není platný nebo už vypršel. Zkopírujte ho z GitHubu znovu celý (začíná github_pat_ nebo ghp_).');
  return res;
}

/* Odmítnutý požadavek převede na chybu s návodem a přesnou odpovědí GitHubu. */
async function need(res, step, token) {
  if (res.ok) return res;
  let detail = '';
  try { detail = (await res.json()).message || ''; } catch { /* bez těla */ }
  const classic = !token.startsWith('github_pat_');
  const hint = classic
    ? `Token nemá právo zápisu do repozitáře ${repoName}. U klasického tokenu (ghp_…) zaškrtněte oprávnění „repo“ nebo „public_repo“ a vložte ho znovu.`
    : NO_WRITE;
  throw new Error(`${hint} [krok: ${step} · GitHub ${res.status}${detail ? ` · ${detail}` : ''}]`);
}

/* Ověří, že token platí a repozitář vidí. */
export async function verifyAccess(token) {
  await need(await call(token, `/repos/${APP_REPO}`), 'čtení repozitáře', token);
}

const dataPath = `/repos/${APP_REPO}/contents/${FILE}`;

const usersPath = `/repos/${APP_REPO}/contents/users.json`;
const usersFile = (users, extra = {}) => JSON.stringify({ v: 3, users, ...(extra.callerToken ? { callerToken: extra.callerToken } : {}) }, null, 2);

/* Zapíše na větev crm-data úplně nový stav (účty + zašifrovaná data) jako commit bez historie
   a větev na něj přesune. Staré zápisy včetně starých účtů tím z větve zmizí. */
async function writeFreshBranch(token, files, message) {
  const post = async (path, body, method = 'POST') => {
    const res = await call(token, `/repos/${APP_REPO}/git/${path}`, { method, body: JSON.stringify(body) });
    return (await need(res, `git/${path.split('/')[0]}`, token)).json();
  };
  const tree = await post('trees', { tree: Object.entries(files).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })) });
  const commit = await post('commits', { message, tree: tree.sha, parents: [] });
  const exists = (await call(token, `/repos/${APP_REPO}/git/ref/heads/${DATA_BRANCH}`)).ok;
  if (exists) await post(`refs/heads/${DATA_BRANCH}`, { sha: commit.sha, force: true }, 'PATCH');
  else await post('refs', { ref: `refs/heads/${DATA_BRANCH}`, sha: commit.sha });
}

/* První spuštění: prázdná data + účet zakladatele. */
export async function initCrm(token, key, owner) {
  await writeFreshBranch(token, {
    [FILE]: await encryptData(key, JSON.stringify({ team: [], clients: [] })),
    'users.json': usersFile([owner]),
  }, 'CRM: založení');
}

/* Seznam účtů. Leží vedle dat na větvi crm-data (veřejně čitelný, tajemství v něm jsou zašifrovaná).
   `missing` = CRM ještě nebylo založené; `error` = nepodařilo se ho načíst. */
export async function loadAccounts(token) {
  try {
    const res = await gh(token, `${usersPath}?ref=${DATA_BRANCH}`);
    if (res.status === 404) return { users: [], sha: null, missing: true };
    if (!res.ok) return { users: [], sha: null, error: true };
    const file = await res.json();
    const parsed = JSON.parse(decode(file.content));
    return { users: Array.isArray(parsed.users) ? parsed.users : [], callerToken: parsed.callerToken || null, sha: file.sha };
  } catch {
    return { users: [], sha: null, error: true };
  }
}

/* Načte aktuální seznam, aplikuje změnu a uloží. Při souběžném zápisu kolegy to zkusí znovu. */
export async function saveAccounts(token, change) {
  let res;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await loadAccounts(token);
    if (current.error) throw new Error('Nepodařilo se načíst účty. Zkuste to znovu.');
    // Změna vrací buď nový seznam účtů, nebo { users, callerToken }.
    const out = change(current.users, current);
    const next = Array.isArray(out) ? { users: out, callerToken: current.callerToken } : { callerToken: current.callerToken, ...out };
    res = await call(token, usersPath, {
      method: 'PUT',
      body: JSON.stringify({ message: 'CRM: aktualizace účtů', content: encode(usersFile(next.users, next)), branch: DATA_BRANCH, ...(current.sha ? { sha: current.sha } : {}) }),
    });
    if (res.ok) return { ...next, sha: (await res.json()).content.sha };
    if (res.status !== 409 && res.status !== 422) break;
  }
  await need(res, 'uložení účtů', token);
  return null;
}

/* Bezpečnostní reset: nový GitHub token, nový klíč dat, jen vybrané účty, smazaná historie.
   Kdo zná starý token nebo starý klíč (bývalý člen), se k novým datům nedostane —
   jakmile vlastník starý token na GitHubu smaže. */
export async function securityReset({ session, newToken, members }) {
  const t = newToken.trim();
  if (t === session.token) throw new Error('Vložte NOVÝ token. Starý zná i odebraný člen, takže by reset nic nezabezpečil.');
  await verifyAccess(t);
  // Aktuální data: čteme novým tokenem, rozšifrujeme současným klíčem.
  const res = await need(await call(t, `${dataPath}?ref=${DATA_BRANCH}`), 'čtení dat', t);
  const current = JSON.parse(await decryptData(session.key, decode((await res.json()).content)));
  const keep = new Set(members.map((m) => userId(m.name)));
  const data = {
    team: (current.team || []).filter((m) => keep.has(m.id)),
    clients: (current.clients || []).map((c) => ({
      ...c,
      owner: keep.has(c.owner) ? c.owner : null,
      building: keep.has(c.building) ? c.building : null,
    })),
  };
  const k = newDataKey();
  const secret = JSON.stringify({ t, k });
  const users = await Promise.all(members.map(async (m) => ({ ...(await sealToken(m.name, m.password, secret)), admin: Boolean(m.admin) })));
  // Cold calleři zůstávají: jejich přístup je zvlášť, jen klíče pro adminy přešifrujeme novým hlavním klíčem.
  const accountsNow = await loadAccounts(t);
  const reseal = async (text) => (text ? encryptData(k, await decryptData(session.key, text)) : null);
  const callers = await Promise.all(accountsNow.users.filter((u) => u.role === 'caller').map(async (u) => ({ ...u, ck: await reseal(u.ck) })));
  const callerToken = await reseal(accountsNow.callerToken);
  users.push(...callers);
  await writeFreshBranch(t, { [FILE]: await encryptData(k, JSON.stringify(data)), 'users.json': usersFile(users, { callerToken }) }, 'CRM: bezpečnostní reset');
  return { token: t, key: k, users, callerToken, removedClients: data.clients.filter((c, i) => current.clients[i]?.owner && !c.owner).length };
}

const BAD_LOGIN = 'Nesprávné jméno nebo heslo.';
const sameUser = (a, b) => userId(a) === userId(b);

/* Admin spravuje členy. Starší instalace bez označení: adminem je první založený účet. */
export const withAdmin = (users) => (users.some((u) => u.admin) ? users : users.map((u, i) => (i === 0 && u.role !== 'caller' ? { ...u, admin: true } : u)));
export const isCaller = (u) => u?.role === 'caller';
const verifyFor = (role, token) => (role === 'caller' ? verifyCallerAccess(token) : verifyAccess(token));
export const isAdmin = (accounts, id) => withAdmin(accounts.users).some((u) => u.admin && userId(u.name) === id);

/* Ochrana proti zkoušení hesel v aplikaci: po 5 chybách pauza, která se prodlužuje. */
const LOCK_KEY = 'projectwo-crm.lock';
function lockState() {
  try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || { fails: 0, until: 0 }; } catch { return { fails: 0, until: 0 }; }
}
function setLock(v) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(v)); } catch { /* nic */ } }

function clearStoredSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* nic */ }
  try { localStorage.removeItem(REMEMBER_KEY); } catch { /* nic */ }
  try { localStorage.removeItem(SESSION_KEY); } catch { /* starý nešifrovaný formát */ }
}

export function useSession() {
  const [session, setSession] = useState(null);
  const [accounts, setAccounts] = useState({ users: [] });
  const [ready, setReady] = useState(!remote);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!remote) return;
    (async () => {
      // Starý formát ukládal token a klíč nešifrovaně — smažeme ho, ať po sobě nic neleží.
      try { localStorage.removeItem(SESSION_KEY); } catch { /* nic */ }
      let saved = null;
      try { saved = JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch { /* nic */ }
      if (!saved) {
        try {
          const blob = localStorage.getItem(REMEMBER_KEY);
          if (blob) {
            const s = await openSession(blob);
            saved = s.expires > Date.now() ? s : null;
            if (!saved) localStorage.removeItem(REMEMBER_KEY);
          }
        } catch {
          try { localStorage.removeItem(REMEMBER_KEY); } catch { /* nic */ }
        }
      }
      const loaded = await loadAccounts(null);
      setAccounts(loaded);
      const valid = saved?.token && saved?.key && saved?.user?.id;
      // Účet mezitím odebraný (nebo reset) = relace neplatí.
      if (valid && loaded.users.some((u) => userId(u.name) === saved.user.id)) {
        try {
          await verifyFor(saved.role, saved.token);
          setSession(saved);
        } catch {
          clearStoredSession();
          setNotice('Přihlášení vypršelo. Přihlaste se prosím znovu.');
        }
      } else if (valid) {
        clearStoredSession();
      }
      setReady(true);
    })();
  }, []);

  const start = useCallback(async (name, token, key, remember = false, role = 'team') => {
    const s = { token, key, role, remember: Boolean(remember), user: { id: userId(name), name: name.trim() } };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch { /* jen v paměti */ }
    if (remember) {
      try { localStorage.setItem(REMEMBER_KEY, await sealSession({ ...s, expires: Date.now() + REMEMBER_DAYS * 864e5 })); } catch { /* bez zapamatování */ }
    }
    setNotice('');
    setSession(s);
  }, []);

  const signIn = useCallback(async (name, password, remember) => {
    const lock = lockState();
    if (lock.until > Date.now()) throw new Error(`Příliš mnoho pokusů. Zkuste to znovu za ${Math.ceil((lock.until - Date.now()) / 1000)} s.`);
    const entry = accounts.users.find((u) => sameUser(u.name, name));
    let secret = null;
    if (entry) {
      try { secret = JSON.parse(await openToken(entry, password)); } catch { secret = null; }
    }
    if (!secret) {
      const fails = lock.fails + 1;
      setLock({ fails, until: fails >= 5 ? Date.now() + Math.min(300, 30 * 2 ** (fails - 5)) * 1000 : 0 });
      throw new Error(BAD_LOGIN);
    }
    setLock({ fails: 0, until: 0 });
    const role = secret.role === 'caller' ? 'caller' : 'team';
    await verifyFor(role, secret.t);
    await start(entry.name, secret.t, secret.k, remember, role);
  }, [accounts, start]);

  const signOut = useCallback((message = '') => {
    clearStoredSession();
    setSession(null);
    setNotice(typeof message === 'string' ? message : '');
  }, []);

  /* Po bezpečnostním resetu: odhlásí všechna zařízení tohoto prohlížeče a přihlásí znovu. */
  const restart = useCallback(async (name, token, key, users, callerToken = null) => {
    clearStoredSession();
    forgetDevice();
    setAccounts({ users, callerToken, sha: null });
    await start(name, token, key, false);
  }, [start]);

  // Nezapamatované přihlášení vyprší po 8 hodinách bez práce (třeba když někdo zapomene odejít od cizího PC).
  useEffect(() => {
    if (!session || session.remember) return undefined;
    const KEY = 'projectwo-crm.active';
    const touch = () => { try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* nic */ } };
    touch();
    const events = ['pointerdown', 'keydown'];
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      let last = Date.now();
      try { last = Number(sessionStorage.getItem(KEY)) || last; } catch { /* nic */ }
      if (Date.now() - last > 8 * 3600e3) signOut('Odhlášeno po 8 hodinách nečinnosti.');
    }, 60e3);
    return () => { clearInterval(timer); events.forEach((e) => window.removeEventListener(e, touch)); };
  }, [session, signOut]);

  return { session, ready, accounts, setAccounts, signIn, signOut, start, restart, notice };
}

/* Změny se drží jako operace, aby šly znovu přehrát nad čerstvými daty kolegů. */
function applyOps(base, ops) {
  let { team, clients } = base;
  for (const op of ops) {
    if (op.type === 'add' && !clients.some((c) => c.id === op.client.id)) clients = [op.client, ...clients];
    else if (op.type === 'patch') clients = clients.map((c) => (c.id === op.id ? { ...c, ...op.patch } : c));
    else if (op.type === 'remove') clients = clients.filter((c) => c.id !== op.id);
    else if (op.type === 'member' && !team.some((m) => m.id === op.member.id)) {
      const humans = team.filter((m) => !m.ai).length;
      team = [...team, { ...op.member, color: op.member.color || PALETTE[humans % PALETTE.length] }];
    } else if (op.type === 'unmember') {
      team = team.filter((m) => m.id !== op.id);
      clients = clients.map((c) => (c.owner === op.id ? { ...c, owner: null } : c));
    } else if (op.type === 'profile') team = team.map((m) => (m.id === op.id ? { ...m, ...op.patch } : m));
  }
  return { team, clients };
}

const loadLocal = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_KEY));
    if (saved && Array.isArray(saved.clients)) return saved.clients;
  } catch { /* poškozená nebo nedostupná data — použijeme demo */ }
  return SEED_CLIENTS;
};

export function useCrm(session, onError, accounts, onRevoked) {
  const [data, setData] = useState(() => (remote ? { team: [], clients: [] } : { team: TEAM, clients: loadLocal() }));
  const [loading, setLoading] = useState(remote);
  const [status, setStatus] = useState('načítám…');

  const base = useRef({ team: [], clients: [] });
  const revoked = useRef(onRevoked);
  revoked.current = onRevoked;
  const sha = useRef(null);
  const etag = useRef(null);
  const ops = useRef([]);
  const saving = useRef(false);
  const timer = useRef();
  const fail = useRef(onError);
  fail.current = onError;
  const token = session?.token;
  const key = session?.key;
  const me = session?.user;

  const render = useCallback(() => {
    const view = applyOps(base.current, ops.current);
    setData({ ...view, team: [...view.team].sort((a, b) => Number(a.ai) - Number(b.ai)) });
  }, []);

  useEffect(() => {
    if (remote) return;
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ clients: data.clients })); } catch { /* bez persistence */ }
  }, [data.clients]);

  /* Načte aktuální soubor z GitHubu. Vrací false při chybě. */
  const pull = useCallback(async (force = false) => {
    const headers = !force && etag.current ? { 'If-None-Match': etag.current } : {};
    let res;
    try {
      res = await gh(token, `${dataPath}?ref=${DATA_BRANCH}`, { headers });
    } catch {
      setStatus('offline — zkouším znovu');
      return false;
    }
    if (res.status === 304) return true;
    if (res.status === 404) {
      // Prázdný repozitář nebo první spuštění — soubor vznikne při prvním uložení.
      base.current = { team: [], clients: [] };
      sha.current = null;
      return true;
    }
    if (res.status === 401) {
      // Token byl smazán nebo vyměněn (bezpečnostní reset) — tahle relace už neplatí.
      revoked.current?.();
      return false;
    }
    if (!res.ok) {
      setStatus('chyba čtení z GitHubu');
      return false;
    }
    try {
      const file = await res.json();
      const parsed = JSON.parse(await decryptData(key, decode(file.content)));
      base.current = {
        team: Array.isArray(parsed.team) ? parsed.team : [],
        clients: Array.isArray(parsed.clients) ? parsed.clients : [],
      };
      sha.current = file.sha;
      etag.current = res.headers.get('etag');
      return true;
    } catch {
      // Data jsou zašifrovaná jiným klíčem — proběhl bezpečnostní reset.
      revoked.current?.();
      return false;
    }
  }, [token, key]);

  const save = useCallback(async () => {
    if (saving.current || !ops.current.length) return;
    saving.current = true;
    setStatus('ukládám…');
    let done = false;
    for (let attempt = 0; attempt < 4 && !done; attempt += 1) {
      const batch = ops.current.slice();
      const next = applyOps(base.current, batch);
      let res;
      try {
        const content = encode(await encryptData(key, JSON.stringify(next)));
        res = await gh(token, dataPath, {
          method: 'PUT',
          body: JSON.stringify({
            message: `CRM: ${me.id} (${batch.length} ${batch.length === 1 ? 'změna' : 'změny'})`,
            content,
            branch: DATA_BRANCH,
            ...(sha.current ? { sha: sha.current } : {}),
          }),
        });
      } catch {
        break;
      }
      if (res.ok) {
        const body = await res.json();
        base.current = next;
        sha.current = body.content.sha;
        etag.current = null;
        ops.current = ops.current.slice(batch.length);
        done = true;
      } else if (res.status === 409 || res.status === 422) {
        // Někdo z týmu uložil dřív — načteme jeho verzi a naše změny přehrajeme nad ní.
        if (!(await pull(true))) break;
      } else {
        break;
      }
    }
    saving.current = false;
    render();
    if (!done) {
      setStatus('neuloženo — zkouším znovu');
      fail.current?.('Změny se nepodařilo uložit do GitHubu. Zkusím to znovu.');
      clearTimeout(timer.current);
      timer.current = setTimeout(save, 8000);
    } else if (ops.current.length) {
      save();
    } else {
      setStatus('uloženo');
    }
  }, [token, key, me, pull, render]);

  const push = useCallback((op) => {
    const last = ops.current[ops.current.length - 1];
    // Souvislé úpravy téhož klienta (psaní poznámek) slučujeme do jedné operace.
    if (!saving.current && ['patch', 'profile'].includes(op.type) && last?.type === op.type && last.id === op.id) {
      ops.current = [...ops.current.slice(0, -1), { ...last, patch: { ...last.patch, ...op.patch } }];
    } else {
      ops.current = [...ops.current, op];
    }
    render();
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 700);
  }, [render, save]);

  /* První načtení, zápis vlastního profilu a pravidelná synchronizace. */
  useEffect(() => {
    if (!remote || !token) return undefined;
    let alive = true;
    const sync = async () => {
      if (saving.current || document.hidden) return;
      const ok = await pull();
      if (!alive) return;
      if (ok) {
        render();
        if (!ops.current.length) setStatus('synchronizováno');
      }
    };
    (async () => {
      const ok = await pull(true);
      if (!alive) return;
      if (!ok) fail.current?.('Nepodařilo se načíst data z GitHubu.');
      else if (!base.current.team.some((m) => m.id === me.id)) {
        push({ type: 'member', member: { id: me.id, name: me.name, role: 'Člen týmu', ai: false } });
      } else setStatus('synchronizováno');
      render();
      setLoading(false);
    })();
    const interval = setInterval(sync, 20000);
    document.addEventListener('visibilitychange', sync);
    const warn = (e) => { if (ops.current.length) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => {
      alive = false;
      clearInterval(interval);
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('beforeunload', warn);
    };
  }, [token, me, pull, push, render]);

  const patch = useCallback((id, p) => {
    const full = { ...p, updated: today() };
    if (remote) push({ type: 'patch', id, patch: full });
    else setData((d) => ({ ...d, clients: d.clients.map((c) => (c.id === id ? { ...c, ...full } : c)) }));
  }, [push]);

  const add = useCallback((client) => {
    if (remote) push({ type: 'add', client });
    else setData((d) => ({ ...d, clients: [client, ...d.clients] }));
  }, [push]);

  const remove = useCallback((id) => {
    if (remote) push({ type: 'remove', id });
    else setData((d) => ({ ...d, clients: d.clients.filter((c) => c.id !== id) }));
  }, [push]);

  /* Každý účet je členem týmu hned po založení — i když se ještě nepřihlásil.
     Spouští se jen po načtení a při změně účtů (ne při změně týmu), aby zastaralý seznam
     v cizím prohlížeči nevrátil člena, kterého admin mezitím odebral. */
  const teamRef = useRef(data.team);
  teamRef.current = data.team;
  const accountUsers = accounts?.users;
  useEffect(() => {
    if (!remote || loading || !accountUsers) return;
    accountUsers.forEach((u) => {
      const id = userId(u.name);
      if (!teamRef.current.some((m) => m.id === id)) push({ type: 'member', member: { id, name: u.name, role: 'Člen týmu', ai: false } });
    });
  }, [accountUsers, loading, push]);

  const removeMember = useCallback((id) => { if (remote) push({ type: 'unmember', id }); }, [push]);
  const updateProfile = useCallback((id, p) => { if (remote) push({ type: 'profile', id, patch: p }); }, [push]);

  const resetDemo = useCallback(() => { if (!remote) setData((d) => ({ ...d, clients: SEED_CLIENTS })); }, []);

  return { clients: data.clients, team: data.team, loading, status, patch, add, remove, updateProfile, removeMember, resetDemo };
}
