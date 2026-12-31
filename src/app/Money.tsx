// Money: what was spent, and Khata, the book of who owes whom. Two separate things: money lent is not spending.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { balanceOf, CATEGORIES, categoryOf, khata, limitState, MAX_AMOUNT, month, monthOf, oftenBought, rs, statement, toCsv, type Account, type Entry, type Expense, type Person } from '../../shared/money';
import { addDay } from '../../shared/habits';
import { latinDigits, parseExpenses } from '../../shared/quick';
import { api, blobToBase64 } from '../lib/api';
import { canDictate, dictate, download, shareText, startRecording } from '../lib/device';
import { relDay } from '../lib/format';
import { addEntry, addExpenses, addPerson, deleteEntry, deleteExpense, deletePerson, go, saveEntry, saveExpense, savePerson, saveSettings, state, toast, todayYmd, useStore } from '../lib/store';
import { Bars, confirm, Empty, Field, Head, Headline, Icon, IB, openMenu, Pane, Seg, Sheet, urdu, useWide } from './ui';
import type { IconName } from './art';
import { Pic } from './avatar';
import { Bar, TopBar, WideHead } from './Board';

const dayName = (d: string) => relDay(new Date(`${d}T12:00`));
const monthName = (ym: string) => new Date(`${ym}-15T12:00`).toLocaleDateString(undefined, { month: 'long', ...(ym.slice(0, 4) === todayYmd().slice(0, 4) ? {} : { year: 'numeric' }) });
/** Whole rupees from what was typed, or 0. */
const amountOf = (s: string) => { const n = Math.round(Number(latinDigits(s).replace(/[^\d.]/g, ''))); return n > 0 && n <= MAX_AMOUNT ? n : 0; };
/** Slip colours for the kinds of spending. */
const PAPER: Record<string, string> = { amber: 'yellow', coral: 'peach', volt: 'green', ink: 'sand' };
const Tile = ({ id }: { id: string }) => { const c = categoryOf(id); return <span className={`tile paper-${PAPER[c.color] ?? c.color}`}><Icon name={c.icon as IconName} size={21} /></span>; };
const Amount = ({ value, set, label = 'Amount', focus, enter }: { value: string; set: (v: string) => void; label?: string; focus?: boolean; enter?: () => void }) => <label className="amount"><span>Rs</span><input inputMode="numeric" aria-label={label} placeholder="0" autoFocus={focus} data-focus={focus || undefined} value={value} onChange={(e) => { const n = latinDigits(e.target.value).replace(/\D/g, '').slice(0, 9); set(n ? Number(n).toLocaleString('en-US') : ''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enter?.(); } }} /></label>;
const Tabs = ({ on }: { on: 'money' | 'money/khata' }) => <Seg tabs label="Money" value={on} set={(v) => go(v, { replace: true })} options={[{ v: 'money', l: 'Spending' }, { v: 'money/khata', l: 'Khata' }]} />;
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
  const [edit, setEdit] = useState<Expense | null>(null), [limiting, setLimiting] = useState(false);
  const [adding, close] = useAdding('money');
  const ym = monthOf(today, away);
  const m = useMemo(() => month(all, ym, today), [all, ym, today]);
  const find = q.trim().toLowerCase();
  const list = m.list.filter((e) => (!cat || e.category === cat) && (!find || `${e.title} ${e.category} ${e.amount} ${e.note ?? ''}`.toLowerCase().includes(find)));
  const days = [...new Set(list.map((e) => e.day))];
  const diff = m.total - (away ? m.lastTotal : m.lastByNow);
  const compare = !m.lastTotal ? '' : `${!diff ? 'The same as' : `${rs(diff)} ${diff > 0 ? 'more' : 'less'} than`} ${away ? monthName(monthOf(ym, -1)) : 'by this day last month'}`;
  const all1 = limits[ALL], left = all1 ? all1 - m.total : 0;
  const line = all1 ? <div className="sofar"><Bars solid done={m.total} of={all1} /><span className={left < 0 ? 'dangertext' : ''}>{left < 0 ? `${rs(-left)} over ${rs(all1)}` : `${rs(left)} left of ${all1.toLocaleString('en-US')}`}</span></div> : compare ? <p className="small muted" style={{ fontWeight: 600, marginTop: -8 }}>{compare}</p> : null;
  const [a, b] = [rs(m.total), away ? `spent in ${monthName(ym)}.` : 'spent so far.'];
  const months = <span className="row gap8">{away < 0 && <button className="chip sm" onClick={() => setAway(0)}>This month</button>}<IB icon="chevron-left" label="Month before" size="sm" onClick={() => setAway(away - 1)} /><IB icon="chevron-right" label="Month after" size="sm" disabled={away >= 0} onClick={() => setAway(away + 1)} /></span>;
  const kinds = CATEGORIES.map((c) => ({ id: c.id, spent: m.categories.find((y) => y.id === c.id)?.spent ?? 0, last: m.categories.find((y) => y.id === c.id)?.last ?? 0, limit: limits[c.id] })).filter((c) => c.spent || c.limit || c.last).sort((x, y) => y.spent - x.spent);
  const cats = <><Head title="By kind" end={<button className="more" onClick={() => setLimiting(true)}>Limits</button>} />
    {kinds.length ? <div className="group">{kinds.map((c) => { const st = limitState(c.spent, c.limit); return <button key={c.id} className="item catc" style={{ flexWrap: 'wrap' }} aria-pressed={cat === c.id} onClick={() => { setCat(cat === c.id ? null : c.id); setByCat(false); }}><Tile id={c.id} /><span className="tx"><b>{c.id}</b><span className={st === 'near' || st === 'over' ? 'dangertext' : ''}>{c.limit ? `${rs(c.spent)} of ${c.limit.toLocaleString('en-US')}${st === 'near' ? ', nearly used up' : st === 'over' ? ', over the limit' : ''}` : c.last ? `${rs(c.last)} last month` : 'New this month'}</span></span>{!c.limit && <span className="val">{c.spent.toLocaleString('en-US')}</span>}{!!c.limit && <span style={{ width: '100%' }}><Bars done={Math.min(10, Math.floor((c.spent / c.limit) * 10))} of={10} /></span>}</button>; })}</div> : <p className="card muted">What you spend shows up here, by kind.</p>}</>;
  const rows = <>
    {days.map((d) => { const l = list.filter((e) => e.day === d); return <section key={d} className="col gap12"><div className="sect"><h2 className="h-t">{dayName(d)}</h2><span className="small muted" style={{ fontWeight: 600 }}>{l.reduce((x, e) => x + e.amount, 0).toLocaleString('en-US')}</span></div>
      <div className="group">{l.map((e) => <button key={e.id} className="item" onClick={() => setEdit(e)}><Tile id={e.category} /><span className="tx"><b lang={urdu(e.title)}>{e.title || e.category}</b><span>{[e.title ? e.category : '', e.note].filter(Boolean).join(', ')}</span></span><span className="sum">{e.amount.toLocaleString('en-US')}</span></button>)}</div></section>; })}
    {!days.length && (m.list.length ? <p className="card muted">Nothing like that in {monthName(ym)}.</p> : <Empty icon="wallet" title={away ? `Nothing in ${monthName(ym)}` : 'Where does it go?'}><p>{away ? 'No spending was written down.' : 'Type “300 rickshaw” and it’s written down. Do it for a week and you’ll know.'}</p>{!away && <button className="btn pin" onClick={() => go('money?add')}><Icon name="plus" />Add the first one</button>}</Empty>)}
  </>;
  const search = m.list.length > 7 && <input className="input low" type="search" aria-label="Search spending" placeholder="Search this month" value={q} onChange={(e) => setQ(e.target.value)} />;
  const only = cat && <div><button className="chip on" aria-label={`Showing ${cat}. Show everything`} onClick={() => setCat(null)}>{cat}<Icon name="x" size={16} /></button></div>;
  const save = () => void download(new Blob([toCsv(all)], { type: 'text/csv' }), `pinboard-spending-${today}.csv`);
  const sheets = <>{adding && <AddSpending onClose={close} />}{edit && <EditSpending e={edit} onClose={() => setEdit(null)} />}{limiting && <Limits limits={limits} onClose={() => setLimiting(false)} />}</>;
  const weeks = m.total > 0 && <WeekByWeek list={m.list} ym={ym} today={today} />;
  if (wide) return <div className="in"><WideHead over={monthName(ym)} a={a} b={b} end={line} /><div className="sect"><Tabs on="money" /><div className="row gap8">{months}<button className="btn ink" onClick={() => go('money?add')}><Icon name="plus" />Add spending</button></div></div>
    <div className="grid2"><div className="col">{only}{search}{rows}</div><div className="col">{cats}{weeks}<KhataCard />{all.length > 0 && <div><button className="btn sm" onClick={save}><Icon name="download" size={18} />Save as a spreadsheet</button></div>}<p className="hint">Only a record. Pinboard never moves money.</p></div></div>{sheets}</div>;
  const menu = (e: React.MouseEvent) => openMenu(e, [{ icon: 'receipt', label: 'Limits for a month', run: () => setLimiting(true) }, ...(all.length ? [{ icon: 'download', label: 'Save as a spreadsheet', run: save } as const] : [])]);
  return <div className="in"><TopBar title="Money" sub={monthName(ym)} acts={<><IB icon="activity" label={byCat ? 'Show the latest' : 'Show the month by kind'} on={byCat} onClick={() => setByCat(!byCat)} /><IB icon="more" label="More" onClick={menu} /></>} /><Headline a={a} b={b} />{line}<Tabs on="money" /><Pane key={`${byCat}${away}`}><div className="sect"><h2 className="h-t">{byCat ? 'The month' : away ? monthName(ym) : 'Latest'}</h2>{months}</div>{byCat ? <>{weeks}{cats}</> : <>{only}{search}{rows}{m.total > 0 && cats}</>}</Pane>{sheets}</div>;
}
/** The limit for everything together. The other keys are kinds of spending. */
const ALL = 'Everything';
function WeekByWeek({ list, ym, today }: { list: Expense[]; ym: string; today: string }) {
  const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate(), now = today.startsWith(ym) ? Number(today.slice(8)) : 99;
  const w = [1, 8, 15, 22].map((from, i) => ({ from, to: i === 3 ? last : from + 6, sum: list.filter((e) => { const d = Number(e.day.slice(8)); return d >= from && (i === 3 || d < from + 7); }).reduce((a, e) => a + e.amount, 0) }));
  const max = Math.max(1, ...w.map((x) => x.sum)), short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')}M` : n >= 1000 ? `${(n / 1000).toFixed(n < 10_000 && n % 1000 >= 100 ? 1 : 0)}k` : String(n));
  return <section className="card big col gap16"><h2 className="h-s">Week by week</h2><ol className="chart">{w.map((x) => <li key={x.from} className={`${now >= x.from && now <= x.to ? 'on' : ''} ${x.sum ? 'has' : ''}`}><span className="sr">{`${x.from} to ${x.to}: ${rs(x.sum)}`}</span><span className="col" aria-hidden="true">{x.sum > 0 && <b>{short(x.sum)}</b>}<i style={{ height: `${(x.sum / max) * 100}px` }} /></span><span aria-hidden="true">{x.from} to {x.to}</span></li>)}</ol></section>;
}
function KhataCard() {
  const people = useStore((s) => s.people), entries = useStore((s) => s.entries), k = useMemo(() => khata(people, entries), [people, entries]);
  if (!people.length) return null;
  return <section className="card big col gap8" style={{ alignItems: 'flex-start' }}><h2 className="h-s">Khata</h2><b className={`num ${k.willGet ? 'goodtext' : ''}`} style={{ fontSize: 36, lineHeight: '40px' }}>{rs(k.willGet)}</b><p className="muted">coming to you{k.haveToPay ? `, and you owe ${rs(k.haveToPay)}` : ''}</p><button className="btn sm" style={{ marginTop: 6 }} onClick={() => go('money/khata')}>Open Khata</button></section>;
}
/** One place for every monthly limit. */
function Limits({ limits, onClose }: { limits: Record<string, number>; onClose: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(limits).map(([k, n]) => [k, n.toLocaleString('en-US')])));
  const save = () => { saveSettings({ limits: Object.fromEntries(Object.entries(v).map(([k, t]) => [k, amountOf(t)]).filter(([, n]) => n)) as Record<string, number> }); onClose(); toast('Limits saved', undefined, 'check'); };
  return <Sheet className="small" title="Limits for a month" onClose={onClose}><p className="small muted">Pinboard tells you at 80% of a limit and when it's passed. Leave one empty for no limit.</p>
    <div className="group">{[ALL, ...CATEGORIES.map((c) => c.id)].map((id) => <label key={id} className="item">{id === ALL ? <span className="tile"><Icon name="wallet" size={21} /></span> : <Tile id={id} />}<span className="tx"><b>{id}</b></span><input className="input low" style={{ width: 116, textAlign: 'right' }} inputMode="numeric" aria-label={`Limit for ${id}`} placeholder="None" value={v[id] ?? ''} onChange={(e) => { const n = latinDigits(e.target.value).replace(/\D/g, '').slice(0, 9); setV({ ...v, [id]: n ? Number(n).toLocaleString('en-US') : '' }); }} /></label>)}</div>
    <button className="btn ink" onClick={save}>Save limits</button></Sheet>;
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
    <Sheet onClose={onClose} title="What did you spend?" className="high">
      <div className="addbar"><textarea rows={1} style={{ fieldSizing: 'content', maxHeight: 130, fontWeight: 600 } as React.CSSProperties} aria-label="Spending, in your words" autoFocus data-focus placeholder="500 chai aur 1200 petrol kal" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} /><button type="button" className={`ib ${mic ? 'ink' : ''}`} aria-label={mic ? 'Stop listening' : 'Say it'} aria-pressed={!!mic} disabled={busy} onClick={() => void listen()}><Icon name={mic ? 'stop' : 'mic'} /></button></div>
      {(mic || busy) && <p className="small muted row gap8" role="status"><span className="spin" />{busy ? 'Turning it into text…' : 'Listening. Say it the way you would tell a friend.'}</p>}
      {canDictate && <div className="sect"><span className="hint">Say it in English, Urdu or both.</span><Seg label="Language to speak" value={lang} set={setLang} options={[{ v: 'en-US', l: 'English' }, { v: 'ur-PK', l: 'اردو' }]} /></div>}
      {!canDictate && cloud && <p className="hint">Speech is turned into text by Google Gemini. What you type stays on this device.</p>}
      {!!rows.length && <div className="group">{rows.map((r) => <div key={r.key}><div className="item"><button className="row grow" style={{ textAlign: 'left' }} aria-expanded={open === r.key} aria-label={`${r.title || r.category}, ${rs(r.amount)}. Correct it`} onClick={() => correct(r.key)}><Tile id={r.category} /><span className="tx"><b>{r.title || r.category}</b><span>{r.category}, {dayName(r.day).toLowerCase()}</span></span><span className="sum">{r.amount.toLocaleString('en-US')}</span><Icon name="pencil" size={17} /></button><IB icon="x" label={`Leave out ${r.title || r.category}`} tone="bare" size="sm" onClick={() => setReady(settle().filter((_, i) => i !== rows.indexOf(r)))} /></div>{open === r.key && <div style={{ paddingBottom: 14 }}><Fields v={r} set={(p) => put(r.key, p)} /></div>}</div>)}</div>}
      {!!text.trim() && !read.length && !mic && <p className="hint">Add an amount, such as “500 chai”.</p>}
      {!rows.length && !!often.length && <div className="col gap8"><h3 className="h-s">Add again</h3><div className="chips many">{often.map((o) => <button key={o.title + o.amount} className="chip" onClick={() => setReady([{ key: crypto.randomUUID(), title: o.title, amount: o.amount, category: o.category, day: today }])}>{o.title} <span className="muted">{rs(o.amount)}</span></button>)}</div></div>}
      <button className="btn pin" disabled={!total} onClick={save}>{total ? `Pin ${rows.length === 1 ? 'it' : rows.length === 2 ? 'both' : `all ${rows.length}`}, ${rs(total)}` : 'Pin it'}</button>
    </Sheet>
  );
}
function Fields({ v, set }: { v: Omit<Draft, 'key'>; set: (p: Partial<Draft>) => void }) {
  const [amount, setAmount] = useState(v.amount ? v.amount.toLocaleString('en-US') : '');
  return <div className="col gap12">
    <Amount value={amount} set={(a) => { setAmount(a); set({ amount: amountOf(a) }); }} />
    <div className="two"><Field label="What">{(id) => <input id={id} className="input" value={v.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} />}</Field><Field label="Day">{(id) => <input id={id} type="date" className="input" style={{ paddingInline: 12 }} max={todayYmd()} value={v.day} onChange={(e) => e.target.value && e.target.value <= todayYmd() && set({ day: e.target.value })} />}</Field></div>
    <div className="chips many" role="group" aria-label="Category">{CATEGORIES.map((c) => <button key={c.id} type="button" className="chip sm" aria-pressed={v.category === c.id} onClick={() => set({ category: c.id })}><Icon name={c.icon as IconName} size={15} />{c.id}</button>)}</div></div>;
}
function EditSpending({ e, onClose }: { e: Expense; onClose: () => void }) {
  const [v, setV] = useState({ title: e.title, amount: e.amount, category: e.category, day: e.day }), [note, setNote] = useState(e.note ?? '');
  return <Sheet onClose={onClose} head={<div className="mbar"><IB icon="x" label="Cancel" tone="soft" size="sm" onClick={onClose} /><h2 className="h-s">Spending</h2><button className="btn ink sm" disabled={!v.amount} onClick={() => { saveExpense(e.id, { ...v, title: v.title.trim(), note: note.trim() || null }); onClose(); }}>Save</button></div>}>
    <Fields v={v} set={(p) => setV((x) => ({ ...x, ...p }))} /><Field label="Note">{(id) => <input id={id} className="input" value={note} maxLength={200} placeholder="Optional" onChange={(x) => setNote(x.target.value)} />}</Field>
    <button className="btn danger-soft" onClick={() => { deleteExpense(e); onClose(); }}>Remove</button></Sheet>;
}

