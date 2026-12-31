import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNews } from '../lib/inbox';
import type { Note } from '../../shared/types';
import { kindOf } from '../../shared/kinds';
import { plannedOn } from '../../shared/habits';
import { back, createFolder, deleteFolder, go, liveNotes, newNote, openCapture, openSearch, purgeNote, renameFolder, restoreNotes, saveNote, saveSettings, sorted, sync, toast, todayYmd, trashNotes, useStore } from '../lib/store';
import { fileUrl } from '../lib/files';
import { countKinds, groupOf, noteKind } from '../lib/organize';
import { dayDiff, longDay, noteStamp, paperOf, plural } from '../lib/format';
import { confirm, Empty, Head, Headline, Icon, IB, Link, openMenu, Pane, prompt, Row, useHold, useTick, useWide, urdu, type MenuItem } from './ui';
import { Wave, type IconName } from './art';
import { Me } from './avatar';
import { Bell } from './Missed';
import { render, isDark, type InkAttrs } from './notes/ink';
import { remindAbout } from './notes/helpers';
import { useDays, useToday } from './data';
import { useHabits } from './Habits';
import { KindPage, openKinds } from './Kinds';

export function Board({ root }: { root?: boolean }) {
  const { path } = useStore((s) => s.route);
  if (root) return <Home />;
  const [, kind, arg] = path;
  if (kind === 'kind') return <KindPage id={arg} />;
  if (kind === 'places') return <Places />;
  if (kind === 'archive') return <Shelf title="Archive" kind="archive" />;
  if (kind === 'trash') return <Shelf title="Recently deleted" kind="trash" />;
  return <Home folder={kind === 'folder' ? arg : undefined} tag={kind === 'tag' ? arg : undefined} />;
}

function Home({ folder, tag }: { folder?: string; tag?: string }) {
  const wide = useWide();
  const notes = useStore((s) => s.notes);
  const folders = useStore((s) => s.folders);
  const list = useStore((s) => s.profile.settings.notesView === 'list');
  const loading = useStore((s) => s.firstSync);
  const [pick, setPick] = useState('all');
  useTick(60e3);
  const live = useMemo(() => liveNotes(notes), [notes]);
  const { kinds } = useMemo(() => countKinds(live), [live]);
  const pins = live.filter((n) => n.pinned).length;
  const here = folders.find((f) => f.id === folder), plain = !folder && !tag;
  // The last note of a kind can go while its chip is on.
  const on = pick === 'pinned' ? (pins ? pick : 'all') : kinds.some((k) => k.kind.id === pick) ? pick : 'all';
  const some = live.filter((n) => (!folder || n.folder_id === folder) && (!tag || n.labels.includes(tag)) && (!plain || on === 'all' || (on === 'pinned' ? n.pinned : noteKind(n) === on)));
  const shown = [...some.filter((n) => n.pinned), ...some.filter((n) => !n.pinned)];
  const wait = loading && !live.length;
  const view = <IB icon={list ? 'board' : 'list'} label={list ? 'Show as cards' : 'Show as a list'} onClick={() => saveSettings({ notesView: list ? 'grid' : 'list' })} />;
  const cards = <Cards notes={shown} list={list} />;
  if (!plain) {
    const name = here?.name ?? `#${tag}`, more = here && <IB icon="more" label="Folder options" tone={wide ? '' : 'bare'} onClick={(e) => openMenu(e, folderMenu(here.id, here.name))} />;
    return <div className="in"><Bar title={name} to={wide ? 'board' : 'board/places'} end={more} sub={plural(shown.length, 'note')} />{shown.length ? cards : <Empty icon={here ? 'folder' : 'tag'} title="Nothing here yet"><p>{here ? 'New notes you write here stay in this folder.' : 'No notes with this tag.'}</p><button className="btn ink" onClick={newNote}>New note</button></Empty>}</div>;
  }
  const [a, b] = wait ? ['Getting', 'your board.'] : live.length ? [plural(live.length, 'thing'), 'on your board.'] : ['Nothing yet', 'on your board.'];
  const chips = !!live.length && <div className="chips grow" role="group" aria-label="Show"><button className="chip" aria-pressed={on === 'all'} onClick={() => setPick('all')}>Everything</button>{pins > 0 && <button className="chip" aria-pressed={on === 'pinned'} onClick={() => setPick('pinned')}>Pinned<span className="n">{pins}</span></button>}
    {kinds.map(({ kind, count }) => <button key={kind.id} className="chip" aria-pressed={on === kind.id} onClick={() => setPick(kind.id)}>{kind.label}<span className="n">{count}</span></button>)}</div>;
  const k = kindOf(on), rest = k ? groupOf(k.id).reminders.length : 0;
  const also = k && rest > 0 && <Link to={`board/kind/${k.id}`} className="group"><span className="item"><span className={`tile paper-${k.color}`}><Icon name={k.icon as IconName} size={21} /></span><span className="tx"><b>{plural(rest, 'reminder')} about this too</b></span><Icon name="chevron-right" size={18} /></span></Link>;
  const body = wait ? <Skeleton /> : live.length ? <>{cards}{also}</> : <Empty big icon="doc" title="An empty board"><p>A good place to start. Write one thing, or share something from another app.</p><button className="btn pin" onClick={newNote}><Icon name="plus" />Write the first one</button><button className="btn" onClick={() => openCapture()}>Start from a template</button></Empty>;
  if (wide) return <div className="in"><WideHead over={longDay()} a={a} b={b} end={<div className="row gap8">{!!live.length && view}<button className="btn ink" onClick={newNote}><Icon name="plus" />New note</button></div>} />{chips && <div className="chips many">{chips.props.children}</div>}{body}</div>;
  return <div className="in"><TopBar title="Board" sub={longDay()} acts={<><SearchButton /><IB icon="menu" label="All places" onClick={() => go('board/places')} /></>} /><Headline a={a} b={b} />{chips}<Pane key={on}>{body}</Pane></div>;
}
export const folderMenu = (id: string, name: string): MenuItem[] => [
  { icon: 'pencil', label: 'Rename', run: async () => { const v = await prompt({ title: 'Rename folder', value: name }); if (v) renameFolder(id, v); } },
  { icon: 'trash', label: 'Delete folder', danger: true, run: async () => { if (await confirm({ title: `Delete ${name}?`, text: 'Its notes stay on your Board.', ok: 'Delete', danger: true })) { deleteFolder(id); go('board'); } } },
];
export const addFolder = async () => { const v = await prompt({ title: 'New folder', placeholder: 'Name', ok: 'Create' }); if (v) go(`board/folder/${createFolder(v).id}`); };

