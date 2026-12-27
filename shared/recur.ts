import type { Repeat } from './types.ts';
import { localParts, zonedToUtc, dayNum, fromDayNum, daysInMonth, endOfDay, ymdOf } from './time.ts';

const WD_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * The times a reminder comes back, by number: 0 is `from`, 1 the next one. Each is counted from `from`
 * itself, so a short month or a clock change moves only the time it falls on, not the ones after.
 */
function series(from: Date, r: Repeat, tz: string): { nth: (i: number) => Date; every: number } {
  const n = Math.max(1, r.interval ?? 1);
  if (r.freq === 'hourly') return { nth: (i) => new Date(from.getTime() + i * n * 3600e3), every: n * 3600e3 };
  const l = localParts(from, tz);
  const start = dayNum(l.y, l.m, l.d);
  const on = (y: number, m: number, d: number) => zonedToUtc(y, m, d, l.hh, l.mm, tz);
  const onDay = (k: number) => { const { y, m, d } = fromDayNum(k); return on(y, m, d); };
  if (r.freq === 'daily') return { nth: (i) => onDay(start + i * n), every: n * 864e5 };
  if (r.freq === 'monthly' || r.freq === 'yearly') {
    const months = r.freq === 'monthly' ? n : 12 * n;
    return {
      nth: (i) => { const k = l.m - 1 + i * months, y = l.y + Math.floor(k / 12), m = (k % 12) + 1; return on(y, m, Math.min(l.d, daysInMonth(y, m))); },
      every: months * 30.44 * 864e5,
    };
  }
  // Weeks start on Sunday. The rest of the first week comes first, then every n-th week.
  const weeks = r.freq === 'weekdays' ? 1 : n;
  const days = r.freq === 'weekdays' ? [1, 2, 3, 4, 5] : r.days?.length ? [...new Set(r.days)].sort() : [l.wd];
  const left = days.filter((d) => d > l.wd);
  return {
    nth: (i) => {
      if (!i) return from;
      if (i <= left.length) return onDay(start - l.wd + left[i - 1]);
      const k = i - left.length - 1;
      return onDay(start - l.wd + 7 * weeks * (1 + Math.floor(k / days.length)) + days[k % days.length]);
    },
    every: weeks * 7 * 864e5 / days.length,
  };
}

/** The number of the first time after `now`, at least 1. Starts from an estimate, so years behind cost nothing. */
function firstAfter({ nth, every }: ReturnType<typeof series>, from: Date, now: Date) {
  let i = Math.max(1, Math.floor((now.getTime() - from.getTime()) / every));
  while (i > 1 && nth(i - 1) > now) i--;
  while (nth(i) <= now) i++;
  return i;
}

/** Next due date after completing (or after `now` if it fell behind). Null when the series ended. */
export function nextDue(dueIso: string, r: Repeat, tz: string, now = new Date()): Date | null {
  const due = new Date(dueIso), s = series(due, r, tz);
  const t = s.nth(firstAfter(s, due, now));
  return r.until && ymdOf(localParts(t, tz)) > r.until ? null : t;
}

/** The most recent time a repeating reminder came due, at or before `now`. */
export function latestDue(dueIso: string, r: Repeat | null, tz: string, now = new Date()): Date {
  const due = new Date(dueIso);
  if (!r || due > now) return due;
  const end = r.until ? endOfDay(r.until, tz) : now;
  const s = series(due, r, tz);
  return s.nth(firstAfter(s, due, end < now ? end : now) - 1);
}

export function describeRepeat(r: Repeat | null | undefined): string {
  if (!r) return 'Never';
  const n = r.interval ?? 1;
  const every = (unit: string) => (n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`);
  switch (r.freq) {
    case 'hourly': return every('hour');
    case 'daily': return n === 1 ? 'Daily' : every('day');
    case 'weekdays': return 'Weekdays';
    case 'weekly': {
      const base = n === 1 ? 'Weekly' : every('week');
      if (!r.days?.length) return base;
      const names = [...r.days].sort().map((d) => WD_SHORT[d]);
      return `${base} on ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}`;
    }
    case 'monthly': return n === 1 ? 'Monthly' : every('month');
    case 'yearly': return n === 1 ? 'Yearly' : every('year');
  }
}
