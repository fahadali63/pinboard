import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GoogleData } from '../../shared/google';
import { reached, spent, spentText } from '../../shared/goals';
import { plannedOn } from '../../shared/habits';
import { go, liveNotes, openCapture, state, toast, toggleReminder, useStore } from '../lib/store';
import { useCalendarEvents, type CalEvent } from '../lib/calendar';
import { connectGoogle, finishGoogle, tickTask, useGoogle } from '../lib/google';
import { dayDiff, longDay, noteStamp, plural, relDay, timeOf, toDateInput } from '../lib/format';
import { weekStart } from '../lib/today';
import { Bars, Check, Empty, Head, Headline, Icon, IB, Link, openMenu, Pane, Row, urdu, useTick, useWide } from './ui';
import { Cards, TopBar, WideHead } from './Board';
import { busy, calendarEvs, dateEvs, DayButton, Item, laterMenu, reminderEvs, Timeline } from './Reminders';
import { useDays, useToday } from './data';
import { HabitList, useHabits } from './Habits';

type Today = ReturnType<typeof useToday>;
const TRY = ['Call mum at 6', 'Pay rent on the 1st every month', 'Water the plants every Sunday'];
export const leftToday = (t: Today): [string, string] => (!t.total ? ['Nothing due', 'today.'] : t.dueToday ? [plural(t.dueToday, 'thing'), 'left today.'] : ['All done', 'for today.']);
export const SoFar = ({ t }: { t: Today }) => t.total ? <div className="sofar"><Bars done={t.done.length} of={t.total} /><span className="t">{t.done.length} of {t.total} done</span></div> : null;

export function Dashboard() {
  const wide = useWide();
  const t = useToday();
  const reminders = useStore((s) => s.reminders);
  const lists = useStore((s) => s.lists);
  const loading = useStore((s) => s.firstSync);
  const notes = useStore((s) => s.notes);
  const g = useGoogle();
  const now = new Date();
  const days = useDays(), cal = useCalendarEvents().events;
  const evs = [...dateEvs(days, now), ...calendarEvs(cal, now), ...reminderEvs(reminders, lists, now)];
  const fresh = !reminders.length && !evs.length && !g?.tasks.length && !g?.mail.length;
  const today = toDateInput(now), left = useHabits().filter((h) => plannedOn(h.repeat, today) && !h.log?.includes(today)).length;
  const [view, setView] = useState('next');
  const [a, b] = fresh ? (loading ? ['Looking at', 'your day.'] : ['Nothing yet.', 'A good start.']) as [string, string] : leftToday(t);
  const list = [...t.overdue, ...t.open.filter((r) => !t.overdue.includes(r))].filter((r) => r.id !== t.next?.id);
  const off = g?.failed.includes('calendar') && <p className="hint" role="status">Google Calendar couldn't load. It tries again in a few minutes.</p>;
  const day = evs.length ? <Timeline evs={evs} today /> : <p className="card muted">Nothing on today.</p>;
  const body = fresh && (loading ? <><div className="sk" style={{ height: 160 }} role="status" aria-label="Loading" /><div className="sk" style={{ height: 220 }} /></> : <><Fresh />{g?.ready && !g.connected && <Connect g={g} />}</>);

  if (!wide) {
    const views: [string, string, number][] = [['next', 'Up next', list.length], ['habits', 'Habits', left], ['day', 'Schedule', evs.length]];
    if (g?.parts.includes('tasks')) views.push(['tasks', 'Google Tasks', g.tasks.length]);
    if (g?.parts.includes('mail')) views.push(['mail', 'Email', g.mail.length]);
    if (g?.ready && !g.connected) views.push(['google', 'Google', 0]);
    const on = views.some(([k]) => k === view) ? view : 'next';
    return <div className="in"><TopBar title="Dashboard" sub={longDay()} /><Headline a={a} b={b} />
      {body ? <Pane>{body}</Pane> : <><SoFar t={t} /><Next t={t} />
        <div className="chips" role="group" aria-label="Show">{views.map(([k, l, n]) => <button key={k} className="chip" aria-pressed={on === k} onClick={() => setView(k)}>{l}{n > 0 && <span className="n">{n}</span>}</button>)}</div>
        <Pane key={on}>
          {on === 'next' && (list.length ? <Tickable>{list.slice(0, 20).map((r) => <Item key={r.id} r={r} />)}</Tickable> : <p className="card muted">Nothing else to do. Tap + when something comes up.</p>)}{on === 'next' && <More />}
          {on === 'habits' && <HabitList />}
          {on === 'day' && <><Week days={days} cal={cal} />{day}{off}</>}
          {on === 'tasks' && g && <Tasks g={g} />}
          {on === 'mail' && g && <Mail g={g} />}
          {on === 'google' && g && <Connect g={g} />}
        </Pane></>}
    </div>;
  }
  const board = liveNotes(notes).slice(0, 4);
  return (
    <div className="in"><WideHead over={longDay()} a={a} b={b} end={!fresh && <SoFar t={t} />} />
      {body || <><div className="grid2">
        <div className="col"><Next t={t} /><Head title="Up next" end={<Link to="reminders/all" className="more">All {t.open.length}</Link>} />{list.length ? <Tickable>{list.slice(0, 5).map((r) => <Item key={r.id} r={r} />)}</Tickable> : <p className="card muted">Nothing else to do.</p>}{g?.parts.includes('tasks') && <Tasks g={g} />}
          <Head title="Today, hour by hour" end={<Link to="reminders/schedule" className="more">Open Schedule</Link>} />{day}{off}</div>
        <div className="col"><Week days={days} cal={cal} /><Head title="Habits" end={<Link to="reminders/habits" className="more">All</Link>} /><HabitList />{t.weekDone > 0 && <Done t={t} />}<More />{g?.parts.includes('mail') && <Mail g={g} />}{g?.ready && !g.connected && <Connect g={g} />}</div></div>
        {!!board.length && <><Head title="On your board" end={<Link to="board" className="more">See all</Link>} /><Cards notes={board} /></>}</>}
    </div>
  );
}

