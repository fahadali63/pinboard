import { useEffect, useMemo, useRef, useState } from 'react';
import type { Action } from '../../shared/actions';
import { parseCapture } from '../../shared/parse';
import { describeRepeat } from '../../shared/recur';
import { docToPlain, notePreview, titleFrom } from '../../shared/doc';
import { TEMPLATES, templateDoc, type Template } from '../../shared/templates';
import { localIsoToUtc } from '../../shared/time';
import { api, ApiError, blobToBase64 } from '../lib/api';
import { answer, runAction, listNames, type Answer, type Done } from '../lib/actions';
import { noteKind } from '../lib/organize';
import { kindOf } from '../../shared/kinds';
import { textSearch, type Hit } from '../lib/search';
import { canDictate, dictate, startRecording } from '../lib/device';
import { deviceWord, isMac } from '../lib/platform';
import { createNote, go, liveNotes, newNote, setState, startNoteWith, state, toast, tzNow, useStore } from '../lib/store';
import { dueLabel, fmtWhen, noteStamp, snippet } from '../lib/format';
import { Banner, Icon, IB, Modal, Row, Sheet, urdu, useWide } from './ui';
import { Picture, Wave, type IconName } from './art';
import { Pic } from './avatar';
import { slipOf } from './Board';
import { Item } from './Reminders';

function fromTemplate(t: Template) {
  const doc = templateDoc(t), plain = docToPlain(doc);
  const n = createNote({ title: titleFrom(plain), content: doc, plain, preview: notePreview(doc), color: t.color, kind: t.kind });
  setState({ capture: false });
  go(`note/${n.id}`);
}

const CREATES = ['create_reminder', 'create_note', 'append_note', 'add_date'];
const TRY = ['Remind me to call mum at 6 tomorrow', 'Add milk and eggs to Groceries', "Ayesha's birthday is 4 January", "What's due this week?"];
type Phase = { k: 'idle' } | { k: 'listen'; text: string; stop: () => void; since: number } | { k: 'record'; stop: () => void; since: number } | { k: 'think'; text: string } | { k: 'review'; text: string; actions: Action[]; related: Hit[] } | { k: 'answer'; text: string; a: Answer };
type Seed = { text?: string; voice?: boolean };

