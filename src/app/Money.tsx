// Money: what was spent, and Khata, the book of who owes whom. Two separate things: money lent is not spending.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { balanceOf, CATEGORIES, categoryOf, khata, limitState, MAX_AMOUNT, month, monthOf, oftenBought, rs, statement, toCsv, type Account, type Entry, type Expense, type Person } from '../../shared/money';
import { addDay } from '../../shared/habits';
import { latinDigits, parseExpenses } from '../../shared/quick';
import { api, blobToBase64 } from '../lib/api';
import { canDictate, dictate, download, shareText, startRecording } from '../lib/device';
import { listColor, relDay } from '../lib/format';
import { addEntry, addExpenses, addPerson, deleteEntry, deleteExpense, deletePerson, go, saveEntry, saveExpense, savePerson, saveSettings, state, toast, todayYmd, useStore } from '../lib/store';
import { confirm, Field, Icon, IB, openMenu, Pane, prompt, Seg, Sheet, useWide } from './ui';
import { Sticker, type IconName } from './art';
import { TopBar } from './Board';

const dayName = (d: string) => relDay(new Date(`${d}T12:00`));
const monthName = (ym: string) => new Date(`${ym}-15T12:00`).toLocaleDateString(undefined, { month: 'long', ...(ym.slice(0, 4) === todayYmd().slice(0, 4) ? {} : { year: 'numeric' }) });
/** Whole rupees from what was typed, or 0. */
const amountOf = (s: string) => { const n = Math.round(Number(latinDigits(s).replace(/[^\d.]/g, ''))); return n > 0 && n <= MAX_AMOUNT ? n : 0; };
const Tile = ({ id }: { id: string }) => { const c = categoryOf(id); return <span className="tile" style={{ background: `color-mix(in srgb, ${listColor(c.color)} 24%, var(--surface))` }}><Icon name={c.icon as IconName} size={19} /></span>; };
const Amount = ({ value, set, label = 'Amount', focus, enter }: { value: string; set: (v: string) => void; label?: string; focus?: boolean; enter?: () => void }) => <label className="amount"><span>Rs</span><input inputMode="numeric" aria-label={label} placeholder="0" autoFocus={focus} data-focus={focus || undefined} value={value} onChange={(e) => { const n = latinDigits(e.target.value).replace(/\D/g, '').slice(0, 9); set(n ? Number(n).toLocaleString('en-US') : ''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enter?.(); } }} /></label>;
const Tabs = ({ on }: { on: 'money' | 'money/khata' }) => <Seg label="Money" value={on} set={(v) => go(v, { replace: true })} options={[{ v: 'money', l: 'Spending' }, { v: 'money/khata', l: 'Khata' }]} />;
/** `?add` in the address opens the sheet, so the + button and Back both work. */
const useAdding = (here: string) => { const r = useStore((s) => s.route); return [r.path.join('/') === here && r.query.has('add'), () => go(here, { replace: true })] as const; };

export function Money({ tab }: { tab?: 'money' | 'money/khata' }) {
  const { path } = useStore((s) => s.route);
  if (!tab && path[1] === 'khata' && path[2]) return <PersonPage id={path[2]} />;
  return (tab ?? (path[1] === 'khata' ? 'money/khata' : 'money')) === 'money' ? <Spending /> : <Khata />;
}

// ── Spending ──

