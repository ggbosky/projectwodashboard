import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Check, Download, ExternalLink, KeyRound, LoaderCircle, Lock, RefreshCw, ShieldAlert, ShieldCheck, Trash2, User, UserPlus, X } from 'lucide-react';
import { MIN_PASSWORD, generatePassword, newDataKey, passwordProblem, sealToken, userId } from '../auth';
import { APP_REPO, PALETTE, initCrm, saveAccounts, securityReset, verifyAccess, withAdmin } from '../store';
import { memberOf } from '../lib';
import { Shell } from './Modals';
import { Avatar, LogoMark } from './ui';

const isDesktopApp = typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);

const isInstalled = typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;

/* Odkazy na přihlašovací stránce: nainstalovat jako aplikaci (Chrome/Edge) nebo stáhnout .exe. */
function InstallLinks() {
  const [prompt, setPrompt] = useState(() => (typeof window !== 'undefined' ? window.__installPrompt : null));
  useEffect(() => {
    const on = () => setPrompt(window.__installPrompt);
    window.addEventListener('installable', on);
    return () => window.removeEventListener('installable', on);
  }, []);
  if (isDesktopApp || isInstalled) return null;
  const link = 'inline-flex items-center gap-1.5 whitespace-nowrap transition hover:text-zinc-200';
  return (
    <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-zinc-500">
      {prompt && (
        <button
          type="button"
          className={`${link} font-medium text-brand hover:text-brand-soft`}
          onClick={async () => { prompt.prompt(); await prompt.userChoice.catch(() => null); window.__installPrompt = null; setPrompt(null); }}
        >
          <Download size={13} /> Nainstalovat jako aplikaci
        </button>
      )}
      <a href={`${import.meta.env.BASE_URL}ProjectTwoCRM.exe`} download className={link}>
        <Download size={13} /> Stáhnout .exe pro Windows
      </a>
    </div>
  );
}

function Frame({ children, wide }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <div className="pointer-events-none absolute left-1/2 top-0 h-[520px] w-[820px] -translate-x-1/2 -translate-y-1/3 rounded-full bg-brand/[0.16] blur-[150px]" />
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className={`glass relative w-full ${wide ? 'max-w-[520px]' : 'max-w-[420px]'} p-7`}
      >
        <div className="flex items-center gap-2.5">
          <LogoMark className="h-8 w-auto" />
          <span className="font-display text-xl font-bold tracking-tight">Project Two</span>
          <span className="rounded-md border border-white/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.16em] text-zinc-400">CRM</span>
        </div>
        {children}
      </motion.div>
      <InstallLinks />
    </div>
  );
}

export const ErrorBox = ({ children }) =>
  children ? <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm leading-relaxed text-red-200">{children}</p> : null;

export function Swatches({ value, onChange, label = 'Barva' }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {PALETTE.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={`Barva ${c}`}
          onClick={() => onChange(c)}
          className="flex h-8 w-8 items-center justify-center rounded-full transition hover:scale-110"
          style={{ background: c, boxShadow: value === c ? `0 0 0 2px #111114, 0 0 0 4px ${c}` : 'none' }}
        >
          {value === c && <Check size={15} className="text-black" />}
        </button>
      ))}
    </div>
  );
}

function Field({ id, label, icon, ...props }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500">{icon}</span>
        <input id={id} className="field !pl-9" required {...props} />
      </div>
    </div>
  );
}

const Submit = ({ busy, children }) => (
  <button className="btn-primary w-full disabled:opacity-60" disabled={busy}>
    {busy && <LoaderCircle size={15} className="animate-spin" />}
    {children}
  </button>
);

const TOKEN_HELP = (
  <>
    Fine-grained token pro repozitář <b className="font-medium text-zinc-300">{APP_REPO}</b> s právem <b className="font-medium text-zinc-300">Contents: Read and write</b>.{' '}
    <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-sky-400 hover:text-sky-300">
      Vytvořit <ExternalLink size={11} />
    </a>
  </>
);