export function Capture({ seed }: { seed: Seed | null }) {
  const wide = useWide();
  const [text, setText] = useState(seed?.text ?? '');
  const [p, setP] = useState<Phase>({ k: 'idle' });
  const [just, setJust] = useState<(Done & { icon: IconName })[]>([]);
  const [rest, setRest] = useState(false), [templates, setTemplates] = useState(false), [skip, setSkip] = useState<number[]>([]);
  const cloud = useStore((s) => s.online && !!s.session && !s.expired && !!s.config?.ai);
  const cancel = useRef<() => void>(() => undefined);
  const live = useRef(true);
  const close = () => setState({ capture: false });
  useEffect(() => { live.current = true; if (seed?.voice) void talk(); else if (seed?.text?.trim()) void send(seed.text); return () => { live.current = false; cancel.current(); }; }, []);

  const onDevice = (t: string) => parseCapture(t, { tz: tzNow(), defaultTime: state().profile.settings.defaultTime, lists: listNames(), notes: liveNotes(state().notes).map((n) => n.title) });
  function show(t: string, actions: Action[], related: Hit[] = []) {
    const list = actions.filter((a) => a.type !== 'none');
    if (!list.length) { setP({ k: 'idle' }); setText(t); toast('Say what to save, like “call mum at 6”.'); return; }
    const q = list.length === 1 ? answer(list[0]) : null;
    if (q) { setP({ k: 'answer', text: t, a: q }); return; }
    setSkip([]);
    setP({ k: 'review', text: t, actions: list, related });
  }
  async function send(raw: string) {
    const t = raw.trim();
    if (!t) return;
    setText('');
    if (!cloud) { show(t, onDevice(t)); return; }
    setP({ k: 'think', text: t });
    try {
      const out = await Promise.race([api<{ actions: Action[]; related: Hit[] }>('/api/assist', { text: t, tz: tzNow() }), new Promise<never>((_, no) => setTimeout(() => no(new ApiError('slow', 0)), 14e3))]);
      if (live.current) show(t, out.actions.length ? out.actions : onDevice(t), out.related);
    } catch (e) {
      if (!live.current) return;
      if ((e as ApiError).code === 'quota') setRest(true);
      show(t, onDevice(t));
    }
  }
  async function talk() {
    if (canDictate) {
      let heard = '';
      const stop = dictate((t) => { heard = t; if (live.current) setP((x) => (x.k === 'listen' ? { ...x, text: t } : x)); }, (err) => {
        cancel.current = () => undefined;
        if (!live.current) return;
        if (heard) { void send(heard); return; }
        setP({ k: 'idle' });
        if (err && err !== 'no-speech' && err !== 'aborted') toast(err === 'not-allowed' ? 'Allow the microphone for Pinboard to listen.' : err === 'network' ? 'Listening needs a connection. Type it instead.' : "Listening didn't work here. Type it instead.");
      });
      cancel.current = () => { heard = ''; stop(); };
      setP({ k: 'listen', text: '', stop, since: Date.now() });
      return;
    }
    if (!cloud) { toast(state().session ? 'Voice needs a connection. Type it instead.' : `Sign in to talk to Pinboard on this ${deviceWord}, or type it.`); return; }
    try {
      const rec = await startRecording();
      cancel.current = rec.cancel;
      const stop = async () => {
        cancel.current = () => undefined;
        const blob = await rec.stop();
        setP({ k: 'think', text: '' });
        try { const out = await api<{ transcript?: string; actions: Action[]; related: Hit[] }>('/api/assist', { audio: { data: await blobToBase64(blob), mime: blob.type }, tz: tzNow() }); if (live.current) show(out.transcript ?? '', out.actions, out.related); }
        catch (e) { if (live.current) { setP({ k: 'idle' }); toast((e as Error).message); } }
      };
      setP({ k: 'record', stop: () => void stop(), since: Date.now() });
    } catch { toast('Allow the microphone for Pinboard to listen.'); }
  }
  function save(actions: Action[]) {
    const done = actions.map((a) => ({ ...runAction(a), icon: iconFor(a) }));
    const ok = done.filter((d) => d.ok && d.text), bad = done.filter((d) => !d.ok && d.text);
    if (ok.length) toast(ok.length === 1 ? ok[0].text : `Saved ${ok.length} things.`, ok.some((d) => d.undo) ? { label: 'Undo', run: () => { ok.forEach((d) => d.undo?.()); setJust([]); } } : undefined, 'check');
    if (bad.length) toast(bad[0].text);
    setJust([...ok, ...just].slice(0, 5));
    setP({ k: 'idle' });
    if (wide && ok.length) close();
  }
  const edit = (t: string) => { setText(t); setP({ k: 'idle' }); };

  if (p.k === 'listen' || p.k === 'record') return (
    <Modal className="listen" label="Listening" onClose={close}><div className="in">
      <div className="bar"><IB icon="x" label="Cancel" onClick={() => { cancel.current(); setP({ k: 'idle' }); }} /><h2 className="h-s">Listening</h2><Clock since={p.since} /></div>
      <p className="said" aria-live="polite">{p.k === 'listen' && p.text ? p.text : 'Say it the way you’d tell a friend'}</p><p style={{ fontWeight: 600 }}>{p.k === 'listen' ? 'You see it before it’s saved' : 'Speak in Urdu, English or both'}</p>
      <Wave live n={36} h={160} />
      <button className="btn ink" data-focus onClick={() => p.stop()}><Icon name="check" />Done</button></div></Modal>
  );
  if (templates) return (
    <Sheet onClose={close} className="high" head={<div className="mbar"><IB icon="chevron-left" label="Back" tone="soft" size="sm" onClick={() => setTemplates(false)} /><h2 className="h-s">Start from</h2><IB icon="x" label="Close" tone="soft" size="sm" onClick={close} /></div>}>
      <div className="cols">{[0, 1].map((c) => <div key={c}>{TEMPLATES.filter((_, i) => i % 2 === c).map((t) => <button key={t.id} className={`note paper-${t.color}`} style={t.color === 'white' ? { background: 'var(--card-2)' } : undefined} onClick={() => fromTemplate(t)}><Icon name={t.icon as IconName} size={22} /><h3>{t.name}</h3><p>{t.hint}</p></button>)}</div>)}</div></Sheet>
  );
  const way = (icon: IconName, l: string, run: () => void) => <button key={l} onClick={run}><span className="tile"><Icon name={icon} size={22} /></span>{l}</button>;
  const kept = p.k === 'review' ? p.actions.filter((_, i) => !skip.includes(i)) : [];
  return (
    <Sheet onClose={close} className="high" title={p.k === 'review' ? 'Did we get that right?' : p.k === 'think' ? 'One moment' : p.k === 'answer' ? p.a.title : "What's on your mind?"}>
      {rest && <Banner tone="warn" icon="today">That's all the smart reading for today. It's back tomorrow. Until then this {deviceWord} reads what you type.</Banner>}
      {p.k === 'idle' && <>
        <form className="addbar say" onSubmit={(e) => { e.preventDefault(); void send(text); }}><textarea rows={2} style={{ fieldSizing: 'content', maxHeight: 190 } as React.CSSProperties} aria-label="Add anything" autoFocus data-focus placeholder="Say it the way you'd tell a friend" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} /></form>
        <div className="ways">{way('mic', 'Talk', () => void talk())}{way('scan', 'Scan', () => startNoteWith('scan'))}{way('doc', 'Note', newNote)}{way('draw', 'Draw', () => startNoteWith('draw'))}{way('layout', 'Template', () => setTemplates(true))}</div>
        <button className="btn pin" disabled={!text.trim()} onClick={() => void send(text)}>Read it</button>
        {!cloud && !text && <Banner tone="info">This {deviceWord} reads what you type.{state().session ? '' : ' Sign in to talk to Pinboard or have photos read.'}</Banner>}
        {!!just.length && <><h3 className="h-s">Just added</h3><div className="group">{just.map((d, i) => <Row key={i} icon={d.icon} title={d.text} onClick={d.open ? () => { close(); go(d.open!); } : undefined} />)}</div></>}
        {!just.length && !text && <><h3 className="h-s">Try one</h3><div className="chips many">{TRY.map((t) => <button key={t} className="chip" onClick={() => void send(t)}>{t}</button>)}</div></>}
        {wide && <div className="keys"><span><span className="kbd">Enter</span>Read it</span><span><span className="kbd">Esc</span>Close</span><span><span className="kbd">{isMac ? '⌘' : 'Ctrl'} J</span>Open anywhere</span></div>}
      </>}
      {p.k === 'think' && <>{p.text && <p className="h-t">{p.text}</p>}<div className="sk" style={{ height: 64 }} /><div className="sk" style={{ height: 64 }} /><p className="small muted row" role="status"><span className="spin" />Finding the day, the time and the list.</p><button className="btn" onClick={() => { const t = p.text; if (t) show(t, onDevice(t)); else setP({ k: 'idle' }); }}>{p.text ? "Don't wait" : 'Cancel'}</button></>}
      {p.k === 'review' && <>
        {p.text && <p className="small muted">You said “{p.text}”</p>}
        <div className="group">{p.actions.map((a, i) => <Got key={i} a={a} on={!skip.includes(i)} toggle={p.actions.length > 1 ? () => setSkip(skip.includes(i) ? skip.filter((x) => x !== i) : [...skip, i]) : undefined} edit={() => edit(p.text)} />)}</div>
        <button className="btn pin" autoFocus data-focus disabled={!kept.length} onClick={() => save(kept)}>{saveLabel(kept.length ? kept : p.actions)}</button>
        {CREATES.includes(p.actions[0].type) && p.actions[0].type !== 'create_note' && <button className="btn" onClick={() => save([{ type: 'create_note', body: p.text }])}>Save as a note instead</button>}
        <Related hits={p.related.length ? p.related : p.actions[0].type === 'create_note' ? [] : textSearch((p.actions[0].title ?? '').split(' ').slice(0, 2).join(' ')).filter((h) => h.score > 0.9)} onOpen={close} />
      </>}
      {p.k === 'answer' && <>{p.text && <p className="small muted">You asked “{p.text}”</p>}<Answered a={p.a} onOpen={close} /><button className="btn" onClick={() => setP({ k: 'idle' })}>Ask or add something else</button></>}
    </Sheet>
  );
}
function Clock({ since }: { since: number }) {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN(Math.floor((Date.now() - since) / 1000)), 500); return () => clearInterval(t); }, [since]);
  return <span className="small" style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{Math.floor(n / 60)}:{String(n % 60).padStart(2, '0')}</span>;
}

