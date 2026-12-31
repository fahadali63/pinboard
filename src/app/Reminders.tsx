import { Fragment, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Talk } from './Talk';
import type { Reminder, ReminderList, Repeat } from '../../shared/types';
import { describeRepeat } from '../../shared/recur';
import { createList, createReminder, deleteList, deleteReminder, go, openCapture, saveList, saveReminder, snooze, sorted, toast, toggleReminder, tzNow, useStore, clearDone, startTimer } from '../lib/store';
import { clock, dayDiff, dueLabel, fromInputs, isOverdue, isToday, LIST_COLORS, listColor, longDay, plural, relDay, safeUrl, startOfDay, timeOf, toDateInput, toTimeInput } from '../lib/format';
import { onDay, tomorrow } from '../lib/today';
import { useCalendarEvents, type CalEvent } from '../lib/calendar';
import { Bars, Check, confirm, DayDot, Empty, Field, Head, Headline, Icon, IB, Link, openMenu, Paged, Pane, Row, Seg, Sheet, Switch, useHold, useWide, useTick, urdu, type MenuItem } from './ui';
import { useDays, useToday, ymdDate, type Coming } from './data';
import { Bar, TopBar, WideHead } from './Board';
import { leftToday, SoFar, Tickable } from './Dashboard';
import { HabitPage, Habits, useHabits } from './Habits';
import { sharedWith, ShareList } from './Together';
import { Stack } from './avatar';

export function Reminders({ tab }: { tab?: string }) {
  const wide = useWide();
  const route = useStore((s) => s.route);
  const here = route.path.join('/');
  // A phone draws the screens beside this one too. Only the one in front opens a reminder.
  const front = !tab || here === (tab === 'today' ? 'reminders' : `reminders/${tab}`);
  const id = front ? route.query.get('open') : null;
  const r = useStore((s) => s.reminders.find((x) => x.id === id));
  const [, view = 'today', arg] = tab ? ['', tab] : route.path;
  const close = () => go(here, { replace: true });
  useEffect(() => { if (id && !r) close(); else if (r?.habit) go(`reminders/habit/${r.id}`, { replace: true }); }, [id, !r]);
  const body = view === 'lists' ? <Lists /> : view === 'schedule' ? <Schedule wide={wide} /> : view === 'done' ? <Done wide={wide} /> : view === 'talk' ? <Talk id={arg ?? ''} /> : view === 'habits' ? <Habits /> : view === 'habit' ? <HabitPage id={arg ?? ''} /> : <ListView key={view + arg} view={view} arg={arg} wide={wide} open={id} />;
  if (wide && r) return <div className="withside"><div>{body}</div><aside className="panel" aria-label="Reminder details"><Details r={r} onClose={close} panel /></aside></div>;
  return <>{body}{r && !wide && <Sheet onClose={close} head={<></>}><Details r={r} onClose={close} /></Sheet>}</>;
}
export const openRem = (id: string) => { const p = useStore.getState().route.path.join('/'); go(`${p.startsWith('reminders') ? p : 'reminders'}?open=${id}`, { replace: p.startsWith('reminders') }); };

const Tabs = ({ on }: { on: '' | 'lists' | 'schedule' }) => <Seg tabs label="Reminders" value={on} set={(v) => go(`reminders${v ? `/${v}` : ''}`, { replace: true })} options={[{ v: '', l: 'Today' }, { v: 'lists', l: 'Lists' }, { v: 'schedule', l: 'Schedule' }]} />;

