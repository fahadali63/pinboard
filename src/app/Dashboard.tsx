import { Fragment, useEffect, useRef, useState } from 'react';
import type { GoogleData } from '../../shared/google';
import { go, openCapture, state, toast, tzNow, useStore } from '../lib/store';
import { listNames } from '../lib/actions';
import { useCalendarEvents } from '../lib/calendar';
import { connectGoogle, finishGoogle, tickTask, useGoogle } from '../lib/google';
import { longDay, noteStamp, plural, relDay, toDateInput } from '../lib/format';
import { asTodo } from '../lib/today';
import { Check, Icon, Link, Pane, Ring, useWide } from './ui';
import { Sticker } from './art';
import { TopBar } from './Board';
import { calendarEvs, dateEvs, Item, reminderEvs, Timeline, type Ev } from './Reminders';
import { useDays, useToday } from './data';
import { HabitList, useHabits } from './Habits';
import { plannedOn } from '../../shared/habits';

type Today = ReturnType<typeof useToday>;
const TRY = ['Call mum at 6', 'Pay rent on the 1st every month', 'Water the plants every Sunday'];

export function Dashboard() {
  const wide = useWide();
  const t = useToday();
  const reminders = useStore((s) => s.reminders);
  const lists = useStore((s) => s.lists);
  const loading = useStore((s) => s.firstSync);
  const g = useGoogle();
  const now = new Date();
  const evs = [...dateEvs(useDays(), now), ...calendarEvs(useCalendarEvents().events, now), ...reminderEvs(reminders, lists, now)];
  const fresh = !reminders.length && !evs.length && !g?.tasks.length && !g?.mail.length;
  if (!wide && !fresh) return <Phone t={t} evs={evs} g={g} />;
  const Body = wide ? Fragment : Pane;
  return (
    <div className="in">
      {wide ? <div className="phead"><div><h1 className="h-xl">Dashboard</h1><p>{longDay()}</p></div></div> : <TopBar sub={longDay()} title="Dashboard" />}
      <Body>
      {fresh && loading ? <div className="two" role="status" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="sk" style={{ height: 108, borderRadius: 24 }} />)}</div>
        : fresh ? <><Fresh />{g?.ready && !g.connected && <Connect g={g} />}</> : <>
          <Stats t={t} />
          <div className="dash2">
            <div className="col gap24"><UpNext t={t} />{g?.parts.includes('tasks') && <Tasks g={g} />}<section className="col gap8"><Head title="Today's schedule" to="reminders/schedule" link="Open Schedule" />{evs.length ? <Timeline evs={evs} today /> : <p className="card muted">Nothing on today.</p>}{g?.failed.includes('calendar') && <p className="hint" role="status">Google Calendar couldn't load. It tries again in a few minutes.</p>}</section></div>
            <div className="col gap16"><Progress t={t} /><section className="col gap8"><Head title="Habits" to="reminders/habits" link="Open Habits" /><HabitList /></section><Week t={t} />{g?.parts.includes('mail') && <Mail g={g} />}{g?.ready && !g.connected && <Connect g={g} />}</div>
          </div>
        </>}
      </Body>
    </div>
  );
}