const iconFor = (a: Action): IconName => ({ create_reminder: 'bell', complete_reminder: 'check', delete_reminder: 'trash', reschedule_reminder: 'clock', create_note: 'doc', append_note: 'doc', add_date: 'cake' } as Record<string, IconName>)[a.type] ?? 'sparkle';
const saveLabel = (as: Action[]) => (as.length > 1 ? (as.length === 2 ? 'Pin both' : `Pin all ${as.length}`) : ({ create_reminder: 'Pin it', create_note: 'Pin it', append_note: 'Add to note', add_date: 'Pin it', complete_reminder: 'Tick it off', delete_reminder: 'Delete', reschedule_reminder: 'Move it' } as Record<string, string>)[as[0].type] ?? 'Pin it');
/** One thing Pinboard understood, to keep or leave out. */
export function Got({ a, on, toggle, edit }: { a: Action; on: boolean; toggle?: () => void; edit: () => void }) {
  const due = a.due_local ? localIsoToUtc(a.due_local, tzNow()) : null;
  const facts = [due && fmtWhen(due, !!a.all_day), a.repeat_freq && describeRepeat({ freq: a.repeat_freq, interval: a.repeat_interval ?? 1, days: a.repeat_days ?? undefined }).toLowerCase(), a.list_name && `in ${a.list_name}`, a.folder_name && `in ${a.folder_name}`, a.priority ? `${['', 'low', 'medium', 'high'][a.priority]} priority` : null, a.flagged && 'flagged', a.type === 'add_date' && a.date && new Date(`${a.date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(a.know_year ? { year: 'numeric' } : {}) }), a.type === 'add_date' && 'every year', a.type === 'append_note' && `added to ${a.target}`].filter(Boolean).join(', ');
  const what = ({ create_reminder: 'Reminder', complete_reminder: 'Tick off', delete_reminder: 'Delete reminder', reschedule_reminder: 'Move reminder', create_note: 'Note', append_note: 'Add to a note', add_date: 'Date' } as Record<string, string>)[a.type];
  const title = a.title || a.target || a.checklist_items?.join(', ') || a.body;
  return <div className="got">{toggle ? <button type="button" role="checkbox" className="check" aria-checked={on} aria-label={`Keep ${title}`} onClick={toggle}><Icon name="check" size={15} w={3} /></button> : <Icon name={iconFor(a)} size={22} />}<div className="tx" style={{ opacity: on ? 1 : 0.55 }}><b lang={urdu(title)}>{title}</b><span>{[what, facts].filter(Boolean).join('. ')}</span>{a.title && a.body && <span style={{ whiteSpace: 'pre-line' }}>{a.body}</span>}{a.title && !!a.checklist_items?.length && <span>{a.checklist_items.join(', ')}</span>}</div><IB icon="pencil" label={`Change ${title}`} tone="bare" size="sm" onClick={edit} /></div>;
}
function Related({ hits, onOpen }: { hits: Hit[]; onOpen: () => void }) { const list = hits.slice(0, 3); return list.length ? <><h3 className="h-s">You already have</h3><div className="group">{list.map((h) => <HitRow key={h.kind + h.id} h={h} onOpen={onOpen} />)}</div></> : null; }

export function HitRow({ h, onOpen, active }: { h: Hit; onOpen: () => void; active?: boolean }) {
  const s = useStore();
  const n = h.kind === 'note' ? s.notes.find((x) => x.id === h.id) : null, r = h.kind === 'reminder' ? s.reminders.find((x) => x.id === h.id) : null, d = h.kind === 'date' ? s.dates.find((x) => x.id === h.id) : null;
  if (!n && !r && !d) return null;
  const to = n ? `note/${h.id}` : r ? `reminders?open=${h.id}` : `dates/day/${h.id}`;
  const sub = n ? (n.locked ? 'Locked' : snippet(n.plain).slice(0, 90) || noteStamp(n.updated_at)) : r ? [r.completed_at ? 'Done' : dueLabel(r) || 'No date', s.lists.find((l) => l.id === r.list_id)?.name].filter(Boolean).join(', ') : new Date(`${d!.date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const slip = n ? slipOf(n) : 'white', title = n?.title || r?.title || d?.title || 'Untitled';
  return <button className="item hit" data-active={active} style={active ? { background: 'var(--sunken)', boxShadow: '0 0 0 8px var(--sunken)', borderRadius: 14, zIndex: 2 } : undefined} onClick={() => { onOpen(); go(to); }}>{d ? <Pic name={title} /> : <span className={`tile paper-${r ? 'blue' : slip === 'white' ? 'none' : slip}`}><Icon name={n ? (n.locked ? 'lock' : (kindOf(noteKind(n))?.icon as IconName) ?? 'doc') : 'check'} size={21} /></span>}<span className="tx"><b className="ell" lang={urdu(title)}>{title}</b><span className="ell">{sub}</span></span><Icon name="chevron-right" size={18} /></button>;
}
function Answered({ a, onOpen }: { a: Answer; onOpen: () => void }) {
  const rem = useStore((s) => s.reminders);
  const none = !a.reminders?.length && !a.notes?.length && !a.lines?.length;
  return <div className="col gap12" onClickCapture={(e) => { if ((e.target as HTMLElement).closest('.rem .t')) setTimeout(onOpen); }}>{none && <p className="muted">{a.empty}</p>}{!!a.reminders?.length && <div className="group">{a.reminders.map((id) => rem.find((r) => r.id === id)).map((r) => r && <Item key={r.id} r={r} />)}</div>}{!!a.notes?.length && <div className="group">{a.notes.map((id) => <HitRow key={id} h={{ kind: 'note', id, score: 1 }} onOpen={onOpen} />)}</div>}{!!a.lines?.length && <div className="group">{a.lines.map((l) => <Row key={l.text} lead={<Pic name={l.text} />} title={l.text} value={l.detail} onClick={l.open ? () => { onOpen(); go(l.open!); } : undefined} end={<></>} />)}</div>}</div>;
}

// ── Search ──

const recentKey = 'pinboard.recent';
const recents = (): string[] => { try { return JSON.parse(localStorage.getItem(recentKey) ?? '[]'); } catch { return []; } };
export function Search() {
  const wide = useWide();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'all' | Hit['kind']>('all');
  const [smart, setSmart] = useState<{ q: string; hits: Hit[] } | null>(null);
  const [at, setAt] = useState(0);
  const rows = useStore((s) => s.notes), rems = useStore((s) => s.reminders);
  const cloud = useStore((s) => s.online && !!s.session && !s.expired && !!s.config?.ai);
  const close = () => { if (q.trim().length > 1) try { localStorage.setItem(recentKey, JSON.stringify([q.trim(), ...recents().filter((x) => x !== q.trim())].slice(0, 5))); } catch { /* ignore */ } setState({ search: false }); };
  const exact = useMemo(() => textSearch(q), [q, rows, rems]);
  useEffect(() => {
    setAt(0);
    if (!cloud || q.trim().length < 3) return;
    const t = setTimeout(() => { api<{ results: Hit[] }>('/api/search', { q: q.trim(), count: 8 }).then((o) => setSmart({ q, hits: o.results })).catch(() => undefined); }, 450);
    return () => clearTimeout(t);
  }, [q, cloud]);
  const more = (smart?.q === q ? smart.hits : []).filter((h) => !exact.some((e) => e.id === h.id));
  const pick = (l: Hit[]) => l.filter((h) => tab === 'all' || h.kind === tab);
  const a = pick(exact).slice(0, 20), b = pick(more), list = [...a, ...b];
  const recent = useMemo(() => liveNotes(rows).sort((x, y) => y.updated_at.localeCompare(x.updated_at)).slice(0, 4), []);
  return (
    <Sheet onClose={close} className="high" head={
      <div className="row"><div className="addbar"><span style={{ paddingLeft: 12 }}><Icon name="search" /></span><input autoFocus data-focus aria-label="Search" placeholder="Search your board" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(list.length - 1, at + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)); }
        if (e.key === 'Enter' && list[at]) { const h = list[at]; close(); go(h.kind === 'note' ? `note/${h.id}` : h.kind === 'reminder' ? `reminders?open=${h.id}` : `dates/day/${h.id}`); }
      }} />{q && <button className="btn bare sm" onClick={() => setQ('')}>Clear</button>}</div><IB icon="x" label="Close" tone="soft" onClick={close} /></div>}>
      <div style={{ minHeight: wide ? 300 : '58dvh', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!q.trim() ? <>
          {!!recents().length && <><h3 className="h-s">Recent searches</h3><div className="chips many">{recents().map((r) => <button key={r} className="chip" onClick={() => setQ(r)}><Icon name="history" size={16} />{r}</button>)}</div></>}
          {!!recent.length && <><h3 className="h-s">Recently edited</h3><div className="group">{recent.map((n) => <HitRow key={n.id} h={{ kind: 'note', id: n.id, score: 1 }} onOpen={close} />)}</div></>}
          <button className="btn" onClick={() => { close(); go('ask'); }}><Icon name="chat" />Ask Pinboard</button>
          {!recent.length && <p className="muted center" style={{ margin: 'auto' }}>Notes, reminders and dates you save can be found here.</p>}
        </> : <>
          <div className="chips" role="group" aria-label="Show">{([['all', 'All'], ['note', 'Notes'], ['reminder', 'Reminders'], ['date', 'Dates']] as const).map(([k, l]) => { const n = [...exact, ...more].filter((h) => k === 'all' || h.kind === k).length; return <button key={k} className="chip" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{n > 0 && <span className="n">{n}</span>}</button>; })}</div>
          {!!a.length && <><h3 className="h-s">Has the word</h3><div className="group">{a.map((h, i) => <HitRow key={h.id} h={h} onOpen={close} active={wide && i === at} />)}</div></>}
          {!!b.length && <><h3 className="h-s">Close in meaning</h3><div className="group">{b.map((h, i) => <HitRow key={h.id} h={h} onOpen={close} active={wide && i + a.length === at} />)}</div></>}
          <div className="group"><Row icon="chat" title={`Ask Pinboard “${q.trim()}”`} onClick={() => { const t = q.trim(); close(); go(`ask?q=${encodeURIComponent(t)}`); }} /></div>
          {!list.length && <div className="empty" style={{ flex: 1 }}><Picture icon="search" size={150} /><h2 className="h-t">Nothing for “{q.trim()}”</h2><p>Try fewer words, or part of a word. Locked notes only show their titles.{cloud ? '' : ' Sign in to also search by meaning and inside scans.'}</p><button className="btn" onClick={() => { const t = q.trim(); close(); setState({ capture: { text: t } }); }}>Write it down instead</button></div>}
        </>}
      </div>
      {wide && <div className="keys"><span><span className="kbd">↑</span><span className="kbd">↓</span>Move</span><span><span className="kbd">Enter</span>Open</span><span><span className="kbd">Esc</span>Close</span></div>}
    </Sheet>
  );
}
