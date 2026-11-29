import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { Sheet } from './ui';
import { Icon } from './Icon';
import { api, blobToBase64 } from '../lib/supabase';
import { canDictate, dictate, startRecording } from '../lib/device';
import { guessTimezone } from '../../shared/time';
import { describeRepeat } from '../../shared/recur';
import type { Repeat } from '../../shared/types';

/** Placeholder rotates through real examples so people learn what Capture understands. */
const PLACEHOLDERS = ['Add anything', 'Remind me to call Ali at 5', 'Add milk to groceries', "What's on today?", 'Pay rent on the 1st every month'];
const EXAMPLES = ['Remind me to bring onions tomorrow', 'Add milk, eggs and bread to groceries', 'Pay rent on the 1st every month at 10am', "What's on today?", "Mum's birthday is 4 December", 'Find my notes about the car'];

type Action = {
  type: string; title?: string | null; body?: string | null; checklist_items?: string[] | null; due_local?: string | null; all_day?: boolean | null;
  repeat_freq?: Repeat['freq'] | null; repeat_interval?: number | null; repeat_days?: number[] | null; list_name?: string | null; folder_name?: string | null;
  target?: string | null; date?: string | null; date_type?: string | null; priority?: number | null; flagged?: boolean | null;
};
type Item = { id: number; action: Action; state: 'ready' | 'saving' | 'saved'; reply?: string };
type Msg = { who: 'me' | 'agent' | 'err'; text: string };
type Related = { kind: 'note' | 'reminder' | 'date'; id: string; title: string; detail: string };

/** *bold* in agent replies (*like this*) → <b>, rendered as text nodes, never HTML. */
function rich(text: string): ReactNode[] {
  return text.split(/(\*[^*\n]+\*)/g).map((part, i) => (/^\*[^*]+\*$/.test(part) ? <b key={i}>{part.slice(1, -1)}</b> : part));
}

function fmtLocal(iso?: string | null, allDay?: boolean | null) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T09:00` : iso);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - today.getTime()) / 864e5);
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return allDay ? day : `${day}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

const KIND: Record<string, string> = {
  create_reminder: 'Reminder', create_note: 'Note', append_note: 'Add to note', complete_reminder: 'Mark done',
  delete_reminder: 'Delete reminder', reschedule_reminder: 'Move reminder', add_date: 'Date',
};
const SAVE: Record<string, string> = {
  create_reminder: 'Save reminder', create_note: 'Save note', append_note: 'Add to note', complete_reminder: 'Mark done',
  delete_reminder: 'Delete reminder', reschedule_reminder: 'Move reminder', add_date: 'Save date',
};