function Spending() {
  const wide = useWide();
  const all = useStore((s) => s.expenses), limits = useStore((s) => s.profile.settings.limits) ?? {};
  const today = todayYmd();
  const [away, setAway] = useState(0), [cat, setCat] = useState<string | null>(null), [q, setQ] = useState(''), [byCat, setByCat] = useState(false);
  const [edit, setEdit] = useState<Expense | null>(null);
  const [adding, close] = useAdding('money');
  const ym = monthOf(today, away);
  const m = useMemo(() => month(all, ym, today), [all, ym, today]);
  const find = q.trim().toLowerCase();
  const list = m.list.filter((e) => (!cat || e.category === cat) && (!find || `${e.title} ${e.category} ${e.amount} ${e.note ?? ''}`.toLowerCase().includes(find)));
  const days = [...new Set(list.map((e) => e.day))];
  const diff = m.total - (away ? m.lastTotal : m.lastByNow);
  const compare = !m.lastTotal ? '' : `${!diff ? 'The same as' : `${rs(diff)} ${diff > 0 ? 'more' : 'less'} than`} ${away ? monthName(monthOf(ym, -1)) : 'by this day last month'}`;
  const hero = <section className="spent" aria-label={`Spent in ${monthName(ym)}`}>
    <div className="sect"><IB icon="chevron-left" label="Month before" size="sm" onClick={() => setAway(away - 1)} /><h2 className="h3">{monthName(ym)}</h2><IB icon="chevron-right" label="Month after" size="sm" disabled={away >= 0} onClick={() => setAway(away + 1)} /></div>
    <b className="num">{rs(m.total)}</b><span className="small">{compare || (m.total ? 'Spent this month' : 'Nothing written down yet')}</span>
    {m.total > 0 && <div className="split-bar" aria-hidden="true">{m.categories.filter((c) => c.spent).map((c) => <i key={c.id} style={{ flexGrow: c.spent, background: listColor(c.color) }} />)}</div>}
  </section>;
  const setLimit = async (id: string) => {
    const v = await prompt({ title: `Monthly limit for ${id}`, text: 'Pinboard tells you at 80% and when it is passed. Type 0 for no limit.', value: limits[id] ? String(limits[id]) : '', placeholder: '10,000' });
    if (v === null) return;
    const n = amountOf(v), next = { ...(state().profile.settings.limits ?? {}) };
    if (n) next[id] = n; else delete next[id];
    saveSettings({ limits: next });
  };
  const cats = <div className="card rows" style={{ paddingBlock: 4 }}>{CATEGORIES.map((c) => { const x = m.categories.find((y) => y.id === c.id), spent = x?.spent ?? 0, limit = limits[c.id], st = limitState(spent, limit); if (!spent && !limit && !x && !byCat && !wide) return null;
    return <button key={c.id} className="item limit" onClick={() => void setLimit(c.id)}><Tile id={c.id} /><span className="tx"><b>{c.id}</b><span className={st === 'over' ? 'dangertext' : ''}>{limit ? (st === 'over' ? `${rs(spent - limit)} over the limit of ${rs(limit)}` : `${rs(limit - spent)} left of ${rs(limit)}${st === 'near' ? ', nearly used up' : ''}`) : x?.last ? `${rs(x.last)} last month` : 'No limit'}</span>{!!limit && <span className="meter" aria-hidden="true"><i className={st ?? ''} style={{ width: `${Math.min(100, (spent / limit) * 100)}%` }} /></span>}</span><span className="val">{spent ? rs(spent) : ''}</span></button>; })}</div>;
  const rows = <>
    {days.map((d) => { const l = list.filter((e) => e.day === d); return <section key={d} className="col gap8"><div className="sect small muted" style={{ padding: '2px 4px 0' }}><h3 style={{ font: 'inherit', fontWeight: 600 }}>{dayName(d)}</h3><span>{rs(l.reduce((a, e) => a + e.amount, 0))}</span></div>
      <div className="card rows" style={{ paddingBlock: 4 }}>{l.map((e) => <button key={e.id} className="item" onClick={() => setEdit(e)}><Tile id={e.category} /><span className="tx"><b>{e.title || e.category}</b><span>{e.title ? e.category : ''}{e.note ? `${e.title ? ' · ' : ''}${e.note}` : ''}</span></span><b className="num" style={{ fontSize: 16 }}>{rs(e.amount)}</b></button>)}</div></section>; })}
    {!days.length && (m.list.length ? <p className="card muted">Nothing like that in {monthName(ym)}.</p> : <div className="empty" style={{ flex: 1, minHeight: 280 }}><Sticker badge="wallet" tone="volt" pin={false} /><h2 className="h2">{away ? `Nothing in ${monthName(ym)}` : 'Where does it go?'}</h2><p>{away ? 'No spending was written down.' : 'Type or say “500 chai aur 1200 petrol kal”. It becomes two expenses, each with its day and category.'}</p>{!away && <button className="btn volt" onClick={() => go('money?add')}>Add spending</button>}</div>)}
  </>;
  const chips = m.list.length > 0 && <div className="chips" role="group" aria-label="Show">
    {!wide && <button className="chip" aria-pressed={byCat} onClick={() => setByCat(!byCat)}><Icon name="activity" size={16} />Limits</button>}
    <button className="chip" aria-pressed={!cat && !byCat} onClick={() => { setCat(null); setByCat(false); }}>All</button>
    {m.categories.filter((c) => c.spent).map((c) => <button key={c.id} className="chip" aria-pressed={cat === c.id && !byCat} onClick={() => { setCat(cat === c.id ? null : c.id); setByCat(false); }}>{c.id}</button>)}</div>;
  const search = m.list.length > 7 && !byCat && <input className="input" type="search" style={{ minHeight: 44 }} aria-label="Search spending" placeholder="Search this month" value={q} onChange={(e) => setQ(e.target.value)} />;
  const csv = all.length > 0 && <button className="btn quiet sm" onClick={() => void download(new Blob([toCsv(all)], { type: 'text/csv' }), `pinboard-spending-${today}.csv`)}><Icon name="download" size={16} />Export for a spreadsheet (CSV)</button>;
  const sheets = <>{adding && <AddSpending onClose={close} />}{edit && <EditSpending e={edit} onClose={() => setEdit(null)} />}</>;
  if (wide) return <div className="in"><div className="phead"><div><h1 className="h-xl">Money</h1><p>A record only. Pinboard never moves money.</p></div><button className="btn volt" onClick={() => go('money?add')}><Icon name="plus" size={18} />Add spending</button></div><div style={{ maxWidth: 340 }}><Tabs on="money" /></div><div className="dash2" style={{ marginTop: 0 }}><div className="col gap16">{hero}{chips}{search}{rows}</div><div className="col gap12"><h2 className="h3" style={{ padding: '4px 4px 0' }}>Categories and limits</h2>{cats}{csv}</div></div>{sheets}</div>;
  return <div className="in"><TopBar sub="Only a record, only yours" title="Money" /><Tabs on="money" />{hero}{chips}<Pane key={String(byCat)}>{search}{byCat ? <><p className="small muted" style={{ padding: '0 4px' }}>Tap a category to set a monthly limit.</p>{cats}</> : rows}{csv}</Pane>{sheets}</div>;
}

