// "How it's going": what was finished in a week, a month or a year. No screens in here, so tests can run it.
import type { Reminder } from '../../shared/types.ts';
import { dayDiff, startOfDay, toDateInput } from './format.ts';

export type Period = 'week' | 'month' | 'year';
const day = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const last = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
type Bar = { label: string; name: string; count: number };

/** Where the period starts, and the same stretch before it, for comparing. */
function spans(p: Period, now: Date) {
  const today = startOfDay(now), end = day(today, 1), y = today.getFullYear(), m = today.getMonth(), d = today.getDate();
  if (p === 'week') return { from: day(today, -6), to: end, was: day(today, -13), until: day(today, -6) };
  if (p === 'month') return { from: new Date(y, m, 1), to: end, was: new Date(y, m - 1, 1), until: new Date(y, m - 1, Math.min(d, last(y, m - 1)) + 1) };
  return { from: new Date(y, 0, 1), to: end, was: new Date(y - 1, 0, 1), until: new Date(y - 1, m, Math.min(d, last(y - 1, m)) + 1) };
}
export function howItGoes(reminders: Reminder[], p: Period, now = new Date()) {
  const done = reminders.filter((r) => r.completed_at && !r.parent_id && !r.habit).map((r) => ({ r, at: new Date(r.completed_at!) }));
  const s = spans(p, now), inside = (a: Date, b: Date) => done.filter((x) => x.at >= a && x.at < b);
  const mine = inside(s.from, s.to), before = inside(s.was, s.until).length;
  const count = (a: Date, b: Date) => mine.filter((x) => x.at >= a && x.at < b).length;
  const y = s.from.getFullYear(), m = s.from.getMonth();
  const bars: Bar[] = p === 'week' ? Array.from({ length: 7 }, (_, i) => { const d = day(s.from, i); return { label: d.toLocaleDateString(undefined, { weekday: 'narrow' }), name: d.toLocaleDateString(undefined, { weekday: 'long' }), count: count(d, day(d, 1)) }; })
    : p === 'month' ? [1, 8, 15, 22].map((d, i) => { const end = i === 3 ? last(y, m) : d + 6; return { label: `${d} to ${end}`, name: `${d} to ${end}`, count: count(new Date(y, m, d), new Date(y, m, end + 1)) }; })
      : Array.from({ length: 12 }, (_, i) => { const d = new Date(y, i, 1); return { label: d.toLocaleDateString(undefined, { month: 'narrow' }), name: d.toLocaleDateString(undefined, { month: 'long' }), count: count(d, new Date(y, i + 1, 1)) }; });
  const most = Math.max(...bars.map((b) => b.count)), best = most > 0 ? bars.findIndex((b) => b.count === most) : -1;
  const due = mine.filter((x) => x.r.due_at), kept = due.filter((x) => (x.r.all_day ? dayDiff(x.at, new Date(x.r.due_at!)) <= 0 : +x.at <= Date.parse(x.r.due_at!) + 60e3));
  const lists = new Map<string | null, number>();
  for (const x of mine) lists.set(x.r.list_id, (lists.get(x.r.list_id) ?? 0) + 1);
  return { total: mine.length, more: mine.length - before, before, bars, best, onTime: due.length ? Math.round((kept.length / due.length) * 100) : null, streak: streak(reminders, now), lists: [...lists].sort((a, b) => b[1] - a[1]) };
}
/** Days in a row with something done, a habit included. Today only counts once something is. */
export function streak(reminders: Reminder[], now = new Date()) {
  const days = new Set(reminders.flatMap((r) => (r.parent_id ? [] : r.habit ? r.log ?? [] : r.completed_at ? [toDateInput(new Date(r.completed_at))] : [])));
  let d = startOfDay(now), n = 0;
  if (!days.has(toDateInput(d))) d = day(d, -1);
  while (days.has(toDateInput(d))) { n++; d = day(d, -1); }
  return n;
}
