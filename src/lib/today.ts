// Counts and lists for one day or one week. No screens in here, so tests can run it on any clock.
// Days are this device's calendar days; repeats keep the wall time of `tz`, as everywhere else.
import type { Reminder } from '../../shared/types.ts';
import { parseCapture, type ParseCtx } from '../../shared/parse.ts';
import { nextDue } from '../../shared/recur.ts';
import { dayDiff, isOverdue, isToday, startOfDay, toTimeInput } from './format.ts';

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Monday of the week `d` is in. */
export const weekStart = (d = new Date()) => addDays(d, -((d.getDay() + 6) % 7));

export const byDue = (a: Reminder, b: Reminder) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9') || b.priority - a.priority || a.sort - b.sort || a.created_at.localeCompare(b.created_at);

/** What was finished on each day of this week, Monday first. */
export function doneByDay(reminders: Reminder[], now = new Date()) {
  const monday = weekStart(now);
  const done = reminders.filter((r) => !r.parent_id && !r.habit && r.completed_at).map((r) => dayDiff(new Date(r.completed_at!), monday));
  return Array.from({ length: 7 }, (_, i) => { const day = addDays(monday, i); return { day, count: done.filter((n) => n === i).length, ahead: dayDiff(day, now) }; });
}

/** Subtasks belong to their reminder and are never counted. `open` is `dueToday`, `later` and `undated` together. */
export function summary(reminders: Reminder[], now = new Date()) {
  // Habits have their own place, with streaks.
  const top = reminders.filter((r) => !r.parent_id && !r.habit);
  const open = top.filter((r) => !r.completed_at).sort(byDue);
  const overdue = open.filter((r) => isOverdue(r, now));
  const today = open.filter((r) => isToday(r.due_at, now) && !isOverdue(r, now));
  const later = open.filter((r) => r.due_at && dayDiff(new Date(r.due_at), now) > 0);
  const soon = later.filter((r) => dayDiff(new Date(r.due_at!), now) <= 7).length;
  const undated = open.filter((r) => !r.due_at).length;
  const done = top.filter((r) => isToday(r.completed_at, now));
  const next = open.find((r) => r.due_at && !r.all_day && Date.parse(r.due_at) >= now.getTime()) ?? null;
  const week = doneByDay(top, now);
  const weekDone = week.reduce((n, d) => n + d.count, 0);
  const dueToday = today.length + overdue.length;
  return { open, today, overdue, later, soon, undated, done, next, week, weekDone, dueToday, total: dueToday + done.length };
}

/** Every reminder on `day`, with repeating ones shown on the days they come back. */
export function onDay(reminders: Reminder[], day: Date, tz: string) {
  const from = startOfDay(day), to = addDays(from, 1);
  const out: { r: Reminder; at: Date }[] = [];
  for (const r of reminders) {
    if (r.parent_id || r.habit || !r.due_at) continue;
    let d: Date | null = new Date(r.due_at);
    if (!r.completed_at && r.repeat && r.repeat.freq !== 'hourly' && d < from) d = nextDue(r.due_at, r.repeat, tz, new Date(from.getTime() - 1));
    if (d && d >= from && d < to) out.push({ r, at: d });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The same time tomorrow, or the usual time when it had none. */
export function tomorrow(r: Pick<Reminder, 'due_at' | 'all_day'>, usual = '09:00', now = new Date()) {
  const [h, m] = (r.due_at && !r.all_day ? toTimeInput(new Date(r.due_at)) : usual).split(':').map(Number), d = addDays(now, 1);
  d.setHours(h, m);
  return { due_at: d.toISOString(), all_day: r.all_day };
}

/** Capture takes plain words such as "buy milk" for a note. Where a to-do is being added, it should be one. */
export function asTodo(text: string, ctx: ParseCtx) {
  const t = text.trim();
  return t && parseCapture(t, ctx).every((a) => a.type === 'create_note' || a.type === 'none') ? `Remind me to ${t}` : t;
}