type Draft = { key: string; title: string; amount: number; category: string; day: string };
function AddSpending({ onClose }: { onClose: () => void }) {
  const all = useStore((s) => s.expenses);
  const cloud = useStore((s) => s.online && !!s.session && !s.expired && !!s.config?.ai);
  const today = todayYmd();
  const [text, setText] = useState(''), [ready, setReady] = useState<Draft[]>([]), [open, setOpen] = useState<string | null>(null);
  const [lang, setLang] = useState<'en-US' | 'ur-PK'>('en-US'), [mic, setMic] = useState<{ stop: () => void } | null>(null), [busy, setBusy] = useState(false);
  const off = useRef<() => void>(() => undefined);
  useEffect(() => () => off.current(), []);
  const read = useMemo(() => parseExpenses(text).map((x, i): Draft => ({ key: `t${i}`, title: x.title, amount: x.amount, category: x.category, day: addDay(today, -x.ago) })), [text, today]);
  const rows = [...ready, ...read], total = rows.reduce((a, r) => a + r.amount, 0);
  const often = useMemo(() => oftenBought(all, addDay(today, -90)), [all, today]);
  /** Once a row is corrected by hand, what was typed is used up, so typing on adds more instead of undoing it. */
  const settle = () => { if (!read.length) return ready; const l = [...ready, ...read.map((r) => ({ ...r, key: crypto.randomUUID() }))]; setReady(l); setText(''); return l; };
  const correct = (key: string) => { const at = rows.findIndex((r) => r.key === key), l = settle(); setOpen(open === l[at].key ? null : l[at].key); };
  const put = (key: string, p: Partial<Draft>) => setReady(ready.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const listen = async () => {
    if (mic) { mic.stop(); return; }
    const before = text.trim(), join = (t: string) => setText([before, t].filter(Boolean).join(', '));
    if (canDictate) {
      const stop = dictate(join, (err) => { setMic(null); if (err && err !== 'no-speech' && err !== 'aborted') toast(err === 'not-allowed' ? 'Allow the microphone for Pinboard to listen.' : "Listening didn't work here. Type it, or use the microphone on your keyboard."); }, lang);
      off.current = stop; setMic({ stop });
      return;
    }
    if (!cloud) { toast('Use the microphone on your keyboard here, or type it.'); return; }
    try {
      const rec = await startRecording();
      off.current = rec.cancel;
      setMic({ stop: () => void (async () => { setMic(null); off.current = () => undefined; setBusy(true); try { const b = await rec.stop(); join((await api<{ text: string }>('/api/vision', { mode: 'transcribe', data: await blobToBase64(b), mime: b.type })).text); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } })() });
    } catch { toast('Allow the microphone for Pinboard to listen.'); }
  };
  const save = () => {
    const good = rows.filter((r) => r.amount > 0);
    if (!good.length) return;
    const limits = state().profile.settings.limits ?? {}, ym = today.slice(0, 7), before = month(state().expenses, ym, today);
    const undo = addExpenses(good.map(({ key: _k, ...r }) => r));
    const after = month(state().expenses, ym, today), at = (m: typeof after, id: string) => limitState(m.categories.find((c) => c.id === id)?.spent ?? 0, limits[id]);
    const hit = CATEGORIES.map((c) => c.id).find((id) => { const x = at(after, id); return (x === 'over' || x === 'near') && x !== at(before, id); });
    onClose();
    toast(hit ? (at(after, hit) === 'over' ? `Added. ${hit} is over its limit for this month.` : `Added. ${hit} has used most of its limit.`) : `Added ${rs(good.reduce((a, r) => a + r.amount, 0))}.`, { label: 'Undo', run: undo }, hit ? 'info' : 'check');
  };
  return (
    <Sheet onClose={onClose} title="Add spending" className="high">
      <div className="addbar" style={{ borderRadius: 26 }}><textarea rows={1} style={{ fieldSizing: 'content', maxHeight: 130 } as React.CSSProperties} aria-label="What did you spend?" autoFocus data-focus placeholder="500 chai aur 1200 petrol kal" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} /><button type="button" className={`ib ${mic ? 'ink' : 'volt'}`} aria-label={mic ? 'Stop listening' : 'Say it'} aria-pressed={!!mic} disabled={busy} onClick={() => void listen()}><Icon name={mic ? 'stop' : 'mic'} /></button></div>
      {(mic || busy) && <p className="small muted row gap8" role="status"><span className="spin" />{busy ? 'Turning it into text…' : 'Listening. Say it the way you would tell a friend.'}</p>}
      {canDictate && <div className="sect"><span className="hint">Your browser turns speech into text.</span><Seg label="Language to speak" value={lang} set={setLang} options={[{ v: 'en-US', l: 'English' }, { v: 'ur-PK', l: 'اردو' }]} /></div>}
      {!canDictate && cloud && <p className="hint">Speech is turned into text by Google Gemini. What you type stays on this device.</p>}
      {!!rows.length && <div className="card rows" style={{ paddingBlock: 4 }}>{rows.map((r) => <div key={r.key}><div className="item"><button className="row grow" style={{ textAlign: 'left' }} aria-expanded={open === r.key} aria-label={`${r.title || r.category}, ${rs(r.amount)}. Correct it`} onClick={() => correct(r.key)}><Tile id={r.category} /><span className="tx"><b>{r.title || r.category}</b><span>{r.category} · {dayName(r.day)}</span></span><b className="num" style={{ fontSize: 17 }}>{rs(r.amount)}</b></button><IB icon="x" label={`Leave out ${r.title || r.category}`} tone="bare" size="sm" onClick={() => setReady(settle().filter((_, i) => i !== rows.indexOf(r)))} /></div>{open === r.key && <div style={{ paddingBottom: 14 }}><Fields v={r} set={(p) => put(r.key, p)} /></div>}</div>)}</div>}
      {!!text.trim() && !read.length && !mic && <p className="hint">Add an amount, such as “500 chai”.</p>}
      {!rows.length && !!often.length && <div className="col gap8"><div className="over">Add again</div><div className="chips" style={{ flexWrap: 'wrap' }}>{often.map((o) => <button key={o.title + o.amount} className="chip line" onClick={() => setReady([{ key: crypto.randomUUID(), title: o.title, amount: o.amount, category: o.category, day: today }])}>{o.title} <span className="muted">{rs(o.amount)}</span></button>)}</div></div>}
      <button className="btn volt" disabled={!total} onClick={save}>{total ? `Add ${rs(total)}` : 'Add'}</button>
    </Sheet>
  );
}
function Fields({ v, set }: { v: Omit<Draft, 'key'>; set: (p: Partial<Draft>) => void }) {
  const [amount, setAmount] = useState(v.amount ? v.amount.toLocaleString('en-US') : '');
  return <div className="col gap12">
    <Amount value={amount} set={(a) => { setAmount(a); set({ amount: amountOf(a) }); }} />
    <div className="two"><Field label="What">{(id) => <input id={id} className="input" value={v.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} />}</Field><Field label="Day">{(id) => <input id={id} type="date" className="input" style={{ paddingInline: 12 }} max={todayYmd()} value={v.day} onChange={(e) => e.target.value && e.target.value <= todayYmd() && set({ day: e.target.value })} />}</Field></div>
    <div className="chips" role="group" aria-label="Category" style={{ flexWrap: 'wrap' }}>{CATEGORIES.map((c) => <button key={c.id} type="button" className="chip sm" aria-pressed={v.category === c.id} onClick={() => set({ category: c.id })}><Icon name={c.icon as IconName} size={15} />{c.id}</button>)}</div></div>;
}
function EditSpending({ e, onClose }: { e: Expense; onClose: () => void }) {
  const [v, setV] = useState({ title: e.title, amount: e.amount, category: e.category, day: e.day }), [note, setNote] = useState(e.note ?? '');
  return <Sheet onClose={onClose} head={<div className="mbar"><button className="btn sm" style={{ justifySelf: 'start' }} onClick={onClose}>Cancel</button><h2 className="h3">Spending</h2><button className="btn volt sm" disabled={!v.amount} onClick={() => { saveExpense(e.id, { ...v, title: v.title.trim(), note: note.trim() || null }); onClose(); }}>Save</button></div>}>
    <Fields v={v} set={(p) => setV((x) => ({ ...x, ...p }))} /><Field label="Note">{(id) => <input id={id} className="input" value={note} maxLength={200} placeholder="Optional" onChange={(x) => setNote(x.target.value)} />}</Field>
    <button className="btn quiet dangertext" onClick={() => { deleteExpense(e); onClose(); }}>Remove</button></Sheet>;
}

