import { Fragment, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Reminder, ReminderList, Repeat } from '../../shared/types';
import { describeRepeat } from '../../shared/recur';
import { createList, createReminder, deleteList, deleteReminder, go, openCapture, saveList, saveReminder, snooze, sorted, toast, toggleReminder, tzNow, useStore } from '../lib/store';
import { clock, dayDiff, dueLabel, fromInputs, isOverdue, isToday, LIST_COLORS, listColor, longDay, plural, relDay, safeUrl, startOfDay, timeOf, toDateInput, toTimeInput } from '../lib/format';
import { onDay } from '../lib/today';
import { useCalendarEvents, type CalEvent } from '../lib/calendar';
import { Check, confirm, Icon, IB, Link, openMenu, Paged, Pane, prompt, Ring, Row, Sheet, Switch, useWide, useTick, type MenuItem } from './ui';
import { Sticker } from './art';
import { useDays, useToday, ymdDate, type Coming } from './data';
import { TopBar } from './Board';
import { HabitEdit, Habits, useHabits } from './Habits';
import { sharedWith, ShareList } from './Together';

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
  useEffect(() => { if (id && !r) close(); }, [id, !r]);
  const body = view === 'lists' ? <Lists /> : view === 'schedule' ? <Schedule wide={wide} /> : view === 'done' ? <Done wide={wide} /> : view === 'habits' ? <Habits /> : <ListView key={view + arg} view={view} arg={arg} wide={wide} open={id} />;
  if (r?.habit) return <>{body}<HabitEdit key={r.id} h={r} onClose={close} /></>;
  if (wide && r) return <div className="withside"><div>{body}</div><aside className="panel" aria-label="Reminder details"><Details r={r} onClose={close} panel /></aside></div>;
  return <>{body}{r && !wide && <Sheet onClose={close} head={<></>}><Details r={r} onClose={close} /></Sheet>}</>;
}
const openRem = (id: string) => { const p = useStore.getState().route.path.join('/'); go(`${p.startsWith('reminders') ? p : 'reminders'}?open=${id}`, { replace: p.startsWith('reminders') }); };

const Tabs = ({ on }: { on: string }) => <div className="seg" role="group" aria-label="Reminders view">{[['', 'Today'], ['lists', 'Lists'], ['schedule', 'Schedule']].map(([v, l]) => <button key={l} aria-pressed={on === v} onClick={() => go(`reminders${v ? `/${v}` : ''}`, { replace: true })}>{l}</button>)}</div>;

