import { useMemo, useState } from 'react';
import { useStore, type NotesFilter } from '../../lib/store';
import { Icon } from '../Icon';
import { Empty, MenuButton } from '../ui';
import { noteStamp, NOTE_COLORS } from '../../lib/format';
import type { Note } from '../../../shared/types';

export function notesTitle(f: NotesFilter, folders: { id: string; name: string }[]) {
  if (f.type === 'folder') return folders.find((x) => x.id === f.id)?.name ?? 'Folder';
  if (f.type === 'tag') return `#${f.id}`;
  if (f.type === 'archive') return 'Archive';
  if (f.type === 'trash') return 'Recently Deleted';
  return 'All Notes';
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

export function NotesColumn() {
  const s = useStore();
  const view = s.view.section === 'notes' ? s.view : null;
  const [q, setQ] = useState('');
  const mode = s.profile?.settings.notesView ?? 'list';
  const filter = view?.filter ?? { type: 'all' as const };

  const list = useMemo(() => {
    let items = filterNotes(s.notes, filter);
    const needle = q.trim().toLowerCase();
    if (needle) items = items.filter((n) => `${n.title}\n${n.plain}`.toLowerCase().includes(needle));
    return items.sort((a, b) => (filter.type === 'trash' ? 0 : Number(b.pinned) - Number(a.pinned)) || b.updated_at.localeCompare(a.updated_at));
  }, [s.notes, filter, q]);

  const pinned = list.filter((n) => n.pinned && filter.type !== 'trash');
  const rest = list.filter((n) => !n.pinned || filter.type === 'trash');
  const title = notesTitle(filter, s.folders);
  const dark = document.documentElement.dataset.resolvedTheme === 'dark';

  const newNote = async () => { const n = await s.createNote(); if (n) s.openNote(n.id); };

  const snippet = (n: Note) => {
    if (n.locked) return 'Locked';
    const lines = n.plain.split('\n').map((l) => l.trim()).filter(Boolean);
    return (lines[0] === n.title ? lines.slice(1) : lines).join(' ').slice(0, 140) || 'No additional text';
  };

  const Row = ({ n }: { n: Note }) => mode === 'grid' ? (
    <button className="card" aria-current={s.noteId === n.id} onClick={() => s.openNote(n.id)}
      style={n.color ? { background: NOTE_COLORS[n.color]?.[dark ? 1 : 0], borderColor: 'transparent' } : undefined}>
      <div className="t">{n.locked && <Icon name="lock" size={14} />} {n.title || 'New Note'}</div>
      <div className="b">{n.locked ? 'Locked' : n.plain.split('\n').slice(n.plain.startsWith(n.title) ? 1 : 0).join('\n').slice(0, 400)}</div>
      {n.labels.length > 0 && <div className="labels">{n.labels.slice(0, 4).map((l) => <span key={l} className="label-chip">#{l}</span>)}</div>}
    </button>
  ) : (
    <button className="note-row" aria-current={s.noteId === n.id} onClick={() => s.openNote(n.id)}>
      <div className="t">
        {n.color && <span className="chip-dot" style={{ background: NOTE_COLORS[n.color]?.[0] }} />}
        {n.locked && <Icon name="lock" size={14} />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.title || 'New Note'}</span>
      </div>
      <div className="s"><time>{noteStamp(n.updated_at)}</time>{snippet(n)}</div>
    </button>
  );

  return (
    <section className="column" aria-label={title}>
      <div className="column-head">
        <div className="column-title">
          <button className="icon-btn back" aria-label="Back to folders" onClick={() => s.setPane('nav')}><Icon name="left" /></button>
          <h1>{title}</h1>
          <button className="icon-btn" aria-label={mode === 'grid' ? 'Show as list' : 'Show as gallery'} title={mode === 'grid' ? 'List' : 'Gallery'}
            onClick={() => s.updateSettings({ notesView: mode === 'grid' ? 'list' : 'grid' })}><Icon name={mode === 'grid' ? 'rows' : 'grid'} /></button>
          {filter.type === 'trash'
            ? <MenuButton label="Trash options" items={[{ label: 'Delete all permanently', icon: 'trash', danger: true, run: () => { if (confirm('Permanently delete every note in Recently Deleted? This cannot be undone.')) s.emptyTrash(); } }]} />
            : <button className="icon-btn accent" aria-label="New note" title="New note" onClick={newNote}><Icon name="compose" /></button>}
        </div>
        <label className="search">
          <Icon name="search" size={17} />
          <span className="sr-only">Search notes</span>
          <input type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <div className="column-scroll">
        {filter.type === 'trash' && list.length > 0 && <p className="small faint" style={{ padding: '0 12px' }}>Notes here stay until you delete them. Open one to restore it.</p>}
        {list.length === 0 && (q
          ? <Empty title="No results" body={`Nothing in ${title} matches "${q}". Text inside scans, recordings and handwriting is searched too.`} />
          : filter.type === 'trash' ? <Empty title="Nothing deleted" body="Deleted notes land here." />
          : filter.type === 'archive' ? <Empty title="No archived notes" body="Archive notes you want to keep but not see every day." />
          : <Empty title="No notes yet" body="Write, scan a document, draw, or just tell Keepsake what to remember." action={<button className="btn primary" onClick={newNote}>New note</button>} />)}
        {pinned.length > 0 && <div className="section-label">Pinned</div>}
        <div className={mode === 'grid' ? 'cards' : ''}>{pinned.map((n) => <Row key={n.id} n={n} />)}</div>
        {pinned.length > 0 && rest.length > 0 && <div className="section-label">Notes</div>}
        <div className={mode === 'grid' ? 'cards' : ''}>{rest.map((n) => <Row key={n.id} n={n} />)}</div>
      </div>
    </section>
  );
}

export function NoteDetail() {
  const s = useStore();
  const note = s.notes.find((n) => n.id === s.noteId);
  if (!note) return <section className="detail"><div className="detail-empty">{s.notes.length ? 'Select a note' : ''}</div></section>;
  return (
    <section className="detail" aria-label="Note">
      {note.trashed_at ? (
        <div className="banner" style={{ margin: 12 }}>
          <span style={{ flex: 1 }}>This note is in Recently Deleted.</span>
          <button className="btn" onClick={() => s.restoreNote(note.id)}>Restore</button>
          <button className="btn danger" onClick={() => { if (confirm('Delete this note permanently? This cannot be undone.')) s.purgeNote(note.id); }}>Delete now</button>
        </div>
      ) : null}
      <LazyEditor key={note.id} note={note} />
    </section>
  );
}

import { NoteEditor } from './NoteEditor';
function LazyEditor({ note }: { note: Note }) { return <NoteEditor note={note} />; }