// ── Khata ──

const said = (n: number, name: string) => (n > 0 ? `${name} owes you` : n < 0 ? `You owe ${name}` : `You and ${name} are settled`);
const tone = (n: number) => (n > 0 ? 'getc' : n < 0 ? 'givec' : 'muted');
const initial = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '?';

function Khata() {
  const wide = useWide();
  const people = useStore((s) => s.people), entries = useStore((s) => s.entries);
  const k = useMemo(() => khata(people, entries), [people, entries]);
  const [q, setQ] = useState('');
  const [adding, close] = useAdding('money/khata');
  const fits = (a: Account) => a.person.name.toLowerCase().includes(q.trim().toLowerCase()) || !!a.person.phone?.includes(q.trim() || ' ');
  const group = (title: string, l: Account[]) => { const s = l.filter(fits); return !!s.length && <section className="col gap8"><h2 className="small muted" style={{ fontWeight: 600, padding: '2px 4px 0' }}>{title}</h2><div className="card rows" style={{ paddingBlock: 4 }}>{s.map((a) => <button key={a.person.id} className="item" onClick={() => go(`money/khata/${a.person.id}`)}><span className="avatar" style={{ background: 'var(--surface-3)', color: 'var(--text)' }}>{initial(a.person.name)}</span><span className="tx"><b>{a.person.name}</b><span>{a.last ? dayName(a.last) : 'No entries yet'}</span></span><b className={`num ${tone(a.balance)}`} style={{ fontSize: 17 }}>{a.balance ? rs(a.balance) : 'Settled'}</b></button>)}</div></section>; };
  const totals = <div className="two totals"><section><span>You will get</span><b className="num getc">{rs(k.willGet)}</b></section><section><span>You have to pay</span><b className="num givec">{rs(k.haveToPay)}</b></section></div>;
  const body = !people.length ? <div className="empty" style={{ flex: 1, minHeight: 280 }}><Sticker badge="handshake" tone="volt" pin={false} /><h2 className="h2">Who owes whom?</h2><p>Add a name, then tap plus or minus. Pinboard keeps the balance, so nobody has to do sums.</p><button className="btn volt" onClick={() => go('money/khata?add')}>Add a person</button></div>
    : <>{people.length > 5 && <input className="input" type="search" style={{ minHeight: 44 }} aria-label="Search people" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />}{group('You will get', k.get)}{group('You have to pay', k.give)}{group('Settled', k.settled)}
      {![...k.get, ...k.give, ...k.settled].some(fits) && <p className="card muted">Nobody called “{q.trim()}”.</p>}<button className="card dash row" style={{ background: 'none', justifyContent: 'center', color: 'var(--text-2)' }} onClick={() => go('money/khata?add')}><Icon name="plus" size={18} />Add a person</button></>;
  const sheet = adding && <PersonEdit onClose={close} />;
  if (wide) return <div className="in"><div className="phead"><div><h1 className="h-xl">Khata</h1><p>Who owes whom. Private to you, and only a record.</p></div><button className="btn volt" onClick={() => go('money/khata?add')}><Icon name="plus" size={18} />Add a person</button></div><div style={{ maxWidth: 340 }}><Tabs on="money/khata" /></div><div style={{ maxWidth: 760 }} className="col gap16">{totals}{body}</div>{sheet}</div>;
  return <div className="in"><TopBar sub="Who owes whom" title="Money" /><Tabs on="money/khata" />{totals}<Pane>{body}</Pane>{sheet}</div>;
}

