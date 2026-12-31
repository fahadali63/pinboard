// The Board by meaning: one page per kind, with the notes, reminders and dates that belong to it.
import { useState } from 'react';
import { create } from 'zustand';
import { whenLabel } from '../../shared/dates';
import { KINDS, kindOf, type KindId } from '../../shared/kinds';
import type { Note } from '../../shared/types';
import { groupOf, noteKind, setKind, sortRest } from '../lib/organize';
import { createNote, go, toast, useStore } from '../lib/store';
import { plural } from '../lib/format';
import { Banner, Empty, Head, Icon, Row, Sheet, useWide } from './ui';
import type { IconName } from './art';
import { Pic } from './avatar';
import { Bar, Cards } from './Board';
import { Item } from './Reminders';
import { useDays } from './data';

const useAsk = create<{ id: string | null }>(() => ({ id: null }));
export const openKinds = (n: Note) => setTimeout(() => useAsk.setState({ id: n.id }));
/** "What is this about?", from a note's menu. */
export function AskKind() {
  const { id } = useAsk(), n = useStore((s) => s.notes.find((x) => x.id === id));
  if (!n) return null;
  const close = () => useAsk.setState({ id: null });
  const put = (k: KindId | 'none' | null, text: string) => () => { const old = n.kind ?? null; setKind(n.id, k); close(); toast(text, { label: 'Undo', run: () => setKind(n.id, old as KindId | null) }, 'check'); };
  return <Sheet className="small" title="What is this about?" onClose={close}><div className="kinds" role="group" aria-label="Kinds">{KINDS.map((k) => <button key={k.id} className={`paper-${k.color}`} aria-pressed={noteKind(n) === k.id} onClick={put(k.id, `Now in ${k.label}`)}><Icon name={k.icon as IconName} size={22} />{SHORT[k.id] ?? k.label}</button>)}</div><div className="row gap8"><button className="btn sm" onClick={put(null, 'Pinboard decides again')}>Let Pinboard decide</button><button className="btn sm" onClick={put('none', 'Not sorted any more')}>None</button></div></Sheet>;
}
const SHORT: Partial<Record<KindId, string>> = { travel: 'Places', watch: 'Watch' };

export function KindPage({ id }: { id: string }) {
  const wide = useWide();
  useStore((s) => s.notes); useStore((s) => s.reminders); useStore((s) => s.dates);
  const list = useStore((s) => (s.profile.settings.notesView ?? 'grid') === 'list');
  const cloud = useStore((s) => s.online && !!s.session && !s.expired && !!s.config?.ai);
  const days = useDays();
  const [busy, setBusy] = useState(false);
  const k = kindOf(id);
  const g = groupOf(k ? k.id : null);
  const title = k?.label ?? 'Not sorted';
  const add = () => { const n = createNote({ folder_id: null, kind: k!.id }); go(`note/${n.id}`); };
  const sort = async () => { setBusy(true); try { const n = await sortRest(); toast(n ? `${plural(n, 'note')} sorted.` : 'Nothing more could be placed.', undefined, 'check'); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } };
  const mine = days.filter((d) => g.dates.some((x) => x.id === d.item.id));
  const empty = !g.notes.length && !g.reminders.length && !mine.length;
  return (
    <div className="in"><Bar title={title} to={wide ? 'board' : 'board/places'} sub={k ? `Everything about ${k.label.toLowerCase()}, whatever it's made of.` : `${plural(g.notes.length, 'note')} didn't say what ${g.notes.length === 1 ? "it's" : "they're"} about.`} />
      {!k && !!g.notes.length && (cloud ? <div className="card big col gap12"><h2 className="h-s">Sort these for me</h2><p className="small muted">Sends these notes to Google Gemini once, to work out what they are about. Locked notes are left out.</p><button className="btn ink" disabled={busy} onClick={() => void sort()}>{busy ? <><span className="spin" />Sorting</> : `Put ${Math.min(40, g.notes.length)} away`}</button></div>
        : <Banner tone="info">Hold a note, then “What is this about?”, to put it somewhere.</Banner>)}
      {!!g.reminders.length && <><Head title="To do" /><div className="group">{g.reminders.slice(0, 12).map((r) => <Item key={r.id} r={r} />)}</div>{g.reminders.length > 12 && <span className="small muted">and {g.reminders.length - 12} more in Reminders</span>}</>}
      {!!mine.length && <><Head title="Dates" /><div className="group">{mine.slice(0, 8).map((d) => <Row key={d.item.id} lead={<Pic name={d.item.title} />} title={d.item.title} value={whenLabel(d.days)} end={<></>} to={`dates/day/${d.item.id}`} />)}</div></>}
      {!!g.notes.length && <>{(!!g.reminders.length || !!mine.length) && <Head title="Notes" />}<Cards notes={g.notes} list={list} /></>}
      {empty && <Empty icon={(k?.icon ?? 'check') as IconName} title={k ? `Nothing about ${k.label.toLowerCase()} yet` : 'Everything has a place'}><p>{k ? 'Write a note or share something to Pinboard, and it finds its way here.' : 'New notes are sorted as you write them.'}</p></Empty>}
      {k && <div><button className={`btn ${empty ? 'ink' : ''}`} onClick={add}><Icon name="plus" />New note here</button></div>}
    </div>
  );
}
export type { KindId };
