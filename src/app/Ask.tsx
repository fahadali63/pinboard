// Ask about what you keep. Anything it would save is shown first and waits for a yes.
import { useEffect, useRef, useState } from 'react';
import type { Action } from '../../shared/actions';
import { parseCapture } from '../../shared/parse';
import { api, ApiError } from '../lib/api';
import { answer, listNames, runAction } from '../lib/actions';
import { aboutMoney } from '../lib/askmoney';
import { canDictate, dictate } from '../lib/device';
import { deviceWord } from '../lib/platform';
import { textSearch, type Hit } from '../lib/search';
import { go, liveNotes, openCapture, state, toast, todayYmd, tzNow, useStore } from '../lib/store';
import { Bar } from './Board';
import { Got, HitRow } from './Capture';
import { Banner, Icon, IB, Row, Sheet, urdu } from './ui';

type Turn = { q: string; a: string; notes?: string[]; reminders?: string[]; actions?: Action[]; lines?: { text: string; detail: string; open?: string }[]; saved?: string; to?: string; at: number };
const KEY = 'pinboard.asks', TRY = ["What's due this week?", 'Who owes me money?', 'Whose birthday is next?', 'Find my wifi password'];
// Kept on this device only, and removed on signing out.
const askMoney = (q: string) => aboutMoney(q, todayYmd(), state());
const load = (): Turn[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((t) => typeof t?.q === 'string' && typeof t?.a === 'string') : []; } catch { return []; } };
const keep = (t: Turn[]) => { try { localStorage.setItem(KEY, JSON.stringify(t.slice(-40))); } catch { /* ignore */ } };

/** What this device can answer without a connection. */
function here(q: string): Omit<Turn, 'q' | 'at'> {
  const m = askMoney(q);
  if (m) return m;
  const list = parseCapture(q, { tz: tzNow(), defaultTime: state().profile.settings.defaultTime, lists: listNames(), notes: liveNotes(state().notes).map((n) => n.title) });
  const got = list.length === 1 ? answer(list[0]) : null;
  if (got && (got.reminders?.length || got.lines?.length)) return { a: `${got.title}:`, reminders: got.reminders, notes: got.notes, lines: got.lines };
  if (got && list[0].type !== 'search_notes') return { a: got.empty };
  const make = list.filter((a) => !['none', 'create_note', 'query_reminders', 'search_notes', 'upcoming_dates'].includes(a.type));
  if (make.length && !/\?\s*$/.test(q)) return { a: 'Shall I save this?', actions: make };
  const words = q.replace(/[?؟.,!]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !/^(find|where|when|what|which|did|does|the|and|for|was|are|how|much|many|show|tell|about|have|has|with|last|my|kab|kahan|kya|hai|mera|meri)$/i.test(w));
  const hits = new Map<string, Hit>();
  for (const w of [words.join(' '), ...words]) for (const h of w ? textSearch(w) : []) if (!hits.has(h.id)) hits.set(h.id, h);
  const top = [...hits.values()].slice(0, 5), of = (k: Hit['kind']) => top.filter((h) => h.kind === k).map((h) => h.id);
  return top.length ? { a: 'This is what I found:', notes: of('note'), reminders: of('reminder') } : { a: "I couldn't find anything about that on your board." };
}

