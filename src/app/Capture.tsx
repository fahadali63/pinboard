import { useEffect, useMemo, useRef, useState } from 'react';
import type { Action } from '../../shared/actions';
import { parseCapture } from '../../shared/parse';
import { describeRepeat } from '../../shared/recur';
import { docToPlain, notePreview, titleFrom } from '../../shared/doc';
import { TEMPLATES, templateDoc, type Template } from '../../shared/templates';
import { localIsoToUtc } from '../../shared/time';
import { api, ApiError, blobToBase64 } from '../lib/api';
import { answer, runAction, listNames, type Answer, type Done } from '../lib/actions';
import { textSearch, type Hit } from '../lib/search';
import { canDictate, dictate, startRecording } from '../lib/device';
import { deviceWord, isMac } from '../lib/platform';
import { createNote, go, liveNotes, newNote, setState, startNoteWith, state, toast, tzNow, useStore } from '../lib/store';
import { dueLabel, fmtWhen, noteStamp, paperOf, snippet } from '../lib/format';
import { Banner, Icon, IB, Sheet, useWide } from './ui';
import type { IconName } from './art';
import { Item } from './Reminders';

function fromTemplate(t: Template) {
  const doc = templateDoc(t), plain = docToPlain(doc);
  const n = createNote({ title: titleFrom(plain), content: doc, plain, preview: notePreview(doc), color: t.color, kind: t.kind });
  setState({ capture: false });
  go(`note/${n.id}`);
}

const CREATES = ['create_reminder', 'create_note', 'append_note', 'add_date'];
const TRY = ['Remind me to call mum at 6 tomorrow', 'Add milk and eggs to Groceries', "Ayesha's birthday is 4 January", "What's due this week?"];
type Phase = { k: 'idle' } | { k: 'listen'; text: string; stop: () => void } | { k: 'record'; stop: () => void; since: number } | { k: 'think'; text: string } | { k: 'review'; text: string; actions: Action[]; related: Hit[] } | { k: 'answer'; text: string; a: Answer };
type Seed = { text?: string; voice?: boolean };

export function Capture({ seed }: { seed: Seed | null }) {
  const wide = useWide();
  const [text, setText] = useState(seed?.text ?? '');
  const [p, setP] = useState<Phase>({ k: 'idle' });
  const [just, setJust] = useState<(Done & { icon: IconName })[]>([]);
  const [rest, setRest] = useState<string | null>(null);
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
      if ((e as ApiError).code === 'quota') setRest("Today's smart Capture is used up. It is back tomorrow. Until then this device reads what you type.");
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
      setP({ k: 'listen', text: '', stop });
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
    <Sheet onClose={close} className="high" head={<div className="mbar"><button className="btn sm" style={{ justifySelf: 'start' }} onClick={() => { cancel.current(); setP({ k: 'idle' }); }}>Cancel</button><h2 className="h3">Listening</h2><span /></div>}>
      <div className="orb"><Icon name="mic" size={44} /></div>
      <p className="h2 center" style={{ minHeight: 60, textWrap: 'balance' }} aria-live="polite">{p.k === 'listen' ? (p.text ? `“${p.text}”` : 'Say it the way you would tell a friend.') : 'Say it, then tap Done.'}</p>
      <button className="btn ink" style={{ alignSelf: 'center' }} onClick={() => p.stop()}><Icon name="stop" size={18} />{p.k === 'listen' ? 'Stop' : 'Done'}</button>
    </Sheet>
  );
  const box = (
    <form className="addbar" style={{ borderRadius: 26 }} onSubmit={(e) => { e.preventDefault(); void send(text); }}>
      <textarea rows={1} style={{ fieldSizing: 'content', maxHeight: 130 } as React.CSSProperties} aria-label="Add anything" autoFocus data-focus placeholder="Say it or type it" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} />
      <IB icon="mic" label="Talk" tone="bare" onClick={() => void talk()} />
      <button className="ib volt" aria-label="Read it" disabled={!text.trim()}><Icon name="arrow-up" /></button>
    </form>
  );
  return (
    <Sheet onClose={close} className="high" title="Capture">
      {rest && <Banner tone="warn" icon="moon">{rest}</Banner>}
      {(p.k === 'idle' || p.k === 'think') && box}
      {p.k === 'think' && <div className="card row" role="status"><span className="spin" /><span className="grow">{p.text ? `“${p.text}”` : 'Reading what you said…'}</span></div>}
      {p.k === 'review' && <>
        {p.text && <p className="card" style={{ background: 'var(--surface-3)' }}>“{p.text}”</p>}
        {p.actions.map((a, i) => <Card key={i} a={a} />)}
        <div className="two"><button className="btn" onClick={() => edit(p.text)}>Edit</button><button className="btn volt" autoFocus data-focus onClick={() => save(p.actions)}>{saveLabel(p.actions)}</button></div>
        {CREATES.includes(p.actions[0].type) && p.actions[0].type !== 'create_note' && <button className="btn quiet sm" onClick={() => save([{ type: 'create_note', body: p.text }])}>Save as a note instead</button>}
        <Related hits={p.related.length ? p.related : p.actions[0].type === 'create_note' ? [] : textSearch((p.actions[0].title ?? '').split(' ').slice(0, 2).join(' ')).filter((h) => h.score > 0.9)} onOpen={close} />
      </>}
      {p.k === 'answer' && <>{p.text && <p className="card" style={{ background: 'var(--surface-3)' }}>“{p.text}”</p>}<Answered a={p.a} onOpen={close} /><button className="btn" onClick={() => setP({ k: 'idle' })}>Add something else</button></>}
      {p.k === 'idle' && <>
        {!!just.length && <div className="col gap8"><div className="over">Just added</div>{just.map((d, i) => <button key={i} className="card row" style={{ textAlign: 'left' }} onClick={() => { if (d.open) { close(); go(d.open); } }}><span className="tile brand"><Icon name={d.icon} size={18} /></span><span className="grow">{d.text}</span>{d.open && <Icon name="chevron-right" size={18} />}</button>)}</div>}
        <div className="quick">{([['doc', 'Note', newNote], ['scan', 'Scan', () => startNoteWith('scan')], ['pencil', 'Draw', () => startNoteWith('draw')], ['mic', 'Record', () => startNoteWith('record')]] as const).map(([i, l, run]) => <button key={l} onClick={run}><span className="tile" style={{ background: 'var(--surface-2)' }}><Icon name={i} size={19} /></span>{l}</button>)}</div>
        <div className="col gap8"><div className="over">Start from a template</div><div className="chips">{TEMPLATES.map((t) => <button key={t.id} className="chip" title={t.hint} onClick={() => fromTemplate(t)}><Icon name={t.icon as IconName} size={16} />{t.name}</button>)}</div></div>
        <div className="col gap8" style={{ alignItems: 'flex-start' }}><div className="over">Try saying</div>{TRY.map((t) => <button key={t} className="chip line" onClick={() => void send(t)}>{t}</button>)}</div>
        {wide && <div className="keys"><span><span className="kbd">Enter</span>Read it</span><span><span className="kbd">Esc</span>Close</span><span><span className="kbd">{isMac ? '⌘' : 'Ctrl'} J</span>Open anywhere</span></div>}
      </>}
    </Sheet>
  );
}