// ── Khata ──

const said = (n: number, name: string) => (n > 0 ? `${name} owes you` : n < 0 ? `You owe ${name}` : `You and ${name} are all square`);
const tone = (n: number) => (n > 0 ? 'goodtext' : n < 0 ? 'dangertext' : 'muted');
const signed = (n: number) => `${n > 0 ? '+' : '−'} ${Math.abs(n).toLocaleString('en-US')}`;

function Khata() {
  const wide = useWide();
  const people = useStore((s) => s.people), entries = useStore((s) => s.entries);
  const k = useMemo(() => khata(people, entries), [people, entries]);
  const [q, setQ] = useState('');
  const [adding, close] = useAdding('money/khata');
  const fits = (a: Account) => a.person.name.toLowerCase().includes(q.trim().toLowerCase()) || !!a.person.phone?.includes(q.trim() || ' ');
  const lastNote = (id: string) => entries.filter((e) => e.person_id === id && e.note).sort((x, y) => y.day.localeCompare(x.day))[0]?.note;
  const group = (title: string, l: Account[]) => { const s = l.filter(fits); return !!s.length && <div className="col gap12"><Head title={title} /><div className="group">{s.map((a) => <button key={a.person.id} className="item" onClick={() => go(`money/khata/${a.person.id}`)}><Pic name={a.person.name} /><span className="tx"><b lang={urdu(a.person.name)}>{a.person.name}</b><span>{[lastNote(a.person.id), a.last && dayName(a.last)].filter(Boolean).join(', ') || 'No entries yet'}</span></span><span className={`sum ${a.balance > 0 ? 'goodtext' : a.balance ? '' : 'muted'}`}>{a.balance > 0 ? signed(a.balance) : Math.abs(a.balance).toLocaleString('en-US')}</span></button>)}</div></div>; };
  const [a, b, c] = k.willGet ? [rs(k.willGet), 'coming to you.', k.haveToPay ? `And you owe ${rs(k.haveToPay)}` : 'And you owe nobody'] : k.haveToPay ? [rs(k.haveToPay), 'to pay back.', 'Nobody owes you'] : ['All square', 'with everyone.', ''];
  const under = !!people.length && c && <p className="small muted" style={{ fontWeight: 600, marginTop: -8 }}>{c}</p>;
  const body = !people.length ? <Empty icon="users" title="Who owes whom?"><p>Add a name, then write down what you gave or got. Pinboard keeps the balance, so nobody has to do sums.</p><button className="btn pin" onClick={() => go('money/khata?add')}><Icon name="plus" />Add a person</button></Empty>
    : <>{people.length > 5 && <input className="input low" type="search" aria-label="Search people" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />}<div className={wide && k.get.length && k.give.length ? 'grid2' : 'col gap16'}>{group("You'll get", k.get)}{group('You owe', k.give)}</div>{group('All square', k.settled)}
      {![...k.get, ...k.give, ...k.settled].some(fits) && <p className="card muted">Nobody called “{q.trim()}”.</p>}</>;
  const sheet = adding && <PersonEdit onClose={close} />;
  if (wide) return <div className="in"><WideHead over="Who owes whom. Private to you, and only a record." a={a} b={b} end={under} /><div className="sect"><Tabs on="money/khata" /><button className="btn ink" onClick={() => go('money/khata?add')}><Icon name="plus" />Add a person</button></div><div className={`col gap16 ${k.get.length && k.give.length ? '' : 'thin'}`}>{body}</div>{sheet}</div>;
  return <div className="in"><TopBar title="Khata" sub="Who owes whom" /><Headline a={a} b={b} />{under}<Tabs on="money/khata" /><Pane>{body}</Pane>{sheet}</div>;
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
  return <Sheet className="small" onClose={onClose} head={<div className="mbar"><IB icon="x" label="Cancel" tone="soft" size="sm" onClick={onClose} /><h2 className="h-s">{p ? 'Edit' : 'Add a person'}</h2><button className="btn ink sm" disabled={!name.trim() || taken} onClick={save}>Save</button></div>}>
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
  const settle = async () => { if (await confirm({ title: `Settle up with ${p.name}?`, text: `This adds one entry of ${rs(now)}, so you're all square. The history stays. No money moves.`, ok: 'Settle up' })) { addEntry({ person_id: id, amount: -now, note: 'Settled up', day: todayYmd() }); const added = state().entries.filter((e) => e.person_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]; toast(`You and ${p.name} are all square`, added && { label: 'Undo', run: () => deleteEntry(added) }, 'check'); } };
  const remind = async () => { if ((await shareText('A small reminder', `Hi ${p.name}, a small reminder: ${rs(now)} is still open between us. Thank you!`)) === 'copied') toast('Message copied. Paste it wherever you like.', undefined, 'check'); };
  const remove = async () => { if (await confirm({ title: `Remove ${p.name}?`, text: now ? `The balance of ${rs(now)} and the history go too.` : 'The history goes too.', ok: 'Remove', danger: true })) { go('money/khata', { replace: true }); deletePerson(p); } };
  const line = (x: (typeof lines)[number]): ReactNode => <button key={x.entry.id} className="item" onClick={() => setSheet({ sign: x.entry.amount > 0 ? 1 : -1, e: x.entry })}><Icon name={x.entry.note === 'Settled up' ? 'check' : x.entry.amount > 0 ? 'arrow-up' : 'arrow-down'} size={22} /><span className="tx"><b>{x.entry.note === 'Settled up' ? 'Settled up' : x.label}{x.entry.note && x.entry.note !== 'Settled up' ? `, ${x.entry.note}` : ''}</b><span>{dayName(x.entry.day)}</span></span><span style={{ textAlign: 'right' }}><b className={`sum ${x.entry.amount > 0 ? 'goodtext' : ''}`} style={{ display: 'block' }}>{signed(x.entry.amount)}</b><span className="small muted">{x.after ? `${x.after < 0 ? '−' : ''}${Math.abs(x.after).toLocaleString('en-US')}` : 'Square'}</span></span></button>;
  return (
    <div className="in narrow"><Bar title="" to="money/khata" end={<IB icon="more" label="Options" tone={wide ? '' : 'bare'} onClick={(e) => openMenu(e, [{ icon: 'pencil', label: 'Edit', run: () => setEditing(true) }, { icon: 'trash', label: 'Remove', danger: true, run: () => void remove() }])} />} />
      <section className="whos"><Pic name={p.name} size={88} /><h1 className="h-m" style={{ marginTop: 10 }} lang={urdu(p.name)}>{p.name}</h1><b className={`num ${now ? tone(now) : 'goodtext'}`} style={{ fontSize: `min(54px, ${Math.round(150 / Math.max(3, rs(now).length))}vw)` }}>{now ? rs(now) : 'All square'}</b><span className="muted">{now > 0 ? 'coming back to you' : now < 0 ? 'you owe this' : 'Nobody owes anything'}</span>{p.phone && <a className="small muted" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}>{p.phone}</a>}</section>
      {lines.length ? <div className="group">{lines.map(line)}</div> : <p className="muted center small" style={{ padding: 12 }}>Tap “I gave” when {p.name} should pay you back, “I got” when it's your turn.</p>}
      <div className="col gap8 foot" style={{ background: 'linear-gradient(transparent, var(--canvas) 18%)', paddingTop: 18 }}>
        {!!now && <div className="two" style={now > 0 ? undefined : { gridTemplateColumns: '1fr' }}>{now > 0 && <button className="btn line" onClick={() => void remind()}><Icon name="bell" />Remind</button>}<button className="btn line" onClick={() => void settle()}><Icon name="check" />Settle up</button></div>}
        <div className="two"><button className="btn ink" onClick={() => setSheet({ sign: 1 })}><Icon name="plus" />I gave</button><button className="btn" onClick={() => setSheet({ sign: -1 })}><Icon name="minus" />I got</button></div></div>
      {sheet && <EntrySheet key={sheet.e?.id ?? sheet.sign} p={p} others={mine.filter((e) => e.id !== sheet.e?.id)} {...sheet} onClose={() => setSheet(null)} />}
      {editing && <PersonEdit p={p} onClose={() => setEditing(false)} />}
    </div>
  );
}
function EntrySheet({ p, others, sign: first, e, onClose }: { p: Person; others: Entry[]; sign: 1 | -1; e?: Entry; onClose: () => void }) {
  const [amount, setAmount] = useState(e ? Math.abs(e.amount).toLocaleString('en-US') : ''), [note, setNote] = useState(e?.note ?? ''), [day, setDay] = useState(e?.day ?? todayYmd());
  const [sign, setSign] = useState(first);
  const n = amountOf(amount), next = balanceOf(others) + sign * n;
  const save = () => { if (!n) return; const v = { amount: sign * n, note: note.trim() || null, day }; if (e) saveEntry(e.id, v); else addEntry({ person_id: p.id, ...v }); onClose(); };
  return <Sheet className="small" onClose={onClose} title={p.name}>
    <div className="chips" role="group" aria-label="Which way">{([[1, 'I gave'], [-1, 'I got']] as const).map(([v, l]) => <button key={l} className="chip" aria-pressed={sign === v} onClick={() => setSign(v)}>{l}</button>)}</div>
    <Amount value={amount} set={setAmount} focus enter={save} />
    <p className="center small muted" aria-live="polite">{n || e ? <>{said(next, p.name)}{next ? <> <b className={tone(next)}>{rs(next)}</b></> : ''}</> : 'The new balance shows here.'}</p>
    <Field label="What for">{(id) => <input id={id} className="input" value={note} maxLength={200} placeholder="Lunch, tickets, the jeep" onChange={(x) => setNote(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter') save(); }} />}</Field>
    <Field label="Day">{(id) => <input id={id} type="date" className="input" max={todayYmd()} value={day} onChange={(x) => x.target.value && x.target.value <= todayYmd() && setDay(x.target.value)} />}</Field>
    <button className="btn pin" disabled={!n} onClick={save}>{e ? 'Save' : 'Write it down'}</button>
    {e && <button className="btn danger-soft" onClick={() => { deleteEntry(e); onClose(); }}>Remove entry</button>}</Sheet>;
}
