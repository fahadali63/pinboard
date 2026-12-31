// What people say about one thing in a shared list.
import { useEffect, useRef, useState } from 'react';
import { COMMENT_MAX } from '../../shared/types';
import { addComment, deleteComment, go, sync, toggleReminder, useStore } from '../lib/store';
import { noteStamp } from '../lib/format';
import { Me, Pic } from './avatar';
import { Bar } from './Board';
import { Check, Empty, IB, openMenu, urdu } from './ui';

export function Talk({ id }: { id: string }) {
  const r = useStore((s) => s.reminders.find((x) => x.id === id)), list = useStore((s) => s.lists.find((l) => l.id === r?.list_id));
  const all = useStore((s) => s.comments), me = useStore((s) => s.session?.user.id);
  const [text, setText] = useState(''), end = useRef<HTMLDivElement>(null);
  const said = all.filter((c) => c.reminder_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  useEffect(() => { const box = end.current?.closest('.page, .scroll'); box?.scrollTo({ top: box.scrollHeight }); }, [said.length]);
  // While people are talking, answers should not take half a minute.
  useEffect(() => { void sync(); const t = setInterval(() => { if (document.visibilityState === 'visible') void sync(); }, 8000); return () => clearInterval(t); }, [id]);
  if (!r || !list?.shared || !me) return <div className="in"><Empty icon="chat" title={r ? 'Only in shared lists' : "That isn't here any more"}><p>{r ? 'Share its list and everyone in it can talk about it here.' : 'It may have been deleted or moved.'}</p><button className="btn ink" onClick={() => go('reminders/lists')}>See your lists</button></Empty></div>;
  const who = (x: string) => list.shared!.members.find((m) => m.id === x), done = r.completed_at && r.done_by && (r.done_by === me ? 'done by you' : who(r.done_by) && `done by ${who(r.done_by)!.name}`);
  const send = () => { if (!text.trim()) return; addComment(id, text); setText(''); };
  return <div className="in thin talk"><Bar title={r.title} to={`reminders/list/${list.id}`} />
    <div className="group"><div className="item"><Check on={!!r.completed_at} toggle={() => toggleReminder(r.id)} label={r.completed_at ? 'Mark not done' : 'Complete'} /><button className="tx" style={{ textAlign: 'left' }} onClick={() => go(`reminders/list/${list.id}?open=${r.id}`)}><b lang={urdu(r.title)}>{r.title}</b><span>{[list.name, done].filter(Boolean).join(', ')}</span></button></div></div>
    <ol className="says" aria-live="polite">{said.map((c) => { const mine = c.by === me, m = who(c.by), name = mine ? 'You' : m?.name ?? 'Someone who left'; return <li key={c.id} className={mine ? 'mine' : ''}>{mine ? <Me size={34} /> : <Pic a={m?.avatar} name={name} size={34} />}<div className="say" title={`${name}, ${noteStamp(c.created_at)}`}><span className="sr">{name}: </span><span className="selectable" lang={urdu(c.text)}>{c.text}</span></div>{mine && <IB icon="more" label="Options for your comment" tone="bare" size="sm" onClick={(e) => openMenu(e, [{ icon: 'trash', label: 'Delete', danger: true, run: () => deleteComment(c) }])} />}</li>; })}</ol>
    {!said.length && <p className="muted center">Ask something, or leave a word for the others in {list.name}.</p>}
    <div ref={end} />
    <form className="addbar foot" onSubmit={(e) => { e.preventDefault(); send(); }}><textarea rows={1} aria-label="Say something" placeholder="Say something" maxLength={COMMENT_MAX} value={text} style={{ fieldSizing: 'content', height: 'auto', minHeight: 44, maxHeight: 130 } as React.CSSProperties} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} /><IB icon="send" label="Send" tone="pin" disabled={!text.trim()} onClick={send} /></form>
  </div>;
}