const iconFor = (a: Action): IconName => ({ create_reminder: 'bell', complete_reminder: 'check', delete_reminder: 'trash', reschedule_reminder: 'clock', create_note: 'doc', append_note: 'doc', add_date: 'gift' } as Record<string, IconName>)[a.type] ?? 'sparkle';
const saveLabel = (as: Action[]) => (as.length > 1 ? `Save all ${as.length}` : ({ create_reminder: 'Save reminder', create_note: 'Save note', append_note: 'Add to note', add_date: 'Save date', complete_reminder: 'Tick it off', delete_reminder: 'Delete', reschedule_reminder: 'Move it' } as Record<string, string>)[as[0].type] ?? 'Save');
function Card({ a }: { a: Action }) {
  const due = a.due_local ? localIsoToUtc(a.due_local, tzNow()) : null;
  const chips = [due && fmtWhen(due, !!a.all_day), a.repeat_freq && describeRepeat({ freq: a.repeat_freq, interval: a.repeat_interval ?? 1, days: a.repeat_days ?? undefined }), a.list_name, a.folder_name, a.priority ? ['', 'Low', 'Medium', 'High'][a.priority] : null, a.flagged && 'Flagged', a.type === 'add_date' && a.date && new Date(`${a.date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(a.know_year ? { year: 'numeric' } : {}) }), a.type === 'add_date' && 'Every year', a.type === 'append_note' && a.target].filter(Boolean) as string[];
  const over = ({ create_reminder: 'Reminder', complete_reminder: 'Tick off', delete_reminder: 'Delete reminder', reschedule_reminder: 'Move reminder', create_note: 'Note', append_note: 'Add to note', add_date: 'Date' } as Record<string, string>)[a.type];
  return <div className="card big"><div className="over row gap8 brandtext"><Icon name={iconFor(a)} size={15} />{over}</div><div className="h3" style={{ marginTop: 8 }}>{a.title || a.target || a.checklist_items?.join(', ') || a.body}</div>{a.title && a.body && <p className="muted" style={{ marginTop: 4, whiteSpace: 'pre-line' }}>{a.body}</p>}{a.title && !!a.checklist_items?.length && <p className="muted" style={{ marginTop: 4 }}>{a.checklist_items.join(', ')}</p>}{!!chips.length && <div className="row gap8 wrap" style={{ marginTop: 12 }}>{chips.map((c) => <span key={c} className="chip sm soft">{c}</span>)}</div>}</div>;
}
function Related({ hits, onOpen }: { hits: Hit[]; onOpen: () => void }) { const list = hits.slice(0, 3); return list.length ? <div className="col gap8"><div className="over">You already have</div>{list.map((h) => <HitRow key={h.kind + h.id} h={h} onOpen={onOpen} />)}</div> : null; }

export function HitRow({ h, onOpen, active }: { h: Hit; onOpen: () => void; active?: boolean }) {
  const s = useStore();
  const n = h.kind === 'note' ? s.notes.find((x) => x.id === h.id) : null, r = h.kind === 'reminder' ? s.reminders.find((x) => x.id === h.id) : null, d = h.kind === 'date' ? s.dates.find((x) => x.id === h.id) : null;
  if (!n && !r && !d) return null;
  const to = n ? `note/${h.id}` : r ? `reminders?open=${h.id}` : `dates/day/${h.id}`;
  const sub = n ? (n.locked ? 'Locked' : snippet(n.plain).slice(0, 90) || noteStamp(n.updated_at)) : r ? [r.completed_at ? 'Done' : dueLabel(r) || 'No date', s.lists.find((l) => l.id === r.list_id)?.name].filter(Boolean).join(' · ') : new Date(`${d!.date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  return <button className="card row hit" data-active={active} style={{ width: '100%', textAlign: 'left', padding: '12px 14px', boxShadow: active ? '0 0 0 1.75px var(--text)' : undefined }} onClick={() => { onOpen(); go(to); }}><span className={`tile paper-${n ? paperOf(n.color) : 'green'}`} style={{ background: n?.color ? 'var(--paper)' : undefined, color: n?.color ? 'var(--on-paper)' : undefined }}><Icon name={n ? (n.locked ? 'lock' : 'doc') : r ? 'bell' : 'gift'} size={18} /></span><span className="grow"><b className="ell" style={{ display: 'block', fontWeight: 500 }}>{n?.title || r?.title || d?.title || 'Untitled'}</b><span className="small muted ell" style={{ display: 'block' }}>{sub}</span></span></button>;
}
function Answered({ a, onOpen }: { a: Answer; onOpen: () => void }) {
  const rem = useStore((s) => s.reminders);
  const none = !a.reminders?.length && !a.notes?.length && !a.lines?.length;
  return <div className="col gap8" onClickCapture={(e) => { if ((e.target as HTMLElement).closest('.rem .t')) setTimeout(onOpen); }}><h3 className="h3">{a.title}</h3>{none && <p className="muted">{a.empty}</p>}{a.reminders?.map((id) => rem.find((r) => r.id === id)).map((r) => r && <Item key={r.id} r={r} />)}{a.notes?.map((id) => <HitRow key={id} h={{ kind: 'note', id, score: 1 }} onOpen={onOpen} />)}{a.lines?.map((l) => <button key={l.text} className="card row" style={{ textAlign: 'left' }} disabled={!l.open} onClick={() => { onOpen(); go(l.open!); }}><span className="tile brand"><Icon name="gift" size={18} /></span><b className="grow" style={{ fontWeight: 500 }}>{l.text}</b><span className="small muted">{l.detail}</span></button>)}</div>;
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
      }} />{q && <IB icon="x" label="Clear" tone="bare" onClick={() => setQ('')} />}</div>{!wide && <button className="btn quiet sm" style={{ paddingInline: 4 }} onClick={close}>Cancel</button>}</div>}>
      <div style={{ minHeight: wide ? 300 : '58dvh', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!q.trim() ? <>
          {!!recents().length && <div className="col gap8"><div className="over">Recent searches</div><div className="chips" style={{ flexWrap: 'wrap' }}>{recents().map((r) => <button key={r} className="chip" onClick={() => setQ(r)}><Icon name="clock" size={15} />{r}</button>)}</div></div>}
          {!!recent.length && <div className="col gap8"><div className="over">Recently edited</div>{recent.map((n) => <HitRow key={n.id} h={{ kind: 'note', id: n.id, score: 1 }} onOpen={close} />)}</div>}
          {!recent.length && <p className="muted center" style={{ margin: 'auto' }}>Notes, reminders and dates you save can be found here.</p>}
        </> : <>
          <div className="chips">{([['all', 'All'], ['note', 'Notes'], ['reminder', 'Reminders'], ['date', 'Dates']] as const).map(([k, l]) => <button key={k} className="chip sm" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
          {a.map((h, i) => <HitRow key={h.id} h={h} onOpen={close} active={wide && i === at} />)}
          {!!b.length && <><div className="over row gap8" style={{ marginTop: 6 }}><Icon name="sparkle" size={14} />Close in meaning</div>{b.map((h, i) => <HitRow key={h.id} h={h} onOpen={close} active={wide && i + a.length === at} />)}</>}
          {!list.length && <div className="empty" style={{ flex: 1 }}><h2 className="h2">Nothing for “{q.trim()}”</h2><p>Try fewer words, or part of a word.{cloud ? '' : ' Sign in to also search by meaning and inside scans.'}</p></div>}
        </>}
      </div>
      {wide && <div className="keys"><span><span className="kbd">↑</span><span className="kbd">↓</span>Move</span><span><span className="kbd">Enter</span>Open</span><span><span className="kbd">Esc</span>Close</span></div>}
    </Sheet>
  );
}
