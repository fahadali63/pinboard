import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type NotesFilter } from '../../lib/store';
import { Icon } from '../Icon';
import { Empty, Menu, MenuButton, useConfirm, type MenuItem } from '../ui';
import { NOTE_COLORS } from '../../lib/format';
import { noteStamp, noteColor, dueLabel, isOverdue } from '../../lib/format';
import { allDayItems, nextOccurrence, daysBetween, resolveDates, whenLabel, milestoneLabel } from '../../../shared/dates';
import { evaluateLines } from '../../lib/math';
import { fileUrl } from '../../lib/supabase';
import { drawStroke, isDark, type Stroke } from './ink';
import type { Note, Reminder } from '../../../shared/types';
import { MenuToggle } from '../MenuToggle';
import { DotRing } from '../DotRing';
import { SnoozeSheet } from '../reminders/Reminders';
import { NoteEditor } from './NoteEditor';
import { ProfileButton } from '../Account';
import { api } from '../../lib/supabase';
import { useCalendarEvents, todaysEvents } from '../../lib/calendar';

export function notesTitle(f: NotesFilter, folders: { id: string; name: string }[]) {
  if (f.type === 'folder') return folders.find((x) => x.id === f.id)?.name ?? 'Folder';
  if (f.type === 'tag') return `#${f.id}`;
  if (f.type === 'archive') return 'Archive';
  if (f.type === 'trash') return 'Recently Deleted';
  return 'Board';
}

export function filterNotes(notes: Note[], f: NotesFilter) {
  return notes.filter((n) => {
    if (f.type === 'trash') return !!n.trashed_at;
    if (n.trashed_at) return false;
    if (f.type === 'archive') return n.archived;
    if (n.archived) return false;
    if (f.type === 'folder') return n.folder_id === f.id;
    if (f.type === 'tag') return n.labels.includes(f.id!);
    return true;
  });
}

type Quick = 'all' | 'pinned' | 'checklists' | 'scans' | 'handwritten';

