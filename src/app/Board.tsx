import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Note } from '../../shared/types';
import { createFolder, deleteFolder, go, liveNotes, newNote, openCapture, openSearch, purgeNote, renameFolder, restoreNotes, saveNote, saveSettings, startNoteWith, sync, toast, trashNotes, useStore } from '../lib/store';
import { fileUrl } from '../lib/files';
import { greeting, initials, noteStamp, paperOf, plural, relDay, timeOf, dayDiff } from '../lib/format';
import { confirm, Icon, IB, Link, openMenu, Pane, prompt, Ring, useHold, useWide, type MenuItem } from './ui';
import { Sticker, Wave } from './art';
import { render, isDark, type InkAttrs } from './notes/ink';
import { remindAbout } from './notes/helpers';
import { useDays, useToday } from './data';
import { KindPage, openKinds } from './Kinds';
import { countKinds, noteKind } from '../lib/organize';
import { kindOf } from '../../shared/kinds';
import type { IconName } from './art';

export const firstName = (n: string | null | undefined) => (n ?? '').trim().split(/\s+/)[0] ?? '';

export function Board({ root }: { root?: boolean }) {
  const { path } = useStore((s) => s.route);
  if (root) return <Home />;
  const [, kind, arg] = path;
  if (kind === 'kind') return <KindPage id={arg} />;
  if (kind === 'archive') return <Shelf title="Archive" kind="archive" />;
  if (kind === 'trash') return <Shelf title="Recently Deleted" kind="trash" />;
  return <Home folder={kind === 'folder' ? arg : undefined} tag={kind === 'tag' ? arg : undefined} />;
}