export function Item({ r, now, open, hideList }: { r: Reminder; now?: boolean; open?: boolean; hideList?: boolean }) {
  const list = useStore((s) => s.lists.find((l) => l.id === r.list_id));
  const kids = useStore((s) => s.reminders).filter((x) => x.parent_id === r.id);
  const late = isOverdue(r);
  const paged = useContext(Paged); // there, a sideways swipe changes the screen instead
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const end = () => { const d = dx; start.current = null; setDx(0); if (d > 96) toggleReminder(r.id); else if (d < -96) { snooze(r.id); toast(`Snoozed until ${timeOf(new Date(Date.now() + (useStore.getState().profile.settings.snoozeMinutes ?? 60) * 60e3))}.`, { label: 'Undo', run: () => saveReminder(r.id, { due_at: r.due_at, all_day: r.all_day }) }); } };
  return (
    <div className="swipe">
      {dx !== 0 && <div className={`bg ${dx < 0 ? 'r' : ''}`} aria-hidden="true"><Icon name={dx < 0 ? 'clock' : 'check'} /></div>}
      <div className={`rem ${late ? 'late' : ''} ${now ? 'now' : ''} ${open ? 'open' : ''} ${r.completed_at ? 'done' : ''}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : undefined, touchAction: paged ? undefined : 'pan-y' }}
        onPointerDown={(e) => { if (!paged && e.pointerType !== 'mouse' && !r.completed_at) start.current = { x: e.clientX, y: e.clientY, on: false }; }}
        onPointerMove={(e) => { const s = start.current; if (!s) return; const x = e.clientX - s.x; if (!s.on && Math.abs(x) > 14 && Math.abs(x) > 2 * Math.abs(e.clientY - s.y)) { s.on = true; e.currentTarget.setPointerCapture(e.pointerId); } if (s.on) setDx(x); }}
        onPointerUp={end} onPointerCancel={() => { start.current = null; setDx(0); }}>
        <Check on={!!r.completed_at} late={late} toggle={() => toggleReminder(r.id)} label={r.completed_at ? `Mark ${r.title} not done` : `Complete ${r.title}`} />
        <button className="t" onClick={() => openRem(r.id)}>
          <b>{r.title || 'New reminder'}</b>
          <span className="m">
            {r.completed_at ? <span>Done {timeOf(new Date(r.completed_at))}</span> : r.due_at && <span className="when">{!r.all_day && isToday(r.due_at) ? timeOf(new Date(r.due_at)) : dueLabel(r)}</span>}
            {r.repeat && <span><Icon name="repeat" size={13} />{describeRepeat(r.repeat)}</span>}
            {!!kids.length && <span>{kids.filter((k) => k.completed_at).length} of {kids.length}</span>}
            {list && !hideList && <span className="tag"><i className="dotc" style={{ color: listColor(list.color), width: 7, height: 7 }} /><span className="ell">{list.name}</span></span>}
            {r.note_id && <span><Icon name="doc" size={13} />Note</span>}
          </span>
        </button>
        {r.priority > 0 && !r.completed_at && <span title={['', 'Low', 'Medium', 'High'][r.priority]} aria-label={`${['', 'Low', 'Medium', 'High'][r.priority]} priority`} style={{ color: ['', 'var(--info)', 'var(--warn)', 'var(--danger)'][r.priority], fontWeight: 700 }}>{'!'.repeat(r.priority)}</span>}
        {r.flagged && <span style={{ color: 'var(--list-peach)' }}><Icon name="flag" size={17} /></span>}
        <IB icon="more" label={`Options for ${r.title}`} tone="bare" size="sm" onClick={(e) => openMenu(e, itemMenu(r))} />
      </div>
    </div>
  );
}
const at = (days: number, hhmm: string) => { const d = startOfDay(); d.setDate(d.getDate() + days); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m); return d.toISOString(); };
const defTime = () => useStore.getState().profile.settings.defaultTime ?? '09:00';
const itemMenu = (r: Reminder): MenuItem[] => [
  ...(r.completed_at ? [] : [{ icon: 'clock', label: 'Snooze', run: () => snooze(r.id) }, { icon: 'sun', label: 'Tomorrow', run: () => saveReminder(r.id, { due_at: r.due_at && !r.all_day ? at(1, toTimeInput(new Date(r.due_at))) : at(1, defTime()) }) }] as MenuItem[]),
  { icon: 'flag', label: r.flagged ? 'Remove flag' : 'Flag', run: () => saveReminder(r.id, { flagged: !r.flagged }) }, 'line', { icon: 'trash', label: 'Delete', danger: true, run: () => deleteReminder(r.id) },
];

function addHere(init: Partial<Reminder>) { const r = createReminder(init); openRem(r.id); }

function ListView({ view, arg, wide, open }: { view: string; arg?: string; wide: boolean; open: string | null }) {
  const t = useToday();
  const lists = useStore((s) => s.lists);
  const reminders = useStore((s) => s.reminders);
  const [hide, setHide] = useState(false);
  const [sharing, setSharing] = useState(false);
  const me = useStore((s) => s.session?.user.id);
  const list = lists.find((l) => l.id === arg);
  const today = view === 'today';
  const mine = view === 'flagged' ? t.open.filter((r) => r.flagged) : view === 'list' ? t.open.filter((r) => r.list_id === arg) : t.open;
  const done = view === 'list' ? reminders.filter((r) => r.list_id === arg && r.completed_at && !r.parent_id).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!)).slice(0, 15) : [];
  const title = today ? 'Today' : view === 'flagged' ? 'Flagged' : view === 'all' ? 'All' : list?.name ?? 'List';
  const late = today ? t.overdue : mine.filter((r) => isOverdue(r)), rest = today ? t.today : mine.filter((r) => !isOverdue(r));
  const init = today ? { due_at: at(0, new Date().getHours() < 20 ? `${new Date().getHours() + 1}:00` : '21:00') } : view === 'flagged' ? { flagged: true } : view === 'list' ? { list_id: arg } : {};
  const people = sharedWith(list, me);
  const menu = list && <><IB icon="users" label={people ? 'People in this list' : 'Share this list'} tone={wide ? '' : 'soft'} onClick={() => setSharing(true)} /><IB icon="more" label="List options" tone={wide ? '' : 'soft'} onClick={(e) => openMenu(e, listMenu(list, me))} /></>;
  const count = late.length + rest.length;
  const Body = today && !wide ? Pane : Fragment;
  return (
    <div className="in">
      {wide ? <div className="phead"><div><h1 className="h-xl">{title}</h1><p>{today ? `${longDay()}. ` : ''}{today ? (t.total ? `${t.done.length} of ${t.total} done.` : 'Nothing due.') : `${plural(count, 'reminder')}${people ? `. ${people}` : ''}`}</p></div>
        <div className="row gap8">{menu}{today && !!t.done.length && <button className="btn line" onClick={() => setHide(!hide)}>{hide ? 'Show done' : 'Hide done'}</button>}<button className="btn volt" onClick={() => addHere(init)}><Icon name="plus" size={18} />New reminder</button></div></div>
        : today ? <><TopBar sub={longDay()} title="Reminders" /><Tabs on="" /></> : <div className="mhead"><IB icon="chevron-left" label="Back" onClick={() => go('reminders/lists')} /><h1 className="h2 grow ell" style={{ color: list ? undefined : undefined }}>{title}</h1>{menu}<IB icon="plus" label="New reminder" tone="volt" onClick={() => addHere(init)} /></div>}
      {today && !wide && t.total > 0 && t.dueToday > 0 && <div className="tally"><Ring value={t.done.length / t.total} size={64} stroke={9}><b className="num" style={{ fontSize: 15 }}>{Math.round((t.done.length / t.total) * 100)}%</b></Ring>{([['Due', t.today.length], ['Done', t.done.length], ['Overdue', t.overdue.length]] as const).map(([l, n]) => <span key={l} className={l === 'Overdue' && n ? 'dangertext' : ''}><b className="num">{n}</b>{l}</span>)}</div>}
      {today && wide && t.total > 0 && <div className="card big row gap24" style={{ borderRadius: 32 }}><Ring value={t.done.length / t.total} size={112} stroke={12}><b className="num" style={{ fontSize: 23 }}>{Math.round((t.done.length / t.total) * 100)}%</b></Ring><ul className="grow small">{([['calendar', 'Due today', t.today.length], ['check', 'Done', t.done.length], ['clock', 'Overdue', t.overdue.length]] as const).map(([i, l, n]) => <li key={l} className="row" style={{ padding: '4px 0' }}><Icon name={i} size={16} /><span className="grow muted">{l}</span><b style={{ fontSize: 15 }}>{n}</b></li>)}</ul></div>}
      {!wide && people && <p className="small muted row gap8" style={{ padding: '0 4px' }}><Icon name="users" size={15} />{people}</p>}
      {sharing && list && <ShareList list={list} onClose={() => setSharing(false)} />}
      <Body>{!!late.length && <><h2 className="small dangertext" style={{ fontWeight: 600, padding: '2px 4px 0' }}>Overdue</h2>{late.map((r) => <Item key={r.id} r={r} open={open === r.id} hideList={view === 'list'} />)}</>}
      {!!rest.length && <>{!!late.length && <h2 className="small muted" style={{ fontWeight: 600, padding: '4px 4px 0' }}>{today ? 'Today' : 'Next'}</h2>}{rest.map((r) => <Item key={r.id} r={r} now={today && t.next?.id === r.id && open !== r.id} open={open === r.id} hideList={view === 'list'} />)}</>}
      {!count && (today && t.done.length ? <AllClear t={t} /> : <div className="empty" style={{ flex: 1, minHeight: 300 }}><Sticker badge={view === 'flagged' ? 'flag' : 'check'} tone="volt" pin={false} /><h2 className="h2">{today ? 'Nothing due today.' : 'Nothing here yet.'}</h2><p>{today ? 'Try “remind me to call mum at 6”.' : 'Add the first one and it stays in this list.'}</p><button className="btn volt" onClick={() => (today ? openCapture() : addHere(init))}>Add a reminder</button></div>)}
      {today && !hide && !!t.done.length && count > 0 && <><h2 className="small muted" style={{ fontWeight: 600, padding: '4px 4px 0' }}>Done today</h2>{t.done.map((r) => <Item key={r.id} r={r} open={open === r.id} />)}</>}
      {!!done.length && <details><summary className="small muted" style={{ padding: 6, cursor: 'pointer' }}>Done ({done.length})</summary><div className="col gap8" style={{ marginTop: 8 }}>{done.map((r) => <Item key={r.id} r={r} hideList />)}</div></details>}</Body>
    </div>
  );
}
function AllClear({ t }: { t: ReturnType<typeof useToday> }) {
  const tomorrow = t.open.filter((r) => r.due_at && dayDiff(new Date(r.due_at)) === 1).length;
  return <div className="empty" style={{ flex: 1, minHeight: 320, gap: 14 }}><Ring value={1} size={150} stroke={14}><span style={{ color: 'var(--brand-text)' }}><Icon name="check" size={48} w={2.5} /></span></Ring><h2 className="h1">That's everything for today.</h2><p>{plural(t.done.length, 'thing')} done.{tomorrow ? ` ${plural(tomorrow, 'reminder')} tomorrow.` : ''}</p><button className="btn" onClick={() => go('reminders/schedule')}>See tomorrow</button></div>;
}

async function newList() { const v = await prompt({ title: 'New list', placeholder: 'Name', ok: 'Create' }); if (v) go(`reminders/list/${createList(v, LIST_COLORS[useStore.getState().lists.length % LIST_COLORS.length]).id}`); }
export { newList };
const listMenu = ({ id, name, color, shared }: ReminderList, me?: string): MenuItem[] => [
  { icon: 'pencil', label: 'Rename', run: async () => { const v = await prompt({ title: 'Rename list', value: name }); if (v) saveList(id, { name: v }); } },
  { over: 'Colour' }, ...LIST_COLORS.map((c): MenuItem => ({ label: c[0].toUpperCase() + c.slice(1), color: listColor(c), checked: listColor(color) === listColor(c), run: () => saveList(id, { color: c }) })), 'line',
  { icon: 'trash', label: shared && shared.owner !== me ? 'Leave list' : 'Delete list', danger: true, run: async () => { if (await confirm(shared && shared.owner !== me ? { title: `Leave ${name}?`, text: 'It goes from your Pinboard. The others keep it.', ok: 'Leave', danger: true } : { title: `Delete ${name}?`, text: shared ? 'The list and everything in it go from everyone who shares it.' : 'The reminders in it are deleted too.', ok: 'Delete', danger: true })) { deleteList(id); go('reminders/lists'); } } },
];

function Lists() {
  const wide = useWide();
  const lists = sorted(useStore((s) => s.lists));
  const t = useToday();
  const habits = useHabits().length;
  const me = useStore((s) => s.session?.user.id);
  const sched = t.open.filter((r) => r.due_at).length;
  const Body = wide ? Fragment : Pane;
  return (
    <div className="in">
      {wide ? <div className="phead"><h1 className="h-xl">Lists</h1><button className="btn volt" onClick={newList}><Icon name="plus" size={18} />New list</button></div> : <><TopBar sub={plural(t.open.length, 'open reminder')} title="Reminders" /><Tabs on="lists" /></>}
      <Body>
      <div className={wide ? 'hero3' : 'two'} style={wide ? { gridTemplateColumns: 'repeat(4,1fr)' } : undefined}>
        {([['reminders', 'calendar', 'Today', t.dueToday, 'ink'], ['reminders/schedule', 'clock', 'Scheduled', sched, ''], ['reminders/flagged', 'flag', 'Flagged', t.open.filter((r) => r.flagged).length, 'volt'], ['reminders/all', 'list', 'All', t.open.length, '']] as const).map(([to, i, l, n, c]) => <Link key={l} to={to} className={`stat ${c}`}><span className="row" style={{ justifyContent: 'space-between' }}><span className="tile round" style={c === 'ink' ? { background: 'var(--contrast-2)', color: 'var(--volt)' } : c === 'volt' ? { background: '#141612', color: 'var(--volt)' } : undefined}><Icon name={i} size={18} /></span><span className="num">{n}</span></span><b style={{ fontWeight: 500 }}>{l}</b></Link>)}
      </div>
      <Link to="reminders/done" className="card row" ><span className="tile round"><Icon name="check" size={18} /></span><b className="grow" style={{ fontWeight: 500 }}>Done</b><span className="muted">{t.weekDone} this week</span><Icon name="chevron-right" size={18} /></Link>
      <Link to="reminders/habits" className="card row"><span className="tile round"><Icon name="flame" size={18} /></span><b className="grow" style={{ fontWeight: 500 }}>Habits</b><span className="muted">{habits || 'Start one'}</span><Icon name="chevron-right" size={18} /></Link>
      <h2 className="h3" style={{ padding: '4px 4px 0' }}>My lists</h2>
      {!!lists.length && <div className="card rows" style={{ paddingBlock: 4 }}>{lists.map((l) => <Row key={l.id} to={`reminders/list/${l.id}`} title={<span className="row"><i className="dotc" style={{ color: listColor(l.color), width: 12, height: 12 }} />{l.name}{l.shared && <Icon name="users" size={15} />}</span>} sub={sharedWith(l, me) || undefined} value={t.open.filter((r) => r.list_id === l.id).length} />)}</div>}
      <button className="card dash row" style={{ background: 'none', justifyContent: 'center', color: 'var(--text-2)' }} onClick={newList}><Icon name="plus" size={18} />New list</button>
      </Body>
    </div>
  );
}

function Done({ wide }: { wide: boolean }) {
  const reminders = useStore((s) => s.reminders);
  const list = reminders.filter((r) => r.completed_at && !r.parent_id).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
  const groups = new Map<string, Reminder[]>();
  for (const r of list.slice(0, 200)) { const k = relDay(new Date(r.completed_at!)); groups.set(k, [...(groups.get(k) ?? []), r]); }
  const clear = async () => { if (await confirm({ title: 'Clear everything that is done?', text: `${plural(list.length, 'reminder')} will be deleted.`, ok: 'Clear', danger: true })) { const { write } = await import('../lib/store'); write(list.flatMap((r) => [r, ...reminders.filter((k) => k.parent_id === r.id)]).map((r) => ({ t: 'reminders', id: r.id, patch: null }))); } };
  return <div className="in">
    {wide ? <div className="phead"><h1 className="h-xl">Done</h1>{!!list.length && <button className="btn line" onClick={clear}>Clear</button>}</div> : <div className="mhead"><IB icon="chevron-left" label="Back" onClick={() => go('reminders/lists')} /><h1 className="h2 grow">Done</h1>{!!list.length && <button className="chip sm" onClick={clear}>Clear</button>}</div>}
    {[...groups].map(([k, v]) => <div key={k} className="col gap8"><h2 className="small muted" style={{ fontWeight: 600, padding: '4px 4px 0' }}>{k}</h2>{v.map((r) => <Item key={r.id} r={r} />)}</div>)}
    {!list.length && <div className="empty" style={{ flex: 1, minHeight: 300 }}><Sticker badge="check" tone="volt" pin={false} /><h2 className="h2">Nothing done yet</h2><p>Tick something off and it lands here.</p></div>}
  </div>;
}

// ── Schedule ──

export type Ev = { key: string; at: Date | null; title: string; sub: string; color: string; done?: boolean; run?: () => void };

export const dateEvs = (days: Coming[], d: Date) => days.filter((x) => dayDiff(ymdDate(x.occ), d) === 0).map((x): Ev => ({ key: x.item.id, at: null, title: x.item.title, sub: 'Dates', color: 'var(--list-lilac)', run: () => go(x.item.kind === 'mine' ? `dates/day/${x.item.id}` : 'dates') }));
export const calendarEvs = (events: CalEvent[], d: Date) => events.filter((e: CalEvent) => (e.allDay ? toDateInput(d) >= e.start.slice(0, 10) && toDateInput(d) < (e.end.slice(0, 10) > e.start.slice(0, 10) ? e.end.slice(0, 10) : `${e.start.slice(0, 10)}z`) : dayDiff(new Date(e.start), d) === 0)).map((e, i): Ev => ({ key: `c${i}`, at: e.allDay ? null : new Date(e.start), title: e.title, sub: [e.allDay ? '' : `${timeOf(new Date(e.start))} to ${timeOf(new Date(e.end))}`, e.calendar, e.location].filter(Boolean).join(' · '), color: listColor(e.color ?? 'blue') }));
export const reminderEvs = (reminders: Reminder[], lists: ReminderList[], d: Date) => onDay(reminders, d, tzNow()).map(({ r, at: a }): Ev => ({ key: r.id, at: r.all_day ? null : a, title: r.title, sub: [r.all_day ? 'All day' : timeOf(a), lists.find((l) => l.id === r.list_id)?.name].filter(Boolean).join(' · '), color: listColor(lists.find((l) => l.id === r.list_id)?.color), done: !!r.completed_at, run: () => openRem(r.id) }));

/** One day from morning to night, with a line at the current time when it is today. */
export function Timeline({ evs, today }: { evs: Ev[]; today: boolean }) {
  const timed = evs.filter((e) => e.at).sort((a, b) => a.at!.getTime() - b.at!.getTime()), whole = evs.filter((e) => !e.at);
  const now = new Date();
  const cut = timed.findIndex((e) => e.at! > now);
  const nowLine = <div key="now" className="nowl" role="img" aria-label={`Now, ${timeOf(now)}`} />;
  const one = (e: Ev) => { const inner = <><i style={{ background: e.color }} /><span className="grow"><b style={{ display: 'block' }}>{e.title}</b><span className="m">{e.sub}</span></span></>; return e.run ? <button className={`ev ${e.done ? 'done' : ''}`} onClick={e.run}>{inner}</button> : <div className="ev">{inner}</div>; };
  return <>
    {!!whole.length && <div className="tl"><span className="hr">All day</span><div className="col gap8">{whole.map((e) => <Fragment key={e.key}>{one(e)}</Fragment>)}</div></div>}
    <div className="tl">{timed.flatMap((e, i) => [today && i === cut ? nowLine : null, <span key={`h${e.key}`} className="hr">{timeOf(e.at!)}</span>, <Fragment key={e.key}>{one(e)}</Fragment>])}{today && cut < 0 && !!timed.length && nowLine}</div>
  </>;
}

function Schedule({ wide }: { wide: boolean }) {
  const reminders = useStore((s) => s.reminders);
  const lists = useStore((s) => s.lists);
  const cal = useCalendarEvents();
  const days = useDays();
  useTick(60e3);
  const [day, setDay] = useState(() => startOfDay());
  const monday = useMemo(() => { const d = new Date(day); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }, [day]);
  const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const list = (d: Date): Ev[] => [
    ...dateEvs(days, d),
    ...calendarEvs(cal.events, d),
    ...reminderEvs(reminders, lists, d),
  ];
  const evs = list(day);
  const today = dayDiff(day) === 0;
  const has = (d: Date) => onDay(reminders, d, tzNow()).some((x) => !x.r.completed_at) || calendarEvs(cal.events, d).length > 0 || days.some((x) => dayDiff(ymdDate(x.occ), d) === 0);
  const strip = <div className="strip" role="group" aria-label="Day">{Array.from({ length: 7 }, (_, i) => add(monday, i)).map((d) => <button key={+d} className={has(d) ? 'has' : ''} aria-pressed={dayDiff(d, day) === 0} aria-label={d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => setDay(d)}>{d.toLocaleDateString(undefined, { weekday: 'narrow' })}<b>{d.getDate()}</b><i /></button>)}</div>;
  const line = <>
    <Timeline evs={evs} today={today} />
    {!evs.length && <div className="empty" style={{ minHeight: 220 }}><h2 className="h2">Nothing on this day.</h2><button className="btn" onClick={() => addHere({ due_at: (() => { const d = fromInputs(toDateInput(day), defTime()); return d.toISOString(); })() })}><Icon name="plus" size={18} />Add a reminder</button></div>}
    {cal.errors.map((e) => <p key={e.id} className="hint bad">A calendar couldn't load. {e.error}</p>)}
  </>;
  const month = day.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const head = <div className="sect" style={{ padding: '0 4px' }}><h2 className="h3">{month}</h2><div className="row gap8">{!today && <button className="chip sm" onClick={() => setDay(startOfDay())}>Today</button>}<IB icon="chevron-left" label="Week before" size="sm" onClick={() => setDay(add(day, -7))} /><IB icon="chevron-right" label="Week after" size="sm" onClick={() => setDay(add(day, 7))} /></div></div>;
  if (!wide) return <div className="in"><TopBar sub={longDay(day)} title="Reminders" /><Tabs on="schedule" />{head}{strip}<Pane key={+day}>{line}<Link to="settings/calendars" className="small muted center">Show my Google, Apple or Outlook calendar here</Link></Pane></div>;
  const first = new Date(day.getFullYear(), day.getMonth(), 1), start = add(first, -((first.getDay() + 6) % 7));
  const coming = Array.from({ length: 21 }, (_, i) => add(day, i + 1)).flatMap((d) => list(d).filter((e) => !e.done).map((e) => ({ ...e, d }))).slice(0, 5);
  return (
    <div className="in">
      <div className="phead"><div><h1 className="h-xl">Schedule</h1><p>{longDay(day)}</p></div><button className="btn volt" onClick={() => addHere({ due_at: fromInputs(toDateInput(day), defTime()).toISOString() })}><Icon name="plus" size={18} />New reminder</button></div>
      <div className="withside"><div className="col gap16">{head}{strip}{line}</div>
        <aside className="col gap16"><div className="card big"><div className="month">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x, i) => <i key={i}>{x}</i>)}{Array.from({ length: 42 }, (_, i) => add(start, i)).map((d) => <button key={+d} className={`${d.getMonth() !== day.getMonth() ? 'out' : ''} ${has(d) ? 'has' : ''} ${dayDiff(d) === 0 ? 'td' : ''}`} aria-pressed={dayDiff(d, day) === 0} aria-label={longDay(d)} onClick={() => setDay(d)}>{d.getDate()}</button>)}</div></div>
          <div className="card big"><div className="over">Coming up</div><div className="rows" style={{ marginTop: 6 }}>{coming.map((e) => <Row key={e.key + +e.d} title={e.title} sub={`${relDay(e.d)}${e.at ? `, ${timeOf(e.at)}` : ''}`} onClick={e.run} end={<></>} />)}{!coming.length && <p className="small muted" style={{ paddingTop: 8 }}>Nothing in the next three weeks.</p>}</div></div>
          <Link to="settings/calendars" className="card row"><span className="tile"><Icon name="calendar" size={18} /></span><span className="grow">Connect a calendar</span><Icon name="chevron-right" size={18} /></Link></aside></div>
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
  const last = useRef(r.id);
  useEffect(() => { if (last.current !== r.id) { last.current = r.id; setTitle(r.title); setNotes(r.notes ?? ''); setUrl(r.url ?? ''); setRep(false); } }, [r.id]);
  // A new reminder left without a name is dropped.
  const live = useRef({ id: r.id, title }); live.current = { id: r.id, title };
  useEffect(() => { const id = r.id; return () => { const x = useStore.getState().reminders.find((y) => y.id === id); if (x && !x.title.trim()) import('../lib/store').then(({ write }) => write([{ t: 'reminders', id, patch: null }])); }; }, [r.id]);
  const put = (p: Partial<Reminder>) => saveReminder(r.id, p);
  const due = r.due_at ? new Date(r.due_at) : null;
  const setDue = (date: string, time: string, allDay = r.all_day) => { const d = fromInputs(date, allDay ? '09:00' : time); if (!isNaN(+d)) put({ due_at: d.toISOString(), all_day: allDay }); };
  const list = lists.find((l) => l.id === r.list_id);
  if (rep) return <RepeatEdit r={r} onClose={() => setRep(false)} put={put} />;
  const chip = (l: string, on: boolean, run: () => void) => <button key={l} className="chip sm" aria-pressed={on} onClick={run}>{l}</button>;
  const day = (n: number) => { const d = startOfDay(); d.setDate(d.getDate() + n); setDue(toDateInput(d), due && !r.all_day ? toTimeInput(due) : defTime()); };
  const sat = (6 - new Date().getDay() + 7) % 7 || 7;
  return <>
    <div className="mbar"><button className="btn quiet sm" style={{ justifySelf: 'start', paddingInline: 6 }} onClick={() => { deleteReminder(r.id); onClose(); }}>Delete</button><h2 className="h3">Details</h2><button className="btn volt sm" onClick={onClose}>Done</button></div>
    <div className="card" style={{ paddingBlock: 6 }}><textarea className="ta-t" aria-label="Title" rows={1} placeholder="What to remember" autoFocus={!r.title} value={title} maxLength={300} onChange={(e) => { const v = e.target.value.replace(/\n/g, ' '); setTitle(v); put({ title: v }); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
      <textarea className="ta-n" aria-label="Notes" rows={1} placeholder="Add notes" value={notes} onChange={(e) => { setNotes(e.target.value); put({ notes: e.target.value || null }); }} /></div>
    <div className="card rows" style={{ paddingBlock: 4 }}>
      <div className="item"><span className="tile"><Icon name="calendar" size={19} /></span><span className="tx"><b>Date</b>{due && <span className="brandtext">{relDay(due)}</span>}</span><Switch on={!!due} label="Date" set={(v) => (v ? setDue(toDateInput(new Date()), new Date().getHours() < 20 ? `${String(new Date().getHours() + 1).padStart(2, '0')}:00` : '21:00', false) : put({ due_at: null, all_day: false, repeat: null, early_minutes: 0 }))} /></div>
      {due && <div style={{ padding: '10px 0 12px' }} className="col gap8"><div className="chips">{chip('Today', dayDiff(due) === 0, () => day(0))}{chip('Tomorrow', dayDiff(due) === 1, () => day(1))}{chip('Weekend', dayDiff(due) === sat, () => day(sat))}{chip('Next week', dayDiff(due) === 7, () => day(7))}</div><input type="date" className="input" aria-label="Date" value={toDateInput(due)} onChange={(e) => e.target.value && setDue(e.target.value, toTimeInput(due))} /></div>}
      {due && <div className="item"><span className="tile"><Icon name="clock" size={19} /></span><span className="tx"><b>Time</b>{!r.all_day && <span className="brandtext">{timeOf(due)}</span>}</span><Switch on={!r.all_day} label="Time" set={(v) => setDue(toDateInput(due), defTime(), !v)} /></div>}
      {due && !r.all_day && <div style={{ padding: '10px 0 12px' }}><input type="time" className="input" aria-label="Time" value={toTimeInput(due)} onChange={(e) => e.target.value && setDue(toDateInput(due), e.target.value)} /></div>}
      {due && <Row icon="repeat" title="Repeat" value={r.repeat ? describeRepeat(r.repeat) : 'Never'} onClick={() => setRep(true)} />}
      {due && <Row icon="bell" title="Early reminder" value={EARLY.find(([m]) => m === r.early_minutes)?.[1] ?? `${r.early_minutes} min before`} onClick={() => openMenu({ x: innerWidth - 40, y: innerHeight / 2 - 160 }, EARLY.map(([m, l]) => ({ label: l, checked: m === r.early_minutes, run: () => put({ early_minutes: m }) })))} />}
    </div>
    <div className="card"><div className="over" style={{ marginBottom: 10 }}>Priority</div><div className="pri" role="group" aria-label="Priority">{([[1, 'Low', 'info'], [2, 'Medium', 'warn'], [3, 'High', 'danger']] as const).map(([n, l, c]) => <button key={l} aria-pressed={r.priority === n} style={{ background: `var(--${c}-soft)`, color: c === 'danger' ? 'var(--on-danger-soft)' : 'var(--text)' }} onClick={() => put({ priority: r.priority === n ? 0 : n })}><i className="dotc" style={{ color: `var(--${c})` }} />{l}</button>)}</div></div>
    <div className="card rows" style={{ paddingBlock: 4 }}>
      <div className="item"><span className="tile"><Icon name="flag" size={19} /></span><span className="tx"><b>Flag</b></span><Switch on={r.flagged} label="Flag" set={(v) => put({ flagged: v })} /></div>
      <Row title={<span className="row"><span className="tile"><i className="dotc" style={{ color: listColor(list?.color), width: 12, height: 12 }} /></span>List</span>} value={list?.name ?? 'None'} onClick={() => openMenu({ x: innerWidth - 40, y: innerHeight / 2 - 100 }, lists.map((l) => ({ label: l.name, color: listColor(l.color), checked: l.id === r.list_id, run: () => put({ list_id: l.id }) })))} />
      {note && <Row icon="doc" title="Note" value={<span className="ell" style={{ display: 'block', maxWidth: 160 }}>{note.title || 'Untitled'}</span>} onClick={() => go(`note/${note.id}`)} />}
      <div className="item"><span className="tile"><Icon name="link" size={19} /></span><input className="ta-n grow" style={{ minHeight: 0 }} aria-label="Link" type="url" placeholder="Add a link" value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => { if (url && !safeUrl(url)) toast('That link does not look right.'); else put({ url: safeUrl(url) }); }} />{safeUrl(r.url) && <a className="chip sm" href={safeUrl(r.url)!} target="_blank" rel="noopener noreferrer">Open</a>}</div>
    </div>
    <div className="card"><div className="over" style={{ marginBottom: 6 }}>Subtasks</div>
      {kids.map((k) => <div key={k.id} className="row" style={{ minHeight: 44 }}><Check on={!!k.completed_at} toggle={() => toggleReminder(k.id, true)} label={k.title} /><input className="ta-n grow" style={{ minHeight: 0, textDecoration: k.completed_at ? 'line-through' : undefined }} aria-label="Subtask" defaultValue={k.title} onBlur={(e) => e.target.value.trim() && saveReminder(k.id, { title: e.target.value.trim() })} /><IB icon="x" label={`Delete ${k.title}`} tone="bare" size="sm" onClick={() => deleteReminder(k.id)} /></div>)}
      <form className="row" style={{ minHeight: 44 }} onSubmit={(e) => { e.preventDefault(); if (!sub.trim()) return; createReminder({ title: sub.trim(), parent_id: r.id, list_id: r.list_id, sort: kids.length }); setSub(''); }}><span style={{ width: 26, display: 'grid', placeItems: 'center', color: 'var(--text-3)' }}><Icon name="plus" size={18} /></span><input className="ta-n grow" style={{ minHeight: 0 }} aria-label="Add subtask" placeholder="Add subtask" value={sub} onChange={(e) => setSub(e.target.value)} enterKeyHint="done" /></form></div>
    {panel ? null : <span />}
  </>;
}

const OPTS: [Repeat['freq'] | null, number, string][] = [[null, 1, 'Never'], ['daily', 1, 'Every day'], ['weekdays', 1, 'Weekdays'], ['weekly', 1, 'Every week'], ['weekly', 2, 'Every 2 weeks'], ['monthly', 1, 'Every month'], ['yearly', 1, 'Every year'], ['hourly', 1, 'Every hour']];
function RepeatEdit({ r, onClose, put }: { r: Reminder; onClose: () => void; put: (p: Partial<Reminder>) => void }) {
  const rep = r.repeat, due = new Date(r.due_at!);
  const days = rep?.days?.length ? rep.days : [due.getDay()];
  const set = (x: Partial<Repeat>) => put({ repeat: { ...rep!, ...x } });
  const cur = OPTS.find(([f, i]) => f === (rep?.freq ?? null) && i === (rep?.interval ?? 1));
  return <>
    <div className="mbar"><IB icon="chevron-left" label="Back" size="sm" tone="soft" onClick={onClose} /><h2 className="h3">Repeat</h2><button className="btn volt sm" onClick={onClose}>Done</button></div>
    <div className="card rows" role="radiogroup" aria-label="Repeat" style={{ paddingBlock: 2 }}>{OPTS.map((o) => <button key={o[2]} role="radio" aria-checked={cur === o} className="item" style={{ minHeight: 52 }} onClick={() => put({ repeat: o[0] ? { freq: o[0], interval: o[1], ...(o[0] === 'weekly' ? { days } : {}), ...(rep?.until ? { until: rep.until } : {}) } : null })}><span className="grow">{o[2]}</span><span className="radio" /></button>)}</div>
    {rep?.freq === 'weekly' && <><div className="over">On these days</div><div className="wd">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const name = new Date(2024, 0, 7 + d); return <button key={d} aria-pressed={days.includes(d)} aria-label={name.toLocaleDateString(undefined, { weekday: 'long' })} onClick={() => { const v = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort(); if (v.length) set({ days: v }); }}>{name.toLocaleDateString(undefined, { weekday: 'narrow' })}</button>; })}</div></>}
    {rep && <div className="card rows" style={{ paddingBlock: 4 }}><div className="item"><span className="tile"><Icon name="calendar" size={19} /></span><span className="tx"><b>End repeat</b></span><Switch on={!!rep.until} label="End repeat" set={(v) => set({ until: v ? toDateInput(new Date(Date.now() + 30 * 864e5)) : null })} /></div>{rep.until && <div style={{ padding: '10px 0' }}><input type="date" className="input" aria-label="Last day" value={rep.until} min={toDateInput(new Date())} onChange={(e) => e.target.value && set({ until: e.target.value })} /></div>}</div>}
    {rep && <p className="small muted center">{describeRepeat(rep)}{r.all_day || rep.freq === 'hourly' ? '' : ` at ${clock(toTimeInput(due))}`}{rep.until ? `, until ${new Date(`${rep.until}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}` : ''}</p>}
  </>;
}

