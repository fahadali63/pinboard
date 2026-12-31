// Habits: small things done again and again, with this week and the row of days on view.
import { useState } from 'react';
import type { Reminder, Repeat } from '../../shared/types';
import { bestStreak, nextPlanned, plannedOn, streak } from '../../shared/habits';
import { describeRepeat } from '../../shared/recur';
import { zonedToUtc } from '../../shared/time';
import { createReminder, deleteReminder, go, saveReminder, state, todayYmd, toggleHabit, tzNow, useStore } from '../lib/store';
import { clock, plural, toDateInput, toTimeInput } from '../lib/format';
import { weekStart } from '../lib/today';
import { DayDot, Empty, Field, Headline, Icon, IB, Sheet, Switch, useTick, useWide } from './ui';
import type { IconName } from './art';
import { Bar, WideHead } from './Board';

export const useHabits = () => { useTick(60e3); return useStore((s) => s.reminders).filter((r) => r.habit && !r.parent_id).sort((a, b) => a.created_at.localeCompare(b.created_at)); };
const TRY = ['Drink water', 'Read 10 pages', 'Walk 20 minutes', 'Learn a few words', 'Stretch'];
/** A picture and a colour from what the habit says. */
const LOOKS: [RegExp, IconName, string][] = [[/read|page|book|study|learn|word|quran/i, 'book', 'lilac'], [/walk|run|step|cycle|jog/i, 'pin-map', 'green'], [/water|drink|eat|fruit|cook|breakfast/i, 'pot', 'blue'], [/gym|stretch|exercise|workout|yoga|medicine|vitamin|sleep/i, 'heart', 'peach'], [/save|spend|budget/i, 'wallet', 'yellow'], [/write|journal|diary/i, 'pencil', 'sand'], [/clean|tidy|plant|laundry|bed/i, 'house', 'sand'], [/call|text|family|ammi|mum|abbu/i, 'user', 'peach'], [/pray|namaz|meditat|breathe/i, 'moon', 'green']];
const look = (t: string) => LOOKS.find(([r]) => r.test(t)) ?? ([/./, 'target', 'yellow'] as const);
const name = (day: Date, weekday: 'long' | 'narrow') => day.toLocaleDateString(undefined, { weekday });

function HabitCard({ h, open }: { h: Reminder; open: () => void }) {
  const today = todayYmd(), n = streak(h.log ?? [], h.repeat, today), best = bestStreak(h.log ?? [], h.repeat), monday = weekStart(), [, icon, paper] = look(h.title);
  return (
    <div className="habit">
      <button className="who" onClick={open} aria-label={`${h.title}, open`}><span className={`tile paper-${paper}`}><Icon name={icon} size={21} /></span><span className="tx"><b>{h.title}</b><span>{n > 1 ? `${n} days in a row` : describeRepeat(h.repeat)}{best > n && best > 2 ? `. Best: ${best}` : ''}</span></span></button>
      <div className="wd" role="group" aria-label="This week">{Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)).map((d) => { const day = toDateInput(d), done = !!h.log?.includes(day); return <DayDot key={day} on={done} off={!plannedOn(h.repeat, day)} today={day === today} ahead={day > today} letter={name(d, 'narrow')} label={`${h.title}, ${day === today ? 'today' : name(d, 'long')}, ${done ? 'done' : 'not done'}`} run={() => { if (!done) navigator.vibrate?.(10); toggleHabit(h.id, day); }} />; })}</div>
    </div>
  );
}

