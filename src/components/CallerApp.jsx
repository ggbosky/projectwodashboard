import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, CheckCircle2, CircleUserRound, Inbox, LoaderCircle, LogOut, Phone, Plus, Send, Trash2, UserRound, X } from 'lucide-react';
import { STAGES } from '../data';
import { safePhoto, shortDate, today } from '../lib';
import { CALLER_STAGES, REGIONS, accountProblem, fullName, loadCaller, profileMissing, resizePhoto, saveCaller } from '../callers';
import { ErrorBox } from './Auth';
import { Shell, Toast } from './Modals';
import { LinkedInGlyph, Logo } from './ui';

const stageInfo = (id) => STAGES.find((s) => s.id === id);

export function CallerAvatar({ profile, name, size = 32 }) {
  if (safePhoto(profile?.photo)) return <img src={safePhoto(profile.photo)} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  const initials = (fullName(profile, name) || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand/20 font-display font-semibold text-brand" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
}

/* ——— Profil callera ——— */
function ProfileModal({ profile, name, onSave, onClose, firstTime }) {
  const [f, setF] = useState({ first: '', last: '', age: '', region: '', city: '', phone: '', email: '', account: '', photo: '', ...profile });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef();
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { setF((p) => ({ ...p, photo: '' })); const photo = await resizePhoto(file); setF((p) => ({ ...p, photo })); } catch (err) { setError(err.message); }
  };

  const submit = async (e) => {
    e.preventDefault();
    const age = Number(f.age);
    if (f.age && (!Number.isInteger(age) || age < 15 || age > 99)) return setError('Věk zadejte jako číslo 15–99.');
    const bad = accountProblem(f.account);
    if (bad) return setError(bad);
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return setError('E-mail nemá správný tvar.');
    setBusy(true);
    setError('');
    try {
      await onSave({ ...f, first: f.first.trim(), last: f.last.trim(), city: f.city.trim(), phone: f.phone.trim(), email: f.email.trim(), account: f.account.replace(/\s/g, ''), age: f.age ? age : '' });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Shell onClose={onClose} label="Můj profil" wide>
      <form onSubmit={submit} className="scroll-thin max-h-[88vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-display text-2xl font-semibold tracking-tight">Můj <span className="text-brand">profil</span></h3>
            <p className="text-xs text-zinc-500">{firstTime ? 'Než začnete, doplňte prosím údaje — číslo účtu je pro výplaty.' : `Přihlašovací jméno: ${name}`}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost !p-2" aria-label="Zavřít"><X size={16} /></button>
        </div>

        <div className="mt-5 flex items-center gap-4">
          <CallerAvatar profile={f} name={name} size={72} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}><Camera size={15} /> {f.photo ? 'Změnit fotku' : 'Nahrát fotku'}</button>
            {f.photo && <button type="button" className="btn-ghost !text-zinc-400" onClick={() => setF((p) => ({ ...p, photo: '' }))}>Odebrat</button>}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} aria-label="Profilová fotka" />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="cp-first">Jméno</label><input id="cp-first" maxLength={40} className="field" required autoComplete="given-name" value={f.first} onChange={set('first')} /></div>
          <div><label className="label" htmlFor="cp-last">Příjmení</label><input id="cp-last" maxLength={40} className="field" required autoComplete="family-name" value={f.last} onChange={set('last')} /></div>
          <div><label className="label" htmlFor="cp-age">Věk</label><input id="cp-age" className="field num" required type="number" min="15" max="99" inputMode="numeric" value={f.age} onChange={set('age')} /></div>
          <div>
            <label className="label" htmlFor="cp-region">Kraj</label>
            <select id="cp-region" className="field" required value={f.region} onChange={set('region')}>
              <option value="" className="bg-ink-900">Vyberte…</option>
              {REGIONS.map((r) => <option key={r} value={r} className="bg-ink-900">{r}</option>)}
            </select>
          </div>
          <div><label className="label" htmlFor="cp-city">Město (nepovinné)</label><input id="cp-city" maxLength={60} className="field" autoComplete="address-level2" value={f.city} onChange={set('city')} /></div>
          <div><label className="label" htmlFor="cp-phone">Telefon</label><input id="cp-phone" maxLength={30} className="field" type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="cp-email">E-mail (nepovinné)</label><input id="cp-email" maxLength={80} className="field" type="email" autoComplete="email" value={f.email} onChange={set('email')} /></div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="cp-account">Číslo účtu pro výplaty</label>
            <input id="cp-account" maxLength={50} className="field num font-mono" required placeholder="123456789/0800" autoComplete="off" value={f.account} onChange={set('account')} />
            <p className="mt-1.5 text-xs text-zinc-500">Kontroluje se překlep. Vidíte ho jen vy a admini týmu, uložené je zašifrovaně.</p>
          </div>
        </div>
        <div className="mt-5"><ErrorBox>{error}</ErrorBox></div>
        <button className="btn-primary mt-3 w-full disabled:opacity-60" disabled={busy}>{busy && <LoaderCircle size={15} className="animate-spin" />} Uložit profil</button>
        <p className="mt-3 text-center text-xs text-zinc-600">Heslo vám změní admin týmu.</p>
      </form>
    </Shell>
  );
}