/** Three pages that have no place in the bar. */
export function More() {
  const goals = useStore((s) => s.goals), times = useStore((s) => s.times), reminders = useStore((s) => s.reminders), run = times.find((x) => x.running), today = toDateInput(new Date());
  useTick(run ? 20e3 : 60e3);
  const open = goals.filter((g) => reached(g, reminders) < g.target).length, ms = times.filter((x) => x.day === today).reduce((n, x) => n + spent(x), 0);
  return <div className="group"><Row icon="activity" paper="green" title="How it's going" sub="Your week, month and year" to="progress" /><Row icon="flag" paper="lilac" title="Goals" sub={goals.length ? (open ? `${open} on the way` : 'All reached') : 'Something to work towards'} to="goals" /><Row icon="timer" paper="blue" title="Time" sub={run ? `${run.title}, still going` : ms ? `${spentText(ms)} today` : 'See where the day goes'} to="time" /></div>;
}
/** What comes next, on the one dark card. */
export function Next({ t }: { t: Today }) {
  const next = t.next, at = next && new Date(next.due_at!), mins = at ? Math.round((at.getTime() - Date.now()) / 60e3) : 0;
  if (!next || !at) return null;
  const soon = mins < 1 ? 'Now' : mins < 60 ? `in ${mins} min` : mins < 720 ? `in ${plural(Math.round(mins / 60), 'hour')}` : relDay(at) === 'Today' ? 'Today' : relDay(at);
  return <section className="hero" aria-label="Next"><div className="row"><button className="grow words" onClick={() => go(`reminders?open=${next.id}`)}><span className="over">Next, {timeOf(at)}</span><span className="h-m" lang={urdu(next.title)}>{next.title}</span></button><span className="soon">{soon}</span></div>
    <div className="two"><button className="btn pin" onClick={() => toggleReminder(next.id)}><Icon name="check" size={18} />Done</button><button className="btn white" onClick={(e) => openMenu(e, laterMenu(next))}><Icon name="clock" size={18} />Later</button></div></section>;
}

/** A ticked row leaves the list. The keyboard keeps its place instead of dropping back to the top of the page. */
export function Tickable({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const ticked = useRef<number | null>(null);
  useEffect(() => {
    const at = ticked.current;
    ticked.current = null;
    if (at === null || document.activeElement !== document.body) return;
    const checks = box.current!.querySelectorAll<HTMLElement>('.check');
    (checks[Math.min(at, checks.length - 1)] ?? box.current)?.focus({ preventScroll: true });
  });
  return <div ref={box} tabIndex={-1} className="group" style={{ outline: 0 }} onClickCapture={(e) => { const c = (e.target as HTMLElement).closest('.check'); if (c) ticked.current = [...box.current!.querySelectorAll('.check')].indexOf(c); }}>{children}</div>;
}

/** This week, with a dot on days that hold something. Opens that day in Schedule. */
function Week({ days, cal }: { days: ReturnType<typeof useDays>; cal: CalEvent[] }) {
  const reminders = useStore((s) => s.reminders), monday = weekStart();
  return <div className="strip" role="group" aria-label="This week">{Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)).map((d) => <DayButton key={+d} d={d} on={dayDiff(d) === 0} has={busy(reminders, days, cal, d)} run={() => go(`reminders/schedule?day=${toDateInput(d)}`)} />)}</div>;
}
function Done({ t }: { t: Today }) {
  const max = Math.max(1, ...t.week.map((d) => d.count));
  return (
    <section className="card big col gap16"><div className="sect"><h2 className="h-s">Done this week</h2><span className="small muted">{plural(t.weekDone, 'thing')}</span></div>
      <ol className="chart">{t.week.map((d) => <li key={+d.day} className={`${d.ahead === 0 ? 'on' : ''} ${d.count ? 'has' : ''}`}><span className="sr">{longDay(d.day)}{d.ahead === 0 ? ', today' : ''}: {d.ahead > 0 ? 'still to come' : `${d.count} done`}</span><span className="col" aria-hidden="true">{d.count > 0 && <b>{d.count}</b>}<i style={{ height: `${(d.count / max) * 96}px` }} /></span><span aria-hidden="true">{d.day.toLocaleDateString(undefined, { weekday: 'narrow' })}</span></li>)}</ol></section>
  );
}