/** The list, for the Dashboard and the Habits page. */
export function HabitList() {
  const habits = useHabits();
  const [add, setAdd] = useState<string | null>(null);
  return <>
    {habits.length ? <div className="group">{habits.map((h) => <HabitCard key={h.id} h={h} open={() => go(`reminders/habit/${h.id}`)} />)}</div>
      : <Empty icon="target" title="Start small"><p>Pick one thing to do most days. Tick it each time and watch the row fill up.</p><div className="chips many" style={{ justifyContent: 'center' }}>{TRY.slice(0, 3).map((t) => <button key={t} className="chip" onClick={() => setAdd(t)}>{t}</button>)}</div></Empty>}
    <div style={habits.length ? undefined : { display: 'grid', justifyContent: 'center' }}><button className={`btn ${habits.length ? 'sm' : 'pin'}`} onClick={() => setAdd('')}><Icon name="plus" size={20} />{habits.length ? 'New habit' : 'Pick one'}</button></div>
    {add !== null && <HabitEdit name={add} onClose={() => setAdd(null)} />}
  </>;
}
const leftOf = (habits: Reminder[]): [string, string] => { const today = todayYmd(), n = habits.filter((h) => plannedOn(h.repeat, today) && !h.log?.includes(today)).length; return !habits.length ? ['No habits', 'yet.'] : n ? [plural(n, 'habit'), 'left today.'] : ['All done', 'for today.']; };
export function Habits() {
  const wide = useWide(), [a, b] = leftOf(useHabits());
  return <div className="in">{wide ? <WideHead over="Small things, done often" a={a} b={b} /> : <><Bar title="Habits" to="reminders/lists" /><Headline a={a} b={b} /></>}<div className="col gap16" style={{ maxWidth: 640 }}><HabitList /></div></div>;
}
/** One habit: how long it has gone on, and a dot for every day it was done. */
export function HabitPage({ id }: { id: string }) {
  const wide = useWide(), h = useStore((s) => s.reminders.find((r) => r.id === id));
  const [edit, setEdit] = useState(false), [away, setAway] = useState(0);
  if (!h?.habit) return <div className="in"><Empty icon="target" title="That habit isn't here"><button className="btn ink" onClick={() => go('reminders/habits')}>See your habits</button></Empty></div>;
  const log = h.log ?? [], today = todayYmd(), now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + away, 1), days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), done = log.includes(today);
  return <div className="in narrow"><Bar title={h.title} to="reminders/habits" end={<IB icon="pencil" label="Edit habit" tone={wide ? '' : 'bare'} onClick={() => setEdit(true)} />} />
    <div className="stats">{([['Days in a row', streak(log, h.repeat, today), 'lilac'], ['Best ever', bestStreak(log, h.repeat), 'yellow'], ['In all', log.length, 'green']] as const).map(([l, n, c]) => <div key={l} className={`stat paper-${c}`}><b className="num">{n}</b><span className="l">{l}</span></div>)}</div>
    <section className="card big col gap16"><div className="sect"><h2 className="h-s">{first.toLocaleDateString(undefined, { month: 'long', ...(first.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })}</h2><span className="row gap8"><IB icon="chevron-left" label="Month before" tone="soft" size="sm" onClick={() => setAway(away - 1)} /><IB icon="chevron-right" label="Month after" tone="soft" size="sm" disabled={away >= 0} onClick={() => setAway(away + 1)} /></span></div>
      <div className="dots" role="img" aria-label={`Done on ${plural(log.filter((d) => d.startsWith(toDateInput(first).slice(0, 7))).length, 'day')} this month`}>{Array.from({ length: (first.getDay() + 6) % 7 }, (_, i) => <span key={`e${i}`} />)}{Array.from({ length: days }, (_, i) => toDateInput(new Date(first.getFullYear(), first.getMonth(), i + 1))).map((d) => <i key={d} className={`${log.includes(d) ? 'on' : ''} ${d === today ? 'td' : ''}`} />)}</div>
      <p className="small muted">A dot for every day you did it. Today is the {done ? 'black one' : 'ring'}.</p></section>
    <p className="small muted">Miss a day and nothing is lost. The days you have stay.</p>
    <button className={`btn ${done ? '' : 'pin'} foot`} onClick={() => { if (!done) navigator.vibrate?.(10); toggleHabit(h.id); }}><Icon name={done ? 'undo' : 'check'} />{done ? 'Not today after all' : 'Did it today'}</button>
    {edit && <HabitEdit h={h} onClose={() => setEdit(false)} onGone={() => go('reminders/habits', { replace: true })} />}</div>;
}

export function HabitEdit({ h, name: said = '', onClose, onGone }: { h?: Reminder; name?: string; onClose: () => void; onGone?: () => void }) {
  const [title, setTitle] = useState(h?.title ?? said);
  const [days, setDays] = useState<number[]>(() => (!h?.repeat || h.repeat.freq === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : h.repeat.freq === 'weekdays' ? [1, 2, 3, 4, 5] : h.repeat.days?.length ? h.repeat.days : [0, 1, 2, 3, 4, 5, 6]));
  const [time, setTime] = useState(h?.due_at ? toTimeInput(new Date(h.due_at)) : '');
  const save = () => {
    const t = title.trim();
    if (!t) return;
    const sorted = [...days].sort(), repeat: Repeat = sorted.length === 7 ? { freq: 'daily' } : sorted.join() === '1,2,3,4,5' ? { freq: 'weekdays' } : { freq: 'weekly', days: sorted };
    const today = todayYmd(), done = h?.log?.includes(today);
    const at = (day: string) => { const [y, m, d] = day.split('-').map(Number), [hh, mm] = time.split(':').map(Number); return zonedToUtc(y, m, d, hh, mm, tzNow()); };
    let due: Date | null = null;
    if (time) { due = at(today); if (done || !plannedOn(repeat, today) || due.getTime() < Date.now()) due = at(nextPlanned(repeat, today)); }
    const patch = { title: t, repeat, due_at: due?.toISOString() ?? null, all_day: false };
    // Not in any list, so a habit never lands in one that is shared.
    if (h) saveReminder(h.id, patch); else createReminder({ ...patch, habit: true, log: [], list_id: null });
    onClose();
  };
  const alertsOff = state().profile.settings.pushReminders === false;
  return (
    <Sheet className="small" onClose={onClose} title={h ? 'Edit habit' : 'What will you do?'}>
      <Field label="Name">{(id) => <input id={id} className="input" autoFocus={!h && !said} data-focus={!h && !said ? true : undefined} value={title} maxLength={120} placeholder="Stretch" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />}</Field>
      {!h && !title.trim() && <div className="chips many">{TRY.map((t) => <button key={t} className="chip" onClick={() => setTitle(t)}>{t}</button>)}</div>}
      <h3 className="h-s">On these days</h3><div className="wd" role="group" aria-label="On these days">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const day = new Date(2024, 0, 7 + d); return <DayDot key={d} on={days.includes(d)} letter={name(day, 'narrow')} label={name(day, 'long')} run={() => { const v = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]; if (v.length) setDays(v); }} />; })}</div>
      <div className="group"><div className="item"><Icon name="bell" size={22} /><span className="tx"><b>Remind me</b>{time && <span>{clock(time)}</span>}</span><Switch on={!!time} label="Remind me" set={(v) => setTime(v ? '18:00' : '')} /></div>{time && <div style={{ padding: '12px 0' }}><input type="time" className="input low" aria-label="Time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} />{alertsOff && <p className="hint" style={{ marginTop: 8 }}>Reminders are off in Settings, Alerts.</p>}</div>}</div>
      <button className="btn pin" disabled={!title.trim()} onClick={save}>{h ? 'Save changes' : 'Start today'}</button>
      {h && <button className="btn danger-soft" onClick={() => { deleteReminder(h.id); onClose(); onGone?.(); }}>Delete habit</button>}
    </Sheet>
  );
}
