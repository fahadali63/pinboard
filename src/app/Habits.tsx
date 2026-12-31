// Habits: small things done again and again, with the last week and the streak on view.
import { useState } from 'react';
import type { Reminder, Repeat } from '../../shared/types';
import { bestStreak, lastWeek, nextPlanned, plannedOn, streak } from '../../shared/habits';
import { describeRepeat } from '../../shared/recur';
import { zonedToUtc } from '../../shared/time';
import { createReminder, deleteReminder, go, saveReminder, state, todayYmd, toggleHabit, tzNow, useStore } from '../lib/store';
import { clock, plural, toTimeInput } from '../lib/format';
import { Field, Icon, IB, Sheet, Switch, useTick, useWide } from './ui';
import { Sticker } from './art';

export const useHabits = () => { useTick(60e3); return useStore((s) => s.reminders).filter((r) => r.habit && !r.parent_id).sort((a, b) => a.created_at.localeCompare(b.created_at)); };
const TRY = ['Walk 20 minutes', 'Read 10 pages', 'Drink water', 'Learn a few words', 'Stretch'];

function HabitCard({ h, open }: { h: Reminder; open: () => void }) {
  const today = todayYmd(), done = !!h.log?.includes(today), n = streak(h.log ?? [], h.repeat, today), due = plannedOn(h.repeat, today);
  return (
    <div className={`habit ${done ? 'done' : ''}`}>
      <button className="tx" onClick={open} aria-label={`${h.title}, options`}><b>{h.title}</b><span className="small">{n > 0 ? <span className="fire"><Icon name="flame" size={14} />{plural(n, 'day')}</span> : null}{due || done ? describeRepeat(h.repeat) : 'Not today'}</span></button>
      <ol aria-label="Last seven days">{lastWeek(h, today).map((d) => <li key={d.day} className={`${d.done ? 'on' : ''} ${d.planned ? '' : 'off'} ${d.day === today ? 'td' : ''}`}><button aria-label={`${new Date(`${d.day}T12:00`).toLocaleDateString(undefined, { weekday: 'long' })}, ${d.done ? 'done' : 'not done'}`} aria-pressed={d.done} onClick={() => toggleHabit(h.id, d.day)}><i /><span aria-hidden="true">{new Date(`${d.day}T12:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span></button></li>)}</ol>
      <button className="tick" aria-pressed={done} aria-label={done ? `${h.title}: done today. Undo` : `${h.title}: done today`} onClick={() => { if (!done) navigator.vibrate?.(10); toggleHabit(h.id); }}><Icon name="check" size={22} w={2.5} /></button>
    </div>
  );
}

/** The list, for the Dashboard and the Habits page. */
export function HabitList() {
  const habits = useHabits();
  const [edit, setEdit] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const cur = habits.find((h) => h.id === edit);
  return <>
    {habits.map((h) => <HabitCard key={h.id} h={h} open={() => setEdit(h.id)} />)}
    {habits.length ? <button className="card dash row" style={{ background: 'none', justifyContent: 'center', color: 'var(--text-2)' }} onClick={() => setName('')}><Icon name="plus" size={18} />New habit</button>
      : <div className="empty" style={{ gap: 14 }}><Sticker badge="flame" tone="volt" pin={false} /><h2 className="h2">Start small</h2><p>Pick one thing to do most days. Tick it off and watch the streak grow.</p><div className="row gap8 wrap" style={{ justifyContent: 'center' }}>{TRY.map((t) => <button key={t} className="chip line sm" onClick={() => setName(t)}>{t}</button>)}</div><button className="btn volt" onClick={() => setName('')}>New habit</button></div>}
    {(cur || name !== null) && <HabitEdit key={cur?.id ?? 'new'} h={cur} name={name ?? ''} onClose={() => { setEdit(null); setName(null); }} />}
  </>;
}
export function Habits() {
  const wide = useWide();
  const habits = useHabits(), today = todayYmd();
  const left = habits.filter((h) => plannedOn(h.repeat, today) && !h.log?.includes(today)).length;
  return <div className="in">{wide ? <div className="phead"><div><h1 className="h-xl">Habits</h1><p>{!habits.length ? 'Small things, done often.' : left ? `${left} left today.` : 'All done today.'}</p></div></div>
    : <div className="mhead"><IB icon="chevron-left" label="Back" onClick={() => go('reminders/lists')} /><h1 className="h2 grow">Habits</h1></div>}<HabitList /></div>;
}

export function HabitEdit({ h, name = '', onClose }: { h?: Reminder; name?: string; onClose: () => void }) {
  const [title, setTitle] = useState(h?.title ?? name);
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
    <Sheet className="small" onClose={onClose} head={<div className="mbar"><button className="btn sm" style={{ justifySelf: 'start' }} onClick={onClose}>Cancel</button><h2 className="h3">{h ? 'Habit' : 'New habit'}</h2><button className="btn volt sm" disabled={!title.trim()} onClick={save}>Save</button></div>}>
      <Field label="What will you do?">{(id) => <input id={id} className="input" autoFocus={!h && !name} value={title} maxLength={120} placeholder="Walk 20 minutes" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />}</Field>
      <div className="col gap8"><span className="lab" style={{ fontSize: 14, fontWeight: 500 }}>On these days</span><div className="wd">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const day = new Date(2024, 0, 7 + d); return <button key={d} type="button" aria-pressed={days.includes(d)} aria-label={day.toLocaleDateString(undefined, { weekday: 'long' })} onClick={() => { const v = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]; if (v.length) setDays(v); }}>{day.toLocaleDateString(undefined, { weekday: 'narrow' })}</button>; })}</div></div>
      <div className="card rows" style={{ paddingBlock: 4 }}><div className="item"><span className="tile"><Icon name="bell" size={19} /></span><span className="tx"><b>Remind me</b>{time && <span className="brandtext">{clock(time)}</span>}</span><Switch on={!!time} label="Remind me" set={(v) => setTime(v ? '18:00' : '')} /></div>{time && <div style={{ padding: '10px 0' }}><input type="time" className="input" aria-label="Time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} />{alertsOff && <p className="hint" style={{ marginTop: 8 }}>Reminders are off in Settings, Notifications.</p>}</div>}</div>
      {h && <><div className="tally" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}><span><b className="num">{streak(h.log ?? [], h.repeat, todayYmd())}</b>Streak</span><span><b className="num">{bestStreak(h.log ?? [], h.repeat)}</b>Best</span><span><b className="num">{h.log?.length ?? 0}</b>In all</span></div>
        <button className="btn quiet dangertext" onClick={() => { deleteReminder(h.id); onClose(); }}>Delete habit</button></>}
    </Sheet>
  );
}

