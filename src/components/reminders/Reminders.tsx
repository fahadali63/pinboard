import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type RemFilter } from '../../lib/store';
import { Icon } from '../Icon';
import { Empty, MenuButton, Sheet, Switch, usePrompt, useConfirm } from '../ui';
import { dueLabel, isOverdue, isToday, relDay, LIST_COLORS, listColor, toLocalInput, fromLocalInput, safeUrl } from '../../lib/format';
import { describeRepeat } from '../../../shared/recur';
import { ProfileButton } from '../Account';
import { TodayEvents } from '../Calendars';
import { useCalendarEvents, todaysEvents } from '../../lib/calendar';
import type { Reminder, Repeat } from '../../../shared/types';

export function remTitle(f: RemFilter, lists: { id: string; name: string }[]) {
  return f.type === 'list' ? lists.find((l) => l.id === f.id)?.name ?? 'List'
    : { today: 'Today', scheduled: 'Scheduled', all: 'Reminders', flagged: 'Flagged', completed: 'Done' }[f.type];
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

type G = { key: string; title: string; dot?: string; danger?: boolean; items: Reminder[]; listId?: string };

const EMPTY: Record<string, [string, string]> = {
  today: ['Nothing due today', 'Add one below, or tap Capture and say "remind me to call Ammi at 6".'],
  completed: ['Nothing done yet', 'Reminders you tick off land here.'],
  flagged: ['No flagged reminders', 'Flag the ones that matter most.'],
  scheduled: ['Nothing scheduled', 'Reminders with a date show here, grouped by day.'],
};

export function RemindersColumn() {
  const s = useStore();
  const counts = useMemo(() => remCounts(s.reminders), [s.reminders]);
  const { events: calEvents } = useCalendarEvents();
  const todayEv = todaysEvents(calEvents);
  const filter = s.view.section === 'reminders' ? s.view.filter : { type: 'today' as const };
  const [showDone, setShowDone] = useState(false);
  const prompt = usePrompt();
  const confirm = useConfirm();
  const list = filter.type === 'list' ? s.lists.find((l) => l.id === filter.id) : null;
  const title = remTitle(filter, s.lists);
  const held = (r: Reminder) => !r.completed_at || !!s.doneHold[r.id];

  const items = useMemo(() => {
    const top = s.reminders.filter((r) => !r.parent_id);
    let out: Reminder[];
    switch (filter.type) {
      case 'today': out = top.filter((r) => held(r) && isToday(r)); break;
      case 'scheduled': out = top.filter((r) => held(r) && r.due_at); break;
      case 'flagged': out = top.filter((r) => held(r) && r.flagged); break;
      case 'completed': out = top.filter((r) => r.completed_at); break;
      case 'all': out = top.filter((r) => showDone || held(r)); break;
      case 'list': out = top.filter((r) => r.list_id === filter.id && (showDone || held(r))); break;
    }
    const byDue = (a: Reminder, b: Reminder) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9') || a.sort - b.sort || a.created_at.localeCompare(b.created_at);
    if (filter.type === 'completed') return out.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
    const settled = (r: Reminder) => Number(!!r.completed_at && !s.doneHold[r.id]);
    return out.sort((a, b) => settled(a) - settled(b) || byDue(a, b));
  }, [s.reminders, filter, showDone, s.doneHold]);

  const groups = useMemo<G[]>(() => {
    if (filter.type === 'scheduled') {
      const m = new Map<string, Reminder[]>();
      for (const r of items) {
        const k = isOverdue(r) ? 'Overdue' : relDay(new Date(r.due_at!));
        m.set(k, [...(m.get(k) ?? []), r]);
      }
      return [...m.entries()].map(([k, v]) => ({ key: k, title: k, danger: k === 'Overdue', items: v }));
    }
    if (filter.type === 'all') {
      const gs: G[] = s.lists.map((l) => ({ key: l.id, title: l.name, dot: listColor(l.color), items: items.filter((r) => r.list_id === l.id), listId: l.id }));
      const loose = items.filter((r) => !r.list_id || !s.lists.some((l) => l.id === r.list_id));
      if (loose.length) gs.push({ key: 'none', title: 'No list', items: loose });
      return gs;
    }
    return [{ key: 'one', title: '', items, listId: filter.type === 'list' ? filter.id : undefined }];
  }, [items, filter, s.lists]);

  const canAdd = filter.type !== 'completed' && filter.type !== 'scheduled';

  return (
    <section className="column" aria-label={title}>
      <div className="column-head wide">
        {filter.type === 'today' && <div className="eyebrow-date">{(() => { const od = s.reminders.filter((r) => !r.completed_at && !r.parent_id && isOverdue(r)).length; return [`${counts.today} left`, od ? `${od} overdue` : ''].filter(Boolean).join(' · '); })()}</div>}
        <div className="column-title">
          <button className="icon-btn back" aria-label="Back to lists" onClick={() => s.setPane('nav')}><Icon name="left" /></button>
          {list && <span style={{ width: 14, height: 14, borderRadius: '50%', background: listColor(list.color), flex: 'none' }} />}
          <h1>{title}</h1>
          <button className="icon-btn" aria-label="Search" title="Search" onClick={() => s.focusSearch()}><Icon name="search" /></button>
          {(filter.type === 'list' || filter.type === 'all') && (
            <button className="btn sm quiet" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide done' : 'Show done'}</button>
          )}
          {list && <MenuButton label="List options" items={[
            { label: 'Rename list', icon: 'compose', run: async () => { const n = await prompt.ask('Rename list', list.name); if (n?.trim()) s.saveList(list.id, { name: n.trim() }); } },
            { custom: <div className="swatches" role="group" aria-label="List colour">{Object.entries(LIST_COLORS).map(([k, v]) => <button key={k} aria-label={k} aria-pressed={list.color === k} style={{ background: v }} onClick={() => s.saveList(list.id, { color: k })} />)}</div> },
            { sep: true },
            { label: 'Delete list', icon: 'trash', danger: true, run: async () => {
              const n = s.reminders.filter((r) => r.list_id === list.id).length;
              const body = n ? `Its ${n} reminder${n === 1 ? '' : 's'} are deleted too. This can't be undone.` : "This can't be undone.";
              if (await confirm.confirm(`Delete "${list.name}"?`, 'Delete list', body)) s.deleteList(list.id);
            } },
          ]} />}
          <ProfileButton />
        </div>
        <div className="chips rem-chips" role="group" aria-label="Smart lists">
          {(['today', 'scheduled', 'flagged', 'all', 'completed'] as const).map((k) => {
            const c = k === 'completed' ? 0 : counts[k];
            return <button key={k} className="chip" aria-pressed={filter.type === k} onClick={() => s.go({ section: 'reminders', filter: { type: k } })}>
              {{ today: 'Today', scheduled: 'Scheduled', flagged: 'Flagged', all: 'All', completed: 'Done' }[k]}{c > 0 && <span className="count">{c}</span>}
            </button>;
          })}
        </div>
      </div>
      <div className="column-scroll"><div className="wide">
        {filter.type === 'today' && <TodayEvents events={todayEv} />}
        {items.length === 0 && EMPTY[filter.type] && <Empty title={EMPTY[filter.type][0]} body={EMPTY[filter.type][1]} />}
        {groups.map((g) => {
          const addHere = canAdd && (!!g.listId || filter.type !== 'all');
          return (
            <div key={g.key}>
              {g.title && (
                <div className="rem-group-title" style={g.danger ? { color: 'var(--danger)' } : undefined}>
                  {g.danger && <Icon name="alert" />}
                  {g.dot && <span style={{ width: 12, height: 12, borderRadius: '50%', background: g.dot }} />}
                  {g.title}
                </div>
              )}
              {(g.items.length > 0 || addHere) && (
                <div className="rem-group">
                  {g.items.map((r) => <ReminderRow key={r.id} r={r} />)}
                  {addHere && <NewReminder listId={g.listId} filter={filter} />}
                </div>
              )}
            </div>
          );
        })}
      </div></div>
      {prompt.node}{confirm.node}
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
    const due = filter.type === 'today' ? (() => { const d = new Date(); d.setHours(9, 0, 0, 0); return d.toISOString(); })() : null;
    await s.createReminder({ title, list_id: listId ?? undefined, due_at: due, all_day: filter.type === 'today' });
    ref.current?.focus();
  };
  return (
    <div className="rem-new">
      <Icon name="plus" size={24} />
      <input ref={ref} value={v} placeholder="Add reminder" aria-label="Add reminder" onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') add(); }} onBlur={add} />
    </div>
  );
}

/** One reminder: round check, title, then when and where it came from (brand ReminderRow). */
export function ReminderRow({ r, sub }: { r: Reminder; sub?: boolean }) {
  const s = useStore();
  const [title, setTitle] = useState(r.title);
  const [snooze, setSnooze] = useState(false);
  useEffect(() => setTitle(r.title), [r.title]);
  const children = s.reminders.filter((c) => c.parent_id === r.id);
  const list = s.lists.find((l) => l.id === r.list_id);
  const note = r.note_id ? s.notes.find((n) => n.id === r.note_id) : null;
  const done = !!r.completed_at;
  const overdue = isOverdue(r);
  // The tint marks today's items inside longer lists; in Today itself every row would carry it.
  const today = !done && !overdue && isToday(r) && !(s.view.section === 'reminders' && s.view.filter.type === 'today');
  const showList = !sub && s.view.section === 'reminders' && s.view.filter.type !== 'list' && s.view.filter.type !== 'all' && list;
  const url = safeUrl(r.url);

  return (
    <>
      <div className={`rem-row ${sub ? 'sub' : ''} ${done ? 'done' : ''} ${today ? 'today' : ''}`}>
        <button className="rem-check" role="checkbox" aria-checked={done} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${r.title}`} onClick={() => s.toggleReminder(r.id)}>
          <Icon name="check" size={14} strokeWidth={2.6} />
        </button>
        <div className="rem-body">
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            {r.priority > 0 && <span className="rem-prio" aria-label={`${['', 'Low', 'Medium', 'High'][r.priority]} priority`}>{'!'.repeat(r.priority)}</span>}
            <input className="rem-title" value={title} aria-label="Reminder title" onChange={(e) => setTitle(e.target.value)}
              onBlur={() => { const t = title.trim(); if (!t) setTitle(r.title); else if (t !== r.title) s.saveReminder(r.id, { title: t }); }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          </div>
          {r.notes && <div className="rem-notes">{r.notes}</div>}
          <div className="rem-sub">
            {done ? <span>Done at {new Date(r.completed_at!).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span> : <>
              {overdue && <span className="overdue"><Icon name="alert" />Overdue</span>}
              {r.due_at && <span className={today ? 'due' : ''}>{dueLabel(r)}</span>}
            </>}
            {r.repeat && <span><Icon name="repeat" />{describeRepeat(r.repeat)}</span>}
            {r.early_minutes > 0 && !done && <span><Icon name="bell" />Early alert</span>}
            {showList && <span><span style={{ width: 8, height: 8, borderRadius: '50%', background: listColor(list!.color) }} />{list!.name}</span>}
            {note && <button className="btn link" onClick={() => { s.go({ section: 'notes', filter: { type: 'all' } }); s.openNote(note.id); }}><Icon name="note" />{note.title || 'Note'}</button>}
            {url && <a href={url} target="_blank" rel="noreferrer noopener"><Icon name="link" />{new URL(url).hostname || 'Link'}</a>}
            {r.source === 'voice' && <span><Icon name="mic" />From voice</span>}
            {children.length > 0 && <span>{children.filter((c) => c.completed_at).length} of {children.length} subtasks</span>}
          </div>
        </div>
        <div className="rem-tools">
          {r.flagged && <span className="rem-flag" aria-label="Flagged" style={{ display: 'grid' }}><Icon name="flag" /></span>}
          {!done && r.due_at && (overdue || isToday(r)) && <button className="icon-btn" aria-label={`Snooze ${r.title}`} title="Snooze" onClick={() => setSnooze(true)}><Icon name="clock" /></button>}
          <button className="icon-btn" aria-label={`Details for ${r.title}`} title="Details" onClick={() => s.openReminder(r.id)}><Icon name="more" /></button>
        </div>
      </div>
      {children.map((c) => <ReminderRow key={c.id} r={c} sub />)}
      {snooze && <SnoozeSheet r={r} onClose={() => setSnooze(false)} />}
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
        <button className="btn sm danger" onClick={() => { s.deleteReminder(r.id); }}><Icon name="trash" size={18} />Delete reminder</button>
        <span style={{ flex: 1 }} />
        <button className="btn sm primary" onClick={() => s.openReminder(null)}>Done</button>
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
                <button className="rem-check" role="checkbox" aria-checked={!!c.completed_at} aria-label={`Mark done: ${c.title}`} onClick={() => s.toggleReminder(c.id)}><Icon name="check" size={14} strokeWidth={2.6} /></button>
                <span className="grow" style={c.completed_at ? { color: 'var(--ink-muted)', textDecoration: 'line-through' } : undefined}>{c.title}</span>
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
        <p className="small faint" style={{ margin: 0 }}>Created {new Date(r.created_at).toLocaleString()}{r.source === 'voice' ? ' from voice' : ''}.</p>
      </div>
    </Sheet>
  );
}

/** Snooze choices with the time each one lands on, as in the design. */
function SnoozeSheet({ r, onClose }: { r: Reminder; onClose: () => void }) {
  const s = useStore();
  const now = new Date();
  const at = (h: number, m = 0, addDays = 0) => { const d = new Date(); d.setDate(d.getDate() + addDays); d.setHours(h, m, 0, 0); return d; };
  const evening = now.getHours() < 21 ? at(21) : at(21, 0, 1);
  const options: { label: string; when: Date }[] = [
    { label: '10 minutes', when: new Date(now.getTime() + 10 * 60e3) },
    { label: '1 hour', when: new Date(now.getTime() + 60 * 60e3) },
    { label: now.getHours() < 21 ? 'This evening' : 'Tomorrow evening', when: evening },
    { label: 'Tomorrow morning', when: at(9, 0, 1) },
  ];
  const fmt = (d: Date) => d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const pick = async (d: Date) => { await s.saveReminder(r.id, { due_at: d.toISOString(), all_day: false }); s.toast(`Snoozed. *${r.title}*, ${fmt(d)}.`); onClose(); };
  return (
    <Sheet title={`Snooze "${r.title}"`} onClose={onClose} className="snooze">
      <div className="sheet-body">
        <div className="group">
          {options.map((o, i) => (
            <button key={o.label} className={`group-row link-row ${i === 1 ? 'suggested' : ''}`} onClick={() => pick(o.when)}>
              <Icon name="clock" /><span className="grow">{o.label}</span><span className="snooze-at">{fmt(o.when)}</span>
            </button>
          ))}
          <button className="group-row link-row" onClick={() => { onClose(); s.openReminder(r.id); }}>
            <Icon name="calendar" /><span className="grow">Pick a time</span><Icon name="right" size={18} />
          </button>
        </div>
      </div>
    </Sheet>
  );
}
