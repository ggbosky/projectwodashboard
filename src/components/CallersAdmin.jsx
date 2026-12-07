import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, Copy, KeyRound, LoaderCircle, MapPin, Phone, RefreshCw, Send, Trash2, UserPlus, X } from 'lucide-react';
import { STAGES } from '../data';
import { decryptData, encryptData, generatePassword, newDataKey, passwordProblem, sealToken, userId } from '../auth';
import { CALLER_REPO, callerKey, fullName, loadCaller, saveCaller, verifyCallerAccess } from '../callers';
import { saveAccounts } from '../store';
import { shortDate, today } from '../lib';
import { ErrorBox } from './Auth';
import { CallerAvatar } from './CallerApp';
import { Shell } from './Modals';

const stageName = (id) => STAGES.find((s) => s.id === id)?.name || id;
const TOKEN_LINK = 'https://github.com/settings/personal-access-tokens/new';

function Copyable({ value, notify, label }) {
  if (!value) return <span className="text-zinc-600">—</span>;
  return (
    <button type="button" className="inline-flex items-center gap-1.5 font-mono text-zinc-200 hover:text-white" title={`Zkopírovat ${label}`}
      onClick={() => navigator.clipboard?.writeText(value).then(() => notify(`${label} zkopírováno`), () => notify('Nepodařilo se zkopírovat', true))}>
      {value} <Copy size={12} className="text-zinc-500" />
    </button>
  );
}

