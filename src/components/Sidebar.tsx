import { useMemo, useState, type ReactNode } from 'react';
import { useStore, type View } from '../lib/store';
import { Icon, type IconName } from './Icon';
import { MenuButton, Menu, usePrompt, useConfirm } from './ui';
import { filterNotes } from './notes/NotesColumn';
import { remCounts } from './reminders/Reminders';
import { LIST_COLORS, listColor } from '../lib/format';
import { Avatar, useAccount, useAccountMenu } from './Account';

const readOpen = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem('pinboard.sidebar') || '{}'); } catch { return {}; } };

/**
 * Three destinations at the top (Board, Reminders, Dates). Below them, only what belongs to the
 * section you are in: folders and tags on the Board, smart lists and lists in Reminders.
 * The account sits at the bottom, so the signed-in email is always one glance away.
 */
export function Sidebar() {
  const s = useStore();
  const prompt = usePrompt();
  const confirm = useConfirm();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [open, setOpen] = useState(readOpen);
  const v = s.view;
  const counts = useMemo(() => remCounts(s.reminders), [s.reminders]);
  const tags = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of s.notes) if (!n.trashed_at) for (const l of n.labels) m.set(l, (m.get(l) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [s.notes]);

  const go = (view: View) => { s.go(view); s.setPane('list'); };
  const nf = v.section === 'notes' ? v.filter : null;
  const rf = v.section === 'reminders' ? v.filter : null;
  const toggle = (k: string) => setOpen((o) => { const n = { ...o, [k]: o[k] === false }; try { localStorage.setItem('pinboard.sidebar', JSON.stringify(n)); } catch { /* ignore */ } return n; });
  const isOpen = (k: string) => open[k] !== false;

  const Group = ({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) => (
    <div className="side-group">
      <div className="side-label">
        <button className="side-toggle" aria-expanded={isOpen(id)} onClick={() => toggle(id)}>
          {title}<Icon name="down" size={14} />
        </button>
        {action}
      </div>
      {isOpen(id) && <div className="side-items">{children}</div>}
    </div>
  );

  const newFolder = async () => { const n = await prompt.ask('New folder', '', { placeholder: 'Recipes' }); if (n?.trim()) { const f = await s.createFolder(n.trim()); if (f) go({ section: 'notes', filter: { type: 'folder', id: f.id } }); } };
  const newList = async () => { const n = await prompt.ask('New list', '', { placeholder: 'Groceries' }); if (n?.trim()) { const l = await s.createList(n.trim(), Object.keys(LIST_COLORS)[s.lists.length % Object.keys(LIST_COLORS).length]); if (l) go({ section: 'reminders', filter: { type: 'list', id: l.id } }); } };

  return (
    <nav className="sidebar" aria-label="Pinboard">
      <button className="brand" onClick={() => { s.openNote(null); go({ section: 'notes', filter: { type: 'all' } }); }} aria-label="Pinboard, go to Board">
        <img className="on-light" src="/brand/pinboard-lockup-horizontal.svg" alt="" width={120} height={30} />
        <img className="on-dark" src="/brand/pinboard-lockup-horizontal-reversed.svg" alt="" width={120} height={30} />
      </button>

      <div className="sidebar-scroll">
        <div className="side-main">
          <Row icon="board" label="Board" active={v.section === 'notes'} onClick={() => go({ section: 'notes', filter: { type: 'all' } })} />
          <Row icon="bell" label="Reminders" count={counts.today} active={v.section === 'reminders'} onClick={() => go({ section: 'reminders', filter: { type: 'today' } })} />
          <Row icon="calendar" label="Dates" active={v.section === 'days'} onClick={() => go({ section: 'days' })} />
          <Row icon="search" label="Search" active={false} onClick={() => s.focusSearch()} />
        </div>

        {v.section === 'notes' && <>
          <Group id="folders" title="Folders" action={<button className="side-add" aria-label="New folder" title="New folder" onClick={newFolder}><Icon name="plus" size={16} /></button>}>
            <Row icon="board" label="All notes" count={filterNotes(s.notes, { type: 'all' }).length} active={nf?.type === 'all'} onClick={() => go({ section: 'notes', filter: { type: 'all' } })} />
            {s.folders.map((f) => renaming === f.id ? (
              <div className="side-row" key={f.id}><Icon name="folder" size={18} />
                <input autoFocus defaultValue={f.name} aria-label="Folder name" onBlur={(e) => { if (e.target.value.trim()) s.renameFolder(f.id, e.target.value.trim()); setRenaming(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} /></div>
            ) : (
              <div key={f.id} className="side-split" onDoubleClick={() => setRenaming(f.id)}>
                <Row icon="folder" label={f.name} count={filterNotes(s.notes, { type: 'folder', id: f.id }).length} active={nf?.type === 'folder' && nf.id === f.id}
                  onClick={() => go({ section: 'notes', filter: { type: 'folder', id: f.id } })} />
                <MenuButton className="side-more" label={`${f.name} options`} items={[
                  { label: 'Rename', icon: 'compose', run: () => setRenaming(f.id) },
                  { label: 'Delete folder', icon: 'trash', danger: true, run: async () => { if (await confirm.confirm(`Delete the folder "${f.name}"?`, 'Delete folder', 'Its notes stay on your Board.')) s.deleteFolder(f.id); } },
                ]} />
              </div>
            ))}
          </Group>
          {tags.length > 0 && (
            <Group id="tags" title="Tags">
              {tags.map(([t, n]) => <Row key={t} icon="tag" label={t} count={n} active={nf?.type === 'tag' && nf.id === t} onClick={() => go({ section: 'notes', filter: { type: 'tag', id: t } })} />)}
            </Group>
          )}
          <div className="side-group">
            <Row icon="archive" label="Archive" active={nf?.type === 'archive'} onClick={() => go({ section: 'notes', filter: { type: 'archive' } })} />
            <Row icon="trash" label="Recently Deleted" count={s.notes.filter((n) => n.trashed_at).length} active={nf?.type === 'trash'} onClick={() => go({ section: 'notes', filter: { type: 'trash' } })} />
          </div>
        </>}

        {v.section === 'days' && (
          <div className="side-group side-dates">
            <div className="side-label"><span className="side-toggle">In Dates</span></div>
            {([['upcoming', 'calendar', 'Upcoming'], ['ideas', 'gift', 'Ideas'], ['messages', 'message', 'Messages'], ['setup', 'gear', 'Set up']] as const).map(([k, icon, label]) => (
              <Row key={k} icon={icon} label={label} active={s.daysTab === k} onClick={() => { go({ section: 'days' }); s.setDaysTab(k); }} />
            ))}
          </div>
        )}

        {v.section === 'reminders' && <>
          <div className="side-group">
            <Row icon="calendar" label="Today" count={counts.today} active={rf?.type === 'today'} onClick={() => go({ section: 'reminders', filter: { type: 'today' } })} />
            <Row icon="clock" label="Scheduled" count={counts.scheduled} active={rf?.type === 'scheduled'} onClick={() => go({ section: 'reminders', filter: { type: 'scheduled' } })} />
            <Row icon="flag" label="Flagged" count={counts.flagged} active={rf?.type === 'flagged'} onClick={() => go({ section: 'reminders', filter: { type: 'flagged' } })} />
            <Row icon="inbox" label="All" count={counts.all} active={rf?.type === 'all'} onClick={() => go({ section: 'reminders', filter: { type: 'all' } })} />
            <Row icon="check" label="Done" active={rf?.type === 'completed'} onClick={() => go({ section: 'reminders', filter: { type: 'completed' } })} />
          </div>
          <Group id="lists" title="Lists" action={<button className="side-add" aria-label="New list" title="New list" onClick={newList}><Icon name="plus" size={16} /></button>}>
            {s.lists.map((l) => (
              <Row key={l.id} label={l.name} swatch={listColor(l.color)} active={rf?.type === 'list' && rf.id === l.id}
                count={s.reminders.filter((r) => r.list_id === l.id && !r.completed_at && !r.parent_id).length}
                onClick={() => go({ section: 'reminders', filter: { type: 'list', id: l.id } })} />
            ))}
          </Group>
        </>}
      </div>

      <div className="side-bottom">
        <Row icon="gear" label="Settings" active={v.section === 'settings' || v.section === 'control'} onClick={() => go({ section: 'settings' })} />
      </div>
      <AccountChip />
      {prompt.node}{confirm.node}
    </nav>
  );
}

function Row({ icon, label, count, active, onClick, swatch }: { icon?: IconName; label: string; count?: number; active: boolean; onClick: () => void; swatch?: string }) {
  return (
    <button className="side-row" aria-current={active ? 'page' : undefined} onClick={onClick}>
      <span className="side-ico">{swatch ? <span className="swatch" style={{ background: swatch }} /> : icon && <Icon name={icon} size={18} />}</span>
      <span className="side-text">{label}</span>
      {count !== undefined && count > 0 && <span className="count">{count}</span>}
    </button>
  );
}

function AccountChip() {
  const acc = useAccount();
  const items = useAccountMenu();
  const [el, setEl] = useState<HTMLElement | null>(null);
  return (
    <div className="sidebar-foot">
      <button className="account-chip" onClick={(e) => setEl(el ? null : e.currentTarget)} aria-haspopup="menu" aria-expanded={!!el}>
        <Avatar size={32} />
        <span className="account-text">
          <b>{acc.signedIn ? acc.name : 'Not signed in'}</b>
          <span>{acc.signedIn ? acc.email : 'No backup. Tap to sign in'}</span>
        </span>
        <Icon name="more" size={18} />
      </button>
      {el && <Menu anchor={el} items={items} onClose={() => setEl(null)} />}
    </div>
  );
}