/** On a phone the whole day fits one screen: today and the week, four counts, and one list at a time below. */
function Phone({ t, evs, g }: { t: Today; evs: Ev[]; g: ReturnType<typeof useGoogle> }) {
  const [view, setView] = useState('next');
  const part = t.total ? t.done.length / t.total : 0;
  const max = Math.max(1, ...t.week.map((d) => d.count));
  const list = [...t.overdue, ...t.open.filter((r) => !t.overdue.includes(r))].slice(0, 20);
  const today = toDateInput(new Date()), left = useHabits().filter((h) => plannedOn(h.repeat, today) && !h.log?.includes(today)).length;
  const views: [string, string, number][] = [['next', 'Up next', t.open.length], ['habits', 'Habits', left], ['day', 'Schedule', evs.length]];
  if (g?.parts.includes('tasks')) views.push(['tasks', 'Google Tasks', g.tasks.length]);
  if (g?.parts.includes('mail')) views.push(['mail', 'Email', g.mail.length]);
  if (g?.ready && !g.connected) views.push(['google', 'Google', 0]);
  const on = views.some(([k]) => k === view) ? view : 'next';
  return (
    <div className="in">
      <TopBar sub={longDay()} title="Dashboard" />
      <section className="today" aria-label="Today and this week">
        <Ring value={part} size={104} stroke={12} track="rgb(255 255 255 / .16)"><b className="num" style={{ fontSize: 24 }}>{Math.round(part * 100)}%</b></Ring>
        <div className="grow"><h2 className="h3">{!t.total ? 'Nothing due today' : t.dueToday ? `${t.done.length} of ${t.total} done` : 'All done today'}</h2>
          <ol>{t.week.map((d) => <li key={+d.day} className={d.ahead === 0 ? 'td' : ''}><span className="sr">{longDay(d.day)}: {d.ahead > 0 ? 'still to come' : `${d.count} done`}</span><i aria-hidden="true" style={{ height: `${Math.max(12, (d.count / max) * 100)}%` }} className={d.count ? 'has' : ''} /><span aria-hidden="true">{d.day.toLocaleDateString(undefined, { weekday: 'narrow' })}</span></li>)}</ol></div>
      </section>
      <div className="four">{([['reminders', t.dueToday, 'Today', 'yellow'], ['reminders/schedule', t.later.length, 'Coming', 'blue'], ['reminders/all', t.open.length, 'Open', 'lilac'], ['reminders/done', t.done.length, 'Done', 'green']] as const).map(([to, n, l, c]) => <Link key={l} to={to} className={`paper-${c}`}><b className="num">{n}</b><span>{l}</span></Link>)}</div>
      <div className="chips" role="group" aria-label="Show">{views.map(([k, l, n]) => <button key={k} className="chip" aria-pressed={on === k} onClick={() => setView(k)}>{l}{n > 0 && <span className="n">{n}</span>}</button>)}</div>
      <Pane key={on}>
        {on === 'next' && (list.length ? list.map((r) => <Item key={r.id} r={r} />) : <p className="card muted">Nothing left to do. Tap + when something comes up.</p>)}
        {on === 'habits' && <HabitList />}
        {on === 'day' && <>{evs.length ? <Timeline evs={evs} today /> : <p className="card muted">Nothing on today.</p>}{g?.failed.includes('calendar') && <p className="hint" role="status">Google Calendar couldn't load. It tries again in a few minutes.</p>}</>}
        {on === 'tasks' && g && <Tasks g={g} />}
        {on === 'mail' && g && <Mail g={g} />}
        {on === 'google' && g && <Connect g={g} />}
      </Pane>
    </div>
  );
}

const Head = ({ title, to, link }: { title: string; to: string; link: string }) => <div className="sect" style={{ padding: '0 4px' }}><h2 className="h3">{title}</h2><Link to={to} className="chip sm" aria-label={link}>See all</Link></div>;

function Stats({ t }: { t: Today }) {
  const all = [
    ['reminders', 'To do today', t.dueToday, t.overdue.length ? `${t.overdue.length} overdue` : 'None overdue', t.overdue.length > 0],
    ['reminders/schedule', 'Coming up', t.later.length, `${t.soon} in the next 7 days`, false],
    ['reminders/all', 'Open', t.open.length, `${t.undated} without a date`, false],
    ['reminders/done', 'Done today', t.done.length, `${t.weekDone} this week`, false],
  ] as const;
  return <div className="stats4">{all.map(([to, l, n, sub, bad]) => <Link key={l} to={to} className="stat"><b style={{ fontWeight: 500 }}>{l}</b><span><span className="num" style={{ display: 'block' }}>{n}</span><span className={`l ${bad ? 'dangertext' : ''}`}>{sub}</span></span></Link>)}</div>;
}

/** Opens Capture with what was typed, so it is shown before it is saved. */
function QuickAdd() {
  const [v, setV] = useState('');
  const add = () => {
    if (!v.trim()) return;
    openCapture({ text: asTodo(v, { tz: tzNow(), defaultTime: state().profile.settings.defaultTime, lists: listNames() }) });
    setV('');
  };
  return <form className="addbar" onSubmit={(e) => { e.preventDefault(); add(); }}><input aria-label="Add a to-do" placeholder="Add a to-do" value={v} onChange={(e) => setV(e.target.value)} /><button className="ib ink" aria-label="Add to-do" disabled={!v.trim()}><Icon name="plus" /></button></form>;
}

function UpNext({ t }: { t: Today }) {
  const box = useRef<HTMLDivElement>(null);
  const ticked = useRef<number | null>(null);
  const list = [...t.overdue, ...t.open.filter((r) => !t.overdue.includes(r))].slice(0, 5);
  // A ticked row leaves the list. Keep the keyboard's place instead of dropping back to the top of the page.
  useEffect(() => {
    const at = ticked.current;
    ticked.current = null;
    if (at === null || document.activeElement !== document.body) return;
    const checks = box.current!.querySelectorAll<HTMLElement>('.check');
    (checks[Math.min(at, checks.length - 1)] ?? box.current)?.focus({ preventScroll: true });
  }, [t.open]);
  return (
    <section className="col gap8">
      <Head title="Up next" to="reminders/all" link="See all open reminders" />
      <QuickAdd />
      <div ref={box} tabIndex={-1} className="col gap8" style={{ outline: 0 }} onClickCapture={(e) => { const c = (e.target as HTMLElement).closest('.check'); if (c) ticked.current = [...box.current!.querySelectorAll('.check')].indexOf(c); }}>
        {list.map((r) => <Item key={r.id} r={r} />)}
        {!list.length && <p className="card muted">Nothing left to do. Add something above when it comes up.</p>}
      </div>
      {t.open.length > list.length && <span className="small muted" style={{ padding: '0 4px' }}>and {t.open.length - list.length} more</span>}
    </section>
  );
}

function Progress({ t }: { t: Today }) {
  const part = t.total ? t.done.length / t.total : 0;
  return (
    <section className="prog" aria-label="Today's progress">
      <Ring value={part} size={112} stroke={12}><b className="num" style={{ fontSize: 24 }}>{Math.round(part * 100)}%</b></Ring>
      <div className="grow"><h2 className="h3">Today's progress</h2><p className="small muted" style={{ marginTop: 4 }}>{!t.total ? 'Nothing due today.' : t.dueToday ? `${t.done.length} of ${t.total} done.` : `All ${t.total} done.`}</p></div>
    </section>
  );
}

function Week({ t }: { t: Today }) {
  const max = Math.max(1, ...t.week.map((d) => d.count));
  return (
    <section className="weekc">
      <h2 className="h3">Done this week</h2>
      <p className="small">{t.weekDone ? `${plural(t.weekDone, 'to-do')} finished since Monday.` : 'Tick something off and it shows up here.'}</p>
      <ol>{t.week.map((d) => <li key={+d.day} className={d.ahead === 0 ? 'td' : ''} title={d.ahead > 0 ? undefined : `${longDay(d.day)}: ${d.count} done`}>
        <span className="sr">{longDay(d.day)}{d.ahead === 0 ? ', today' : ''}: {d.ahead > 0 ? 'still to come' : `${d.count} done`}</span>
        <span className="bar" aria-hidden="true">{d.ahead <= 0 && <b>{d.count}</b>}<i style={{ height: `${(d.count / max) * 100}px` }} /></span>
        <span aria-hidden="true">{d.day.toLocaleDateString(undefined, { weekday: 'short' })}</span>
      </li>)}</ol>
    </section>
  );
}

// ── Google ──

/** Google Tasks stay in Google: ticking one off here ticks it off there. They are not part of the counts above. */
function Tasks({ g }: { g: GoogleData }) {
  const [all, setAll] = useState(false);
  const today = toDateInput(new Date());
  const list = all ? g.tasks : g.tasks.slice(0, 5);
  return (
    <section className="col gap8">
      <div className="sect" style={{ padding: '0 4px' }}><h2 className="h3">Google Tasks</h2>{g.tasks.length > 5 && <button className="chip sm" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${g.tasks.length}`}</button>}</div>
      {list.map((t) => { const late = !!t.due && t.due < today; return <div key={t.list + t.id} className={`rem ${late ? 'late' : ''}`}><Check on={false} late={late} toggle={() => void tickTask(t)} label={`Complete ${t.title}`} /><span className="t"><b>{t.title}</b><span className="m">{t.due && <span className="when">{relDay(new Date(`${t.due}T12:00`))}</span>}<span className="tag"><span className="ell">{t.listName}</span></span></span></span></div>; })}
      {!list.length && <p className="card muted">{g.failed.includes('tasks') ? "Google Tasks couldn't load. It tries again in a few minutes." : 'No open tasks.'}</p>}
    </section>
  );
}
function Mail({ g }: { g: GoogleData }) {
  return (
    <section className="card big">
      <h2 className="h3">Email to look at</h2><p className="small muted" style={{ marginTop: 4 }}>Starred, or important and unread.</p>
      <div className="rows" style={{ marginTop: 6 }}>{g.mail.slice(0, 6).map((m) => <a key={m.id} className="item" href={`https://mail.google.com/mail/?authuser=${encodeURIComponent(g.email ?? '')}#all/${encodeURIComponent(m.thread)}`} target="_blank" rel="noopener noreferrer"><span className="tx"><b className="ell">{m.subject}</b><span className="ell">{m.from}</span></span><span className="val">{m.starred && <span className="sr">Starred, </span>}{noteStamp(m.at)}</span><span className="sr">Opens Gmail</span></a>)}</div>
      {!g.mail.length && <p className="muted" style={{ marginTop: 12 }}>{g.failed.includes('mail') ? "Gmail couldn't load. It tries again in a few minutes." : 'Nothing waiting for you.'}</p>}
    </section>
  );
}
function Connect({ g }: { g: GoogleData }) {
  return (
    <section className="card big col gap12">
      <div className="row"><span className="tile brand"><Icon name={g.ended ? 'circle-alert' : 'calendar'} size={18} /></span><h2 className="h3">{g.ended ? 'Connect Google again' : 'Add your Google'}</h2></div>
      <p className="small muted">{g.ended ? 'Google ended the connection. This happens now and then.' : 'See your calendar, Google Tasks and email that needs you, right here. You choose which.'}</p>
      <button className="btn line" onClick={() => void connectGoogle().catch((e: Error) => toast(e.message))}>{g.ended ? 'Connect again' : 'Connect Google'}</button>
    </section>
  );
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
  return (
    <div className="empty" style={{ flex: 1, minHeight: 420, gap: 16 }}>
      <Sticker badge="check" tone="volt" pin={false} />
      <h2 className="h1">Your day, in one place</h2>
      <p>Add your first to-do. What's due, what's next and what you've finished will show up here.</p>
      <div style={{ width: 'min(440px, 100%)' }}><QuickAdd /></div>
      <div className="row gap8 wrap" style={{ justifyContent: 'center' }}>{TRY.map((x) => <button key={x} className="chip line" onClick={() => openCapture({ text: x })}>{x}</button>)}</div>
      <button className="btn quiet sm" onClick={() => go('dates')}>Or add a birthday in Dates</button>
    </div>
  );
}
