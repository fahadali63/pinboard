import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type RemFilter } from '../../lib/store';
import { Icon } from '../Icon';
import { Empty, MenuButton, Sheet, Switch, usePrompt } from '../ui';
import { dueLabel, isOverdue, isToday, relDay, LIST_COLORS, toLocalInput, fromLocalInput } from '../../lib/format';
import { describeRepeat } from '../../../shared/recur';
import type { Reminder, Repeat } from '../../../shared/types';

export function remTitle(f: RemFilter, lists: { id: string; name: string }[]) {
  return f.type === 'list' ? lists.find((l) => l.id === f.id)?.name ?? 'List'
    : { today: 'Today', scheduled: 'Scheduled', all: 'All', flagged: 'Flagged', completed: 'Completed' }[f.type];
}

export function remCounts(rs: Reminder[]) {
  const open = rs.filter((r) => !r.completed_at && !r.parent_id);
  return {
    today: open.filter((r) => isToday(r)).length,
    scheduled: open.filter((r) => r.due_at).length,
    all: open.length,
    flagged: open.filter((r) => r.flagged).length,
    completed: rs.filter((r) => r.completed_at && !r.parent_id).length,
  };
}

export function RemindersColumn() {
  const s = useStore();
  const filter = s.view.section === 'reminders' ? s.view.filter : { type: 'today' as const };
  const [showDone, setShowDone] = useState(false);
  const prompt = usePrompt();
  const list = filter.type === 'list' ? s.lists.find((l) => l.id === filter.id) : null;
  const color = list ? LIST_COLORS[list.color] : { today: '#3e7bfa', scheduled: '#e5484d', all: '#1d1b18', flagged: '#f76b15', completed: '#8b8d98' }[filter.type as string];
  const title = remTitle(filter, s.lists);

  const items = useMemo(() => {
    const top = s.reminders.filter((r) => !r.parent_id);
    let out: Reminder[];
    switch (filter.type) {
      case 'today': out = top.filter((r) => !r.completed_at && isToday(r)); break;
      case 'scheduled': out = top.filter((r) => !r.completed_at && r.due_at); break;
      case 'flagged': out = top.filter((r) => !r.completed_at && r.flagged); break;
      case 'completed': out = top.filter((r) => r.completed_at); break;
      case 'all': out = top.filter((r) => showDone || !r.completed_at); break;
      case 'list': out = top.filter((r) => r.list_id === filter.id && (showDone || !r.completed_at)); break;
    }
    const byDue = (a: Reminder, b: Reminder) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9') || a.sort - b.sort || a.created_at.localeCompare(b.created_at);
    if (filter.type === 'completed') return out.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
    return out.sort((a, b) => Number(!!a.completed_at) - Number(!!b.completed_at) || (filter.type === 'list' ? a.sort - b.sort || a.created_at.localeCompare(b.created_at) : byDue(a, b)));
  }, [s.reminders, filter, showDone]);

  // Group: by day for Scheduled, by list for All / Today
  const groups = useMemo(() => {
    if (filter.type === 'scheduled') {
      const m = new Map<string, Reminder[]>();
      for (const r of items) {
        const k = isOverdue(r) ? 'Overdue' : relDay(new Date(r.due_at!));
        m.set(k, [...(m.get(k) ?? []), r]);
      }
      return [...m.entries()].map(([k, v]) => ({ key: k, title: k, color: k === 'Overdue' ? 'var(--danger)' : undefined, items: v, listId: undefined as string | undefined }));
    }
    if (filter.type === 'all') {
      type G = { key: string; title: string; color: string | undefined; items: Reminder[]; listId: string | undefined };
      return s.lists.map((l): G => ({ key: l.id, title: l.name, color: LIST_COLORS[l.color], items: items.filter((r) => r.list_id === l.id), listId: l.id }))
        
        .concat([{ key: 'none', title: 'No list', color: undefined, items: items.filter((r) => !r.list_id || !s.lists.some((l) => l.id === r.list_id)), listId: undefined } as G])
        .filter((g) => g.items.length || g.listId);
    }
    return [{ key: 'one', title: '', color: undefined, items, listId: filter.type === 'list' ? filter.id : undefined }];
  }, [items, filter, s.lists]);

  return (
    <section className="column" aria-label={title} style={{ ['--rem-color' as string]: color }}>
      <div className="column-head" style={{ maxWidth: 836, width: '100%', margin: '0 auto' }}>
        <div className="column-title">
          <button className="icon-btn back" aria-label="Back to lists" onClick={() => s.setPane('nav')}><Icon name="left" /></button>
          <h1 style={{ color }}>{title}</h1>
          {(filter.type === 'list' || filter.type === 'all') && (
            <button className="btn ghost small" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide completed' : 'Show completed'}</button>
          )}
          {list && <MenuButton label="List options" items={[
            { label: 'Rename list', icon: 'compose', run: async () => { const n = await prompt.ask('Rename list', list.name); if (n?.trim()) s.saveList(list.id, { name: n.trim() }); } },
            { custom: <div className="swatches">{Object.entries(LIST_COLORS).map(([k, v]) => <button key={k} aria-label={k} style={{ background: v }} onClick={() => s.saveList(list.id, { color: k })} />)}</div> },
            { sep: true },
            { label: 'Delete list and its reminders', icon: 'trash', danger: true, run: () => { if (confirm(`Delete "${list.name}" and all its reminders? This cannot be undone.`)) s.deleteList(list.id); } },
          ]} />}
        </div>
      </div>
      <div className="column-scroll" style={{ maxWidth: 820, width: '100%', margin: '0 auto' }}>
        {filter.type === 'today' && items.length === 0 && <Empty title="Nothing due today" body='Add one below, or press the Capture button and say "remind me to call mum at 6".' />}
        {filter.type === 'completed' && items.length === 0 && <Empty title="No completed reminders" />}
        {filter.type === 'flagged' && items.length === 0 && <Empty title="No flagged reminders" body="Flag the ones that matter most." />}
        {filter.type === 'scheduled' && items.length === 0 && <Empty title="Nothing scheduled" body="Reminders with a date show up here, grouped by day." />}
        {groups.map((g) => (
          <div key={g.key}>
            {g.title && <div className="rem-group-title" style={{ color: g.color }}>{g.title}</div>}
            {g.items.map((r) => <ReminderRow key={r.id} r={r} />)}
            {filter.type !== 'completed' && filter.type !== 'scheduled' && (g.listId || filter.type !== 'all') && <NewReminder listId={g.listId} filter={filter} />}
          </div>
        ))}
      </div>
      {prompt.node}
    </section>
  );
}