function Home({ folder, tag }: { folder?: string; tag?: string }) {
  const wide = useWide();
  const notes = useStore((s) => s.notes);
  const folders = useStore((s) => s.folders);
  const name = useStore((s) => s.profile.display_name);
  const view = useStore((s) => s.profile.settings.notesView ?? 'grid');
  const loading = useStore((s) => s.firstSync);
  const t = useToday();
  const live = useMemo(() => liveNotes(notes), [notes]);
  const shown = live.filter((n) => (!folder || n.folder_id === folder) && (!tag || n.labels.includes(tag)));
  const { kinds, unsorted } = useMemo(() => countKinds(live), [live]);
  const here = folders.find((f) => f.id === folder);
  const plain = !folder && !tag;
  // On a phone the pin on the card says it, so pinned notes just come first.
  const apart = wide || !plain;
  const pinned = shown.filter((n) => n.pinned && apart), rest = apart ? shown.filter((n) => !n.pinned) : [...shown.filter((n) => n.pinned), ...shown.filter((n) => !n.pinned)];
  const Body = !wide && plain ? Pane : Fragment;
  const setView = (v: 'grid' | 'list') => saveSettings({ notesView: v });

  return (
    <div className="in">
      {!wide && (plain ? <TopBar sub={`${greeting()}${firstName(name) ? `, ${firstName(name)}` : ''}`} title={<>{new Date().toLocaleDateString(undefined, { weekday: 'long' })} <span className="serif">{new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span></>} />
        : <div className="mhead"><IB icon="chevron-left" label="Back to Board" onClick={() => go('board')} /><h1 className="h2 grow ell">{here?.name ?? `#${tag}`}</h1>{here && <IB icon="more" label="Folder options" onClick={(e) => openMenu(e, folderMenu(here.id, here.name))} />}</div>)}
      {plain ? <>
        {wide && <div className="phead"><div><h1 className="h-xl">{greeting()}{firstName(name) ? `, ${firstName(name)}.` : '.'}</h1><p>{t.dueToday ? `${plural(t.dueToday, 'thing')} to do today.` : 'Nothing due today.'}</p></div></div>}
        <Hero wide={wide} t={t} pinned={live.filter((n) => n.pinned).length} />
      </> : wide && <div className="phead"><div><h1 className="h-xl">{here?.name ?? `#${tag}`}</h1><p>{plural(shown.length, 'note')}</p></div>{here && <IB icon="more" label="Folder options" onClick={(e) => openMenu(e, folderMenu(here.id, here.name))} />}</div>}
      {loading && !live.length ? <Skeleton /> : !live.length ? <Body><EmptyBoard /></Body> : <>
        <div className="row gap8">
          <div className="chips grow">
            {plain && <button className="chip" aria-pressed={true}>All <span className="n">{live.length}</span></button>}
            {plain && kinds.map(({ kind, count }) => <button key={kind.id} className={`chip kindc paper-${kind.color}`} onClick={() => go(`board/kind/${kind.id}`)}><Icon name={kind.icon as IconName} size={16} />{kind.label}<span className="n">{count}</span></button>)}
            {plain && !wide && !!kinds.length && unsorted > 0 && <button className="chip" onClick={() => go('board/kind/other')}><Icon name="inbox" size={16} />Not sorted<span className="n">{unsorted}</span></button>}
            {plain && !wide && folders.map((f) => <button key={f.id} className="chip" onClick={() => go(`board/folder/${f.id}`)}><Icon name="folder" size={16} />{f.name}</button>)}
          </div>
          <IB icon={view === 'grid' ? 'list' : 'board'} label={view === 'grid' ? 'Show as a list' : 'Show as cards'} onClick={() => setView(view === 'grid' ? 'list' : 'grid')} />
          {wide && <button className="btn ink" onClick={newNote}><Icon name="plus" size={18} />New note</button>}
        </div>
        <Body>{!!pinned.length && <><h2 className="h3" style={{ padding: '2px 4px 0' }}>Pinned</h2><Cards notes={pinned} list={view === 'list'} /></>}
        {!!rest.length && <>{!!pinned.length && <h2 className="h3" style={{ padding: '6px 4px 0' }}>Notes</h2>}<Cards notes={rest} list={view === 'list'} /></>}
        {!shown.length && <div className="empty"><p>{here ? 'This folder is empty. New notes you add here stay in it.' : 'No notes like that yet.'}</p><button className="btn volt" onClick={newNote}>New note</button></div>}</Body>
      </>}
    </div>
  );
}
export const folderMenu = (id: string, name: string): MenuItem[] => [
  { icon: 'pencil', label: 'Rename', run: async () => { const v = await prompt({ title: 'Rename folder', value: name }); if (v) renameFolder(id, v); } },
  { icon: 'trash', label: 'Delete folder', danger: true, run: async () => { if (await confirm({ title: `Delete ${name}?`, text: 'Its notes stay on your Board.', ok: 'Delete', danger: true })) { deleteFolder(id); go('board'); } } },
];
export const addFolder = async () => { const v = await prompt({ title: 'New folder', placeholder: 'Name', ok: 'Create' }); if (v) go(`board/folder/${createFolder(v).id}`); };

/** The top of every main phone screen: a small line, the title, search and the menu. It never moves. */
export function TopBar({ title, sub }: { title: ReactNode; sub: ReactNode }) {
  const name = useStore((s) => s.profile.display_name ?? s.session?.user.name ?? s.session?.user.email ?? '');
  return (
    <header className="thead">
      <div className="grow"><span className="small muted ell">{sub}</span><h1 className="ell">{title}</h1></div>
      <IB icon="search" label="Search" onClick={openSearch} />
      <button className="avatar" aria-label="Menu" onClick={(e) => openMenu(e, mainMenu())}>{name ? initials(name) : <Icon name="user" />}</button>
    </header>
  );
}
export const mainMenu = (): MenuItem[] => [
  { icon: 'folder', label: 'New folder', run: addFolder }, { icon: 'archive', label: 'Archive', run: () => go('board/archive') }, { icon: 'trash', label: 'Recently Deleted', run: () => go('board/trash') }, 'line',
  { icon: 'calendar', label: 'Calendars', run: () => go('settings/calendars') }, { icon: 'settings', label: 'Settings', run: () => go('settings') }, { icon: 'help', label: 'Help', run: () => go('help') },
];

export function AddBar({ big }: { big?: boolean }) {
  const [v, setV] = useState('');
  const send = () => { openCapture({ text: v }); setV(''); };
  return (
    <form className="addbar" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <input aria-label="Add anything" placeholder={big ? 'Add anything, type or talk' : 'Add anything'} value={v} onChange={(e) => setV(e.target.value)} />
      <IB icon="mic" label="Talk" tone="bare" onClick={() => openCapture({ voice: true })} />
      <button className="ib ink" aria-label="Add"><Icon name={v ? 'arrow-up' : 'plus'} /></button>
    </form>
  );
}

function Hero({ wide, t, pinned }: { wide: boolean; t: ReturnType<typeof useToday>; pinned: number }) {
  const day = useDays()[0];
  const next = t.next;
  const at = next && new Date(next.due_at!);
  const up = next ? (
    <button className="next" onClick={() => go(`reminders?open=${next.id}`)}>
      <span className="over"><span className="dotc" />Up next{dayDiff(at!) ? ` · ${relDay(at!)}` : ''}</span>
      <span><span className="time" style={{ display: 'block' }}>{timeOf(at!)}</span><span className="what">{next.title}</span></span>
      <span className="row"><span className="grow small" style={{ color: '#c5c9be' }}>{t.total ? `${t.done.length} of ${t.total} done today` : 'Nothing due today'}</span><span className="ib volt sm"><Icon name="arrow-right" size={18} /></span></span>
      {t.total > 0 && <span className="segs" aria-hidden="true">{Array.from({ length: Math.min(12, t.total) }, (_, i) => <i key={i} className={i < Math.round((t.done.length / t.total) * Math.min(12, t.total)) ? 'on' : ''} />)}</span>}
    </button>
  ) : (
    <button className="next calm" style={{ minHeight: wide ? 200 : 130 }} onClick={() => (t.dueToday ? go('reminders') : openCapture())}>
      <span className="over"><span className="dotc" />Today</span><span className="h2">{t.overdue.length ? `${plural(t.overdue.length, 'reminder')} overdue.` : t.dueToday ? `${plural(t.dueToday, 'thing')} left today.` : t.done.length ? "That's everything for today." : 'Nothing due today.'}</span><span className="small" style={{ color: '#c5c9be' }}>{t.dueToday ? 'Open Today' : 'Add a reminder and it shows up here.'}</span>
    </button>
  );
  const dateTile = day ? <Link to={day.item.kind === 'mine' ? `dates/day/${day.item.id}` : 'dates'} className="stat volt">{!wide && <Icon name="gift" />}<span className="l">{day.item.title}</span><span><span className="num">{day.days === 0 ? 'Today' : day.days === 1 ? 'Tomorrow' : `${day.days} days`}</span></span></Link>
    : <Link to="dates" className="stat volt">{!wide && <Icon name="gift" />}<span className="l">Dates</span><span className="num" style={{ fontSize: 21, lineHeight: '25px' }}>Add a birthday</span></Link>;
  const pinTile = <Link to="board" className="stat"><span className="row" style={{ justifyContent: 'space-between' }}><span className="l">Pinned</span><Icon name="pin" size={17} /></span><span className="num">{pinned}</span></Link>;
  if (!wide) return <div className="bento">{up}{dateTile}</div>;
  return (
    <div className="hero3">
      {up}
      <div className="prog"><Ring value={t.total ? t.done.length / t.total : 0} size={148} stroke={14}><b className="num" style={{ fontSize: 32, lineHeight: '34px' }}>{t.total ? Math.round((t.done.length / t.total) * 100) : 0}%</b><div className="small muted">done</div></Ring>
        <ul>{([['calendar', t.today.length, 'due today'], ['check', t.done.length, 'done'], ['clock', t.overdue.length, 'overdue']] as const).map(([i, n, l]) => <li key={l}><span className="tile"><Icon name={i} size={16} /></span><b>{n}</b>{l}</li>)}</ul></div>
      <div className="col">{dateTile}<div className="two">{pinTile}<Link to="reminders/done" className="stat"><span className="l">Done this week</span><span className="num">{t.weekDone}</span></Link></div></div>
    </div>
  );
}

// ── Cards ──

export function Cards({ notes, list }: { notes: Note[]; list?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(innerWidth < 900 ? 2 : 3);
  useEffect(() => { const ro = new ResizeObserver(([e]) => { const w = e.contentRect.width; setN(w < 280 ? 1 : w < 640 ? 2 : w < 980 ? 3 : 4); }); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  if (list) return <div ref={box} className="nlist col gap8">{notes.map((x) => <Card key={x.id} n={x} list />)}</div>;
  // Shortest column next, by a rough height, so reading order stays close to the sort order.
  const cols: { h: number; v: Note[] }[] = Array.from({ length: n }, () => ({ h: 0, v: [] }));
  for (const x of notes) {
    const c = cols.reduce((a, b) => (b.h < a.h - 24 ? b : a));
    const p = x.preview;
    c.v.push(x);
    c.h += 78 + (p?.scanThumb ? 104 : 0) + (p?.checklist ? Math.min(4, p.checklist.length) * 26 : Math.min(5, Math.ceil(Math.max(0, x.plain.length - x.title.length) / 28)) * 18) + (p?.ink ? 80 : 0) + (x.locked ? 80 : 0);
  }
  return <div ref={box} className="cols">{cols.map((c, i) => <div key={i}>{c.v.map((x) => <Card key={x.id} n={x} />)}</div>)}</div>;
}

function Card({ n, list }: { n: Note; list?: boolean }) {
  const hold = useHold((p) => openMenu(p, noteMenu(n), true));
  const p = n.preview;
  const body = n.plain.split('\n').slice(1).filter((l) => !(p?.checklist && /^\s*(\[.?\]|-)/.test(l))).join('\n').replace(/\n{2,}/g, '\n').trim();
  const open = () => go(`note/${n.id}`);
  const common = { ...hold, role: 'link' as const, tabIndex: 0, onClick: open, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') open(); if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); openMenu({ x: r.right, y: r.top + 30 }, noteMenu(n), true); } } };
  if (list) return <div className={`note paper-${paperOf(n.color)}`} {...common}><span className="sw">{n.locked ? <Icon name="lock" size={16} /> : p?.scanPages ? <Icon name="scan" size={16} /> : p?.audio ? <Icon name="mic" size={16} /> : p?.checklist ? <Icon name="checklist" size={16} /> : p?.ink ? <Icon name="pencil" size={16} /> : null}</span><div className="grow"><h3 className="ell">{n.title || 'Untitled'}</h3><p>{n.locked ? 'Locked' : p?.checklist ? `${p.checklist.filter((c) => !c.done).map((c) => c.text).join(', ') || 'All done'}` : body || 'No other text'}</p></div>{n.pinned && <span className="pinned"><Icon name="pin" size={16} /></span>}<span className="stamp">{noteStamp(n.updated_at)}</span></div>;
  const items = p?.checklist?.slice(0, 4) ?? [];
  return (
    <div className={`note paper-${paperOf(n.color)}`} {...common}>
      {p?.scanThumb && !n.locked && <Thumb id={p.scanThumb} />}
      <h3>{n.title || 'Untitled'}</h3>
      {n.pinned && <span className="pinned"><Icon name="pin" size={16} /></span>}
      {n.locked ? <div className="lockbox"><Icon name="lock" size={22} />Locked</div> : <>
        {items.map((c, i) => <div key={i} className={`todo ${c.done ? 'done' : ''}`}><i>{c.done && <Icon name="check" size={10} w={3.5} />}</i><span>{c.text || '…'}</span></div>)}
        {(p?.checklistTotal ?? 0) > items.length && <div className="meta" style={{ fontWeight: 500 }}>+{p!.checklistTotal! - items.length} more</div>}
        {body && !p?.scanPages && !(items.length && body.length < 4) && <p>{items.length ? body.split('\n').filter((l) => !items.some((i) => l.includes(i.text))).join('\n') : body}</p>}
        {!!p?.scanPages && <div className="meta"><Icon name="scan" size={16} />{plural(p.scanPages, 'page')}</div>}
        {!!p?.audio && <div className="wave-row"><Wave n={14} /></div>}
        {p?.ink && <InkThumb ink={p.ink as InkAttrs} />}
        {!!p?.attachments && !p.scanThumb && <div className="meta"><Icon name="clip" size={16} />{plural(p.attachments, 'file')}</div>}
      </>}
      <div className="stamp">{[kindOf(noteKind(n))?.label, noteStamp(n.updated_at)].filter(Boolean).join(' · ')}</div>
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
  ...(n.locked ? [] : [{ icon: 'sparkle', label: 'What is this about?', run: () => openKinds(n) } as MenuItem]),
  { icon: 'folder', label: 'Move to folder', run: () => setTimeout(() => openMenu({ x: innerWidth / 2 + 115, y: innerHeight / 3 }, [{ label: 'No folder', checked: !n.folder_id, run: () => saveNote(n.id, { folder_id: null }, true) }, ...useStore.getState().folders.map((f): MenuItem => ({ icon: 'folder', label: f.name, checked: f.id === n.folder_id, run: () => saveNote(n.id, { folder_id: f.id }, true) })), 'line', { icon: 'plus', label: 'New folder', run: async () => { const v = await prompt({ title: 'New folder', placeholder: 'Name', ok: 'Create' }); if (v) saveNote(n.id, { folder_id: createFolder(v).id }, true); } }], true)) },
  { icon: 'archive', label: n.archived ? 'Move back to Board' : 'Archive', run: () => { saveNote(n.id, { archived: !n.archived, pinned: false }, true); toast(n.archived ? 'Back on your Board.' : 'Archived.', { label: 'Undo', run: () => saveNote(n.id, { archived: n.archived, pinned: n.pinned }, true) }); } },
  'line', { icon: 'trash', label: 'Delete', danger: true, run: () => trashNotes([n.id]) },
];

function EmptyBoard() {
  return <div className="empty" style={{ flex: 1, gap: 12, paddingTop: 12 }}><Sticker a="var(--p-lilac)" b="var(--p-yellow)" /><h2 className="h1">Your board is clear.</h2><p>Type or say the first thing on your mind, or start with one of these.</p>
    <div className="quick" style={{ width: '100%', marginTop: 8 }}><button className="volt" onClick={newNote}><Icon name="doc" />New note</button><button onClick={() => startNoteWith('scan')}><Icon name="scan" />Scan</button><button onClick={() => startNoteWith('draw')}><Icon name="pencil" />Draw</button><button onClick={() => startNoteWith('record')}><Icon name="mic" />Record</button></div></div>;
}
const Skeleton = () => <div className="cols" aria-label="Loading your notes">{[0, 1].map((c) => <div key={c}>{[0, 1].map((i) => <div key={i} className="card" style={{ height: 150 + ((c + i) % 2) * 50 }}><div className="sk" style={{ height: 14, width: '70%' }} /><div className="sk" style={{ height: 9, marginTop: 14 }} /><div className="sk" style={{ height: 9, marginTop: 10, width: '55%' }} /></div>)}</div>)}</div>;

// ── Archive and Recently Deleted ──

function Shelf({ title, kind }: { title: string; kind: 'archive' | 'trash' }) {
  const wide = useWide();
  const notes = useStore((s) => s.notes);
  const list = notes.filter((n) => (kind === 'trash' ? !!n.trashed_at : n.archived && !n.trashed_at)).sort((a, b) => (b.trashed_at ?? b.updated_at).localeCompare(a.trashed_at ?? a.updated_at));
  const forever = async (ids: string[]) => { if (await confirm({ title: ids.length > 1 ? `Delete ${plural(ids.length, 'note')} forever?` : 'Delete forever?', text: 'This cannot be undone. Scans and recordings in them go too.', ok: 'Delete', danger: true, icon: 'trash' })) { ids.forEach(purgeNote); void sync(); } };
  return (
    <div className="in" style={{ minHeight: '100%' }}>
      {wide ? <div className="phead"><div><h1 className="h-xl">{title}</h1><p>{kind === 'trash' ? 'Notes stay here for 30 days, then they are gone for good.' : 'Out of the way, still searchable.'}</p></div></div>
        : <><div className="mhead"><IB icon="chevron-left" label="Back" onClick={() => go('board')} /><h1 className="h2 grow">{title}</h1></div><p className="muted" style={{ padding: '0 4px' }}>{kind === 'trash' ? 'Notes stay here for 30 days, then they are gone for good.' : 'Out of the way, still searchable.'}</p></>}
      {!list.length ? <div className="empty" style={{ flex: 1 }}><Sticker badge={kind === 'trash' ? 'trash' : 'archive'} /><h2 className="h2">{kind === 'trash' ? 'Nothing deleted' : 'Nothing archived'}</h2><p>{kind === 'trash' ? 'Deleted notes wait here in case you change your mind.' : 'Archive notes you are done with but want to keep.'}</p></div>
        : kind === 'archive' ? <Cards notes={list} />
        : <>{list.map((n) => <div key={n.id} className="card row"><span className={`tile paper-${paperOf(n.color)}`} style={{ background: 'var(--paper)', color: 'var(--on-paper)', boxShadow: 'inset 0 0 0 1px var(--line)' }}><Icon name={n.locked ? 'lock' : 'doc'} size={18} /></span><button className="grow" style={{ textAlign: 'left' }} onClick={() => go(`note/${n.id}`)}><b className="ell" style={{ display: 'block', fontWeight: 500 }}>{n.title || 'Untitled'}</b><span className="small muted">{plural(Math.max(0, 30 + dayDiff(new Date(n.trashed_at!))), 'day')} left</span></button><button className="chip sm" onClick={() => { restoreNotes([n.id]); toast('Restored.', undefined, 'check'); }}>Restore</button><IB icon="trash" label={`Delete ${n.title} forever`} tone="bare" size="sm" onClick={() => forever([n.id])} /></div>)}
          <div className="two" style={{ marginTop: 'auto', maxWidth: 480 }}><button className="btn" onClick={() => restoreNotes(list.map((n) => n.id))}>Restore all</button><button className="btn danger-soft" onClick={() => forever(list.map((n) => n.id))}>Delete all</button></div></>}
    </div>
  );
}