export function Item({ r, open, hideList }: { r: Reminder; open?: boolean; hideList?: boolean }) {
  const list = useStore((s) => s.lists.find((l) => l.id === r.list_id));
  const kids = useStore((s) => s.reminders).filter((x) => x.parent_id === r.id);
  const talk = useStore((s) => (list?.shared ? s.comments.filter((c) => c.reminder_id === r.id).length : 0));
  const me = useStore((s) => s.session?.user.id), by = list?.shared && r.done_by ? (r.done_by === me ? 'you' : list.shared.members.find((m) => m.id === r.done_by)?.name) : undefined;
  const late = isOverdue(r);
  const paged = useContext(Paged); // there, a sideways swipe changes the screen instead
  const hold = useHold((p) => openMenu(p, itemMenu(r), true));
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const end = () => { const d = dx; start.current = null; setDx(0); if (d > 96) toggleReminder(r.id); else if (d < -96) { snooze(r.id); toast(`Snoozed until ${timeOf(new Date(Date.now() + (useStore.getState().profile.settings.snoozeMinutes ?? 60) * 60e3))}.`, { label: 'Undo', run: () => saveReminder(r.id, { due_at: r.due_at, all_day: r.all_day }) }); } };
  return (
    <div className="swipe">
      {dx !== 0 && <div className={`bg ${dx < 0 ? 'r' : ''}`} aria-hidden="true"><Icon name={dx < 0 ? 'clock' : 'check'} /></div>}
      <div className={`rem ${late ? 'late' : ''} ${open ? 'open' : ''} ${r.completed_at ? 'done' : ''}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : undefined, touchAction: paged ? undefined : 'pan-y' }}
        onPointerDown={(e) => { if (!paged && e.pointerType !== 'mouse' && !r.completed_at) start.current = { x: e.clientX, y: e.clientY, on: false }; }}
        onPointerMove={(e) => { const s = start.current; if (!s) return; const x = e.clientX - s.x; if (!s.on && Math.abs(x) > 14 && Math.abs(x) > 2 * Math.abs(e.clientY - s.y)) { s.on = true; e.currentTarget.setPointerCapture(e.pointerId); } if (s.on) setDx(x); }}
        onPointerUp={end} onPointerCancel={() => { start.current = null; setDx(0); }}>
        <Check on={!!r.completed_at} toggle={() => toggleReminder(r.id)} label={r.completed_at ? `Mark ${r.title} not done` : `Complete ${r.title}`} />
        <button className="t" {...hold} onClick={() => openRem(r.id)}>
          <b lang={urdu(r.title)}>{r.title || 'New reminder'}</b>
          <span className="m">
            {r.completed_at ? <span>Done {by ? `by ${by}` : timeOf(new Date(r.completed_at))}</span> : r.due_at && <span className="when">{!r.all_day && isToday(r.due_at) ? timeOf(new Date(r.due_at)) : dueLabel(r)}</span>}
            {!!kids.length && <span>{kids.filter((k) => k.completed_at).length} of {kids.length} steps</span>}
            {list && !hideList && list.name !== 'Reminders' && <span><i className="dotc" style={{ color: listColor(list.color) }} /><span className="ell">{list.name}</span></span>}
          </span>
        </button>
        <span className="marks">{r.priority > 0 && !r.completed_at && <b role="img" title={`${PRI[r.priority]} priority`} aria-label={`${PRI[r.priority]} priority`} className={r.priority === 3 ? 'dangertext' : ''}>{'!'.repeat(r.priority)}</b>}{talk > 0 && <span role="img" aria-label={plural(talk, 'comment')} className="talkn"><Icon name="chat" size={18} />{talk}</span>}{r.note_id && <span role="img" aria-label="From a note"><Icon name="doc" size={18} /></span>}{r.repeat && <span role="img" title={describeRepeat(r.repeat)} aria-label={describeRepeat(r.repeat)}><Icon name="repeat" size={18} /></span>}{r.flagged && <span role="img" aria-label="Flagged"><Icon name="flag" size={18} /></span>}</span>
        <IB icon="more" label={`Options for ${r.title}`} tone="bare" size="sm" onClick={(e) => openMenu(e, itemMenu(r))} />
      </div>
    </div>
  );
}
const PRI = ['', 'Low', 'Medium', 'High'];
const at = (days: number, hhmm: string) => { const d = startOfDay(); d.setDate(d.getDate() + days); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m); return d.toISOString(); };
const defTime = () => useStore.getState().profile.settings.defaultTime ?? '09:00';
/** Moves it, and says where to, with a way back. */
const put = (r: Reminder, x: { due_at: string; all_day: boolean }) => { saveReminder(r.id, x); toast(`Moved to ${dueLabel(x).replace(/^T/, 't')}`, { label: 'Undo', run: () => saveReminder(r.id, { due_at: r.due_at, all_day: r.all_day }) }, 'check'); };
export const laterMenu = (r: Reminder): MenuItem[] => {
  const usual = useStore.getState().profile.settings.snoozeMinutes ?? 60, inMin = (m: number) => ({ due_at: new Date(Date.now() + m * 60e3).toISOString(), all_day: false });
  return [...[...new Set([10, usual, 180])].sort((a, b) => a - b).map((m): MenuItem => ({ icon: 'clock', label: m >= 60 ? `In ${plural(m / 60, 'hour')}` : `In ${m} minutes`, run: () => put(r, inMin(m)) })), { icon: 'sun', label: 'Tomorrow', run: () => put(r, tomorrow(r, defTime())) }, 'line', { icon: 'calendar', label: 'Pick a day', run: () => openRem(r.id) }];
};
const shared = (r: Reminder) => !!useStore.getState().lists.find((l) => l.id === r.list_id)?.shared;
const itemMenu = (r: Reminder): MenuItem[] => [
  ...(r.completed_at ? [] : [{ icon: 'clock', label: 'Snooze', run: () => snooze(r.id) }, { icon: 'sun', label: 'Tomorrow', run: () => put(r, tomorrow(r, defTime())) }] as MenuItem[]),
  ...(shared(r) ? [{ icon: 'chat', label: 'Comments', run: () => go(`reminders/talk/${r.id}`) }] as MenuItem[] : []),
  ...(r.completed_at ? [] : [{ icon: 'timer', label: 'Start the clock', run: () => { startTimer(r.title, r.id); go('time'); } }] as MenuItem[]),
  { icon: 'flag', label: r.flagged ? 'Remove flag' : 'Flag', run: () => saveReminder(r.id, { flagged: !r.flagged }) }, 'line', { icon: 'trash', label: 'Delete', danger: true, run: () => deleteReminder(r.id) },
];

function addHere(init: Partial<Reminder>) { const r = createReminder(init); openRem(r.id); }

function ListView({ view, arg, wide, open }: { view: string; arg?: string; wide: boolean; open: string | null }) {
  const t = useToday();
  const lists = useStore((s) => s.lists);
  const reminders = useStore((s) => s.reminders);
  const query = useStore((s) => s.route.query);
  const [sharing, setSharing] = useState(() => view === 'list' && query.has('share')), [editing, setEditing] = useState(false);
  const me = useStore((s) => s.session?.user.id);
  const list = lists.find((l) => l.id === arg);
  const today = view === 'today';
  const mine = view === 'flagged' ? t.open.filter((r) => r.flagged) : view === 'list' ? t.open.filter((r) => r.list_id === arg) : t.open;
  const done = view === 'list' ? reminders.filter((r) => r.list_id === arg && r.completed_at && !r.parent_id).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!)).slice(0, 15) : [];
  const title = today ? 'Today' : view === 'flagged' ? 'Flagged' : view === 'all' ? 'All' : list?.name ?? 'List';
  const late = today ? t.overdue : mine.filter((r) => isOverdue(r)), rest = today ? t.today : mine.filter((r) => !isOverdue(r));
  const init = today ? { due_at: at(0, new Date().getHours() < 20 ? `${new Date().getHours() + 1}:00` : '21:00') } : view === 'flagged' ? { flagged: true } : view === 'list' ? { list_id: arg } : {};
  const people = list?.shared?.members ?? [];
  const menu = list && <><IB icon={people.length ? 'users' : 'share'} label={people.length ? 'People in this list' : 'Share this list'} tone={wide ? '' : 'bare'} onClick={() => setSharing(true)} /><IB icon="more" label="List options" tone={wide ? '' : 'bare'} onClick={(e) => openMenu(e, listMenu(list, me, () => setEditing(true)))} /></>;
  const count = late.length + rest.length;
  const add = <button className="btn pin" onClick={() => addHere(init)}><Icon name="plus" />{view === 'list' ? 'Add to this list' : 'New reminder'}</button>;
  const rows = (l: Reminder[]) => <Tickable>{l.map((r) => <Item key={r.id} r={r} open={open === r.id} hideList={view === 'list'} />)}</Tickable>;
  const body = <>
    {count > 0 && <>{(today || late.length > 0) && <Head title={today ? 'Due today' : late.length ? 'Late first' : ''} />}{rows([...late, ...rest])}</>}
    {!count && (today ? t.done.length ? <AllClear t={t} /> : <Empty icon="today" title="Nothing due today"><p>Try “remind me to call mum at 6”.</p><button className="btn pin" onClick={() => openCapture()}>Add a reminder</button></Empty>
      : <Empty icon={view === 'flagged' ? 'flag' : 'check'} title={view === 'flagged' ? 'Nothing flagged' : done.length ? 'All done here' : 'Nothing here yet'}><p>{view === 'flagged' ? 'Flag what matters most and find it here.' : done.length ? 'Add the next one when it comes up.' : 'Add the first one and it stays in this list.'}</p></Empty>)}
    {today && !!t.done.length && <><Head title="Done today" end={<Link to="reminders/done" className="more">All</Link>} />{rows(t.done)}</>}
    {!!done.length && <><Head title="Done" />{rows(done)}</>}
  </>;
  const sheets = <>{sharing && list && <ShareList list={list} onClose={() => setSharing(false)} />}{editing && list && <ListEdit list={list} onClose={() => setEditing(false)} />}</>;
  const total = mine.length + done.length;
  if (today) {
    const [a, b] = leftToday(t);
    return wide ? <div className="in"><WideHead over={longDay()} a={a} b={b} end={<SoFar t={t} />} /><div className="sect"><Tabs on="" />{add}</div>{body}</div>
      : <div className="in"><TopBar title="Reminders" sub={longDay()} /><Headline a={a} b={b} /><SoFar t={t} /><Tabs on="" /><Pane>{body}</Pane></div>;
  }
  return <div className={wide ? 'in thin' : 'in'}><Bar title={title} to="reminders/lists" sub={people.length ? undefined : plural(count, 'reminder')} end={<>{menu}{wide && add}</>} />
    {people.length > 0 && <div className="row"><Stack people={people} /><span className="small muted">{people.map((p) => (p.id === me ? 'You' : p.name)).join(', ')}</span></div>}
    {view === 'list' && total > 0 && <Bars done={done.length} of={total} />}
    {body}{!wide && <div className="foot" style={{ display: 'grid' }}>{add}</div>}{sheets}</div>;
}
function AllClear({ t }: { t: ReturnType<typeof useToday> }) {
  const next = t.open.filter((r) => r.due_at && dayDiff(new Date(r.due_at)) === 1).length;
  return <Empty icon="today" title="Nothing due. Go outside."><p>{next ? `Tomorrow has ${plural(next, 'thing')}, and ${next === 1 ? 'it' : 'they'} can wait.` : 'Tomorrow is free too.'}</p><button className="btn" onClick={() => go(`reminders/schedule?day=${toDateInput(new Date(Date.now() + 864e5))}`)}>See tomorrow</button></Empty>;
}

/** Makes a list, or changes its name and colour. */
export function ListEdit({ list, onClose }: { list?: ReminderList; onClose: () => void }) {
  const signedIn = useStore((s) => !!s.session && !s.expired);
  const [name, setName] = useState(list?.name ?? ''), [color, setColor] = useState<string>(() => list?.color ?? LIST_COLORS[useStore.getState().lists.length % LIST_COLORS.length]), [share, setShare] = useState(false);
  const save = () => {
    if (!name.trim()) return;
    if (list) { saveList(list.id, { name: name.trim(), color }); onClose(); return; }
    const l = createList(name, color); onClose(); go(`reminders/list/${l.id}${share ? '?share' : ''}`);
  };
  return <Sheet className="small" title={list ? 'Edit list' : 'New list'} onClose={onClose}>
    <Field label="Name">{(id) => <input id={id} className="input" autoFocus={!list} data-focus={!list || undefined} value={name} maxLength={60} placeholder="Wedding" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />}</Field>
    <h3 className="h-s">Colour</h3><div className="papers" role="group" aria-label="Colour">{LIST_COLORS.map((c) => <button key={c} aria-label={c[0].toUpperCase() + c.slice(1)} aria-pressed={listColor(color) === listColor(c)} style={{ ['--paper' as string]: listColor(c), width: 36, height: 36, ['--pin' as string]: '#111113' }} onClick={() => setColor(c)} />)}</div>
    {!list && signedIn && <div className="group"><div className="item"><Icon name="users" size={22} /><span className="tx"><b>Share it</b><span>Invite people when it's made</span></span><Switch on={share} set={setShare} label="Share it" /></div></div>}
    <button className="btn ink" disabled={!name.trim()} onClick={save}>{list ? 'Save' : 'Make the list'}</button></Sheet>;
}

/** Opens from the lists page and from the side on a computer. */
const newList = () => useStore.setState({ makingList: true });
export { newList };
export function NewList() { const on = useStore((s) => s.makingList); return on ? <ListEdit onClose={() => useStore.setState({ makingList: false })} /> : null; }
const listMenu = ({ id, name, shared }: ReminderList, me: string | undefined, edit: () => void): MenuItem[] => [
  { icon: 'pencil', label: 'Name and colour', run: edit }, 'line',
  { icon: 'trash', label: shared && shared.owner !== me ? 'Leave list' : 'Delete list', danger: true, run: async () => { if (await confirm(shared && shared.owner !== me ? { title: `Leave ${name}?`, text: 'It goes from your Pinboard. The others keep it.', ok: 'Leave', danger: true } : { title: `Delete ${name}?`, text: shared ? 'The list and everything in it go from everyone who shares it.' : 'The reminders in it are deleted too.', ok: 'Delete', danger: true })) { deleteList(id); go('reminders/lists'); } } },
];

function Lists() {
  const wide = useWide();
  const lists = sorted(useStore((s) => s.lists));
  const t = useToday();
  const habits = useHabits().length;
  const me = useStore((s) => s.session?.user.id);
  const a = t.open.length ? plural(t.open.length, 'thing') : 'Nothing open', b = `in ${plural(lists.length, 'list')}.`;
  const stats = <div className="stats">{([['reminders', 'Today', t.dueToday, 'yellow'], ['reminders/schedule', 'Scheduled', t.open.filter((r) => r.due_at).length, 'blue'], ['reminders/flagged', 'Flagged', t.open.filter((r) => r.flagged).length, 'peach']] as const).map(([to, l, n, c]) => <Link key={l} to={to} className={`stat paper-${c}`}><b className="num">{n}</b><span className="l">{l}</span></Link>)}</div>;
  const body = <>
    <Head title="My lists" end={<button className="more" onClick={newList}>New list</button>} />
    <div className="group">{lists.map((l) => { const n = t.open.filter((r) => r.list_id === l.id).length; return <Row key={l.id} to={`reminders/list/${l.id}`} lead={<span className="tile" style={{ background: listColor(l.color), color: '#111113' }}><Icon name={l.shared ? 'users' : 'list'} size={21} /></span>} title={l.name} sub={[n ? `${n} left` : 'All done', sharedWith(l, me)].filter(Boolean).join('. ')} />; })}{!lists.length && <button className="item muted" onClick={newList}><Icon name="plus" size={22} />Make your first list</button>}</div>
    <div className="group"><Row icon="list" title="Everything open" value={t.open.length || ''} to="reminders/all" /><Row icon="target" title="Habits" value={habits || 'Start one'} to="reminders/habits" /><Row icon="check" title="Done" value={`${t.weekDone} this week`} to="reminders/done" /></div></>;
  if (wide) return <div className="in"><WideHead over="Shared and your own" a={a} b={b} end={<button className="btn ink" onClick={newList}><Icon name="plus" />New list</button>} /><Tabs on="lists" /><div className="col gap16 thin">{stats}{body}</div></div>;
  return <div className="in"><TopBar title="Lists" sub="Shared and your own" /><Headline a={a} b={b} /><Tabs on="lists" />{stats}<Pane>{body}</Pane></div>;
}

function Done({ wide }: { wide: boolean }) {
  const reminders = useStore((s) => s.reminders);
  const list = reminders.filter((r) => r.completed_at && !r.parent_id).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
  const groups = new Map<string, Reminder[]>();
  for (const r of list.slice(0, 200)) { const k = relDay(new Date(r.completed_at!)); groups.set(k, [...(groups.get(k) ?? []), r]); }
  const month = new Date(), n = list.filter((r) => { const d = new Date(r.completed_at!); return d.getMonth() === month.getMonth() && d.getFullYear() === month.getFullYear(); }).length;
  const a = n ? plural(n, 'thing') : 'Nothing', b = `done in ${month.toLocaleDateString(undefined, { month: 'long' })}.`;
  const clear = async () => { if (await confirm({ title: 'Clear everything done?', text: `${plural(list.length, 'reminder')} will be deleted, and “How it's going” starts again from here. Goals keep their count.`, ok: 'Clear', danger: true, cancel: 'Keep them' })) clearDone(); };
  return <div className={wide ? 'in thin' : 'in'}>
    {wide ? <WideHead over="Done" a={a} b={b} /> : <><Bar title="Done" to="reminders/lists" />{!!list.length && <Headline a={a} b={b} />}</>}
    {[...groups].map(([k, v]) => <div key={k} className="col gap12"><h2 className="h-t">{k}</h2><Tickable>{v.map((r) => <Item key={r.id} r={r} />)}</Tickable></div>)}
    {list.length ? <div><button className="btn sm danger-soft" onClick={clear}>Clear everything done</button></div> : <Empty icon="check" title="Nothing done yet"><p>Tick something off and it lands here.</p></Empty>}
  </div>;
}

// ── Schedule ──

export type Ev = { key: string; at: Date | null; title: string; sub: string; paper: string; done?: boolean; run?: () => void };

export const dateEvs = (days: Coming[], d: Date) => days.filter((x) => dayDiff(ymdDate(x.occ), d) === 0).map((x): Ev => ({ key: x.item.id, at: null, title: x.item.title, sub: 'A date you keep', paper: 'peach', run: () => go(x.item.kind === 'mine' ? `dates/day/${x.item.id}` : 'dates') }));
export const calendarEvs = (events: CalEvent[], d: Date) => events.filter((e: CalEvent) => (e.allDay ? toDateInput(d) >= e.start.slice(0, 10) && toDateInput(d) < (e.end.slice(0, 10) > e.start.slice(0, 10) ? e.end.slice(0, 10) : `${e.start.slice(0, 10)}z`) : dayDiff(new Date(e.start), d) === 0)).map((e, i): Ev => ({ key: `c${i}`, at: e.allDay ? null : new Date(e.start), title: e.title, sub: [e.allDay ? '' : `${timeOf(new Date(e.start))} to ${timeOf(new Date(e.end))}`, e.calendar, e.location].filter(Boolean).join(', '), paper: 'blue' }));
export const reminderEvs = (reminders: Reminder[], lists: ReminderList[], d: Date) => onDay(reminders, d, tzNow()).map(({ r, at: a }): Ev => ({ key: r.id, at: r.all_day ? null : a, title: r.title, sub: [r.all_day ? 'Any time' : timeOf(a), lists.find((l) => l.id === r.list_id)?.name].filter(Boolean).join(', '), paper: 'yellow', done: !!r.completed_at, run: () => openRem(r.id) }));

/** Something is planned on that day. */
export const busy = (reminders: Reminder[], days: Coming[], cal: CalEvent[], d: Date) => onDay(reminders, d, tzNow()).some((x) => !x.r.completed_at) || calendarEvs(cal, d).length > 0 || days.some((x) => dayDiff(ymdDate(x.occ), d) === 0);
export const DayButton = ({ d, on, has, run }: { d: Date; on: boolean; has: boolean; run: () => void }) => <button className={has ? 'has' : ''} aria-pressed={on} aria-label={`${longDay(d)}${has ? ', something planned' : ''}`} onClick={run}><span aria-hidden="true">{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</span><b aria-hidden="true">{d.getDate()}</b><i /></button>;

/** One day from morning to night, with a line at the current time when it is today. */
export function Timeline({ evs, today }: { evs: Ev[]; today: boolean }) {
  const timed = evs.filter((e) => e.at).sort((a, b) => a.at!.getTime() - b.at!.getTime()), whole = evs.filter((e) => !e.at);
  const now = new Date();
  const hours = [...new Set(timed.map((e) => timeOf(e.at!)))].map((h) => ({ h, evs: timed.filter((e) => timeOf(e.at!) === h) }));
  const cut = hours.findIndex((x) => x.evs[0].at! > now);
  const nowLine = <div key="now" className="nowl" role="img" aria-label={`Now, ${timeOf(now)}`} />;
  const one = (e: Ev) => { const c = `ev paper-${e.paper} ${e.done ? 'done' : ''}`, inner = <><b lang={urdu(e.title)}>{e.title}</b><span className="m">{e.sub}</span></>; return e.run ? <button key={e.key} className={c} onClick={e.run}>{inner}</button> : <div key={e.key} className={c}>{inner}</div>; };
  return <div className="tl">
    {!!whole.length && <><span className="hr">All day</span><div className="slot">{whole.map(one)}</div></>}
    {hours.map((x, i) => <Fragment key={x.h}>{today && i === cut && nowLine}<span className="hr">{x.h}</span><div className="slot">{x.evs.map(one)}</div></Fragment>)}{today && cut < 0 && !!hours.length && nowLine}
  </div>;
}

function Schedule({ wide }: { wide: boolean }) {
  const reminders = useStore((s) => s.reminders);
  const lists = useStore((s) => s.lists);
  const query = useStore((s) => s.route.query), asked = query.get('day');
  const cal = useCalendarEvents();
  const days = useDays();
  useTick(60e3);
  const [day, setDay] = useState(() => (asked ? new Date(`${asked}T00:00`) : startOfDay())), [whole, setWhole] = useState(false);
  useEffect(() => { if (asked) setDay(new Date(`${asked}T00:00`)); }, [asked]);
  const monday = useMemo(() => { const d = new Date(day); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }, [day]);
  const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const list = (d: Date): Ev[] => [...dateEvs(days, d), ...calendarEvs(cal.events, d), ...reminderEvs(reminders, lists, d)];
  const evs = list(day), today = dayDiff(day) === 0, has = (d: Date) => busy(reminders, days, cal.events, d);
  const strip = <div className="strip" role="group" aria-label="Day">{Array.from({ length: 7 }, (_, i) => add(monday, i)).map((d) => <DayButton key={+d} d={d} on={dayDiff(d, day) === 0} has={has(d)} run={() => setDay(d)} />)}</div>;
  const make = () => addHere({ due_at: fromInputs(toDateInput(day), defTime()).toISOString() });
  const line = <>
    {evs.length ? <Timeline evs={evs} today={today} /> : <Empty icon="calendar" title="Nothing on this day"><button className="btn" onClick={make}><Icon name="plus" />Add a reminder</button></Empty>}
    {cal.errors.map((e) => <p key={e.id} className="hint bad">A calendar couldn't load. {e.error}</p>)}
  </>;
  const first = new Date(day.getFullYear(), day.getMonth(), 1), start = add(first, -((first.getDay() + 6) % 7)), weeks = Math.ceil(((first.getDay() + 6) % 7 + new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate()) / 7);
  const month = <div className="card"><div className="month">{Array.from({ length: 7 }, (_, i) => <i key={i} aria-hidden="true">{add(monday, i).toLocaleDateString(undefined, { weekday: 'narrow' })}</i>)}{Array.from({ length: weeks * 7 }, (_, i) => add(start, i)).map((d) => <button key={+d} className={`${d.getMonth() !== day.getMonth() ? 'out' : ''} ${has(d) ? 'has' : ''} ${dayDiff(d) === 0 ? 'td' : ''}`} aria-pressed={dayDiff(d, day) === 0} aria-label={longDay(d)} onClick={() => setDay(d)}>{d.getDate()}</button>)}</div></div>;
  const move = (n: number) => setDay(whole || wide ? new Date(day.getFullYear(), day.getMonth() + n, 1) : add(day, 7 * n)), step = whole || wide ? 'Month' : 'Week';
  const a = day.toLocaleDateString(undefined, { weekday: 'long' }), b = day.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const arrows = <span className="row gap8">{!today && <button className="chip sm" onClick={() => setDay(startOfDay())}>Today</button>}<IB icon="chevron-left" label={`${step} before`} size="sm" onClick={() => move(-1)} /><IB icon="chevron-right" label={`${step} after`} size="sm" onClick={() => move(1)} /></span>;
  const title = day.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  if (!wide) return <div className="in"><TopBar title="Schedule" sub={title} /><Headline a={a} b={b} /><Tabs on="schedule" /><div className="sect"><button className="chip sm" aria-pressed={whole} onClick={() => setWhole(!whole)}><Icon name="calendar" size={17} />Month</button>{arrows}</div>{!whole && strip}<Pane key={`${+day}${whole}`}>{whole && month}{line}<Link to="settings/calendars" className="small muted center" >Show my Google, Apple or Outlook calendar here</Link></Pane></div>;
  const coming = Array.from({ length: 21 }, (_, i) => add(day, i + 1)).flatMap((d) => list(d).filter((e) => !e.done).map((e) => ({ ...e, d }))).slice(0, 5);
  return (
    <div className="in"><WideHead over={title} a={a} b={b} end={<button className="btn ink" onClick={make}><Icon name="plus" />New reminder</button>} />
      <div className="withside"><div className="col gap16">{strip}{line}</div>
        <aside className="col gap16"><Head title={title} end={arrows} />{month}<Head title="Coming up" />{coming.length ? <div className="group">{coming.map((e) => <Row key={e.key + +e.d} title={e.title} sub={`${relDay(e.d)}${e.at ? `, ${timeOf(e.at)}` : ''}`} onClick={e.run} end={<></>} />)}</div> : <p className="card muted">Nothing in the next three weeks.</p>}
          <div className="group"><Row icon="calendar" title="Connect a calendar" sub="Google, Apple or Outlook" to="settings/calendars" /></div></aside></div>
    </div>
  );
}

// ── Details ──

const EARLY: [number, string][] = [[0, 'None'], [5, '5 minutes before'], [15, '15 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before'], [2880, '2 days before'], [10080, '1 week before']];
function Details({ r, onClose, panel }: { r: Reminder; onClose: () => void; panel?: boolean }) {
  const lists = sorted(useStore((s) => s.lists));
  const note = useStore((s) => s.notes.find((n) => n.id === r.note_id));
  const kids = useStore((s) => s.reminders).filter((x) => x.parent_id === r.id).sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at));
  const [title, setTitle] = useState(r.title);
  const [notes, setNotes] = useState(r.notes ?? '');
  const [url, setUrl] = useState(r.url ?? '');
  const [sub, setSub] = useState('');
  const [rep, setRep] = useState(false);
  const goals = useStore((s) => s.goals), talk = useStore((s) => s.comments.filter((c) => c.reminder_id === r.id).length);
  const last = useRef(r.id);
  useEffect(() => { if (last.current !== r.id) { last.current = r.id; setTitle(r.title); setNotes(r.notes ?? ''); setUrl(r.url ?? ''); setRep(false); } }, [r.id]);
  // A new reminder left without a name is dropped.
  const live = useRef({ id: r.id, title }); live.current = { id: r.id, title };
  useEffect(() => { const id = r.id; return () => { const x = useStore.getState().reminders.find((y) => y.id === id); if (x && !x.title.trim()) import('../lib/store').then(({ write }) => write([{ t: 'reminders', id, patch: null }])); }; }, [r.id]);
  const save = (p: Partial<Reminder>) => saveReminder(r.id, p);
  const due = r.due_at ? new Date(r.due_at) : null;
  const setDue = (date: string, time: string, allDay = r.all_day) => { const d = fromInputs(date, allDay ? '09:00' : time); if (!isNaN(+d)) save({ due_at: d.toISOString(), all_day: allDay }); };
  const list = lists.find((l) => l.id === r.list_id);
  if (rep) return <RepeatEdit r={r} onClose={() => setRep(false)} put={save} />;
  const chip = (l: string, on: boolean, run: () => void) => <button key={l} className="chip sm" aria-pressed={on} onClick={run}>{l}</button>;
  const day = (n: number) => { const d = startOfDay(); d.setDate(d.getDate() + n); setDue(toDateInput(d), due && !r.all_day ? toTimeInput(due) : defTime()); };
  const sat = (6 - new Date().getDay() + 7) % 7 || 7;
  return <>
    <div className="mbar">{panel ? <IB icon="x" label="Close" tone="bare" onClick={onClose} /> : <span />}<h2 className="h-s">Reminder</h2><button className="btn ink sm" onClick={onClose}>Done</button></div>
    <div className="row" style={{ alignItems: 'flex-start' }}><span style={{ marginTop: 10 }}><Check on={!!r.completed_at} toggle={() => { toggleReminder(r.id); onClose(); }} label={r.completed_at ? 'Mark not done' : 'Complete'} /></span><div className="grow"><textarea className="ta-t" aria-label="Title" rows={1} placeholder="What to remember" autoFocus={!r.title} data-focus={!r.title || undefined} value={title} maxLength={300} onChange={(e) => { const v = e.target.value.replace(/\n/g, ' '); setTitle(v); save({ title: v }); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
      <textarea className="ta-n muted" aria-label="Notes" rows={1} placeholder="Add a few words" value={notes} onChange={(e) => { setNotes(e.target.value); save({ notes: e.target.value || null }); }} /></div></div>
    <div className="group">
      <div className="item"><Icon name="calendar" size={22} /><span className="tx"><b>Day</b>{due && <span>{relDay(due)}</span>}</span><Switch on={!!due} label="Day" set={(v) => (v ? setDue(toDateInput(new Date()), new Date().getHours() < 20 ? `${String(new Date().getHours() + 1).padStart(2, '0')}:00` : '21:00', false) : save({ due_at: null, all_day: false, repeat: null, early_minutes: 0 }))} /></div>
      {due && <div style={{ padding: '12px 0' }} className="col gap12"><div className="chips">{chip('Today', dayDiff(due) === 0, () => day(0))}{chip('Tomorrow', dayDiff(due) === 1, () => day(1))}{chip('Weekend', dayDiff(due) === sat, () => day(sat))}{chip('Next week', dayDiff(due) === 7, () => day(7))}</div><input type="date" className="input low" aria-label="Date" value={toDateInput(due)} onChange={(e) => e.target.value && setDue(e.target.value, toTimeInput(due))} /></div>}
      {due && <div className="item"><Icon name="clock" size={22} /><span className="tx"><b>Time</b><span>{r.all_day ? 'Any time' : timeOf(due)}</span></span><Switch on={!r.all_day} label="Time" set={(v) => setDue(toDateInput(due), defTime(), !v)} /></div>}
      {due && !r.all_day && <div style={{ padding: '12px 0' }}><input type="time" className="input low" aria-label="Time" value={toTimeInput(due)} onChange={(e) => e.target.value && setDue(toDateInput(due), e.target.value)} /></div>}
      {due && <Row icon="repeat" title="Repeat" value={r.repeat ? describeRepeat(r.repeat) : 'Never'} onClick={() => setRep(true)} />}
      {due && <Row icon="bell" title="Early nudge" value={EARLY.find(([m]) => m === r.early_minutes)?.[1] ?? `${r.early_minutes} min before`} onClick={() => openMenu({ x: innerWidth - 40, y: innerHeight / 2 - 160 }, EARLY.map(([m, l]) => ({ label: l, checked: m === r.early_minutes, run: () => save({ early_minutes: m }) })))} />}
    </div>
    <div className="group">
      <Row icon="list" title="List" value={list?.name ?? 'None'} onClick={() => openMenu({ x: innerWidth - 40, y: innerHeight / 2 - 100 }, lists.map((l) => ({ label: l.name, color: listColor(l.color), checked: l.id === r.list_id, run: () => save({ list_id: l.id }) })))} />
      <div className="item"><Icon name="flag" size={22} /><span className="tx"><b>Flag</b></span><Switch on={r.flagged} label="Flag" set={(v) => save({ flagged: v })} /></div>
      <Row icon="sort" title="Priority" value={PRI[r.priority] || 'None'} onClick={() => openMenu({ x: innerWidth - 40, y: innerHeight / 2 - 60 }, ['None', 'Low', 'Medium', 'High'].map((l, n) => ({ label: l, checked: r.priority === n, run: () => save({ priority: n }) })))} />
      {(goals.length > 0 || r.goal_id) && <Row icon="target" title="Goal" value={goals.find((g) => g.id === r.goal_id)?.title ?? 'None'} onClick={() => openMenu({ x: innerWidth - 40, y: innerHeight / 2 - 60 }, [{ label: 'None', checked: !r.goal_id, run: () => save({ goal_id: null }) }, ...goals.map((g) => ({ label: g.title, checked: r.goal_id === g.id, run: () => save({ goal_id: g.id }) }))])} />}
      {list?.shared && <Row icon="chat" title="Comments" value={talk || 'Say something'} onClick={() => go(`reminders/talk/${r.id}`)} />}
      {note && <Row icon="doc" title="Note" value={note.title || 'Untitled'} onClick={() => go(`note/${note.id}`)} />}
      <div className="item"><Icon name="link" size={22} /><input className="ta-n grow" aria-label="Link" type="url" placeholder="Add a link" value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => { if (url && !safeUrl(url)) toast('That link does not look right.'); else save({ url: safeUrl(url) }); }} />{safeUrl(r.url) && <a className="chip sm quiet" href={safeUrl(r.url)!} target="_blank" rel="noopener noreferrer">Open</a>}</div>
    </div>
    {!!kids.length && <Bars done={kids.filter((k) => k.completed_at).length} of={kids.length} />}
    <div className="group">
      {kids.map((k) => <div key={k.id} className="row" style={{ minHeight: 54 }}><Check on={!!k.completed_at} toggle={() => toggleReminder(k.id, true)} label={k.title} /><input className="ta-n grow" style={{ textDecoration: k.completed_at ? 'line-through' : undefined }} aria-label="Step" defaultValue={k.title} onBlur={(e) => e.target.value.trim() && saveReminder(k.id, { title: e.target.value.trim() })} /><IB icon="x" label={`Delete ${k.title}`} tone="bare" size="sm" onClick={() => deleteReminder(k.id)} /></div>)}
      <form className="row" style={{ minHeight: 54 }} onSubmit={(e) => { e.preventDefault(); if (!sub.trim()) return; createReminder({ title: sub.trim(), parent_id: r.id, list_id: r.list_id, sort: kids.length }); setSub(''); }}><Icon name="plus" size={24} /><input className="ta-n grow" aria-label="Add a step" placeholder="Add a step" value={sub} onChange={(e) => setSub(e.target.value)} enterKeyHint="done" /></form></div>
    <button className="btn danger-soft" onClick={() => { deleteReminder(r.id); onClose(); }}>Delete reminder</button>
  </>;
}

const OPTS: [Repeat['freq'] | null, number, string][] = [[null, 1, 'Never'], ['daily', 1, 'Every day'], ['weekdays', 1, 'Weekdays'], ['weekly', 1, 'Every week'], ['weekly', 2, 'Every 2 weeks'], ['monthly', 1, 'Every month'], ['yearly', 1, 'Every year'], ['hourly', 1, 'Every hour']];
function RepeatEdit({ r, onClose, put }: { r: Reminder; onClose: () => void; put: (p: Partial<Reminder>) => void }) {
  const rep = r.repeat, due = new Date(r.due_at!);
  const days = rep?.days?.length ? rep.days : [due.getDay()];
  const set = (x: Partial<Repeat>) => put({ repeat: { ...rep!, ...x } });
  const cur = OPTS.find(([f, i]) => f === (rep?.freq ?? null) && i === (rep?.interval ?? 1));
  const until = rep?.until ? `, until ${new Date(`${rep.until}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}` : '';
  return <>
    <div className="mbar"><IB icon="chevron-left" label="Back" tone="bare" onClick={onClose} /><h2 className="h-s">How often?</h2><span /></div>
    <div className="chips many" role="radiogroup" aria-label="How often">{OPTS.map((o) => <button key={o[2]} role="radio" aria-checked={cur === o} className={`chip ${cur === o ? 'on' : ''}`} onClick={() => put({ repeat: o[0] ? { freq: o[0], interval: o[1], ...(o[0] === 'weekly' ? { days } : {}), ...(rep?.until ? { until: rep.until } : {}) } : null })}>{o[2]}</button>)}</div>
    {rep?.freq === 'weekly' && <><h3 className="h-s">On these days</h3><div className="wd" role="group" aria-label="On these days">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const name = new Date(2024, 0, 7 + d); return <DayDot key={d} on={days.includes(d)} label={name.toLocaleDateString(undefined, { weekday: 'long' })} letter={name.toLocaleDateString(undefined, { weekday: 'narrow' })} run={() => { const v = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort(); if (v.length) set({ days: v }); }} />; })}</div></>}
    {rep && <div className="group"><div className="item"><Icon name="flag" size={22} /><span className="tx"><b>Stop after a day</b></span><Switch on={!!rep.until} label="Stop after a day" set={(v) => set({ until: v ? toDateInput(new Date(Date.now() + 30 * 864e5)) : null })} /></div>{rep.until && <div style={{ padding: '12px 0' }}><input type="date" className="input low" aria-label="Last day" value={rep.until} min={toDateInput(new Date())} onChange={(e) => e.target.value && set({ until: e.target.value })} /></div>}</div>}
    {rep && <div className="banner"><Icon name="repeat" size={20} /><span className="grow">{describeRepeat(rep)}{r.all_day || rep.freq === 'hourly' ? '' : ` at ${clock(toTimeInput(due))}`}{until}</span></div>}
    <button className="btn ink" onClick={onClose}>Done</button>
  </>;
}