export function Ask() {
  const [turns, setTurns] = useState<Turn[]>(load), [text, setText] = useState(''), [wait, setWait] = useState<string | null>(null), [old, setOld] = useState(false), [hear, setHear] = useState<(() => void) | null>(null), [slow, setSlow] = useState(false);
  const cloud = useStore((s) => s.online && !!s.session && !s.expired && !!s.config?.ai), signed = useStore((s) => !!s.session), asked = useStore((s) => s.route.query.get('q'));
  const [from, setFrom] = useState(() => { const t = load(); const last = t.at(-1); return last && Date.now() - last.at < 30 * 60e3 ? Math.max(0, t.length - 4) : t.length; });
  const stop = useRef<AbortController | null>(null), end = useRef<HTMLDivElement>(null), first = useRef('');
  const put = (t: Turn[]) => { setTurns(t); keep(t); };
  useEffect(() => () => { stop.current?.abort(); }, []);
  useEffect(() => { const box = end.current?.closest('.page, .scroll'); box?.scrollTo({ top: box.scrollHeight, behavior: 'smooth' }); }, [turns.length, wait]);
  useEffect(() => { if (asked && first.current !== asked) { first.current = asked; go('ask', { replace: true }); void ask(asked); } }, [asked]);

  async function ask(raw: string) {
    const q = raw.trim();
    if (!q || wait) return;
    setText('');
    const say = (a: Omit<Turn, 'q' | 'at'>) => { const t = [...load(), { q, at: Date.now(), ...a }]; put(t); };
    const money = askMoney(q); // money never leaves this device
    if (!cloud || money) { say(money ?? here(q)); return; }
    const c = new AbortController(); stop.current = c;
    setWait(q); setSlow(false);
    const late = setTimeout(() => setSlow(true), 6000);
    try {
      const before = turns.slice(from).filter((t) => !askMoney(t.q)).slice(-4).map((t) => ({ q: t.q, a: t.a }));
      const out = await api<{ answer: string; notes: string[]; reminders: string[]; actions: Action[] }>('/api/ask', { q, tz: tzNow(), before }, { signal: c.signal });
      if (!c.signal.aborted) say({ a: out.answer, notes: out.notes, reminders: out.reminders, actions: out.actions });
    } catch (e) {
      if (c.signal.aborted) { setText(q); return; }
      if ((e as ApiError).code === 'quota') toast(`That's all the smart answers for today. This ${deviceWord} looks by itself until tomorrow.`);
      say(here(q));
    } finally { clearTimeout(late); setWait(null); }
  }
  function talk() {
    if (hear) { hear(); return; }
    let got = '';
    const off = dictate((t) => { got = t; setText(t); }, (err) => { setHear(null); if (got) void ask(got); else if (err === 'not-allowed') toast('Allow the microphone for Pinboard to listen.'); });
    setHear(() => off);
  }
  const save = (i: number) => {
    const done = (turns[i].actions ?? []).map((a) => runAction(a)), ok = done.filter((d) => d.ok);
    const mark = (saved?: string, to?: string) => put(load().map((t, k) => (k === i ? { ...t, saved, to } : t)));
    if (!ok.length) { toast(done[0]?.text || "That didn't work."); return; }
    mark(ok.map((d) => d.text).filter(Boolean).join(' ') || 'Done.', ok[0].open);
    toast('Saved.', ok.some((d) => d.undo) ? { label: 'Undo', run: () => { ok.forEach((d) => d.undo?.()); mark(); } } : undefined, 'check');
  };
  const shown = turns.map((t, i) => [t, i] as const).slice(from);
  return <div className="in thin talk"><Bar title="Ask Pinboard" to="board" end={turns.length > 0 && <IB icon="history" label="Asked before" tone="bare" onClick={() => setOld(true)} />} />
    {!shown.length && !wait && <section className="col gap12" style={{ margin: 'auto 0' }}><h2 className="d-m">Ask about anything you've kept.</h2><p className="lead">{cloud ? 'Notes, reminders, dates and money. Before anything is saved, you see it.' : signed ? `You're offline, so this ${deviceWord} looks through what is on it.` : `This ${deviceWord} looks through what is on it. Sign in for full answers.`}</p></section>}
    <ol className="says" aria-live="polite">{shown.map(([t, i]) => <li key={t.at} className="turn"><div className="say q"><span className="sr">You asked: </span><span lang={urdu(t.q)}>{t.q}</span></div><div className="say a"><p className="selectable" lang={urdu(t.a)}>{t.a}</p>
      {!!t.lines?.length && t.lines.map((l) => <Row key={l.text} title={l.text} value={l.detail} onClick={l.open ? () => go(l.open!) : undefined} />)}
      {t.notes?.map((id) => <HitRow key={id} h={{ kind: 'note', id, score: 1 }} onOpen={() => undefined} />)}
      {t.reminders?.slice(0, 8).map((id) => <HitRow key={id} h={{ kind: 'reminder', id, score: 1 }} onOpen={() => undefined} />)}
      {!!t.actions?.length && (t.saved ? <button className="row small b" onClick={() => t.to && go(t.to)}><Icon name="circle-check" size={20} />{t.saved}</button> : <>{t.actions.map((a, k) => <Got key={k} a={a} on edit={() => openCapture({ text: t.q })} />)}<button className="btn pin sm" onClick={() => save(i)}>{t.actions.length > 1 ? `Yes, all ${t.actions.length}` : 'Yes, do it'}</button></>)}</div></li>)}
      {wait && <li className="turn"><div className="say q">{wait}</div><div className="say a row" role="status"><span className="spin" /><span className="grow muted">{slow ? 'Still reading. One more moment.' : 'Looking through your board'}</span><button className="btn sm" onClick={() => stop.current?.abort()}>Stop</button></div></li>}</ol>
    <div ref={end} />
    <div className="foot col gap8">{!wait && !text && <div className="chips">{TRY.map((x) => <button key={x} className="chip" onClick={() => void ask(x)}>{x}</button>)}</div>}
      <form className="addbar" onSubmit={(e) => { e.preventDefault(); void ask(text); }}><input aria-label="Ask about anything you've kept" placeholder={hear ? 'Listening' : "Ask about anything you've kept"} value={text} maxLength={600} enterKeyHint="send" onChange={(e) => setText(e.target.value)} />{canDictate && <IB icon={hear ? 'stop' : 'mic'} label={hear ? 'Stop listening' : 'Talk'} on={!!hear} onClick={talk} />}<IB icon="arrow-up" label="Ask" tone="pin" disabled={!text.trim() || !!wait} onClick={() => void ask(text)} /></form></div>
    {old && <Sheet className="small" title="Asked before" onClose={() => setOld(false)}><Banner tone="info" icon="lock">Only kept on this {deviceWord}.</Banner><div className="group">{[...turns].reverse().slice(0, 30).map((t) => <Row key={t.at} icon="history" title={t.q} sub={t.a.slice(0, 80)} onClick={() => { setOld(false); void ask(t.q); }} />)}</div><button className="btn danger-soft" onClick={() => { put([]); setFrom(0); setOld(false); }}>Clear all</button></Sheet>}
  </div>;
}