// ── Google ──

/** Google Tasks stay in Google: ticking one off here ticks it off there. They are not part of the counts above. */
function Tasks({ g }: { g: GoogleData }) {
  const [all, setAll] = useState(false);
  const today = toDateInput(new Date());
  const list = all ? g.tasks : g.tasks.slice(0, 5);
  return <>
    <Head title="Google Tasks" end={g.tasks.length > 5 && <button className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `All ${g.tasks.length}`}</button>} />
    {list.length ? <div className="group">{list.map((t) => { const late = !!t.due && t.due < today; return <div key={t.list + t.id} className={`rem ${late ? 'late' : ''}`}><Check on={false} toggle={() => void tickTask(t)} label={`Complete ${t.title}`} /><span className="t"><b>{t.title}</b><span className="m">{t.due && <span className="when">{relDay(new Date(`${t.due}T12:00`))}</span>}<span className="ell">{t.listName}</span></span></span></div>; })}</div>
      : <p className="card muted">{g.failed.includes('tasks') ? "Google Tasks couldn't load. It tries again in a few minutes." : 'No open tasks.'}</p>}
  </>;
}
function Mail({ g }: { g: GoogleData }) {
  return <>
    <Head title="Email to look at" />
    {g.mail.length ? <div className="group">{g.mail.slice(0, 6).map((m) => <div key={m.id} className="item"><span className="tile paper-peach"><Icon name="mail" size={21} /></span><a className="tx" style={{ textDecoration: 'none' }} href={`https://mail.google.com/mail/?authuser=${encodeURIComponent(g.email ?? '')}#all/${encodeURIComponent(m.thread)}`} target="_blank" rel="noopener noreferrer"><b className="ell">{m.from}</b><span className="ell">{m.subject}</span><span className="sr">{m.starred ? 'Starred. ' : ''}Opens Gmail</span></a><span className="val">{noteStamp(m.at)}</span><IB icon="plus" label={`Make a reminder from ${m.subject}`} tone="bare" size="sm" onClick={() => openCapture({ text: `Remind me to reply to ${m.from}: ${m.subject}` })} /></div>)}</div>
      : <p className="card muted">{g.failed.includes('mail') ? "Gmail couldn't load. It tries again in a few minutes." : 'Nothing waiting for you.'}</p>}
    <p className="hint">Starred, or important and unread. Pinboard sees who wrote and the subject, never the text.</p>
  </>;
}
function Connect({ g }: { g: GoogleData }) {
  return <section className="card big col gap12"><h2 className="h-s">{g.ended ? 'Connect Google again' : 'Add your Google'}</h2><p className="small muted">{g.ended ? 'Google ended the connection. This happens now and then.' : 'See your calendar, Google Tasks and email that needs you, right here. You choose which.'}</p><button className="btn" onClick={() => void connectGoogle().catch((e: Error) => toast(e.message))}>{g.ended ? 'Connect again' : 'Connect Google'}</button></section>;
}

/** Where Google sends the browser back to. */
let finishing = '';
export function GoogleBack() {
  const q = useStore((s) => s.route.query);
  useEffect(() => {
    const code = q.get('code'), key = q.get('state');
    if (code && code === finishing) return;
    finishing = code ?? '';
    go('dashboard', { replace: true }); // the code should not stay in the address
    if (!code || !key) { toast(q.get('error') === 'access_denied' ? 'Google was not connected.' : 'That did not finish. Try connecting again.'); return; }
    if (!state().session) { toast('Sign in to Pinboard first, then connect Google.'); return; }
    void finishGoogle(code, key).then(() => toast('Google is connected.', undefined, 'check'), (e: Error) => toast(e.message));
  }, []);
  return null;
}

function Fresh() {
  return <Empty icon="today" title="A clean slate"><p>Try one of these. Tap it and see what Pinboard makes of it.</p><div className="chips many" style={{ justifyContent: 'center' }}>{TRY.map((x) => <button key={x} className="chip" onClick={() => openCapture({ text: x })}>{x}</button>)}</div><button className="btn pin" onClick={() => openCapture()}><Icon name="plus" />Add my own</button></Empty>;
}