/* ——— Klient callera: nový i úprava ——— */
function ClientModal({ client, onSave, onDelete, onClose }) {
  const isNew = !client;
  const locked = Boolean(client?.handedOver);
  const [f, setF] = useState({ name: '', company: '', phone: '', linkedin: '', stage: CALLER_STAGES[0], notes: '', ...client });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (f.name.trim().length < 2) return setError('Zadejte jméno klienta.');
    setBusy(true);
    try {
      await onSave({ ...f, name: f.name.trim(), company: f.company.trim(), phone: f.phone.trim(), linkedin: f.linkedin.trim() });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Shell onClose={onClose} label={isNew ? 'Nový klient' : 'Klient'}>
      <form onSubmit={submit} className="p-6">
        <div className="flex items-start justify-between">
          <h3 className="font-display text-2xl font-semibold tracking-tight">{isNew ? <>Nový <span className="text-brand">klient</span></> : f.name}</h3>
          <button type="button" onClick={onClose} className="btn-ghost !p-2" aria-label="Zavřít"><X size={16} /></button>
        </div>
        {locked && <p className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200"><CheckCircle2 size={15} /> Předáno týmu {shortDate(client.handedOver.date)} — dál ho řeší tým.</p>}
        <fieldset disabled={locked} className="mt-5 space-y-4">
          <div><label className="label" htmlFor="cc-name">Jméno *</label><input id="cc-name" maxLength={80} className="field" autoFocus={isNew} value={f.name} onChange={set('name')} /></div>
          <div><label className="label" htmlFor="cc-company">Firma (nepovinné)</label><input id="cc-company" maxLength={80} className="field" value={f.company} onChange={set('company')} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="cc-phone">Telefon</label><input id="cc-phone" maxLength={30} className="field" type="tel" value={f.phone} onChange={set('phone')} /></div>
            <div><label className="label" htmlFor="cc-li">LinkedIn / web</label><input id="cc-li" maxLength={200} className="field" value={f.linkedin} onChange={set('linkedin')} /></div>
          </div>
          <div>
            <span className="label">Fáze</span>
            <div className="grid grid-cols-2 gap-2">
              {CALLER_STAGES.map((id) => {
                const st = stageInfo(id);
                const active = f.stage === id;
                return (
                  <button key={id} type="button" aria-pressed={active} onClick={() => setF((p) => ({ ...p, stage: id }))}
                    className="rounded-xl border px-3 py-2 text-sm font-medium transition"
                    style={active ? { borderColor: `${st.color}AA`, background: `${st.color}1A`, color: '#fff' } : { borderColor: 'rgba(255,255,255,0.08)', color: '#A1A1AA' }}>
                    {st.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div><label className="label" htmlFor="cc-notes">Poznámky z hovoru</label><textarea id="cc-notes" maxLength={2000} className="field min-h-[100px] resize-y" placeholder="Co chtějí, kdy volat, termín schůzky…" value={f.notes} onChange={set('notes')} /></div>
        </fieldset>
        <div className="mt-4"><ErrorBox>{error}</ErrorBox></div>
        {!locked && (
          <div className="mt-4 flex items-center gap-2">
            {!isNew && <button type="button" className="btn-ghost !text-zinc-400 hover:!text-red-400" onClick={() => window.confirm(`Smazat klienta ${client.name}?`) && onDelete().then(onClose)}><Trash2 size={14} /> Smazat</button>}
            <button className="btn-primary ml-auto disabled:opacity-60" disabled={busy}>{busy && <LoaderCircle size={15} className="animate-spin" />} {isNew ? 'Přidat klienta' : 'Uložit'}</button>
          </div>
        )}
      </form>
    </Shell>
  );
}

/* ——— Aplikace callera: jen vlastní klienti, jen dvě fáze ——— */
export default function CallerApp({ session, auth }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // 'profile' | 'new' | client
  const [toast, setToast] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null);
  const toastTimer = useRef();
  const { token, key, user } = session;

  const notify = useCallback((text, warn = false) => {
    clearTimeout(toastTimer.current);
    setToast({ text, warn, key: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const handleError = useCallback((err) => {
    if (err.revoked) auth.signOut('Váš přístup byl změněn. Přihlaste se znovu, případně se ozvěte adminovi.');
    else throw err;
  }, [auth]);

  const refresh = useCallback(async (first = false) => {
    try {
      const { data: d } = await loadCaller(token, user.id, key);
      setData(d);
      if (first && profileMissing(d.profile).length) setModal('profile');
    } catch (err) {
      if (err.revoked) handleError(err);
      else if (first) setError(err.message);
    }
  }, [token, key, user.id, handleError]);

  useEffect(() => {
    refresh(true);
    const t = setInterval(() => !document.hidden && refresh(), 30000);
    return () => clearInterval(t);
  }, [refresh]);

  const save = useCallback(async (change, done) => {
    try {
      setData(await saveCaller(token, user.id, key, change));
      if (done) notify(done);
    } catch (err) {
      handleError(err);
    }
  }, [token, key, user.id, notify, handleError]);

  const upsert = (c) => save((d) => {
    const exists = d.clients.some((x) => x.id === c.id);
    const next = { ...c, updated: today() };
    return { ...d, clients: exists ? d.clients.map((x) => (x.id === c.id ? { ...x, ...next } : x)) : [{ ...next, id: crypto.randomUUID(), created: today() }, ...d.clients] };
  }, c.id ? 'Uloženo' : `${c.name} přidán`);

  const move = (id, stage) => {
    const c = data.clients.find((x) => x.id === id);
    if (!c || c.stage === stage || c.handedOver) return;
    setData((d) => ({ ...d, clients: d.clients.map((x) => (x.id === id ? { ...x, stage } : x)) }));
    save((d) => ({ ...d, clients: d.clients.map((x) => (x.id === id ? { ...x, stage, updated: today() } : x)) }), `${c.name} → ${stageInfo(stage).name}`);
  };

  const clients = data?.clients || [];
  const profile = data?.profile || {};
  const missing = profileMissing(profile);
  const counts = useMemo(() => ({
    all: clients.length,
    proposal: clients.filter((c) => c.stage === 'proposal').length,
    meeting: clients.filter((c) => c.stage === 'meeting').length,
    handed: clients.filter((c) => c.handedOver).length,
  }), [clients]);

  if (!data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-sm text-zinc-500">
        {error ? <><ErrorBox>{error}</ErrorBox><button className="btn-ghost" onClick={() => auth.signOut()}>Odhlásit</button></> : <><LoaderCircle size={18} className="animate-spin" /> Načítám…</>}
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <div className="pointer-events-none fixed inset-0 -z-10"><div className="absolute -left-40 -top-56 h-[560px] w-[760px] rounded-full bg-brand/[0.12] blur-[140px]" /></div>
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-ink-950/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1200px] items-center gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <span className="flex items-center gap-1 rounded-md border border-brand/40 bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-brand"><Phone size={10} /> Cold caller</span>
          <div className="ml-auto flex items-center gap-2">
            <button className="btn-primary" onClick={() => setModal('new')}><Plus size={16} /> <span className="hidden sm:inline">Nový klient</span></button>
            <button className="btn-ghost !py-1 !pl-1 !pr-2.5" onClick={() => setModal('profile')} aria-label="Můj profil">
              <CallerAvatar profile={profile} name={user.name} size={26} /> <span className="hidden text-sm sm:inline">{fullName(profile, user.name)}</span>
            </button>
            <button className="btn-ghost !p-2" onClick={() => auth.signOut()} aria-label="Odhlásit se" title="Odhlásit se"><LogOut size={16} /></button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-8 sm:px-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-500">Ahoj, {profile.first || user.name}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">Moji <span className="text-brand">klienti</span></h1>

        {missing.length > 0 && (
          <button onClick={() => setModal('profile')} className="mt-5 flex w-full items-center gap-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3 text-left text-sm text-amber-100 transition hover:bg-amber-400/15">
            <CircleUserRound size={18} className="shrink-0" /> Doplňte profil: {missing.join(', ')}. <span className="ml-auto font-medium underline">Doplnit</span>
          </button>
        )}

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Moji klienti', counts.all, '#FAFAFA'],
            ['Chtějí návrh', counts.proposal, stageInfo('proposal').color],
            ['Jdou na schůzku', counts.meeting, stageInfo('meeting').color],
            ['Předáno týmu', counts.handed, '#34D399'],
          ].map(([label, value, color]) => (
            <div key={label} className="glass p-4">
              <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">{label}</div>
              <div className="num mt-2 font-display text-3xl font-semibold" style={{ color }}>{value}</div>
            </div>
          ))}
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          {CALLER_STAGES.map((sid) => {
            const st = stageInfo(sid);
            const items = clients.filter((c) => c.stage === sid);
            const isOver = over === sid && dragId;
            return (
              <div
                key={sid}
                onDragOver={(e) => { e.preventDefault(); if (over !== sid) setOver(sid); }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(null)}
                onDrop={(e) => { e.preventDefault(); setOver(null); setDragId(null); move(e.dataTransfer.getData('text/plain'), sid); }}
                className="flex min-h-[320px] flex-col rounded-2xl border bg-white/[0.02] p-3 transition"
                style={{ borderColor: isOver ? `${st.color}AA` : 'rgba(255,255,255,0.08)', background: isOver ? `${st.color}0D` : undefined }}
              >
                <div className="mb-3 flex items-center gap-2 px-1">
                  <span className="h-2 w-2 rounded-full" style={{ background: st.color, boxShadow: `0 0 10px ${st.color}` }} />
                  <h3 className="font-display text-sm font-semibold">{st.name}</h3>
                  <span className="num ml-auto rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-zinc-400">{items.length}</span>
                </div>
                <div className="flex flex-1 flex-col gap-2.5">
                  <AnimatePresence initial={false}>
                    {items.map((c) => (
                      <motion.div key={c.id} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: dragId === c.id ? 0.4 : 1, scale: 1 }} exit={{ opacity: 0 }}>
                        <div
                          draggable={!c.handedOver}
                          onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.id); setDragId(c.id); }}
                          onDragEnd={() => { setDragId(null); setOver(null); }}
                          onClick={() => setModal(c)}
                          onKeyDown={(e) => e.key === 'Enter' && setModal(c)}
                          role="button"
                          tabIndex={0}
                          className={`cursor-pointer rounded-xl border p-3.5 transition hover:-translate-y-0.5 ${c.handedOver ? 'border-emerald-400/30 bg-emerald-400/[0.06]' : 'border-white/[0.08] bg-ink-800/80 hover:border-white/20'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate font-display text-[15px] font-semibold">{c.name}</div>
                              {c.company && <div className="truncate text-xs text-zinc-500">{c.company}</div>}
                            </div>
                            <span className="num shrink-0 text-[11px] text-zinc-500">{shortDate(c.updated || c.created)}</span>
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                            {c.phone && <span className="flex items-center gap-1"><Phone size={11} /> {c.phone}</span>}
                            {c.linkedin && <span className="flex items-center gap-1"><LinkedInGlyph size={11} /> profil</span>}
                            {c.handedOver && <span className="flex items-center gap-1 font-medium text-emerald-300"><Send size={11} /> Předáno týmu</span>}
                          </div>
                          {c.notes && <p className="mt-2 line-clamp-2 text-xs text-zinc-500">{c.notes}</p>}
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {items.length === 0 && (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.08] py-10 text-xs text-zinc-600"><Inbox size={18} /> Zatím nikdo</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-6 flex items-center gap-2 text-xs text-zinc-600"><UserRound size={13} /> Vidíte jen své klienty. Tým je převezme a dál s nimi pracuje.</p>
      </main>

      <AnimatePresence>
        {modal === 'profile' && (
          <ProfileModal key="p" profile={profile} name={user.name} firstTime={missing.length > 0} onClose={() => setModal(null)} onSave={(p) => save((d) => ({ ...d, profile: p }), 'Profil uložen')} />
        )}
        {modal && modal !== 'profile' && (
          <ClientModal
            key="c"
            client={modal === 'new' ? null : modal}
            onClose={() => setModal(null)}
            onSave={upsert}
            onDelete={() => save((d) => ({ ...d, clients: d.clients.filter((x) => x.id !== modal.id) }), 'Klient smazán')}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{toast && <Toast key={toast.key} toast={toast} />}</AnimatePresence>
    </div>
  );
}