/* Jeden caller: profil, údaje k výplatě, klienti, převzetí do CRM. */
function CallerCard({ entry, session, notify, onTakeOver, onPassword, onRemove, busy }) {
  const id = userId(entry.name);
  const [state, setState] = useState({ loading: true });
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const key = await callerKey(entry, session.key);
      const { data } = await loadCaller(session.token, id, key);
      setState({ data, key });
    } catch (err) {
      setState({ error: err.revoked ? 'Soubor callera nejde rozšifrovat.' : err.message });
    }
  }, [entry, session, id]);
  useEffect(() => { load(); }, [load]);

  const takeOver = async (c) => {
    const added = await onTakeOver(c, fullName(state.data.profile, entry.name));
    if (!added) return;
    try {
      const data = await saveCaller(session.token, id, state.key, (d) => ({
        ...d, clients: d.clients.map((x) => (x.id === c.id ? { ...x, handedOver: { by: session.user.name, date: today() } } : x)),
      }));
      setState((s) => ({ ...s, data }));
    } catch {
      notify('Klient je v CRM, ale u callera se nepodařilo označit „předáno“.', true);
    }
  };

  const p = state.data?.profile || {};
  const clients = state.data?.clients || [];
  const count = (stage) => clients.filter((c) => c.stage === stage).length;

  return (
    <li className="rounded-2xl border border-white/[0.08] bg-white/[0.03]">
      <div className="flex items-center gap-3 p-4">
        <CallerAvatar profile={p} name={entry.name} size={44} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{fullName(p, entry.name)} <span className="text-xs font-normal text-zinc-500">· účet {entry.name}</span></div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-500">
            {p.age ? <span>{p.age} let</span> : null}
            {(p.city || p.region) && <span className="flex items-center gap-1"><MapPin size={11} /> {[p.city, p.region].filter(Boolean).join(', ')}</span>}
            {p.phone && <span className="flex items-center gap-1"><Phone size={11} /> {p.phone}</span>}
            {state.loading && <span className="flex items-center gap-1"><LoaderCircle size={11} className="animate-spin" /> načítám</span>}
          </div>
        </div>
        <button className="btn-ghost !p-2" disabled={busy} onClick={() => onPassword(entry)} title="Nové heslo" aria-label={`Nové heslo: ${entry.name}`}><KeyRound size={15} /></button>
        <button className="btn-ghost !p-2 hover:!text-red-400" disabled={busy} onClick={() => onRemove(entry)} title="Odebrat callera" aria-label={`Odebrat callera ${entry.name}`}><Trash2 size={15} /></button>
      </div>
      {state.error && <div className="px-4 pb-4"><ErrorBox>{state.error}</ErrorBox></div>}
      {state.data && (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-white/[0.06] px-4 py-3 text-xs sm:grid-cols-4">
            <div className="col-span-2"><dt className="text-zinc-500">Účet pro výplatu</dt><dd className="mt-0.5"><Copyable value={p.account} notify={notify} label="Číslo účtu" /></dd></div>
            <div><dt className="text-zinc-500">Chtějí návrh</dt><dd className="num mt-0.5 font-semibold">{count('proposal')}</dd></div>
            <div><dt className="text-zinc-500">Schůzky</dt><dd className="num mt-0.5 font-semibold">{count('meeting')}</dd></div>
          </dl>
          <button className="flex w-full items-center gap-2 border-t border-white/[0.06] px-4 py-2.5 text-left text-xs font-medium text-zinc-400 hover:text-white" onClick={() => setOpen(!open)} aria-expanded={open}>
            Klienti ({clients.length}) · předáno {clients.filter((c) => c.handedOver).length}
            <ChevronDown size={14} className={`ml-auto transition ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <ul className="divide-y divide-white/[0.05] border-t border-white/[0.06]">
              {clients.length === 0 && <li className="px-4 py-3 text-xs text-zinc-600">Zatím žádní klienti.</li>}
              {clients.map((c) => (
                <li key={c.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{c.name}{c.company && <span className="font-normal text-zinc-500"> · {c.company}</span>}</div>
                    <div className="text-xs text-zinc-500">{stageName(c.stage)}{c.phone ? ` · ${c.phone}` : ''} · {shortDate(c.updated || c.created)}</div>
                    {c.notes && <p className="mt-1 whitespace-pre-line text-xs text-zinc-400">{c.notes}</p>}
                  </div>
                  {c.handedOver
                    ? <span className="shrink-0 text-xs text-emerald-300">Předáno {shortDate(c.handedOver.date)}</span>
                    : <button className="btn-ghost shrink-0 !px-2.5 !py-1 text-xs" onClick={() => takeOver(c)}><Send size={12} /> Převzít do CRM</button>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}

/* Správa cold callerů — jen pro admina. */
export default function CallersAdmin({ session, auth, onTakeOver, onClose, notify }) {
  const callers = auth.accounts.users.filter((u) => u.role === 'caller');
  const [access, setAccess] = useState('checking');
  const [callerToken, setCallerToken] = useState(null);
  const [tokenInput, setTokenInput] = useState('');
  const [f, setF] = useState({ name: '', password: generatePassword() });
  const [pwFor, setPwFor] = useState(null);
  const [newPw, setNewPw] = useState('');
  const [rotate, setRotate] = useState(null); // { token, passwords: {name: pw} }
  const [shown, setShown] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    verifyCallerAccess(session.token).then(() => setAccess('ok'), (err) => setAccess(err.message));
  }, [session.token]);
  useEffect(() => {
    if (!auth.accounts.callerToken) setCallerToken(null);
    else decryptData(session.key, auth.accounts.callerToken).then(setCallerToken, () => setCallerToken(null));
  }, [auth.accounts.callerToken, session.key]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (err) { setError(err.message || 'Nepodařilo se uložit.'); }
    setBusy(false);
  };

  const saveCallerToken = () => run(async () => {
    const t = tokenInput.trim();
    if (t === session.token) throw new Error('Tohle je token týmu. Calleři musí mít vlastní token jen pro repozitář callerů.');
    await verifyCallerAccess(t);
    // Zkušební zápis do repozitáře s webem (nepřipojený blob, nic nemění). U veřejného repozitáře
    // GitHub v `permissions` hlásí práva účtu, ne tokenu, takže to jde poznat jen pokusem.
    const probe = await fetch(`https://api.github.com/repos/${import.meta.env.VITE_APP_REPO}/git/blobs`, {
      method: 'POST',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      body: JSON.stringify({ content: 'probe', encoding: 'utf-8' }),
    });
    if (probe.ok) throw new Error('Tento token smí zapisovat i do repozitáře s webem. Pro callery vytvořte token, který vidí jen repozitář callerů.');
    const enc = await encryptData(session.key, t);
    auth.setAccounts(await saveAccounts(session.token, (users) => ({ users, callerToken: enc })));
    setTokenInput('');
    notify('Token pro callery uložen');
  });

  const addCaller = (e) => {
    e.preventDefault();
    run(async () => {
      if (userId(f.name).length < 2) throw new Error('Zadejte přihlašovací jméno callera.');
      if (auth.accounts.users.some((u) => userId(u.name) === userId(f.name))) throw new Error('Účet s tímto jménem už existuje.');
      const weak = passwordProblem(f.name, f.password);
      if (weak) throw new Error(weak);
      const k = newDataKey();
      const entry = { ...(await sealToken(f.name, f.password, JSON.stringify({ t: callerToken, k, role: 'caller' }))), role: 'caller', ck: await encryptData(session.key, k) };
      auth.setAccounts(await saveAccounts(session.token, (users) => [...users, entry]));
      setShown({ name: entry.name, password: f.password });
      setF({ name: '', password: generatePassword() });
    });
  };

  const setPassword = (e) => {
    e.preventDefault();
    run(async () => {
      const weak = passwordProblem(pwFor.name, newPw);
      if (weak) throw new Error(weak);
      const k = await callerKey(pwFor, session.key);
      const sealed = await sealToken(pwFor.name, newPw, JSON.stringify({ t: callerToken, k, role: 'caller' }));
      auth.setAccounts(await saveAccounts(session.token, (users) => users.map((u) => (u.name === pwFor.name ? { ...u, ...sealed, name: u.name } : u))));
      setShown({ name: pwFor.name, password: newPw });
      setPwFor(null);
    });
  };

  const removeCaller = (entry) => {
    if (!window.confirm(`Odebrat callera ${entry.name}? Už se nepřihlásí.\n\nPro úplné odříznutí pak vyměňte token callerů (dole).`)) return;
    run(async () => {
      auth.setAccounts(await saveAccounts(session.token, (users) => users.filter((u) => u.name !== entry.name)));
      notify(`Caller ${entry.name} odebrán`);
    });
  };

  /* Nový token callerů: všem callerům nová hesla (staré přihlášení přestane fungovat). */
  const doRotate = (e) => {
    e.preventDefault();
    run(async () => {
      const t = rotate.token.trim();
      if (t === callerToken) throw new Error('Vložte NOVÝ token.');
      await verifyCallerAccess(t);
      const sealed = {};
      for (const u of callers) {
        const pw = rotate.passwords[u.name];
        sealed[u.name] = await sealToken(u.name, pw, JSON.stringify({ t, k: await callerKey(u, session.key), role: 'caller' }));
      }
      const enc = await encryptData(session.key, t);
      auth.setAccounts(await saveAccounts(session.token, (users) => ({ users: users.map((u) => (sealed[u.name] ? { ...u, ...sealed[u.name], name: u.name } : u)), callerToken: enc })));
      setShown({ many: callers.map((u) => ({ name: u.name, password: rotate.passwords[u.name] })) });
      setRotate(null);
    });
  };

  return (
    <Shell onClose={onClose} label="Cold calleři" wide>
      <div className="scroll-thin max-h-[88vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-brand"><Phone size={13} /> Admin</div>
            <h3 className="mt-1 font-display text-2xl font-semibold tracking-tight">Cold <span className="text-brand">calleři</span></h3>
          </div>
          <button onClick={onClose} className="btn-ghost !p-2" aria-label="Zavřít"><X size={16} /></button>
        </div>

        {access === 'checking' && <p className="mt-5 flex items-center gap-2 text-sm text-zinc-500"><LoaderCircle size={15} className="animate-spin" /> Ověřuji přístup…</p>}
        {access !== 'checking' && access !== 'ok' && (
          <div className="mt-5 space-y-2 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-4 text-sm leading-relaxed text-amber-100">
            <div className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} /> Nejdřív jednorázové nastavení</div>
            <ol className="list-decimal space-y-1 pl-5 text-amber-100/90">
              <li>Na GitHubu založte <b>soukromý</b> repozitář <b>{CALLER_REPO.split('/')[1]}</b> (může být prázdný).</li>
              <li>Ve svém tokenu týmu (Settings → Personal access tokens → váš token → Edit) přidejte do „Repository access“ i tento repozitář a uložte. Hodnota tokenu se nemění.</li>
              <li>Okno zavřete a otevřete znovu.</li>
            </ol>
            <p className="text-xs text-amber-100/70">{access}</p>
          </div>
        )}

        {access === 'ok' && !callerToken && (
          <div className="mt-5 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <div className="text-sm font-semibold">Token pro callery</div>
            <p className="text-xs leading-relaxed text-zinc-400">
              Vytvořte na GitHubu <a href={TOKEN_LINK} target="_blank" rel="noreferrer" className="text-sky-400 underline">nový fine-grained token</a>, který vidí <b>jen</b> repozitář <b>{CALLER_REPO}</b> (Contents: Read and write). Calleři s ním nedosáhnou na web ani na data týmu.
            </p>
            <input className="field font-mono" type="password" placeholder="github_pat_…" aria-label="Token pro callery" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} />
            <ErrorBox>{error}</ErrorBox>
            <button className="btn-primary w-full disabled:opacity-60" disabled={busy || !tokenInput.trim()} onClick={saveCallerToken}>{busy && <LoaderCircle size={15} className="animate-spin" />} Uložit token</button>
          </div>
        )}

        {access === 'ok' && callerToken && (
          <>
            {shown && (
              <div className="mt-5 rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-sm">
                <div className="font-semibold text-emerald-200">Předejte přihlašovací údaje soukromě:</div>
                <ul className="mt-2 space-y-1 font-mono text-xs">
                  {(shown.many || [shown]).map((s) => <li key={s.name}><b className="font-sans">{s.name}</b>: {s.password}</li>)}
                </ul>
                <p className="mt-2 text-xs text-zinc-400">Přihlašují se na stejné adrese jako tým. Heslo se tu už znovu neukáže.</p>
                <button className="mt-2 text-xs text-zinc-400 underline" onClick={() => setShown(null)}>Hotovo</button>
              </div>
            )}

            <span className="label mt-5">Calleři ({callers.length})</span>
            <ul className="space-y-3">
              {callers.length === 0 && <li className="rounded-2xl border border-dashed border-white/[0.08] p-4 text-sm text-zinc-500">Zatím žádný caller.</li>}
              {callers.map((u) => (
                <CallerCard key={u.name} entry={u} session={session} notify={notify} busy={busy} onTakeOver={onTakeOver}
                  onPassword={(entry) => { setPwFor(entry); setNewPw(generatePassword()); }} onRemove={removeCaller} />
              ))}
            </ul>

            {pwFor && (
              <form onSubmit={setPassword} className="mt-4 space-y-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                <span className="label">Nové heslo pro {pwFor.name}</span>
                <div className="flex gap-2">
                  <input className="field font-mono" value={newPw} onChange={(e) => setNewPw(e.target.value)} aria-label={`Nové heslo pro ${pwFor.name}`} />
                  <button type="button" className="btn-ghost !px-2.5" onClick={() => setNewPw(generatePassword())} aria-label="Vygenerovat heslo"><RefreshCw size={14} /></button>
                </div>
                <div className="flex gap-2"><button type="button" className="btn-ghost" onClick={() => setPwFor(null)}>Zrušit</button><button className="btn-primary ml-auto" disabled={busy}>Uložit heslo</button></div>
              </form>
            )}

            <form onSubmit={addCaller} className="mt-5 space-y-3">
              <span className="label">Nový caller</span>
              <input className="field" placeholder="Přihlašovací jméno (např. Petr)" aria-label="Jméno callera" autoComplete="off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              <div className="flex gap-2">
                <input className="field font-mono" aria-label="Heslo callera" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
                <button type="button" className="btn-ghost !px-2.5" onClick={() => setF({ ...f, password: generatePassword() })} aria-label="Vygenerovat heslo"><RefreshCw size={14} /></button>
              </div>
              {!pwFor && !rotate && <ErrorBox>{error}</ErrorBox>}
              <button className="btn-primary w-full disabled:opacity-60" disabled={busy || !f.name.trim()}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : <UserPlus size={15} />} Vytvořit účet callera</button>
              <p className="text-xs text-zinc-500">Caller po prvním přihlášení vyplní profil: jméno, příjmení, věk, kraj, telefon, číslo účtu a fotku.</p>
            </form>

            <div className="mt-5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
              {!rotate ? (
                <button className="flex w-full items-center gap-2 text-left text-sm" onClick={() => setRotate({ token: '', passwords: Object.fromEntries(callers.map((u) => [u.name, generatePassword()])) })}>
                  <RefreshCw size={15} className="text-zinc-400" />
                  <span><span className="block font-medium">Vyměnit token callerů</span><span className="block text-xs text-zinc-500">Po odebrání callera: nový token a nová hesla všem callerům.</span></span>
                </button>
              ) : (
                <form onSubmit={doRotate} className="space-y-3">
                  <div className="text-sm font-medium">Vyměnit token callerů</div>
                  <p className="text-xs text-zinc-400">1) Vytvořte nový token jen pro <b>{CALLER_REPO}</b>. 2) Vložte ho sem. 3) Po uložení smažte na GitHubu starý token callerů.</p>
                  <input className="field font-mono" type="password" placeholder="github_pat_…" aria-label="Nový token callerů" value={rotate.token} onChange={(e) => setRotate({ ...rotate, token: e.target.value })} />
                  {callers.map((u) => <div key={u.name} className="text-xs text-zinc-400">{u.name}: <span className="font-mono text-zinc-200">{rotate.passwords[u.name]}</span></div>)}
                  <ErrorBox>{error}</ErrorBox>
                  <div className="flex gap-2"><button type="button" className="btn-ghost" onClick={() => setRotate(null)}>Zrušit</button><button className="btn-primary ml-auto" disabled={busy || !rotate.token.trim()}>Vyměnit</button></div>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}