type Contacts = { select(p: string[], o: { multiple: boolean }): Promise<{ name?: string[]; tel?: string[] }[]> };
function PersonEdit({ p, onClose }: { p?: Person; onClose: () => void }) {
  const [name, setName] = useState(p?.name ?? ''), [phone, setPhone] = useState(p?.phone ?? '');
  const taken = state().people.some((x) => x.id !== p?.id && x.name.toLowerCase() === name.trim().toLowerCase());
  const contacts = (navigator as { contacts?: Contacts }).contacts;
  const save = () => {
    const n = name.trim(), ph = phone.trim() || null;
    if (!n || taken) return;
    if (p) { savePerson(p.id, { name: n, phone: ph }); onClose(); } else { const id = addPerson(n, ph); onClose(); go(`money/khata/${id}`); }
  };
  const pick = async () => { try { const [c] = await contacts!.select(['name', 'tel'], { multiple: false }); if (c) { setName((c.name?.[0] ?? '').slice(0, 80)); setPhone((c.tel?.[0] ?? '').slice(0, 30)); } } catch { /* closed */ } };
  return <Sheet className="small" onClose={onClose} head={<div className="mbar"><button className="btn sm" style={{ justifySelf: 'start' }} onClick={onClose}>Cancel</button><h2 className="h3">{p ? 'Edit' : 'Add a person'}</h2><button className="btn volt sm" disabled={!name.trim() || taken} onClick={save}>Save</button></div>}>
    <Field label="Name" bad={taken ? 'There is already someone with this name.' : undefined}>{(id) => <input id={id} className={`input ${taken ? 'bad' : ''}`} autoFocus data-focus autoCapitalize="words" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />}</Field>
    <Field label="Phone number">{(id) => <input id={id} className="input" type="tel" value={phone} maxLength={30} placeholder="Optional" onChange={(e) => setPhone(e.target.value)} />}</Field>
    {contacts && !p && <button className="btn" onClick={() => void pick()}><Icon name="user" size={18} />Choose from contacts</button>}
    <p className="hint">Only you see this. {name.trim() || 'The other person'} is not told.</p></Sheet>;
}

