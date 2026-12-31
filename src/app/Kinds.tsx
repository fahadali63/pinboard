// The Board by meaning: one page per kind, with the notes, reminders and dates that belong to it.
import { useState } from 'react';
import { KINDS, kindOf, type KindId } from '../../shared/kinds';
import type { Note } from '../../shared/types';
import { groupOf, noteKind, setKind, sortRest } from '../lib/organize';
import { createNote, go, toast, useStore } from '../lib/store';
import { plural } from '../lib/format';
import { Banner, Icon, IB, openMenu, Row, useWide, type MenuItem } from './ui';
import { Sticker, type IconName } from './art';
import { Cards } from './Board';
import { Item } from './Reminders';
import { useDays } from './data';

/** "What is this?" in a note's menu. */
export const kindMenu = (n: Note): MenuItem[] => [
  { over: 'What is this about?' },
  ...KINDS.map((k): MenuItem => ({ icon: k.icon as IconName, label: k.label, checked: noteKind(n) === k.id, run: () => { setKind(n.id, k.id); toast(`Now in ${k.label}.`, undefined, 'check'); } })), 'line',
  { icon: 'x', label: 'None of these', checked: n.kind === 'none', run: () => setKind(n.id, 'none') },
  ...(n.kind ? [{ icon: 'sparkle', label: 'Let Pinboard decide', run: () => setKind(n.id, null) } as MenuItem] : []),
];
export const openKinds = (n: Note) => setTimeout(() => openMenu({ x: innerWidth / 2 + 115, y: innerHeight / 6 }, kindMenu(n), true));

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
  const add = () => { const n = createNote({ folder_id: null, kind: k!.id, color: k!.color }); go(`note/${n.id}`); };
  const sort = async () => { setBusy(true); try { const n = await sortRest(); toast(n ? `${plural(n, 'note')} sorted.` : 'Nothing more could be placed.', undefined, 'check'); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } };
  const mine = days.filter((d) => g.dates.some((x) => x.id === d.item.id));
  const empty = !g.notes.length && !g.reminders.length && !mine.length;
  return (
    <div className="in">
      {wide ? <div className="phead"><div><h1 className="h-xl">{title}</h1><p>{k ? `Everything about ${k.label.toLowerCase()}, whatever it is made of.` : 'Notes whose words did not say what they are about.'}</p></div>{k && <button className="btn ink" onClick={add}><Icon name="plus" size={18} />New note</button>}</div>
        : <div className="mhead"><IB icon="chevron-left" label="Back to Board" onClick={() => go('board')} />{k && <span className={`tile paper-${k.color}`} style={{ background: 'var(--paper)', color: 'var(--on-paper)' }}><Icon name={k.icon as IconName} size={19} /></span>}<h1 className="h2 grow ell">{title}</h1>{k && <IB icon="plus" label={`New note in ${title}`} onClick={add} />}</div>}
      {!k && !!g.notes.length && (cloud ? <div className="card big col gap12"><div className="row"><span className="tile brand"><Icon name="sparkle" size={18} /></span><b className="h3">Sort these for me</b></div><p className="small muted">Sends these notes to Google Gemini once, to work out what they are about. Locked notes are left out.</p><button className="btn volt" disabled={busy} onClick={() => void sort()}>{busy ? 'Sorting…' : `Sort ${plural(Math.min(40, g.notes.length), 'note')}`}</button></div>
        : <Banner tone="info">Hold a note, then “What is this about?”, to put it somewhere.</Banner>)}
      {!!g.reminders.length && <><h2 className="h3" style={{ padding: '2px 4px 0' }}>To do</h2><div className="col gap8">{g.reminders.slice(0, 12).map((r) => <Item key={r.id} r={r} />)}</div>{g.reminders.length > 12 && <span className="small muted" style={{ padding: '0 4px' }}>and {g.reminders.length - 12} more in Reminders</span>}</>}
      {!!mine.length && <><h2 className="h3" style={{ padding: '2px 4px 0' }}>Dates</h2><div className="card rows" style={{ paddingBlock: 4 }}>{mine.slice(0, 8).map((d) => <Row key={d.item.id} icon="gift" title={d.item.title} value={d.days === 0 ? 'Today' : d.days === 1 ? 'Tomorrow' : `${d.days} days`} to={`dates/day/${d.item.id}`} />)}</div></>}
      {!!g.notes.length && <>{(!!g.reminders.length || !!mine.length) && <h2 className="h3" style={{ padding: '6px 4px 0' }}>Notes</h2>}<Cards notes={g.notes} list={list} /></>}
      {empty && <div className="empty" style={{ flex: 1, minHeight: 320 }}><Sticker badge={(k?.icon ?? 'check') as IconName} tone="volt" pin={false} /><h2 className="h2">{k ? `Nothing about ${k.label.toLowerCase()} yet` : 'Everything has a place'}</h2><p>{k ? 'Write a note or share something to Pinboard, and it finds its way here.' : 'New notes are sorted as you write them.'}</p>{k && <button className="btn volt" onClick={add}>New note</button>}</div>}
    </div>
  );
}
export type { KindId };