/** The top of every main phone screen: you, where you are, and two things to do. It never moves. */
export function TopBar({ title, sub, acts }: { title: string; sub: ReactNode; acts?: ReactNode }) {
  return <header className="thead"><button className="who" aria-label="Your profile" onClick={() => go('settings/profile')}><Me /></button><div className="grow"><h1 className="ell">{title}</h1><span className="small muted ell">{sub}</span></div><div className="acts">{acts ?? <><SearchButton /><Bell /></>}</div></header>;
}
export const SearchButton = () => <IB icon="search" label="Search" onClick={openSearch} />;
/** The same two parts on a computer, on one line. */
export const WideHead = ({ over, a, b, end }: { over?: ReactNode; a: string; b?: string; end?: ReactNode }) => <div className="phead"><div style={{ minWidth: 0 }}>{over && <span className="over">{over}</span>}<h1 className="h-xl">{a}{b && <span className="q"> {b}</span>}</h1></div>{end}</div>;
/** The top of a page you came to from somewhere else. */
export function Bar({ title, to, end, sub, x }: { title: ReactNode; to: string; end?: ReactNode; sub?: ReactNode; x?: boolean }) {
  const wide = useWide(), out = <IB icon={x ? 'x' : 'chevron-left'} label={x ? 'Close' : 'Back'} tone={wide ? '' : 'bare'} onClick={() => (wide ? go(to) : back(to))} />;
  return wide ? <div className="phead"><div className="row gap16" style={{ minWidth: 0 }}>{out}<div style={{ minWidth: 0 }}><h1 className="h-l ell">{title}</h1>{sub && <p style={{ marginTop: 2 }}>{sub}</p>}</div></div>{end && <div className="row gap8">{end}</div>}</div>
    : <><div className="mbar">{out}<h1 className="h-s ell">{title}</h1>{end ? <span className="row" style={{ gap: 0, marginRight: -12 }}>{end}</span> : <span />}</div>{sub && <p className="muted small" style={{ marginTop: -8 }}>{sub}</p>}</>;
}