/* Přihlášení. Účty zakládá jen admin — registrace není. */
function Login({ auth }) {
  const [f, setF] = useState({ name: '', password: '', remember: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await auth.signIn(f.name, f.password, f.remember);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Frame>
      <h1 className="mt-7 font-display text-3xl font-semibold leading-tight tracking-tight">
        Vítejte <span className="font-serif text-[1.12em] font-normal italic text-brand">zpět</span>.
      </h1>
      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-zinc-500"><Lock size={13} /> Interní nástroj — jen pro členy týmu.</p>
      {auth.notice && <p className="mt-4 rounded-xl border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-100">{auth.notice}</p>}

      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field id="a-name" label="Jméno" icon={<User size={15} />} autoFocus autoComplete="username" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Field id="a-pass" label="Heslo" icon={<KeyRound size={15} />} type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <label className="flex cursor-pointer items-start gap-2 text-sm text-zinc-400">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--brand))]" checked={f.remember} onChange={(e) => setF({ ...f, remember: e.target.checked })} />
          <span>Zapamatovat na tomto zařízení (30 dní)<span className="block text-xs text-zinc-600">Jen na vlastním počítači. Jinak vás aplikace odhlásí po zavření.</span></span>
        </label>
        <ErrorBox>{error}</ErrorBox>
        <Submit busy={busy}>Přihlásit se</Submit>
      </form>
      <p className="mt-5 text-center text-xs text-zinc-600">Nemáte účet? Založí vám ho admin týmu.</p>
    </Frame>
  );
}

