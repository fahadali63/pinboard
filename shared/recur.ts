import type { Repeat } from './types.ts';
import { localParts, zonedToUtc, dayNum, fromDayNum, daysInMonth, ymdOf } from './time.ts';

const WD_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** One step forward from `from`, keeping the same local wall-clock time. */
function step(from: Date, r: Repeat, tz: string): Date {
  const n = Math.max(1, r.interval ?? 1);
  if (r.freq === 'hourly') return new Date(from.getTime() + n * 3600e3);
  const l = localParts(from, tz);
  let { y, m, d } = l;
  if (r.freq === 'daily') ({ y, m, d } = fromDayNum(dayNum(y, m, d) + n));
  else if (r.freq === 'weekdays') {
    let k = dayNum(y, m, d);
    do k++; while ([0, 6].includes(fromDayNum(k).wd));
    ({ y, m, d } = fromDayNum(k));
  } else if (r.freq === 'weekly') {
    const days = r.days?.length ? [...r.days].sort() : [l.wd];
    let k = dayNum(y, m, d);
    for (let i = 0; i < 7 * n + 7; i++) {
      k++;
      const wd = fromDayNum(k).wd;
      if (wd === 0 && n > 1) k += 7 * (n - 1); // skip whole weeks for "every N weeks"
      if (days.includes(fromDayNum(k).wd)) break;
    }
    ({ y, m, d } = fromDayNum(k));
  } else if (r.freq === 'monthly') {
    const total = (m - 1) + n;
    y += Math.floor(total / 12); m = (total % 12) + 1;
    d = Math.min(l.d, daysInMonth(y, m));
  } else if (r.freq === 'yearly') {
    y += n; d = Math.min(l.d, daysInMonth(y, m));
  }
  return zonedToUtc(y, m, d, l.hh, l.mm, tz);
}

/** Next due date after completing (or after `now` if it fell behind). Null when the series ended. */
export function nextDue(dueIso: string, r: Repeat, tz: string, now = new Date()): Date | null {
  let t = new Date(dueIso);
  for (let i = 0; i < 2000; i++) {
    t = step(t, r, tz);
    if (t > now) break;
  }
  if (r.until && ymdOf(localParts(t, tz)) > r.until) return null;
  return t;
}

/** The most recent time a repeating reminder came due, at or before `now`. */
export function latestDue(dueIso: string, r: Repeat | null, tz: string, now = new Date()): Date {
  let t = new Date(dueIso);
  if (!r || t > now) return t;
  for (let i = 0; i < 5000; i++) {
    const n = step(t, r, tz);
    if (n > now || (r.until && ymdOf(localParts(n, tz)) > r.until)) break;
    t = n;
  }
  return t;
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
