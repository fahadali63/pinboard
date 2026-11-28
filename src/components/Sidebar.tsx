import { useMemo, useState } from 'react';
import { useStore, type View } from '../lib/store';
import { Icon, type IconName } from './Icon';
import { MenuButton, usePrompt } from './ui';
import { filterNotes } from './notes/NotesColumn';
import { remCounts } from './reminders/Reminders';
import { LIST_COLORS } from '../lib/format';

const ADMIN = (import.meta.env.VITE_ADMIN_EMAIL as string | undefined)?.toLowerCase().split(',').map((x) => x.trim()) ?? [];

export function Sidebar() {
  const s = useStore();
  const prompt = usePrompt();
  const [renaming, setRenaming] = useState<string | null>(null);
  const v = s.view;
  const counts = useMemo(() => remCounts(s.reminders), [s.reminders]);
  const tags = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of s.notes) if (!n.trashed_at) for (const l of n.labels) m.set(l, (m.get(l) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [s.notes]);
  const isAdmin = !!s.session?.user.email && ADMIN.includes(s.session.user.email.toLowerCase());

  const go = (view: View) => { s.go(view); s.setPane('list'); };
  const cur = (test: boolean) => (test ? 'page' : undefined);
  const nf = v.section === 'notes' ? v.filter : null;
  const rf = v.section === 'reminders' ? v.filter : null;

  const Item = ({ icon, label, count, active, onClick, swatch }: { icon?: IconName; label: string; count?: number; active: boolean; onClick: () => void; swatch?: string }) => (
    <button className="nav-item" aria-current={cur(active)} onClick={onClick}>
      {swatch ? <span className="swatch" style={{ background: swatch }} /> : icon && <Icon name={icon} size={19} />}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      {count !== undefined && count > 0 && <span className="count">{count}</span>}
    </button>
  );

  const Smart = ({ type, label, color, icon }: { type: 'today' | 'scheduled' | 'all' | 'flagged' | 'completed'; label: string; color: string; icon: IconName }) => (
    <button className="smart" aria-current={cur(rf?.type === type)} onClick={() => go({ section: 'reminders', filter: { type } })}>
      <span className="dot" style={{ background: color }}><Icon name={icon} size={15} strokeWidth={2.2} /></span>
      <b>{type === 'completed' ? '' : counts[type]}</b>
      <span>{label}</span>
    </button>
  );

  return (
    <nav className="sidebar" aria-label="Keepsake">
      <div className="brand"><Icon name="heart" size={22} /> Keepsake</div>
      <div className="sidebar-scroll">
        <div className="nav-group">
          <div className="smart-grid">
            <Smart type="today" label="Today" color="#3e7bfa" icon="calendar" />
            <Smart type="scheduled" label="Scheduled" color="#e5484d" icon="clock" />
            <Smart type="all" label="All" color="#4b4944" icon="inbox" />
            <Smart type="flagged" label="Flagged" color="#f76b15" icon="flag" />
          </div>
          <Item icon="check" label="Completed" active={rf?.type === 'completed'} onClick={() => go({ section: 'reminders', filter: { type: 'completed' } })} />
        </div>

        <div className="nav-group">
          <div className="nav-label">My Lists
            <button aria-label="New list" title="New list" onClick={async () => { const n = await prompt.ask('New list', '', { placeholder: 'Groceries' }); if (n?.trim()) { const l = await s.createList(n.trim(), Object.keys(LIST_COLORS)[s.lists.length % 11]); if (l) go({ section: 'reminders', filter: { type: 'list', id: l.id } }); } }}><Icon name="plus" size={16} /></button>
          </div>
          {s.lists.map((l) => (
            <Item key={l.id} label={l.name} swatch={LIST_COLORS[l.color] ?? LIST_COLORS.blue} active={rf?.type === 'list' && rf.id === l.id}
              count={s.reminders.filter((r) => r.list_id === l.id && !r.completed_at && !r.parent_id).length}
              onClick={() => go({ section: 'reminders', filter: { type: 'list', id: l.id } })} />
          ))}
        </div>

        <div className="nav-group">
          <div className="nav-label">Notes
            <button aria-label="New folder" title="New folder" onClick={async () => { const n = await prompt.ask('New folder', '', { placeholder: 'Recipes' }); if (n?.trim()) { const f = await s.createFolder(n.trim()); if (f) go({ section: 'notes', filter: { type: 'folder', id: f.id } }); } }}><Icon name="plus" size={16} /></button>
          </div>
          <Item icon="note" label="All Notes" count={filterNotes(s.notes, { type: 'all' }).length} active={nf?.type === 'all'} onClick={() => go({ section: 'notes', filter: { type: 'all' } })} />
          {s.folders.map((f) => renaming === f.id ? (
            <div className="nav-item" key={f.id}><Icon name="folder" size={19} />
              <input autoFocus defaultValue={f.name} aria-label="Folder name" onBlur={(e) => { if (e.target.value.trim()) s.renameFolder(f.id, e.target.value.trim()); setRenaming(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} /></div>
          ) : (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center' }} onDoubleClick={() => setRenaming(f.id)}>
              <Item icon="folder" label={f.name} count={filterNotes(s.notes, { type: 'folder', id: f.id }).length} active={nf?.type === 'folder' && nf.id === f.id}
                onClick={() => go({ section: 'notes', filter: { type: 'folder', id: f.id } })} />
              {nf?.type === 'folder' && nf.id === f.id && (
                <MenuButton label={`${f.name} options`} items={[
                  { label: 'Rename', icon: 'compose', run: () => setRenaming(f.id) },
                  { label: 'Delete folder', icon: 'trash', danger: true, run: () => { if (confirm(`Delete the folder "${f.name}"? Its notes move to All Notes.`)) s.deleteFolder(f.id); } },
                ]} />
              )}
            </div>
          ))}
          <Item icon="archive" label="Archive" active={nf?.type === 'archive'} onClick={() => go({ section: 'notes', filter: { type: 'archive' } })} />
          <Item icon="trash" label="Recently Deleted" count={s.notes.filter((n) => n.trashed_at).length} active={nf?.type === 'trash'} onClick={() => go({ section: 'notes', filter: { type: 'trash' } })} />
        </div>

        {tags.length > 0 && (
          <div className="nav-group">
            <div className="nav-label">Tags</div>
            {tags.map(([t, n]) => <Item key={t} icon="tag" label={`#${t}`} count={n} active={nf?.type === 'tag' && nf.id === t} onClick={() => go({ section: 'notes', filter: { type: 'tag', id: t } })} />)}
          </div>
        )}

        <div className="nav-group">
          <Item icon="heart" label="Special Days" active={v.section === 'days'} onClick={() => go({ section: 'days' })} />
        </div>
      </div>
      <div className="sidebar-foot">
        <Item icon="gear" label="Settings" active={v.section === 'settings'} onClick={() => go({ section: 'settings' })} />
        {isAdmin && <Item icon="pulse" label="Control" active={v.section === 'control'} onClick={() => go({ section: 'control' })} />}
      </div>
      {prompt.node}
    </nav>
  );
}