export function Capture() {
  const s = useStore();
  const [text, setText] = useState('');
  const [log, setLog] = useState<Msg[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [lists, setLists] = useState<string[]>([]);
  const [related, setRelated] = useState<Related[]>([]);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [ph, setPh] = useState(0);
  const [viaVoice, setViaVoice] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const recRef = useRef<Awaited<ReturnType<typeof startRecording>> | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const tz = s.profile?.timezone ?? guessTimezone();
  const seq = useRef(0);

  useEffect(() => { const t = setInterval(() => setPh((p) => (p + 1) % PLACEHOLDERS.length), 3500); return () => clearInterval(t); }, []);
  useEffect(() => () => { stopRef.current?.(); recRef.current?.cancel(); }, []);
  // Started from the Board's Capture bar: read what was typed, or start listening.
  useEffect(() => {
    const seed = s.captureSeed;
    if (seed?.text?.trim()) understand({ text: seed.text.trim() });
    else if (seed?.voice) mic();
  }, []);

  async function understand(input: { text?: string; audio?: { mime: string; data: string } }, voice = false) {
    if (busy) return;
    setBusy(true);
    setViaVoice(voice);
    setLog([{ who: 'me', text: input.text ?? 'Voice message' }]);
    setItems([]);
    setRelated([]);
    setText('');
    if (s.guest) {
      // No account: no server, so no plain-language reading. Offer the two plain saves instead.
      const t = (input.text ?? '').trim();
      setLog((l) => [...l, { who: 'agent', text: 'Without an account Pinboard saves exactly what you typed. Sign in to have it read dates, lists and repeats for you.' }]);
      if (t) setItems([
        { id: ++seq.current, action: { type: 'create_reminder', title: t }, state: 'ready' },
        { id: ++seq.current, action: { type: 'create_note', title: t.split('\n')[0].slice(0, 80), body: t }, state: 'ready' },
      ]);
      setBusy(false);
      return;
    }
    try {
      const out = await api<{ reply: string; actions: Action[]; lists: string[]; related?: Related[] }>('/api/assist', { ...input, tz });
      setLists(out.lists ?? []);
      setRelated(out.related ?? []);
      if (out.reply) setLog((l) => [...l, { who: 'agent', text: out.reply }]);
      setItems((out.actions ?? []).map((action) => ({ id: ++seq.current, action, state: 'ready' })));
    } catch (e) {
      setLog((l) => [...l, { who: 'err', text: (e as Error).message }]);
    } finally {
      setBusy(false);
      ta.current?.focus();
    }
  }

  async function save(it: Item) {
    setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, state: 'saving' } : x)));
    if (s.guest) {
      const a = it.action;
      const ok = a.type === 'create_reminder'
        ? await s.createReminder({ title: a.title ?? 'Reminder' })
        : await s.createNote({ title: a.title ?? '', plain: a.body ?? '', content: { type: 'doc', content: (a.body ?? '').split('\n').map((line) => ({ type: 'paragraph', ...(line ? { content: [{ type: 'text', text: line }] } : {}) })) } });
      setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, state: ok ? 'saved' : 'ready', reply: a.type === 'create_reminder' ? 'Saved to Reminders.' : 'Saved to your Board.' } : x)));
      return;
    }
    try {
      const out = await api<{ reply: string; created?: { kind: 'note' | 'reminder' | 'date'; id: string }[] }>('/api/assist', { confirm: [it.action], tz, source: viaVoice ? 'voice' : 'app' });
      setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, state: 'saved', reply: out.reply } : x)));
      await s.loadAll();
      const created = out.created ?? [];
      const undo = created.length && it.action.type.startsWith('create') || it.action.type === 'add_date'
        ? { label: 'Undo', run: () => { for (const c of created) { if (c.kind === 'reminder') s.deleteReminder(c.id); else if (c.kind === 'note') s.purgeNote(c.id); else s.deleteDate(c.id); } } }
        : undefined;
      const last = items.filter((x) => x.id !== it.id && x.state !== 'saved').length === 0;
      if (last) { s.setCapture(false); s.toast((out.reply || 'Saved.').replace(/^Done\.\s*/, 'Saved. '), undo); }
    } catch (e) {
      setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, state: 'ready' } : x)));
      s.toast((e as Error).message);
    }
  }

  const edit = (id: number, patch: Partial<Action>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, action: { ...x.action, ...patch } } : x)));

  async function mic() {
    if (listening) {
      stopRef.current?.();
      if (recRef.current) {
        const blob = await recRef.current.stop();
        recRef.current = null;
        setListening(false);
        if (blob.size > 4.2e6) { setLog([{ who: 'err', text: 'That recording is too long. Keep it under two minutes.' }]); return; }
        understand({ audio: { mime: blob.type, data: await blobToBase64(blob) } }, true);
      }
      return;
    }
    if (canDictate) {
      setListening(true);
      let final = '';
      stopRef.current = dictate(
        (t, isFinal) => { setText(t); if (isFinal) final = t; },
        (err) => {
          setListening(false);
          stopRef.current = null;
          if (err && err !== 'no-speech' && err !== 'aborted') setLog([{ who: 'err', text: err === 'not-allowed' ? 'Microphone access is blocked. Allow it in your browser settings.' : `Dictation stopped (${err}). Try again or type it.` }]);
          if (final.trim()) understand({ text: final.trim() }, true);
        },
      );
      return;
    }
    try { recRef.current = await startRecording(); setListening(true); }
    catch { setLog([{ who: 'err', text: 'Microphone access is blocked. Allow it in your browser settings.' }]); }
  }

  const canSend = text.trim().length > 0 && !busy;

  return (
    <Sheet title="Capture" onClose={() => s.setCapture(false)} className="capture">
      <div className="sheet-body">
        <div className={`capture-bar ${listening ? 'is-listening' : ''}`}>
          {listening && <span className="wave" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 90}ms` }} />)}</span>}
          <textarea ref={ta} autoFocus rows={1} value={text} placeholder={listening ? 'Listening' : PLACEHOLDERS[ph]}
            aria-label="Add anything: type or talk in plain words" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (canSend) understand({ text: text.trim() }); } }} />
          <button className={`icon-btn sunken ${listening ? 'live' : ''}`} aria-label={listening ? 'Stop listening' : 'Speak'} aria-pressed={listening} onClick={mic} disabled={busy}>
            <Icon name={listening ? 'stop' : 'mic'} />
          </button>
          <button className="icon-btn on" aria-label="Add" onClick={() => understand({ text: text.trim() })} disabled={!canSend}>
            <Icon name="right" />
          </button>
        </div>

        {log.length === 0 && items.length === 0 && <>
          <div className="capture-tools" role="group" aria-label="Start with">
            <button className="btn sm" onClick={async () => { s.setCapture(false); s.go({ section: 'notes', filter: { type: 'all' } }); const n = await s.createNote(); if (n) s.openNote(n.id); }}><Icon name="compose" size={18} />New note</button>
            <button className="btn sm" onClick={() => s.startNoteWith('scan')}><Icon name="scan" size={18} />Scan</button>
            <button className="btn sm" onClick={() => s.startNoteWith('draw')}><Icon name="pen" size={18} />Draw</button>
            <button className="btn sm" onClick={() => s.startNoteWith('record')}><Icon name="mic" size={18} />Record</button>
          </div>
          <div className="capture-examples">
            {EXAMPLES.map((x) => <button key={x} className="chip" onClick={() => { setText(x); ta.current?.focus(); }}>{x}</button>)}
          </div>
        </>}

        {log.length > 0 && (
          <div className="capture-log" aria-live="polite">
            {log.map((m, i) => <div key={i} className={`msg ${m.who}`}>{m.who === 'agent' ? rich(m.text) : m.text}</div>)}
            {busy && <div className="msg agent muted">Reading that</div>}
          </div>
        )}

        {related.length > 0 && items.some((x) => x.state !== 'saved') && (
          <div className="related" aria-label="Similar items you already have">
            <span className="parse-head">You already have</span>
            {related.map((r) => (
              <button key={r.kind + r.id} className="match-row" onClick={() => { s.setCapture(false); if (r.kind === 'note') { s.go({ section: 'notes', filter: { type: 'all' } }); s.openNote(r.id); } else if (r.kind === 'reminder') s.openReminder(r.id); else s.go({ section: 'days' }); }}>
                <span className="match-ico"><Icon name={r.kind === 'note' ? 'note' : r.kind === 'reminder' ? 'bell' : 'calendar'} size={18} /></span>
                <span className="match-text"><b>{r.title}</b>{r.detail && <span>{r.detail}</span>}</span>
              </button>
            ))}
          </div>
        )}

        {items.map((it) => <Preview key={it.id} it={it} lists={lists} onEdit={(p) => edit(it.id, p)} onSave={() => save(it)} onSkip={() => setItems((xs) => xs.filter((x) => x.id !== it.id))} />)}
      </div>
    </Sheet>
  );
}

/** What Pinboard understood, as editable fields. Nothing is saved until the person taps Save. */
function Preview({ it, lists, onEdit, onSave, onSkip }: { it: Item; lists: string[]; onEdit: (p: Partial<Action>) => void; onSave: () => void; onSkip: () => void }) {
  const a = it.action;
  const [editing, setEditing] = useState(false);
  const repeat = a.repeat_freq ? describeRepeat({ freq: a.repeat_freq, interval: a.repeat_interval ?? 1, days: a.repeat_days ?? undefined }) : null;
  const isRem = a.type === 'create_reminder';
  const kind = isRem && a.list_name && !a.due_local ? 'Checklist item' : KIND[a.type] ?? 'Item';

  return (
    <div className={`parse ${it.state === 'saved' ? 'saved' : ''}`} aria-busy={it.state === 'saving'}>
      {it.state === 'saved' && <span className="pin-drop" aria-hidden="true" />}
      <span className="parse-head">{it.state === 'saved' ? 'Saved' : kind}</span>
      {it.state === 'saved' ? <div className="msg agent" style={{ maxWidth: '100%' }}>{rich(it.reply ?? 'Done.')}</div> : (
        <div className="parse-fields">
          {editing ? <>
            {(a.title !== undefined || isRem || a.type === 'create_note' || a.type === 'add_date') && (
              <label className="pfield"><small>Title</small><input value={a.title ?? ''} onChange={(e) => onEdit({ title: e.target.value })} aria-label="Title" /></label>
            )}
            {(isRem || a.type === 'reschedule_reminder') && (
              <label className="pfield"><Icon name="clock" />
                <input type={a.all_day ? 'date' : 'datetime-local'} value={a.all_day ? (a.due_local ?? '').slice(0, 10) : a.due_local ?? ''} aria-label="When"
                  onChange={(e) => onEdit({ due_local: a.all_day ? `${e.target.value}T09:00` : e.target.value })} />
              </label>
            )}
            {isRem && (
              <label className="pfield"><small>List</small>
                <select value={a.list_name ?? lists[0] ?? ''} onChange={(e) => onEdit({ list_name: e.target.value })} aria-label="List">
                  {[...new Set([...(a.list_name ? [a.list_name] : []), ...lists])].map((l) => <option key={l}>{l}</option>)}
                </select>
              </label>
            )}
            {a.type === 'add_date' && <label className="pfield"><Icon name="calendar" /><input type="date" value={a.date ?? ''} onChange={(e) => onEdit({ date: e.target.value })} aria-label="Date" /></label>}
            {a.checklist_items?.length ? <label className="pfield"><small>Items</small><input value={a.checklist_items.join(', ')} aria-label="Items" onChange={(e) => onEdit({ checklist_items: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></label> : null}
          </> : <>
            {a.title && <span className="pfield">{a.title}</span>}
            {a.target && !a.title && <span className="pfield"><small>{a.type === 'append_note' ? 'Note' : 'Reminder'}</small>{a.target}</span>}
            {a.due_local && <span className="pfield"><Icon name="clock" />{fmtLocal(a.due_local, a.all_day)}</span>}
            {repeat && <span className="pfield"><Icon name="repeat" />{repeat}</span>}
            {isRem && <span className="pfield"><small>List</small>{a.list_name ?? lists[0] ?? 'Reminders'}</span>}
            {a.type === 'add_date' && a.date && <span className="pfield"><Icon name="calendar" />{new Date(`${a.date}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, every year</span>}
            {a.checklist_items?.map((c) => <span key={c} className="pfield"><span className="box" />{c}</span>)}
            {a.type === 'create_note' && a.body && <span className="pfield" style={{ whiteSpace: 'pre-wrap' }}>{a.body.slice(0, 200)}</span>}
            {a.priority ? <span className="pfield">{'!'.repeat(a.priority)} priority</span> : null}
          </>}
        </div>
      )}
      <div className="parse-actions">
        <button className="btn sm quiet" onClick={onSkip}>Skip</button>
        <button className="btn sm quiet" onClick={() => setEditing(!editing)}>{editing ? 'Done editing' : 'Edit'}</button>
        <button className={`btn sm ${a.type === 'delete_reminder' ? 'danger' : 'primary'}`} onClick={onSave} disabled={it.state === 'saving'}>
          {it.state === 'saving' ? 'Saving' : SAVE[a.type] ?? 'Save'}
        </button>
      </div>
    </div>
  );
}