function NewReminder({ listId, filter }: { listId?: string; filter: RemFilter }) {
  const s = useStore();
  const [v, setV] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const add = async () => {
    const title = v.trim();
    if (!title) return;
    setV('');
    const due = filter.type === 'today' ? (() => { const d = new Date(); d.setHours(18, 0, 0, 0); if (d < new Date()) d.setHours(23, 0); return d.toISOString(); })() : null;
    await s.createReminder({ title, list_id: listId ?? undefined, due_at: due, all_day: filter.type === 'today' });
    ref.current?.focus();
  };
  return (
    <div className="rem-new">
      <Icon name="plus" size={22} />
      <input ref={ref} value={v} placeholder="New reminder" aria-label="New reminder" onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') add(); }} onBlur={add} />
    </div>
  );
}

export function ReminderRow({ r, sub }: { r: Reminder; sub?: boolean }) {
  const s = useStore();
  const [title, setTitle] = useState(r.title);
  useEffect(() => setTitle(r.title), [r.title]);
  const children = s.reminders.filter((c) => c.parent_id === r.id);
  const list = s.lists.find((l) => l.id === r.list_id);
  const note = r.note_id ? s.notes.find((n) => n.id === r.note_id) : null;
  const overdue = isOverdue(r);
  const showList = !sub && s.view.section === 'reminders' && s.view.filter.type !== 'list' && list;
  const color = list ? LIST_COLORS[list.color] : undefined;

  return (
    <>
      <div className={`rem-row ${sub ? 'sub' : ''} ${r.completed_at ? 'done' : ''}`} style={color ? { ['--rem-color' as string]: color } : undefined}>
        <button className="rem-check" role="checkbox" aria-checked={!!r.completed_at} aria-label={`Complete ${r.title}`} onClick={() => s.toggleReminder(r.id)}>
          <Icon name="check" size={14} strokeWidth={2.6} />
        </button>
        <div className="rem-body">
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            {r.priority > 0 && <span className="rem-prio" aria-label={`Priority ${['', 'low', 'medium', 'high'][r.priority]}`}>{'!'.repeat(r.priority)}</span>}
            <input className="rem-title" value={title} aria-label="Reminder title" onChange={(e) => setTitle(e.target.value)}
              onBlur={() => { const t = title.trim(); if (!t) s.deleteReminder(r.id); else if (t !== r.title) s.saveReminder(r.id, { title: t }); }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          </div>
          {r.notes && <div className="small muted" style={{ whiteSpace: 'pre-wrap' }}>{r.notes}</div>}
          <div className="rem-sub">
            {r.due_at && <span className={overdue ? 'overdue' : ''}>{dueLabel(r)}</span>}
            {r.repeat && <span title={describeRepeat(r.repeat)}><Icon name="repeat" size={14} /> {describeRepeat(r.repeat)}</span>}
            {r.early_minutes > 0 && <span><Icon name="bell" size={14} /> early</span>}
            {showList && <span style={{ color }}>{list!.name}</span>}
            {note && <button className="btn ghost small" style={{ height: 'auto', padding: 0 }} onClick={() => { s.go({ section: 'notes', filter: { type: 'all' } }); s.openNote(note.id); }}><Icon name="note" size={14} /> {note.title || 'Note'}</button>}
            {r.url && <a href={r.url} target="_blank" rel="noreferrer"><Icon name="link" size={14} /> link</a>}
            {r.source === 'whatsapp' && <span className="faint"><Icon name="message" size={14} /> WhatsApp</span>}
            {children.length > 0 && <span className="faint">{children.filter((c) => c.completed_at).length}/{children.length} subtasks</span>}
          </div>
        </div>
        <div className="rem-tools">
          {r.flagged && <Icon name="flag" size={18} className="rem-flag" />}
          <button className="icon-btn" aria-label={`Details for ${r.title}`} title="Details" onClick={() => s.openReminder(r.id)}><Icon name="more" /></button>
        </div>
      </div>
      {children.map((c) => <ReminderRow key={c.id} r={c} sub />)}
    </>
  );
}

const REPEATS: { label: string; value: Repeat | null }[] = [
  { label: 'Never', value: null },
  { label: 'Hourly', value: { freq: 'hourly' } },
  { label: 'Daily', value: { freq: 'daily' } },
  { label: 'Weekdays', value: { freq: 'weekdays' } },
  { label: 'Weekly', value: { freq: 'weekly' } },
  { label: 'Every 2 weeks', value: { freq: 'weekly', interval: 2 } },
  { label: 'Monthly', value: { freq: 'monthly' } },
  { label: 'Every 3 months', value: { freq: 'monthly', interval: 3 } },
  { label: 'Every 6 months', value: { freq: 'monthly', interval: 6 } },
  { label: 'Yearly', value: { freq: 'yearly' } },
];
const EARLY = [[0, 'None'], [5, '5 minutes before'], [15, '15 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before'], [2880, '2 days before'], [10080, '1 week before']] as const;
const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Detail sheet, like tapping (i) in Apple Reminders. */
export function ReminderSheet({ id }: { id: string }) {
  const s = useStore();
  const r = s.reminders.find((x) => x.id === id);
  const [sub, setSub] = useState('');
  if (!r) return null;
  const save = (p: Partial<Reminder>) => s.saveReminder(r.id, p);
  const hasDate = !!r.due_at;
  const children = s.reminders.filter((c) => c.parent_id === r.id);
  const repeatKey = JSON.stringify(r.repeat ? { freq: r.repeat.freq, ...(r.repeat.interval && r.repeat.interval > 1 ? { interval: r.repeat.interval } : {}) } : null);

  return (
    <Sheet title="Details" onClose={() => s.openReminder(null)}
      footer={<>
        <button className="btn danger" onClick={() => { s.deleteReminder(r.id); }}>Delete</button>
        <span style={{ flex: 1 }} />
        <button className="btn primary" onClick={() => s.openReminder(null)}>Done</button>
      </>}>
      <div className="sheet-body">
        <div className="group">
          <div className="group-row"><input className="input" style={{ textAlign: 'left', fontSize: 17, fontWeight: 600 }} defaultValue={r.title} aria-label="Title" onBlur={(e) => e.target.value.trim() && save({ title: e.target.value.trim() })} /></div>
          <div className="group-row"><textarea className="textarea" style={{ border: 0, background: 'none', padding: 0, minHeight: 60 }} defaultValue={r.notes ?? ''} placeholder="Notes" aria-label="Notes" onBlur={(e) => save({ notes: e.target.value || null })} /></div>
          <div className="group-row"><Icon name="link" size={18} /><input className="input" style={{ textAlign: 'left' }} type="url" defaultValue={r.url ?? ''} placeholder="URL" aria-label="URL" onBlur={(e) => save({ url: e.target.value || null })} /></div>
        </div>

        <div className="group">
          <div className="group-row">
            <Icon name="calendar" /><span className="grow">Date{hasDate && <span className="small muted" style={{ display: 'block' }}>{dueLabel(r)}</span>}</span>
            <Switch label="Date" checked={hasDate} onChange={(v) => save(v ? { due_at: (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.toISOString(); })(), all_day: true } : { due_at: null, all_day: false, repeat: null })} />
          </div>
          {hasDate && (
            <div className="group-row">
              <span className="grow">{r.all_day ? 'Day' : 'Date & time'}</span>
              {r.all_day
                ? <input className="input" type="date" aria-label="Day" value={toLocalInput(r.due_at).slice(0, 10)} onChange={(e) => { if (!e.target.value) return; const d = new Date(`${e.target.value}T09:00`); save({ due_at: d.toISOString() }); }} />
                : <input className="input" type="datetime-local" aria-label="Date and time" value={toLocalInput(r.due_at)} onChange={(e) => e.target.value && save({ due_at: fromLocalInput(e.target.value) })} />}
            </div>
          )}
          {hasDate && (
            <div className="group-row">
              <Icon name="clock" /><span className="grow">Time</span>
              <Switch label="Time" checked={!r.all_day} onChange={(v) => save({ all_day: !v })} />
            </div>
          )}
          {hasDate && (
            <div className="group-row">
              <Icon name="repeat" /><span className="grow">Repeat</span>
              <select className="select" aria-label="Repeat" value={REPEATS.some((x) => JSON.stringify(x.value) === repeatKey) ? repeatKey : 'custom'}
                onChange={(e) => save({ repeat: e.target.value === 'custom' ? r.repeat : JSON.parse(e.target.value) })}>
                {REPEATS.map((x) => <option key={x.label} value={JSON.stringify(x.value)}>{x.label}</option>)}
                {!REPEATS.some((x) => JSON.stringify(x.value) === repeatKey) && <option value="custom">{describeRepeat(r.repeat)}</option>}
              </select>
            </div>
          )}
          {r.repeat?.freq === 'weekly' && (
            <div className="group-row" role="group" aria-label="Repeat on days">
              <span className="grow small muted">On</span>
              {WD.map((d, i) => {
                const days = r.repeat!.days ?? [new Date(r.due_at!).getDay()];
                const on = days.includes(i);
                return <button key={i} className="icon-btn" style={{ width: 30, height: 30 }} aria-pressed={on} aria-label={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i]}
                  onClick={() => { const next = on ? days.filter((x) => x !== i) : [...days, i]; if (next.length) save({ repeat: { ...r.repeat!, days: next.sort() } }); }}>{d}</button>;
              })}
            </div>
          )}
          {r.repeat && (
            <div className="group-row">
              <span className="grow">End repeat</span>
              <input className="input" type="date" aria-label="End repeat" value={r.repeat.until ?? ''} onChange={(e) => save({ repeat: { ...r.repeat!, until: e.target.value || null } })} />
            </div>
          )}
          {hasDate && !r.all_day && (
            <div className="group-row">
              <Icon name="bell" /><span className="grow">Early reminder</span>
              <select className="select" aria-label="Early reminder" value={r.early_minutes} onChange={(e) => save({ early_minutes: Number(e.target.value), early_notified_at: null })}>
                {EARLY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          )}
        </div>

        <div className="group">
          <div className="group-row"><Icon name="flag" /><span className="grow">Flag</span><Switch label="Flag" checked={r.flagged} onChange={(v) => save({ flagged: v })} /></div>
          <div className="group-row">
            <span className="grow">Priority</span>
            <select className="select" aria-label="Priority" value={r.priority} onChange={(e) => save({ priority: Number(e.target.value) })}>
              <option value={0}>None</option><option value={1}>Low</option><option value={2}>Medium</option><option value={3}>High</option>
            </select>
          </div>
          <div className="group-row">
            <span className="grow">List</span>
            <select className="select" aria-label="List" value={r.list_id ?? ''} onChange={(e) => save({ list_id: e.target.value || null })}>
              {s.lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <div className="group-row">
            <Icon name="note" /><span className="grow">Attached note</span>
            <select className="select" aria-label="Attached note" value={r.note_id ?? ''} onChange={(e) => save({ note_id: e.target.value || null })}>
              <option value="">None</option>
              {s.notes.filter((n) => !n.trashed_at).slice(0, 200).map((n) => <option key={n.id} value={n.id}>{(n.title || 'Untitled').slice(0, 40)}</option>)}
            </select>
          </div>
        </div>

        {!r.parent_id && (
          <div className="group">
            <div className="group-row"><b className="grow">Subtasks</b><span className="small muted">{children.length}</span></div>
            {children.map((c) => (
              <div className="group-row" key={c.id}>
                <button className="rem-check" role="checkbox" aria-checked={!!c.completed_at} aria-label={`Complete ${c.title}`} onClick={() => s.toggleReminder(c.id)}><Icon name="check" size={14} strokeWidth={2.6} /></button>
                <span className="grow" style={c.completed_at ? { color: 'var(--text-3)', textDecoration: 'line-through' } : undefined}>{c.title}</span>
                <button className="icon-btn" aria-label={`Delete ${c.title}`} onClick={() => s.deleteReminder(c.id)}><Icon name="close" size={16} /></button>
              </div>
            ))}
            <div className="group-row">
              <Icon name="plus" />
              <input className="input" style={{ textAlign: 'left' }} placeholder="Add subtask" value={sub} aria-label="Add subtask" onChange={(e) => setSub(e.target.value)}
                onKeyDown={async (e) => { if (e.key === 'Enter' && sub.trim()) { await s.createReminder({ title: sub.trim(), parent_id: r.id, list_id: r.list_id }); setSub(''); } }} />
            </div>
          </div>
        )}
        <p className="small faint" style={{ margin: 0 }}>Created {new Date(r.created_at).toLocaleString()}{r.source !== 'app' ? ` from ${r.source === 'whatsapp' ? 'WhatsApp' : 'voice'}` : ''}.</p>
      </div>
    </Sheet>
  );
}