/** Everything the bar at the bottom has no room for. */
function Places() {
  const { unread } = useNews();
  const s = useStore(), t = useToday(), days = useDays().filter((d) => d.item.kind === 'mine').length;
  const live = liveNotes(s.notes), { kinds, unsorted } = countKinds(live), tags = [...new Set(live.flatMap((n) => n.labels))].slice(0, 12);
  const today = todayYmd(), habits = useHabits().filter((h) => plannedOn(h.repeat, today) && !h.log?.includes(today)).length;
  const gone = s.notes.filter((n) => n.trashed_at).length, away = s.notes.filter((n) => n.archived && !n.trashed_at).length;
  return <div className="in"><Bar title="All places" to="board" x />
    <div className="stats">{([['board', live.length, 'Notes', 'yellow'], ['reminders', t.open.length, 'Reminders', 'blue'], ['dates', days, 'Dates', 'peach']] as const).map(([to, n, l, c]) => <Link key={l} to={to} className={`stat paper-${c}`}><b className="num">{n}</b><span className="l">{l}</span></Link>)}</div>
    <div className="group"><Row icon="chat" title="Ask Pinboard" to="ask" /><Row icon="inbox" title="Inbox" value={unread || ''} to="inbox" /><Row icon="flag" title="Goals" value={s.goals.length || ''} to="goals" /><Row icon="timer" title="Time" to="time" /><Row icon="activity" title="How it's going" to="progress" /></div>
    {!!kinds.length && <><Head title="What it's about" /><div className="group">{kinds.map(({ kind, count }) => <Row key={kind.id} icon={kind.icon as IconName} paper={kind.color} title={kind.label} sub={plural(count, 'note')} to={`board/kind/${kind.id}`} />)}{unsorted > 0 && <Row icon="tag" paper="white" title="Not sorted" sub={plural(unsorted, 'note')} to="board/kind/other" />}</div></>}
    <Head title="Folders" end={<button className="more" onClick={addFolder}>New folder</button>} />
    <div className="group">{sorted(s.folders).map((f) => <Row key={f.id} icon="folder" title={f.name} value={live.filter((n) => n.folder_id === f.id).length} to={`board/folder/${f.id}`} />)}{!s.folders.length && <button className="item muted" onClick={addFolder}><Icon name="plus" size={22} />Make your first folder</button>}</div>
    {!!tags.length && <div className="chips many">{tags.map((l) => <button key={l} className="chip" onClick={() => go(`board/tag/${encodeURIComponent(l)}`)}>#{l}</button>)}</div>}
    <div className="group"><Row icon="target" title="Habits" sub={habits ? `${habits} left today` : undefined} to="reminders/habits" /><Row icon="archive" title="Archive" value={away || ''} to="board/archive" /><Row icon="trash" title="Recently deleted" value={gone || ''} to="board/trash" /><Row icon="help" title="Help" to="help" /></div>
  </div>;
}

// ── Cards ──

export function Cards({ notes, list }: { notes: Note[]; list?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(innerWidth < 900 ? 2 : 3);
  useEffect(() => { const ro = new ResizeObserver(([e]) => { const w = e.contentRect.width; setN(w < 280 ? 1 : w < 640 ? 2 : w < 980 ? 3 : 4); }); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  if (list) return <div ref={box} className="nlist group">{notes.map((x) => <Card key={x.id} n={x} list />)}</div>;
  // Shortest column next, by a rough height, so reading order stays close to the sort order.
  const cols: { h: number; v: Note[] }[] = Array.from({ length: n }, () => ({ h: 0, v: [] }));
  for (const x of notes) {
    const c = cols.reduce((a, b) => (b.h < a.h - 12 ? b : a));
    const p = x.preview;
    c.v.push(x);
    c.h += 92 + Math.ceil(Math.max(1, x.title.length) / 14) * 26 + (p?.scanThumb ? 100 : 0) + (x.locked ? 0 : Math.min(4, Math.ceil((p?.checklist ? p.checklist.filter((k) => !k.done).map((k) => k.text).join(', ').length : Math.max(0, x.plain.length - x.title.length)) / 24)) * 18) + (p?.ink && !x.locked ? 90 : 0);
  }
  return <div ref={box} className="cols">{cols.map((c, i) => <div key={i}>{c.v.map((x) => <Card key={x.id} n={x} />)}</div>)}</div>;
}

/** The colour someone gave a note, or the colour of what it is about. */
export const slipOf = (n: Note) => (n.color ? paperOf(n.color) : kindOf(noteKind(n))?.color ?? 'white');
function Card({ n, list }: { n: Note; list?: boolean }) {
  const hold = useHold((p) => openMenu(p, noteMenu(n), true));
  const p = n.preview, kind = kindOf(noteKind(n)), left = p?.checklist?.filter((c) => !c.done) ?? [], total = p?.checklistTotal ?? p?.checklist?.length ?? 0;
  const text = n.plain.split('\n').slice(1).filter((l) => !(p?.checklist && /^\s*(\[.?\]|-)/.test(l))).join(' ').replace(/\s+/g, ' ').trim();
  const body = n.locked ? '' : left.length ? left.map((c) => c.text).filter(Boolean).join(', ') : text;
  const done = total ? (p?.checklist && p.checklist.length === total ? `${total - left.length} of ${total} done` : `${total} things`) : '';
  const open = () => go(`note/${n.id}`);
  const common = { ...hold, role: 'link' as const, tabIndex: 0, onClick: open, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') open(); if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); openMenu({ x: r.right, y: r.top + 30 }, noteMenu(n), true); } } };
  const icon: IconName = n.locked ? 'lock' : (kind?.icon as IconName) ?? (p?.scanPages ? 'scan' : p?.audio ? 'mic' : p?.checklist ? 'checklist' : p?.ink ? 'draw' : 'doc');
  const title = n.title || 'Untitled', stamp = noteStamp(n.updated_at);
  if (list) return <div className="note" {...common}><span className={`tile paper-${slipOf(n) === 'white' ? 'none' : slipOf(n)}`}><Icon name={icon} size={21} /></span><span className="tx"><b className="ell" lang={urdu(title)}>{title}</b><span className="ell">{n.locked ? 'Locked' : done || body || stamp}</span></span>{n.pinned && <span className="pinned"><Icon name="pin" size={18} /></span>}<span className="small muted" style={{ whiteSpace: 'nowrap' }}>{stamp}</span></div>;
  return (
    <div className={`note paper-${slipOf(n)}`} {...common}>
      {p?.scanThumb && !n.locked && <Thumb id={p.scanThumb} />}
      <span className="top1"><span className="ell">{n.locked ? 'Locked' : kind?.label ?? (p?.scanPages ? 'Scan' : p?.audio ? 'Recording' : p?.ink ? 'Drawing' : 'Note')}</span>{n.pinned && <i role="img" aria-label="Pinned" />}</span>
      <h3 lang={urdu(title)}>{title}</h3>
      {body && !p?.scanPages && <p lang={urdu(body)}>{body}</p>}
      {!!p?.audio && !n.locked && <Wave n={18} />}
      {p?.ink && !n.locked && <InkThumb ink={p.ink as InkAttrs} />}
      <span className="meta">{n.locked ? <><Icon name="lock" size={15} />{stamp}</> : done || (p?.scanPages ? plural(p.scanPages, 'page') : p?.attachments && !p.scanThumb ? plural(p.attachments, 'file') : stamp)}</span>
    </div>
  );
}
function Thumb({ id }: { id: string }) {
  const [u, setU] = useState<string | null>(null);
  const online = useStore((s) => s.online);
  useEffect(() => { let live = true; fileUrl(id).then((x) => live && setU(x)).catch(() => undefined); return () => { live = false; }; }, [id, online]);
  return u ? <img className="thumb" src={u} alt="" /> : null;
}
function InkThumb({ ink }: { ink: InkAttrs }) {
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (c.current) render(c.current, ink, isDark(), { paper: false }); });
  return <canvas ref={c} style={{ aspectRatio: `${ink.w}/${Math.min(ink.h, ink.w * 0.8)}` }} aria-hidden="true" />;
}
const noteMenu = (n: Note): MenuItem[] => [
  { icon: 'pin', label: n.pinned ? 'Unpin' : 'Pin', run: () => saveNote(n.id, { pinned: !n.pinned }, true) },
  { icon: 'bell', label: 'Remind me about this', run: () => remindAbout(n) },
  ...(n.locked ? [] : [{ icon: 'tag', label: 'What is this about?', run: () => openKinds(n) } as MenuItem]),
  { icon: 'folder', label: 'Move to folder', run: () => setTimeout(() => openMenu({ x: innerWidth / 2 + 115, y: innerHeight / 3 }, [{ label: 'No folder', checked: !n.folder_id, run: () => saveNote(n.id, { folder_id: null }, true) }, ...useStore.getState().folders.map((f): MenuItem => ({ icon: 'folder', label: f.name, checked: f.id === n.folder_id, run: () => saveNote(n.id, { folder_id: f.id }, true) })), 'line', { icon: 'plus', label: 'New folder', run: async () => { const v = await prompt({ title: 'New folder', placeholder: 'Name', ok: 'Create' }); if (v) saveNote(n.id, { folder_id: createFolder(v).id }, true); } }], true)) },
  { icon: 'archive', label: n.archived ? 'Move back to Board' : 'Archive', run: () => { saveNote(n.id, { archived: !n.archived, pinned: false }, true); toast(n.archived ? 'Back on your Board.' : 'Archived.', { label: 'Undo', run: () => saveNote(n.id, { archived: n.archived, pinned: n.pinned }, true) }); } },
  'line', { icon: 'trash', label: 'Delete', danger: true, run: () => trashNotes([n.id]) },
];

const Skeleton = () => <div className="cols" role="status" aria-label="Loading your notes">{[[170, 128, 120], [120, 190, 118]].map((c, i) => <div key={i}>{c.map((h, k) => <div key={k} className="sk" style={{ height: h }} />)}</div>)}</div>;

// ── Archive and Recently Deleted ──

function Shelf({ title, kind }: { title: string; kind: 'archive' | 'trash' }) {
  const wide = useWide();
  const notes = useStore((s) => s.notes);
  const list = notes.filter((n) => (kind === 'trash' ? !!n.trashed_at : n.archived && !n.trashed_at)).sort((a, b) => (b.trashed_at ?? b.updated_at).localeCompare(a.trashed_at ?? a.updated_at));
  const forever = async (ids: string[]) => { if (await confirm({ title: ids.length > 1 ? `Delete ${plural(ids.length, 'note')} for good?` : 'Delete for good?', text: "Nobody can bring them back. Scans and recordings in them go too.", ok: 'Delete', cancel: 'Keep', danger: true, icon: 'trash' })) { ids.forEach(purgeNote); void sync(); } };
  const trash = kind === 'trash';
  return (
    <div className="in"><Bar title={title} to={wide ? 'board' : 'board/places'} sub={trash ? "Notes stay here for 30 days, then they're gone for good." : 'Out of the way, still searchable.'} />
      {!list.length ? <Empty icon={trash ? 'trash' : 'archive'} title={trash ? 'Nothing deleted' : 'Nothing archived'}><p>{trash ? 'Deleted notes wait here in case you change your mind.' : 'Archive notes you are done with but want to keep.'}</p></Empty>
        : !trash ? <Cards notes={list} />
        : <><div className="group">{list.map((n) => { const days = Math.max(0, 30 + dayDiff(new Date(n.trashed_at!))); return <div key={n.id} className="item"><span className={`tile paper-${slipOf(n) === 'white' ? 'none' : slipOf(n)}`}><Icon name={n.locked ? 'lock' : (kindOf(noteKind(n))?.icon as IconName) ?? 'doc'} size={21} /></span><button className="tx" style={{ textAlign: 'left' }} onClick={() => go(`note/${n.id}`)}><b>{n.title || 'Untitled'}</b><span className={days < 4 ? 'dangertext' : ''}>{plural(days, 'day')} left</span></button><button className="chip sm quiet" onClick={() => { restoreNotes([n.id]); toast('Back on your board', undefined, 'check'); }}>Put back</button><IB icon="trash" label={`Delete ${n.title} for good`} tone="bare" size="sm" onClick={() => forever([n.id])} /></div>; })}</div>
          <div className="row gap8 wrap"><button className="btn sm" onClick={() => restoreNotes(list.map((n) => n.id))}>Put all back</button><button className="btn sm danger-soft" onClick={() => forever(list.map((n) => n.id))}>Empty it now</button></div></>}
    </div>
  );
}