export function NotesColumn() {
  const s = useStore();
  const view = s.view.section === 'notes' ? s.view : null;
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState<Quick>('all');
  const [menu, setMenu] = useState<{ n: Note; el: HTMLElement } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const mode = s.profile?.settings.notesView ?? 'grid';
  const filter = view?.filter ?? { type: 'all' as const };

  const home = filter.type === 'all';
  const [searching, setSearching] = useState(false);
  useEffect(() => { if (s.searchFocus) { setSearching(true); setTimeout(() => searchRef.current?.focus(), 0); } }, [s.searchFocus]);

  const scoped = useMemo(() => filterNotes(s.notes, filter), [s.notes, filter]);
  const list = useMemo(() => {
    let items = scoped;
    if (quick === 'pinned') items = items.filter((n) => n.pinned);
    if (quick === 'checklists') items = items.filter((n) => n.preview?.checklist?.length);
    if (quick === 'scans') items = items.filter((n) => n.preview?.scanPages);
    if (quick === 'handwritten') items = items.filter((n) => n.preview?.ink);
    const needle = q.trim().toLowerCase();
    if (needle) items = items.filter((n) => `${n.title}\n${n.plain}`.toLowerCase().includes(needle));
    return [...items].sort((a, b) => (filter.type === 'trash' ? 0 : Number(b.pinned) - Number(a.pinned)) || b.updated_at.localeCompare(a.updated_at));
  }, [scoped, quick, q, filter]);

  const count = (k: Quick) => k === 'all' ? scoped.length
    : scoped.filter((n) => k === 'pinned' ? n.pinned : k === 'checklists' ? n.preview?.checklist?.length : k === 'scans' ? n.preview?.scanPages : n.preview?.ink).length;
  const pinned = list.filter((n) => n.pinned && filter.type !== 'trash');
  const rest = list.filter((n) => !n.pinned || filter.type === 'trash');
  const title = notesTitle(filter, s.folders);
  const newNote = async () => { const n = await s.createNote(); if (n) s.openNote(n.id); };
  const reminderFor = (id: string) => s.reminders.find((r) => r.note_id === id && !r.completed_at && r.due_at);

  const Item = ({ n }: { n: Note }) => mode === 'grid'
    ? <NoteCard n={n} current={s.noteId === n.id} onOpen={() => s.openNote(n.id)} due={reminderFor(n.id)} onMenu={filter.type === 'trash' ? undefined : (el) => setMenu({ n, el })} />
    : (
      <button className="note-row" aria-current={s.noteId === n.id} onClick={() => s.openNote(n.id)}>
        <div className="t">
          {n.color && <span className="chip-dot" style={{ background: noteColor(n.color) ?? undefined }} />}
          {n.locked && <Icon name="lock" size={16} />}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.title || 'New note'}</span>
        </div>
        <div className="s"><time>{noteStamp(n.updated_at)}</time>{snippet(n)}</div>
      </button>
    );

  return (
    <main className="column" aria-label={title}>
      <div className="column-head">
        {home && <div className="eyebrow-date">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>}
        <div className="column-title">
          <MenuToggle />
          <h1>{title}</h1>
          {home && <CaptureBar className="head-capture" />}
          {home && <button className="icon-btn" aria-label="Search notes" title="Search" aria-pressed={searching} onClick={() => { setSearching(!searching); if (searching) setQ(''); else setTimeout(() => searchRef.current?.focus(), 0); }}><Icon name="search" /></button>}
          <button className="icon-btn view-toggle" aria-label={mode === 'grid' ? 'Show as list' : 'Show as board'} title={mode === 'grid' ? 'List' : 'Board'}
            onClick={() => s.updateSettings({ notesView: mode === 'grid' ? 'list' : 'grid' })}><Icon name={mode === 'grid' ? 'rows' : 'grid'} /></button>
          {filter.type === 'trash'
            ? <MenuButton label="Recently Deleted options" items={[{ label: 'Delete all now', icon: 'trash', danger: true, run: async () => {
                if (await confirm.confirm(`Delete ${list.length} note${list.length === 1 ? '' : 's'} now?`, 'Delete all notes', 'They are gone for good, with their scans and recordings.')) s.emptyTrash();
              } }]} />
            : !home && <button className="icon-btn on" aria-label="New note" title="New note" onClick={newNote}><Icon name="compose" /></button>}
          {home && <button className="icon-btn home-compose" aria-label="New note" title="New note" onClick={newNote}><Icon name="compose" /></button>}
          {home && <ProfileButton />}
        </div>
        {(!home || searching) && (
          <div className="search-row">
          <label className="search">
            <Icon name="search" size={18} />
            <span className="sr-only">Search notes</span>
            <input ref={searchRef} type="search" placeholder={s.guest ? 'Search notes' : 'Search everything, by words or meaning'} value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { setQ(''); setSearching(false); } }} />
          </label>
          {home && <button className="btn quiet search-cancel" onClick={() => { setQ(''); setSearching(false); }}>Cancel</button>}
          </div>
        )}
        {filter.type !== 'trash' && !home && (
          <div className="chips" role="group" aria-label="Filter notes">
            {(['all', 'pinned', 'checklists', 'scans', 'handwritten'] as Quick[]).map((k) => {
              const c = count(k);
              if (k !== 'all' && !c) return null;
              return (
                <button key={k} className="chip" aria-pressed={quick === k} onClick={() => setQuick(k)}>
                  {{ all: 'All', pinned: 'Pinned', checklists: 'Checklists', scans: 'Scans', handwritten: 'Handwritten' }[k]}
                  <span className="count">{c}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="column-scroll">
        {home && !q && <HomeTop />}
        {home && (
          <div className="chips" role="group" aria-label="Filter notes" style={{ marginBottom: 4 }}>
            {(['all', 'pinned', 'checklists', 'scans', 'handwritten'] as Quick[]).map((k) => {
              const c = count(k);
              if (k !== 'all' && !c) return null;
              return (
                <button key={k} className="chip" aria-pressed={quick === k} onClick={() => setQuick(k)}>
                  {{ all: 'All', pinned: 'Pinned', checklists: 'Checklists', scans: 'Scans', handwritten: 'Handwriting' }[k]}
                  <span className="count">{c}</span>
                </button>
              );
            })}
          </div>
        )}
        {filter.type === 'trash' && list.length > 0 && <p className="trash-intro">Notes stay here for 30 days, then they are gone for good.</p>}
        {list.length === 0 && (q
          ? <Empty title={`No notes contain "${q}"`} body={s.guest ? 'Search covers note text.' : 'Smart matches by meaning appear below.'} />
          : filter.type === 'trash' ? <Empty title="Nothing deleted" body="Notes you delete stay here for 30 days." />
          : filter.type === 'archive' ? <Empty title="No archived notes" body="Archive notes you want to keep but not see every day." />
          : quick !== 'all' ? <Empty title="Nothing here" body="Try another filter." />
          : home && s.syncing ? <BoardSkeleton />
          : home ? <EmptyBoard onNote={newNote} />
          : <Empty title="Nothing here yet" body="Type, talk or scan to add a note." action={<button className="btn primary" onClick={newNote}>New note</button>} />)}
        {pinned.length > 0 && rest.length > 0 && <div className="section-label">Pinned</div>}
        {pinned.length > 0 && <div className={mode === 'grid' ? 'board' : ''}>{pinned.map((n) => <Item key={n.id} n={n} />)}</div>}
        {pinned.length > 0 && rest.length > 0 && <div className="section-label">Notes</div>}
        <div className={mode === 'grid' ? 'board' : ''}>{rest.map((n) => <Item key={n.id} n={n} />)}</div>
        {filter.type === 'trash' && list.length > 0 && (
          <div className="trash-actions">
            <button className="btn big" onClick={async () => { for (const n of list) await s.restoreNote(n.id); s.toast(`Restored ${list.length} ${list.length === 1 ? 'note' : 'notes'}.`); }}>Restore all</button>
            <button className="btn big danger" onClick={async () => {
              if (await confirm.confirm(`Delete ${list.length} note${list.length === 1 ? '' : 's'} now?`, 'Delete', 'They are gone for good, with their scans and recordings.')) s.emptyTrash();
            }}>Delete all</button>
          </div>
        )}
        {q.trim().length >= 3 && !s.guest && <SmartMatches q={q.trim()} exclude={list.map((n) => n.id)} />}
      </div>
      {menu && <Menu anchor={menu.el} onClose={() => setMenu(null)} items={cardMenu(menu.n)} />}
      {confirm.node}
    </main>
  );

  function cardMenu(n: Note): MenuItem[] {
    return [
      { label: n.pinned ? 'Unpin' : 'Pin to top', icon: 'pin', run: () => s.saveNote(n.id, { pinned: !n.pinned }) },
      { label: 'Add reminder', icon: 'bell', run: async () => { const r = await s.createReminder({ title: n.title || 'Note', note_id: n.id, due_at: (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.toISOString(); })() }); if (r) s.openReminder(r.id); } },
      { custom: <div className="swatches" role="group" aria-label="Change colour">{[null, ...NOTE_COLORS].map((c) => <button key={c ?? 'none'} aria-label={c ?? 'No colour'} aria-pressed={n.color === c} style={{ background: c ? `var(--note-${c})` : 'var(--surface-raised)' }} onClick={() => { s.saveNote(n.id, { color: c }); setMenu(null); }} />)}</div> },
      ...(s.folders.length > 1 ? s.folders.filter((f) => f.id !== n.folder_id).map((f) => ({ label: `Move to ${f.name}`, icon: 'folder' as const, run: () => s.saveNote(n.id, { folder_id: f.id }) })) : []),
      { label: 'Share', icon: 'share', run: () => { const text = `${n.title}\n${n.plain}`.trim(); if (navigator.share) navigator.share({ title: n.title, text }).catch(() => undefined); else { navigator.clipboard.writeText(text); s.toast('Copied the note'); } } },
      { sep: true },
      { label: 'Delete', icon: 'trash', danger: true, run: async () => { if (await confirm.confirm(`Delete "${n.title || 'this note'}"?`, 'Delete', 'You can restore it from Recently Deleted for 30 days.')) s.trashNote(n.id); } },
    ];
  }
}

/** The Board with nothing on it yet: pinned cards, a line of help, and three ways to start. */
function EmptyBoard({ onNote }: { onNote: () => void }) {
  const s = useStore();
  return (
    <div className="empty-board">
      <div className="eb-cards" aria-hidden="true"><span className="ec back" /><span className="ec front" /><span className="ec-pin" /></div>
      <h2>Nothing pinned yet</h2>
      <p>Type, talk or scan to add your first note. Or try "remind me to call Ammi at 6".</p>
      <div className="eb-actions">
        <button className="btn" onClick={onNote}><Icon name="text" size={18} />Note</button>
        <button className="btn" onClick={() => s.setCapture(true, { voice: true })}><Icon name="mic" size={18} />Talk</button>
        <button className="btn" onClick={() => s.startNoteWith('scan')}><Icon name="scan" size={18} />Scan</button>
      </div>
    </div>
  );
}

/** Placeholders while the Board loads from the account. */
function BoardSkeleton() {
  return <div className="skeleton-grid" aria-busy="true" aria-label="Loading notes">{Array.from({ length: 6 }, (_, i) => <div key={i} className="sk-card"><i /><i /><i /><i /></div>)}</div>;
}

function snippet(n: Note) {
  if (n.locked) return 'Locked';
  const lines = n.plain.split('\n').map((l) => l.trim()).filter(Boolean);
  return (lines[0] === n.title ? lines.slice(1) : lines).join(' ').slice(0, 140) || 'No additional text';
}

/** A note on the board: typed, checklist, scanned or handwritten (brand NoteCard). */
function NoteCard({ n, current, onOpen, due, onMenu }: { n: Note; current: boolean; onOpen: () => void; due?: { due_at: string | null; all_day: boolean }; onMenu?: (el: HTMLElement) => void }) {
  const press = useRef<{ t: number; fired: boolean } | null>(null);
  const p = n.preview ?? {};
  const lines = n.locked ? [] : n.plain.split('\n').map((l) => l.trim()).filter(Boolean);
  const body = (lines[0] === n.title ? lines.slice(1) : lines).filter((l) => !/^\[( |x)\]/.test(l));
  const math = useMemo(() => {
    if (n.locked) return null;
    const res = evaluateLines(body);
    const i = res.findIndex((r) => r?.kind === 'result');
    return i >= 0 ? { expr: body[i].replace(/=\s*$/, '').trim(), value: (res[i] as { value: string }).value } : null;
  }, [n.plain]);
  const text = body.filter((l) => l !== (math ? `${math.expr} =` : '')).join('\n');
  const tag = n.labels[0];

  return (
    <button className={`note ${n.color ? `c-${n.color}` : ''}`} aria-current={current} aria-haspopup={onMenu ? 'menu' : undefined}
      onClick={() => { if (press.current?.fired) { press.current = null; return; } onOpen(); }}
      onContextMenu={(e) => { if (!onMenu) return; e.preventDefault(); onMenu(e.currentTarget); }}
      onPointerDown={(e) => { if (!onMenu || e.pointerType === 'mouse') return; const el = e.currentTarget; const t = window.setTimeout(() => { press.current = { t: 0, fired: true }; navigator.vibrate?.(10); onMenu(el); }, 500); press.current = { t, fired: false }; }}
      onPointerUp={() => { if (press.current && !press.current.fired) { clearTimeout(press.current.t); press.current = null; } }}
      onPointerMove={(e) => { if (press.current && !press.current.fired && (Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) { clearTimeout(press.current.t); press.current = null; } }}
      onKeyDown={(e) => { if (onMenu && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); onMenu(e.currentTarget); } }}>
      {n.pinned && <span className="pinned" aria-label="Pinned" />}
      <h3 className="note-title">{n.locked && <Icon name="lock" size={18} />}{n.title || 'New note'}</h3>
      {n.locked ? <p className="note-body muted">Locked</p> : <>
        {p.checklist?.length ? (
          <ul className="pb-list">
            {p.checklist.slice(0, 4).map((c, i) => (
              <li key={i}><span className={`box ${c.done ? 'done' : ''}`}>{c.done && <Icon name="check" size={12} strokeWidth={2.5} />}</span><span className={c.done ? 'done-text' : ''}>{c.text || ' '}</span></li>
            ))}
            {(p.checklistTotal ?? 0) > 4 && <li className="footnote muted">{(p.checklistTotal ?? 0) - 4} more</li>}
          </ul>
        ) : p.scanPages ? <ScanThumb path={p.scanThumb} />
          : p.ink ? <InkThumb ink={p.ink} />
          : text ? <p className="note-body">{text}</p> : null}
        {math && <span className="math-pill">{math.expr} = <b>{math.value}</b></span>}
      </>}
      <div className="note-meta">
        {n.trashed_at ? <span>{deletedLabel(n.trashed_at)}</span>
          : due?.due_at ? <><Icon name="clock" />{dueLabel(due)}</>
          : p.scanPages ? <><Icon name="scan" />Scanned · {p.scanPages} {p.scanPages === 1 ? 'page' : 'pages'}</>
          : p.ink ? <><Icon name="pen" />Handwritten</>
          : <span>{noteStamp(n.updated_at)}</span>}
        {(p.attachments ?? 0) + (p.audio ?? 0) > 0 && <><Icon name="clip" />{(p.attachments ?? 0) + (p.audio ?? 0)}</>}
        {tag && <span className="tag">#{tag}</span>}
      </div>
    </button>
  );
}

function ScanThumb({ path }: { path?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let live = true; if (path) fileUrl(path).then((u) => live && setUrl(u)).catch(() => undefined); return () => { live = false; }; }, [path]);
  return (
    <div className="scan-thumb" aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" /> : <div className="scan-lines"><i style={{ width: '60%' }} /><i /><i /><i style={{ width: '80%' }} /><i style={{ width: '40%' }} /></div>}
    </div>
  );
}

function InkThumb({ ink }: { ink: NonNullable<Note['preview']>['ink'] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !ink) return;
    const pts = ink.strokes.flatMap((s) => s.pts.filter((_, i) => i % 3 !== 2));
    if (!pts.length) return;
    const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
    const minX = Math.min(...xs) - 8, minY = Math.min(...ys) - 8, w = Math.max(...xs) - minX + 8, h = Math.max(...ys) - minY + 8;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const cw = c.clientWidth || 200, ch = c.clientHeight || 84;
    c.width = cw * dpr; c.height = ch * dpr;
    const k = Math.min(cw / w, ch / h);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(k * dpr, 0, 0, k * dpr, (-minX * k + (cw - w * k) / 2) * dpr, (-minY * k + (ch - h * k) / 2) * dpr);
    for (const s of ink.strokes) drawStroke(ctx, s as Stroke, isDark());
  }, [ink]);
  return <canvas ref={ref} className="ink-thumb" aria-label="Handwritten sketch" />;
}

export function NoteDetail() {
  const s = useStore();
  const confirm = useConfirm();
  const note = s.notes.find((n) => n.id === s.noteId);
  if (!note) return <section className="detail"><div className="detail-empty">{s.notes.length ? 'Pick a note from the board' : ''}</div></section>;
  return (
    <section className="detail" aria-label="Note">
      {note.trashed_at && (
        <div className="banner" style={{ margin: 12 }}>
          <span style={{ flex: 1 }}>This note is in Recently Deleted.</span>
          <button className="btn sm" onClick={() => s.restoreNote(note.id)}>Restore note</button>
          <button className="btn sm danger" onClick={async () => {
            if (await confirm.confirm(`Delete "${note.title || 'this note'}" now?`, 'Delete note', 'It is gone for good, with its scans and recordings.')) s.purgeNote(note.id);
          }}>Delete now</button>
        </div>
      )}
      <NoteEditor key={note.id} note={note} />
      {confirm.node}
    </section>
  );
}

/** The Board's Capture bar: type and press Enter, or tap the mic. Opens Capture with it. */
function CaptureBar({ className = '' }: { className?: string }) {
  const s = useStore();
  const [text, setText] = useState('');
  return (
    <form className={`capture-bar-inline ${className}`} onSubmit={(e) => { e.preventDefault(); s.setCapture(true, { text }); setText(''); }}>
      <label className="sr-only" htmlFor={`cap-${className}`}>Add anything</label>
      <input id={`cap-${className}`} placeholder="Add anything" value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="send" autoComplete="off" />
      <button type="button" className="cb-btn talk" aria-label="Talk" onClick={() => s.setCapture(true, { voice: true })}><Icon name="mic" size={18} /></button>
      <button type="submit" className="cb-btn send" aria-label={text.trim() ? 'Add' : 'Open Capture'}><Icon name="arrow" size={18} /></button>
    </form>
  );
}

/** Top of the Board on the home view: the Capture bar and the Today cards. */
function HomeTop() {
  const s = useStore();
  const open = s.reminders.filter((r) => !r.completed_at && !r.parent_id && r.due_at);
  const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
  const today = open.filter((r) => new Date(r.due_at!).getTime() <= endOfToday.getTime()).sort((a, b) => a.due_at!.localeCompare(b.due_at!));
  const overdue = today.filter((r) => isOverdue(r));
  const upcoming = today.filter((r) => !isOverdue(r));
  const next = upcoming[0];
  const later = open.filter((r) => new Date(r.due_at!).getTime() > endOfToday.getTime()).sort((a, b) => a.due_at!.localeCompare(b.due_at!))[0];
  const st = resolveDates(s.profile?.settings);
  const t = new Date(); const ymd = { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() };
  const nextDate = allDayItems(s.dates, st).filter((i) => i.kind === 'mine' || i.key)
    .map((i) => ({ i, o: nextOccurrence(i, ymd) })).filter((x) => x.o)
    .sort((a, b) => daysBetween(ymd, a.o!) - daysBetween(ymd, b.o!))[0];

  const time = (iso: string, allDay: boolean) => (allDay ? 'Today' : new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }));
  const goToday = () => s.go({ section: 'reminders', filter: { type: 'today' } });
  const rest = [upcoming.length > 1 ? `${upcoming.length - 1} more today` : '', overdue.length ? `${overdue.length} overdue` : ''].filter(Boolean);
  const { events } = useCalendarEvents();
  const nowMs = Date.now();
  const nextEvent = todaysEvents(events).filter((e) => !e.allDay && new Date(e.end).getTime() > nowMs)[0];
  const eventFirst = nextEvent && (!next || new Date(nextEvent.start).getTime() <= new Date(next.due_at!).getTime());
  const nd = nextDate ? daysBetween(ymd, nextDate.o!) : 0;

  return (
    <div className="home-top">
      {s.guest && (
        <div className="banner warn guest-banner" role="note">
          <Icon name="cloud" />
          <span><b>Not backed up.</b> Notes are saved in this browser only.</span>
          <button className="btn sm primary" onClick={() => s.leaveGuest()}>Sign in</button>
        </div>
      )}
      {!s.online && <div className="banner offline" role="status"><Icon name="alert" /><span>Offline. Changes are saved on this device and sync when you reconnect.</span></div>}

      <HomePhone
        event={eventFirst ? nextEvent : null} next={next ?? null} overdue={overdue} later={later ?? null}
        date={nextDate ? { title: nextDate.i.title, days: nd, on: new Date(nextDate.o!.y, nextDate.o!.m - 1, nextDate.o!.d) } : null}
        openToday={goToday}
      />

      <div className="today-row">
        <div className="today-card wide-card">
          <button className="today-hit" onClick={goToday} aria-label={eventFirst ? `Up next: ${nextEvent.title}` : next ? `Up next: ${next.title}` : 'Open Today'} />
          {eventFirst ? <>
            <span className="today-label accent">{new Date(nextEvent.start).getTime() <= nowMs ? 'Now' : 'Up next'}</span>
            <b className="today-big">{new Date(nextEvent.start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b>
            <span className="today-title">{nextEvent.title}</span>
            <span className="today-foot"><span><span className="cal-dot" style={{ background: nextEvent.color }} />{nextEvent.calendar} · until {new Date(nextEvent.end).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span></span>
          </> : next ? <>
            <span className="today-label accent">Up next</span>
            <b className="today-big">{time(next.due_at!, next.all_day)}</b>
            <span className="today-title">{next.title}</span>
            <span className="today-foot">
              <span className={overdue.length ? 'overdue' : ''}>{rest.join(' · ') || 'Last one today'}</span>
              <button className="rem-check" role="checkbox" aria-checked={false} aria-label={`Mark done: ${next.title}`} onClick={() => s.toggleReminder(next.id)}>
                <Icon name="check" size={14} strokeWidth={2.6} />
              </button>
            </span>
          </> : <>
            <span className={`today-label ${overdue.length ? 'overdue' : 'accent'}`}>{overdue.length ? 'Overdue' : 'Today'}</span>
            <b className="today-big">{overdue.length ? overdue.length : 'Clear'}</b>
            <span className="today-title">{overdue.length ? overdue[0].title : later ? `Next: ${later.title}` : 'Nothing due today'}</span>
            <span className="today-foot">{overdue.length ? 'Tap to catch up' : later ? dueLabel(later) : 'Add one with the bar above'}</span>
          </>}
        </div>
        {nextDate && (
          <div className="today-card">
            <button className="today-hit" onClick={() => s.go({ section: 'days' })} aria-label={`${nextDate.i.title}, ${whenLabel(nd)}`} />
            <span className="today-label">Dates</span>
            <b className="today-big">{nd === 0 ? 'Today' : `${nd} ${nd === 1 ? 'day' : 'days'}`}</b>
            <span className="today-title">{nextDate.i.title}</span>
            <span className="today-foot">{new Date(nextDate.o!.y, nextDate.o!.m - 1, nextDate.o!.d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{milestoneLabel(nextDate.i, nextDate.o!) ? ` · ${milestoneLabel(nextDate.i, nextDate.o!)}` : ''}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** How long until a time, in short words: "in 52 min", "in 3 hr 5 min", "Now". */
function inWords(ms: number) {
  const min = Math.ceil(ms / 60e3);
  if (min <= 0) return 'Now';
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `in ${h} hr ${m} min` : `in ${h} hr`;
}

/** The progress line covers the last two hours before something is due. */
const LEAD_MS = 2 * 60 * 60e3;

/** The Board on a phone: one Up next card, then one line each for overdue and the next date. */
function HomePhone({ event, next, overdue, later, date, openToday }: {
  event: { title: string; start: string } | null; next: Reminder | null; overdue: Reminder[]; later: Reminder | null;
  date: { title: string; days: number; on: Date } | null; openToday: () => void;
}) {
  const s = useStore();
  const [, setNow] = useState(0);
  const [snooze, setSnooze] = useState<Reminder | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20e3); return () => clearInterval(t); }, []);

  const at = event ? new Date(event.start) : next ? new Date(next.due_at!) : null;
  const allDay = !event && !!next?.all_day;
  const left = at ? at.getTime() - Date.now() : 0;
  const progress = at && !allDay && left > 0 && left <= LEAD_MS ? 1 - left / LEAD_MS : null;

  return (
    <div className="home-phone">
      {at ? (
        <section className="upnext" aria-label="Up next">
          <button className="upnext-hit" onClick={openToday} aria-label={`Open Today. Up next: ${event ? event.title : next!.title}`} />
          <div className="upnext-head"><b>{event && left <= 0 ? 'Now' : 'Up next'}</b><span>{allDay ? 'All day' : at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span></div>
          <div className="upnext-big">{allDay ? 'Today' : inWords(left)}</div>
          <div className="upnext-title">{event ? event.title : next!.title}</div>
          {progress !== null && <div className="upnext-bar" aria-hidden="true"><i style={{ transform: `scaleX(${progress})` }} /></div>}
          {!event && next && (
            <div className="upnext-actions">
              <button className="upnext-done" onClick={() => s.toggleReminder(next.id)}><Icon name="check" size={18} strokeWidth={2.4} />Done</button>
              <button onClick={() => setSnooze(next)}><Icon name="clock" size={18} />Snooze</button>
            </div>
          )}
        </section>
      ) : !overdue.length && (
        <button className="home-line" onClick={openToday}>
          <span className="home-line-text"><b>Nothing due today</b>{later && <span>{`Next: ${later.title}`}</span>}</span>
          <Icon name="right" size={18} />
        </button>
      )}
      {overdue.length > 0 && (
        <button className="home-line overdue-line" onClick={openToday}>
          <Icon name="alert" size={18} />
          <b>{overdue.length > 1 ? `${overdue.length} overdue` : 'Overdue'}</b>
          <span className="home-line-title">{overdue[0].title}</span>
          <Icon name="right" size={18} />
        </button>
      )}
      {date && (
        <button className="home-line" onClick={() => s.go({ section: 'days' })}>
          <span className="ring-wrap"><DotRing days={date.days} dots={20} size={36} dot={2} /><b>{date.days}</b></span>
          <span className="home-line-text"><b>{date.title}</b><span>{whenLabel(date.days)} · {date.on.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></span>
          <Icon name="right" size={18} />
        </button>
      )}
      {snooze && <SnoozeSheet r={snooze} onClose={() => setSnooze(null)} />}
    </div>
  );
}

type Match = { kind: 'note' | 'reminder' | 'date'; id: string; title: string; detail: string; score: number };

/** Results found by meaning (Gemini embeddings), shown under the plain text matches. */
function SmartMatches({ q, exclude }: { q: string; exclude: string[] }) {
  const s = useStore();
  const [hits, setHits] = useState<Match[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setHits(null); setErr(null);
    const t = setTimeout(() => {
      api<{ results: Match[] }>('/api/search', { q })
        .then((r) => live && setHits(r.results))
        .catch((e) => live && setErr((e as Error).message));
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const shown = (hits ?? []).filter((h) => !(h.kind === 'note' && exclude.includes(h.id)));
  const icon = { note: 'note', reminder: 'bell', date: 'calendar' } as const;
  const open = (h: Match) => {
    if (h.kind === 'note') s.openNote(h.id);
    else if (h.kind === 'reminder') s.openReminder(h.id);
    else s.go({ section: 'days' });
  };
  return (
    <section className="smart-matches" aria-live="polite" aria-label="Smart matches">
      <div className="section-label">Smart matches<span className="footnote muted">{hits === null && !err ? 'Searching by meaning' : ''}</span></div>
      {err && <p className="footnote muted">{err}</p>}
      {hits && shown.length === 0 && <p className="footnote muted">Nothing else with a similar meaning.</p>}
      {shown.length > 0 && (
        <div className="group match-list">
          {shown.map((h) => (
            <button key={h.kind + h.id} className="match-row" onClick={() => open(h)}>
              <span className="match-ico"><Icon name={icon[h.kind]} size={18} /></span>
              <span className="match-text"><b>{h.title}</b>{h.detail && <span>{h.detail}</span>}</span>
              <span className="match-kind">{{ note: 'Note', reminder: 'Reminder', date: 'Date' }[h.kind]}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function deletedLabel(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  const when = days <= 0 ? 'today' : days === 1 ? 'yesterday' : new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const left = Math.max(0, 30 - days);
  return `Deleted ${when} · ${left} ${left === 1 ? 'day' : 'days'} left`;
}