function PersonPage({ id }: { id: string }) {
  const wide = useWide();
  const p = useStore((s) => s.people.find((x) => x.id === id)), every = useStore((s) => s.entries);
  const mine = useMemo(() => every.filter((e) => e.person_id === id), [every, id]);
  const [sheet, setSheet] = useState<{ sign: 1 | -1; e?: Entry } | null>(null), [editing, setEditing] = useState(false);
  useEffect(() => { if (!p) go('money/khata', { replace: true }); }, [!p]);
  if (!p) return null;
  const now = balanceOf(mine), lines = statement(mine).reverse();
  const settle = async () => { if (await confirm({ title: `Settle up with ${p.name}?`, text: `Adds one entry of ${rs(now)}, so the balance is zero. The history stays.`, ok: 'Settle up' })) { addEntry({ person_id: id, amount: -now, note: 'Settled up', day: todayYmd() }); toast(`You and ${p.name} are settled.`, undefined, 'check'); } };
  const remind = async () => { if ((await shareText('A small reminder', `Hi ${p.name}, a small reminder: ${rs(now)} is still open between us. Thank you!`)) === 'copied') toast('Message copied. Paste it wherever you like.', undefined, 'check'); };
  const remove = async () => { if (await confirm({ title: `Remove ${p.name}?`, text: now ? `The balance of ${rs(now)} and the history go too.` : 'The history goes too.', ok: 'Remove', danger: true })) { go('money/khata', { replace: true }); deletePerson(p); } };
  const line = (x: (typeof lines)[number]): ReactNode => <button key={x.entry.id} className="item" onClick={() => setSheet({ sign: x.entry.amount > 0 ? 1 : -1, e: x.entry })}><span className="tx"><b>{x.label}</b><span>{dayName(x.entry.day)}{x.entry.note ? ` · ${x.entry.note}` : ''}</span></span><span style={{ textAlign: 'right' }}><b className={`num ${tone(x.entry.amount)}`} style={{ fontSize: 16, display: 'block' }}>{x.entry.amount > 0 ? '+' : '−'} {rs(x.entry.amount)}</b><span className="small muted">{x.after ? `${x.after < 0 ? '−' : ''}${rs(x.after)}` : 'Settled'}</span></span></button>;
  return (
    <div className="in" style={wide ? { maxWidth: 760 } : undefined}>
      <div className="mhead"><IB icon="chevron-left" label="Back to Khata" onClick={() => go('money/khata')} /><h1 className="h2 grow ell">{p.name}</h1><IB icon="more" label="Options" onClick={(e) => openMenu(e, [{ icon: 'pencil', label: 'Edit', run: () => setEditing(true) }, { icon: 'trash', label: 'Remove', danger: true, run: () => void remove() }])} /></div>
      <section className="owes"><span>{said(now, p.name)}</span><b className={`num ${tone(now)}`}>{rs(now)}</b>{p.phone && <a className="small muted" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}>{p.phone}</a>}</section>
      <div className="two plusminus"><button className="plus-b" onClick={() => setSheet({ sign: 1 })}><Icon name="plus" size={30} w={2.4} /><span>I will get</span></button><button className="minus-b" onClick={() => setSheet({ sign: -1 })}><Icon name="minus" size={30} w={2.4} /><span>I have to pay</span></button></div>
      {!!now && <div className={now > 0 ? 'two' : ''} style={{ display: 'grid' }}>{now > 0 && <button className="btn line" onClick={() => void remind()}><Icon name="share" size={17} />Remind</button>}<button className="btn line" onClick={() => void settle()}><Icon name="check" size={17} />Settle up</button></div>}
      {lines.length ? <><h2 className="h3" style={{ padding: '4px 4px 0' }}>History</h2><div className="card rows" style={{ paddingBlock: 4 }}>{lines.map(line)}</div></> : <p className="muted center" style={{ padding: 20 }}>Tap plus when {p.name} should pay you, minus when you should pay {p.name}.</p>}
      {sheet && <EntrySheet key={sheet.e?.id ?? sheet.sign} p={p} others={mine.filter((e) => e.id !== sheet.e?.id)} {...sheet} onClose={() => setSheet(null)} />}
      {editing && <PersonEdit p={p} onClose={() => setEditing(false)} />}
    </div>
  );
}
function EntrySheet({ p, others, sign, e, onClose }: { p: Person; others: Entry[]; sign: 1 | -1; e?: Entry; onClose: () => void }) {
  const [amount, setAmount] = useState(e ? Math.abs(e.amount).toLocaleString('en-US') : ''), [note, setNote] = useState(e?.note ?? ''), [day, setDay] = useState(e?.day ?? todayYmd());
  const n = amountOf(amount), next = balanceOf(others) + sign * n;
  const save = () => { if (!n) return; const v = { amount: sign * n, note: note.trim() || null, day }; if (e) saveEntry(e.id, v); else addEntry({ person_id: p.id, ...v }); onClose(); };
  return <Sheet className="small" onClose={onClose} head={<div className="mbar"><button className="btn sm" style={{ justifySelf: 'start' }} onClick={onClose}>Cancel</button><h2 className="h3">{sign > 0 ? 'I will get' : 'I have to pay'}</h2><button className="btn volt sm" disabled={!n} onClick={save}>Save</button></div>}>
    <Amount value={amount} set={setAmount} focus enter={save} />
    <p className="center" aria-live="polite">{n || e ? <>{said(next, p.name)}{next ? <> <b className={tone(next)}>{rs(next)}</b></> : ''}</> : <span className="muted">The new balance shows here.</span>}</p>
    <Field label="Note">{(id) => <input id={id} className="input" value={note} maxLength={200} placeholder="Optional, such as lunch" onChange={(x) => setNote(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter') save(); }} />}</Field>
    <Field label="Day">{(id) => <input id={id} type="date" className="input" max={todayYmd()} value={day} onChange={(x) => x.target.value && x.target.value <= todayYmd() && setDay(x.target.value)} />}</Field>
    {e && <button className="btn quiet dangertext" onClick={() => { deleteEntry(e); onClose(); }}>Remove entry</button>}</Sheet>;
}
