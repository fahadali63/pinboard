// Something came in from another app. Shows what it is, says where it would go, and saves on a yes.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Doc, DocNode } from '../../shared/types';
import { docToPlain, hashtags, notePreview, textToNodes } from '../../shared/doc';
import { guessKind, KINDS, kindOf, linksIn, type KindId } from '../../shared/kinds';
import { readWhen } from '../../shared/parse';
import { localParts, zonedToUtc } from '../../shared/time';
import { api, blobToBase64, MAX_READ } from '../lib/api';
import { saveFile } from '../lib/files';
import { fmtSize, fmtWhen, plural } from '../lib/format';
import type { Incoming } from '../lib/incoming';
import { createNote, createReminder, deleteReminder, go, liveNotes, purgeNote, saveNote, setState, state, toast, tzNow, useStore } from '../lib/store';
import { Banner, Field, Icon, openMenu, Sheet, Switch } from './ui';
import type { IconName } from './art';

/** Photos from a phone are far bigger than reading them needs. */
async function small(f: File): Promise<Blob | null> {
  if (!f.type.startsWith('image/')) return f.type === 'application/pdf' && f.size <= MAX_READ ? f : null;
  try {
    const b = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
    b.close();
    return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
  } catch { return f.size <= MAX_READ ? f : null; }
}
/** Paragraphs, with web addresses as links. */
const nodes = (text: string): DocNode[] => textToNodes(text).map(function link(n): DocNode {
  if (n.type !== 'text') return n.content ? { ...n, content: n.content.flatMap((c) => (c.type === 'text' ? split(c) : link(c))) } : n;
  return n;
});
const split = (n: DocNode): DocNode[] => (n.text ?? '').split(/(https?:\/\/[^\s<>"')\]]+)/i).filter(Boolean).map((t) => (/^https?:\/\//i.test(t) ? { type: 'text', text: t, marks: [{ type: 'link', attrs: { href: t } }] } : { type: 'text', text: t }));
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

function firstTitle(x: Incoming) {
  if (x.title.trim()) return x.title.trim().slice(0, 120);
  const line = x.text.split('\n').map((l) => l.replace(/https?:\/\/\S+/g, '').trim()).find(Boolean);
  if (line) return line.length > 90 ? `${line.slice(0, 88).replace(/\s+\S*$/, '')}…` : line;
  const url = linksIn(x.text)[0];
  if (url) return `Link from ${host(url)}`;
  const f = x.files[0];
  return f ? (f.type.startsWith('image/') && /^(img|image|photo|pxl|screenshot|\d)/i.test(f.name) ? 'Photo' : f.name.replace(/\.[a-z0-9]{2,5}$/i, '')) : 'Shared';
}
/** A day or time said in a short message, such as "dinner tomorrow at 8". */
function saysWhen(text: string): { at: Date; allDay: boolean } | null {
  if (text.length > 400) return null;
  const tz = tzNow(), w = readWhen(text.replace(/https?:\/\/\S+/g, ' '), tz);
  if (!w.ymd && !w.time) return null;
  const d = w.ymd ?? localParts(new Date(), tz);
  const [h, m] = (state().profile.settings.defaultTime ?? '09:00').split(':').map(Number);
  const at = zonedToUtc(d.y, d.m, d.d, w.time?.hh ?? h, w.time?.mm ?? m, tz);
  return at.getTime() > Date.now() ? { at, allDay: !w.time } : null;
}

export function ShareIn({ x }: { x: Incoming }) {
  const cloud = useStore((s) => s.online && !!s.session && !s.expired && !!s.config?.ai);
  const body = useMemo(() => [x.title, x.text].filter(Boolean).join('\n'), [x]);
  const [title, setTitle] = useState(() => firstTitle(x));
  const [kind, setKind] = useState<KindId | null>(() => guessKind(body || x.files.map((f) => f.name.replace(/[_-]/g, ' ')).join('\n')));
  const [when, setWhen] = useState(() => saysWhen(body));
  const [remind, setRemind] = useState(!!when);
  const [read, setRead] = useState('');
  const [busy, setBusy] = useState<'read' | 'save' | null>(null);
  const [couldNot, setCouldNot] = useState(false);
  const mine = useRef({ title: false, kind: false }); // what the person changed is not changed back
  const [pics, setPics] = useState<(string | null)[]>([]);
  useEffect(() => { const u = x.files.map((f) => (f.type.startsWith('image/') ? URL.createObjectURL(f) : null)); setPics(u); return () => u.forEach((y) => y && URL.revokeObjectURL(y)); }, [x]);
  const close = () => setState({ incoming: null });

  // A photo says nothing by its name. With an account, Gemini reads the first one.
  useEffect(() => {
    const f = x.files.find((y) => y.type.startsWith('image/') || y.type === 'application/pdf');
    if (!f || !cloud) return;
    let live = true;
    setBusy('read');
    void (async () => {
      try {
        const b = await small(f);
        if (!b || b.size > MAX_READ) return;
        const o = await api<{ title: string; text: string; kind: KindId | null; due: string | null }>('/api/vision', { mode: 'understand', data: await blobToBase64(b), mime: b.type || f.type, hint: body });
        if (!live) return;
        setRead(o.text);
        if (o.title && !mine.current.title && !x.title.trim() && !x.text.trim()) setTitle(o.title);
        const k = o.kind ?? guessKind(`${o.title}\n${o.text}`);
        if (k && !mine.current.kind) setKind(k);
        if (o.due) {
          const [y, m, d] = o.due.split('-').map(Number), [h, mi] = (state().profile.settings.defaultTime ?? '09:00').split(':').map(Number);
          const at = zonedToUtc(y, m, d, h, mi, tzNow());
          if (at.getTime() > Date.now()) { setWhen({ at, allDay: true }); setRemind(true); }
        }
      } catch { if (live) setCouldNot(true); } finally { if (live) setBusy(null); }
    })();
    return () => { live = false; };
  }, []);

  async function media(): Promise<{ list: DocNode[]; ids: string[] }> {
    const list: DocNode[] = [], ids: string[] = [];
    for (const [i, f] of x.files.entries()) {
      const k = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'audio' : 'file';
      const s = await saveFile(f, f.name, k);
      ids.push(s.id);
      list.push({ type: 'media', attrs: { path: s.id, kind: k, name: f.name, mime: s.mime, size: f.size, ...(i === 0 && read ? { text: read } : {}) } });
    }
    return { list, ids };
  }
  const words = () => { const t = x.text.trim(); return t === title.trim() ? '' : t; };
  async function save(into?: string) {
    setBusy('save');
    try {
      const { list, ids } = await media();
      const name = title.trim() || 'Shared';
      const to = into ? state().notes.find((n) => n.id === into) : undefined;
      let noteId: string, undo: () => void;
      if (to) {
        const add = [...(name === firstTitle(x) && !x.title && x.text ? [] : [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: name }] }]), ...(x.text.trim() ? nodes(x.text.trim()) : []), ...list];
        const doc: Doc = { type: 'doc', content: [...(to.content?.content ?? []), ...add] };
        const plain = docToPlain(doc);
        saveNote(to.id, { content: doc, plain, labels: hashtags(plain), preview: notePreview(doc), files: [...new Set([...(to.files ?? []), ...ids])] });
        noteId = to.id; undo = () => saveNote(to.id, { content: to.content, plain: to.plain, labels: to.labels, preview: to.preview, files: to.files });
      } else {
        const doc: Doc = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: name }] }, ...(words() ? nodes(words()) : []), ...list] };
        const plain = docToPlain(doc);
        const n = createNote({ folder_id: null, title: name, content: doc, plain, labels: hashtags(plain), preview: notePreview(doc), files: ids, kind: kind ?? (mine.current.kind ? 'none' : null), color: kindOf(kind)?.color ?? null });
        noteId = n.id; undo = () => purgeNote(n.id);
      }
      const r = remind && when ? createReminder({ title: name, due_at: when.at.toISOString(), all_day: when.allDay, note_id: noteId, url: linksIn(x.text)[0] ?? null }) : null;
      close();
      toast(`${to ? `Added to ${to.title || 'your note'}` : kind ? `Saved in ${kindOf(kind)!.label}` : 'Saved to your Board'}${r ? ', with a reminder' : ''}.`, { label: 'Undo', run: () => { undo(); if (r) deleteReminder(r.id); } }, 'check');
      if (!to) go(kind ? `board/kind/${kind}` : 'board');
    } catch (e) { setBusy(null); toast((e as Error).message); }
  }
  const pickNote = (e: React.MouseEvent) => {
    const list = liveNotes(state().notes).filter((n) => !n.locked).slice(0, 8);
    if (!list.length) { toast('There is no note to add it to yet.'); return; }
    openMenu(e, list.map((n) => ({ icon: 'doc', label: (n.title || 'Untitled').slice(0, 34), run: () => void save(n.id) })), true);
  };
  const url = linksIn(x.text)[0];
  return (
    <Sheet onClose={close} title="Save to Pinboard" className="high">
      {!!x.files.length && <div className="incoming">{x.files.map((f, i) => (pics[i] ? <img key={i} src={pics[i]!} alt={f.name} /> : <span key={i} className="card row"><span className="tile"><Icon name={f.type.startsWith('audio/') ? 'mic' : 'doc'} size={18} /></span><span className="grow" style={{ minWidth: 0 }}><b className="ell" style={{ display: 'block', fontWeight: 500 }}>{f.name}</b><span className="small muted">{fmtSize(f.size)}</span></span></span>))}</div>}
      {!!x.skipped && <Banner tone="warn">{plural(x.skipped, 'file')} left out. Files can be up to 25 MB, ten at a time.</Banner>}
      {!!x.text.trim() && <div className="card selectable" style={{ maxHeight: 132, overflow: 'auto', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{url && <span className="small muted row gap8" style={{ marginBottom: 4 }}><Icon name="link" size={14} />{host(url)}</span>}{x.text.trim().slice(0, 1200)}</div>}
      <Field label="Name">{(id) => <input id={id} className="input" value={title} maxLength={120} onChange={(e) => { mine.current.title = true; setTitle(e.target.value); }} />}</Field>
      <div className="col gap8" role="group" aria-label="What is it?">
        <div className="sect"><span className="over">{kind ? `About ${kindOf(kind)!.one}` : 'What is it?'}</span>{busy === 'read' && <span className="small muted row gap8" role="status"><span className="spin" style={{ width: 14, height: 14 }} />Reading it</span>}</div>
        <div className="chips" style={{ flexWrap: 'wrap' }}>{KINDS.map((k) => <button key={k.id} className="chip sm" aria-pressed={kind === k.id} onClick={() => { mine.current.kind = true; setKind(kind === k.id ? null : k.id); }}><Icon name={k.icon as IconName} size={15} />{k.label}</button>)}</div>
        {!kind && !busy && <p className="hint">{couldNot ? "Couldn't read the picture this time. " : x.files.length && !cloud && !body ? 'Sign in and Pinboard can read photos for you. ' : ''}Pick one, or leave it and it goes on your Board.</p>}
      </div>
      {when && <div className="card item" style={{ minHeight: 0, padding: '12px 16px' }}><span className="tile brand"><Icon name="bell" size={18} /></span><span className="tx"><b>Remind me too</b><span>{fmtWhen(when.at, when.allDay)}</span></span><Switch on={remind} set={setRemind} label="Remind me too" /></div>}
      <div className="two"><button className="btn" disabled={busy === 'save'} onClick={pickNote}>Add to a note</button><button className="btn volt" data-focus disabled={busy === 'save'} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : 'Save'}</button></div>
    </Sheet>
  );
}