/* Úplně první spuštění (CRM ještě neexistuje): vlastník vloží GitHub token a založí svůj účet. */
function Setup({ auth }) {
  const [f, setF] = useState({ token: '', name: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (userId(f.name).length < 2) return setError('Zadejte jméno.');
    const weak = passwordProblem(f.name, f.password);
    if (weak) return setError(weak);
    setBusy(true);
    setError('');
    try {
      const t = f.token.trim();
      const k = newDataKey();
      await verifyAccess(t);
      const owner = { ...(await sealToken(f.name, f.password, JSON.stringify({ t, k }))), admin: true };
      await initCrm(t, k, owner);
      auth.setAccounts({ users: [owner] });
      await auth.start(f.name, t, k);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Frame wide>
      <h1 className="mt-7 font-display text-3xl font-semibold leading-tight tracking-tight">
        První <span className="font-serif text-[1.12em] font-normal italic text-brand">nastavení</span>
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">Děláte jen jednou. Stanete se adminem a účty dalším členům založíte v aplikaci.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div>
          <label className="label" htmlFor="s-token">GitHub token</label>
          <input id="s-token" type="password" className="field font-mono" required autoComplete="off" spellCheck={false} placeholder="github_pat_…" value={f.token} onChange={set('token')} />
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">{TOKEN_HELP}</p>
        </div>
        <Field id="s-name" label="Vaše jméno" icon={<User size={15} />} autoComplete="username" value={f.name} onChange={set('name')} />
        <Field id="s-pass" label={`Heslo (min. ${MIN_PASSWORD} znaků)`} icon={<KeyRound size={15} />} type="password" autoComplete="new-password" value={f.password} onChange={set('password')} />
        <ErrorBox>{error}</ErrorBox>
        <Submit busy={busy}>Založit CRM</Submit>
      </form>
    </Frame>
  );
}

function LoadError() {
  return (
    <Frame>
      <div className="mt-7 flex items-start gap-3 rounded-xl border border-amber-300/30 bg-amber-400/10 p-3 text-sm text-amber-100">
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        Nepodařilo se načíst seznam účtů z GitHubu. Zkontrolujte připojení k internetu.
      </div>
      <button className="btn-primary mt-4 w-full" onClick={() => window.location.reload()}><RefreshCw size={15} /> Zkusit znovu</button>
    </Frame>
  );
}

export default function Auth({ auth }) {
  if (auth.accounts.error) return <LoadError />;
  return auth.accounts.missing ? <Setup auth={auth} /> : <Login auth={auth} />;
}

/* Pole s heslem + tlačítko na vygenerování silného hesla. */
function PasswordInput({ value, onChange, label, show }) {
  return (
    <div className="flex gap-2">
      <input className="field font-mono" type={show ? 'text' : 'password'} placeholder={`Heslo (min. ${MIN_PASSWORD})`} aria-label={label} autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="btn-ghost shrink-0 !px-2.5" title="Vygenerovat silné heslo" aria-label={`Vygenerovat: ${label}`} onClick={() => onChange(generatePassword())}><RefreshCw size={14} /></button>
    </div>
  );
}

/* Bezpečnostní reset: nový token + nový klíč dat + jen vybraní členové, smazaná historie. */
function SecurityReset({ session, auth, users, onDone }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState('');
  const [rows, setRows] = useState(() => users.map((u) => ({ name: u.name, keep: true, admin: Boolean(u.admin), password: '' })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const selfId = session.user.id;

  const run = async (e) => {
    e.preventDefault();
    const kept = rows.filter((r) => r.keep);
    if (!kept.some((r) => userId(r.name) === selfId)) return setError('Sami sebe musíte ponechat.');
    if (!kept.some((r) => r.admin)) return setError('Aspoň jeden ponechaný člen musí být admin.');
    for (const r of kept) {
      const weak = passwordProblem(r.name, r.password);
      if (weak) return setError(`${r.name}: ${weak}`);
    }
    const removed = rows.filter((r) => !r.keep).map((r) => r.name);
    if (!window.confirm(`Provést bezpečnostní reset?\n\nZůstanou: ${kept.map((r) => r.name).join(', ')}${removed.length ? `\nOdeberou se: ${removed.join(', ')}` : ''}\n\nVšichni se budou muset přihlásit znovu novým heslem.`)) return undefined;
    setBusy(true);
    setError('');
    try {
      const done = await securityReset({ session, newToken: token, members: kept });
      setResult({ kept: kept.map((r) => ({ name: r.name, password: r.password })), removed, freed: done.removedClients });
      await auth.restart(session.user.name, done.token, done.key, done.users);
      onDone?.();
    } catch (err) {
      setError(err.message || 'Reset se nepodařil. Data zůstala beze změny.');
    }
    setBusy(false);
    return undefined;
  };

  if (result) {
    return (
      <div className="mt-5 rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-sm">
        <div className="flex items-center gap-2 font-semibold text-emerald-200"><ShieldCheck size={16} /> Reset hotový</div>
        <p className="mt-2 text-zinc-300">Předejte nová hesla (soukromě):</p>
        <ul className="mt-1 space-y-1 font-mono text-xs">
          {result.kept.map((r) => <li key={r.name}><b className="font-sans">{r.name}</b>: {r.password}</li>)}
        </ul>
        {result.removed.length > 0 && <p className="mt-2 text-zinc-400">Odebráni: {result.removed.join(', ')}{result.freed ? ` · ${result.freed} jejich klientů je teď volných` : ''}.</p>}
        <p className="mt-3 rounded-xl border border-amber-300/40 bg-amber-400/10 p-2.5 text-amber-100">
          <b>Poslední krok:</b> na GitHubu v{' '}
          <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noreferrer" className="underline">Settings → Personal access tokens</a>{' '}
          smažte (Delete) starý token. Dokud existuje, zná ho i odebraný člen.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-5 rounded-2xl border border-red-400/30 bg-red-500/[0.06] p-4">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <ShieldAlert size={16} className="text-red-300" />
        <span className="flex-1">
          <span className="block text-sm font-semibold text-red-100">Bezpečnostní reset</span>
          <span className="block text-xs text-zinc-400">Nový token, nový klíč dat, nová hesla. Odebraní členové přijdou o přístup úplně.</span>
        </span>
      </button>
      {open && (
        <form onSubmit={run} className="mt-4 space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-xs leading-relaxed text-zinc-400">
            <li>Na GitHubu vytvořte <b className="text-zinc-200">nový</b> token. {TOKEN_HELP}</li>
            <li>Vyberte, kdo zůstává, a každému nastavte nové heslo.</li>
            <li>Po resetu na GitHubu smažte starý token.</li>
          </ol>
          <div>
            <label className="label" htmlFor="r-token">Nový GitHub token</label>
            <input id="r-token" type="password" className="field font-mono" required autoComplete="off" spellCheck={false} placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} />
          </div>
          <div className="space-y-2">
            <span className="label">Členové po resetu</span>
            {rows.map((r, i) => (
              <div key={r.name} className={`rounded-xl border p-3 ${r.keep ? 'border-white/[0.08] bg-white/[0.03]' : 'border-red-400/30 bg-red-500/10 opacity-70'}`}>
                <div className="flex items-center gap-3 text-sm">
                  <label className="flex flex-1 cursor-pointer items-center gap-2 font-medium">
                    <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={r.keep} disabled={userId(r.name) === selfId} onChange={(e) => setRow(i, { keep: e.target.checked })} aria-label={`Ponechat ${r.name}`} />
                    {r.name} {!r.keep && <span className="text-xs font-normal text-red-300">bude odebrán</span>}
                  </label>
                  {r.keep && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400">
                      <input type="checkbox" className="h-3.5 w-3.5 accent-[rgb(var(--brand))]" checked={r.admin} onChange={(e) => setRow(i, { admin: e.target.checked })} aria-label={`Admin ${r.name}`} /> admin
                    </label>
                  )}
                </div>
                {r.keep && <div className="mt-2"><PasswordInput value={r.password} onChange={(v) => setRow(i, { password: v })} label={`Nové heslo pro ${r.name}`} show /></div>}
              </div>
            ))}
          </div>
          <ErrorBox>{error}</ErrorBox>
          <button className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-red-400 disabled:opacity-60" disabled={busy || !token.trim()}>
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <ShieldAlert size={15} />} Provést bezpečnostní reset
          </button>
        </form>
      )}
    </div>
  );
}

/* Správa týmu — jen pro admina: členové, hesla, admin práva, bezpečnostní reset. */
export function AdminModal({ session, auth, clients, onRemoveMember, onClose, notify }) {
  const users = withAdmin(auth.accounts.users);
  const admins = users.filter((u) => u.admin).length;
  const [f, setF] = useState({ name: '', password: '', admin: false });
  const [resetFor, setResetFor] = useState(null);
  const [newPass, setNewPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removedSome, setRemovedSome] = useState(false);
  const secret = JSON.stringify({ t: session.token, k: session.key });

  const apply = async (change, done) => {
    setBusy(true);
    setError('');
    let ok = true;
    try {
      auth.setAccounts(await saveAccounts(session.token, (list) => change(withAdmin(list))));
      notify(done);
    } catch (err) {
      setError(err.message || 'Změnu se nepodařilo uložit. Zkuste to znovu.');
      ok = false;
    }
    setBusy(false);
    return ok;
  };
  const mapUser = (name, fn) => (list) => list.map((u) => (u.name === name ? fn(u) : u));

  const addMember = async (e) => {
    e.preventDefault();
    if (userId(f.name).length < 2) return setError('Zadejte jméno nového člena.');
    if (users.some((u) => userId(u.name) === userId(f.name))) return setError('Účet s tímto jménem už existuje.');
    const weak = passwordProblem(f.name, f.password);
    if (weak) return setError(weak);
    const entry = { ...(await sealToken(f.name, f.password, secret)), admin: f.admin };
    if (await apply((list) => [...list, entry], `Účet ${entry.name} vytvořen — předejte mu jméno a heslo`)) setF({ name: '', password: '', admin: false });
    return undefined;
  };

  const resetPassword = async (e, u) => {
    e.preventDefault();
    const weak = passwordProblem(u.name, newPass);
    if (weak) return setError(weak);
    const entry = await sealToken(u.name, newPass, secret);
    if (await apply(mapUser(u.name, (x) => ({ ...entry, name: x.name, admin: x.admin })), `Nové heslo pro ${u.name} nastaveno`)) { setResetFor(null); setNewPass(''); }
    return undefined;
  };

  const removeUser = async (u) => {
    const owned = clients.filter((c) => c.owner === userId(u.name)).length;
    const note = owned ? ` Jeho ${owned} klientů se uvolní jako volné leady.` : '';
    if (!window.confirm(`Odebrat člena ${u.name}?${note}\n\nPro úplné odříznutí pak proveďte bezpečnostní reset.`)) return;
    if (await apply((list) => list.filter((x) => x.name !== u.name), `Člen ${u.name} odebrán`)) {
      onRemoveMember(userId(u.name));
      setRemovedSome(true);
    }
  };

  return (
    <Shell onClose={onClose} label="Správa týmu" wide>
      <div className="scroll-thin max-h-[88vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-brand"><ShieldCheck size={13} /> Admin</div>
            <h3 className="mt-1 font-display text-2xl font-semibold tracking-tight">
              Správa <span className="font-serif text-[1.15em] font-normal italic text-brand">týmu</span>
            </h3>
          </div>
          <button onClick={onClose} className="btn-ghost !p-2" aria-label="Zavřít"><X size={16} /></button>
        </div>

        <span className="label mt-5">Členové ({users.length})</span>
        <ul className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-white/[0.03]">
          {users.map((u) => {
            const id = userId(u.name);
            const self = id === session.user.id;
            const profile = memberOf(id);
            const lastAdmin = u.admin && admins === 1;
            return (
              <li key={u.name} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <Avatar id={id} size={34} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <span className="truncate">{profile && profile.name !== u.name ? `${profile.name} (${u.name})` : u.name}</span>
                      {u.admin && <span className="rounded-md bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand">Admin</span>}
                      {self && <span className="text-xs font-normal text-zinc-500">vy</span>}
                    </div>
                    <div className="truncate text-xs text-zinc-500">
                      {profile ? `${profile.role} · ${clients.filter((c) => c.owner === id).length} klientů` : 'Zatím se nepřihlásil'}
                      {u.it ? '' : ' · starší zabezpečení hesla'}
                    </div>
                  </div>
                  <button
                    className={`btn-ghost !p-2 ${u.admin ? '!text-brand' : ''}`}
                    disabled={busy || lastAdmin}
                    title={lastAdmin ? 'Poslední admin musí zůstat' : u.admin ? 'Odebrat admin práva' : 'Udělat adminem'}
                    aria-label={u.admin ? `Odebrat admin práva: ${u.name}` : `Udělat adminem: ${u.name}`}
                    aria-pressed={Boolean(u.admin)}
                    onClick={() => apply(mapUser(u.name, (x) => ({ ...x, admin: !x.admin })), u.admin ? `${u.name} už není admin` : `${u.name} je admin`)}
                  >
                    <ShieldCheck size={15} />
                  </button>
                  <button className="btn-ghost !p-2" disabled={busy} title="Nastavit nové heslo" aria-label={`Nové heslo: ${u.name}`} onClick={() => { setResetFor(resetFor === u.name ? null : u.name); setNewPass(''); setError(''); }}>
                    <KeyRound size={15} />
                  </button>
                  <button className="btn-ghost !p-2 hover:!text-red-400 disabled:opacity-30" disabled={busy || self} title={self ? 'Sami sebe odebrat nemůžete' : 'Odebrat člena'} aria-label={`Odebrat člena ${u.name}`} onClick={() => removeUser(u)}>
                    <Trash2 size={15} />
                  </button>
                </div>
                {resetFor === u.name && (
                  <form onSubmit={(e) => resetPassword(e, u)} className="mt-3 flex gap-2">
                    <div className="flex-1"><PasswordInput value={newPass} onChange={setNewPass} label={`Nové heslo pro ${u.name}`} show /></div>
                    <button className="btn-primary shrink-0 disabled:opacity-60" disabled={busy || !newPass}>Uložit</button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>

        {removedSome && (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-100">
            <AlertTriangle size={15} className="mt-px shrink-0" />
            Odebraný člen se už nepřihlásí, ale jeho prohlížeč může znát přístupový klíč. Pro úplné odříznutí proveďte bezpečnostní reset níže.
          </p>
        )}

        <form onSubmit={addMember} className="mt-5 space-y-3">
          <span className="label">Přidat člena</span>
          <input className="field" placeholder="Jméno" aria-label="Jméno nového člena" autoComplete="off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <PasswordInput value={f.password} onChange={(password) => setF({ ...f, password })} label="Heslo nového člena" show />
          <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={f.admin} onChange={(e) => setF({ ...f, admin: e.target.checked })} />
            Dát admin práva
          </label>
          <ErrorBox>{error}</ErrorBox>
          <button className="btn-primary w-full disabled:opacity-60" disabled={busy || !f.name.trim() || !f.password}>
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <UserPlus size={15} />} Vytvořit účet
          </button>
          <p className="text-xs leading-relaxed text-zinc-500">Registrace je vypnutá — dovnitř se dostane jen ten, komu účet založí admin. Heslo předejte soukromě; kolega si ho pak změní v profilu.</p>
        </form>

        <SecurityReset session={session} auth={auth} users={users} onDone={() => notify('Bezpečnostní reset hotový')} />
      </div>
    </Shell>
  );
}
