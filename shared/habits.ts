// Habits: a repeating reminder that remembers the days it was done. Days are 'YYYY-MM-DD' on the person's calendar.
import type { Reminder, Repeat } from './types.ts';
import { localParts, zonedToUtc } from './time.ts';

const DAY = 864e5;
const num = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / DAY);
const str = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const wd = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
export const addDay = (ymd: string, n: number) => str(num(ymd) + n);

/** Whether the habit is meant to be done on that day. */
export function plannedOn(repeat: Repeat | null, ymd: string): boolean {
  if (!repeat || repeat.freq === 'daily') return true;
  if (repeat.freq === 'weekdays') return ![0, 6].includes(wd(ymd));
  if (repeat.freq === 'weekly' && repeat.days?.length) return repeat.days.includes(wd(ymd));
  return true;
}

/** Days in a row up to today, counting only planned days. Today not being done yet does not break it. */
export function streak(log: readonly string[], repeat: Repeat | null, today: string): number {
  const done = new Set(log);
  let n = done.has(today) ? 1 : 0;
  for (let d = addDay(today, -1), i = 0; i < 3700; d = addDay(d, -1), i++) {
    if (done.has(d)) n++;
    else if (plannedOn(repeat, d)) break;
  }
  return n;
}
export function bestStreak(log: readonly string[], repeat: Repeat | null): number {
  const days = [...new Set(log)].sort();
  let best = 0, run = 0;
  for (let i = 0; i < days.length; i++) {
    let joined = i > 0;
    for (let d = i ? addDay(days[i - 1], 1) : days[i]; joined && d < days[i]; d = addDay(d, 1)) if (plannedOn(repeat, d)) joined = false;
    run = joined ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** The last seven days, oldest first. */
export const lastWeek = (h: Pick<Reminder, 'log' | 'repeat'>, today: string) => Array.from({ length: 7 }, (_, i) => { const day = addDay(today, i - 6); return { day, done: !!h.log?.includes(day), planned: plannedOn(h.repeat, day) }; });

/** The next planned day after `ymd`. */
export function nextPlanned(repeat: Repeat | null, ymd: string): string {
  for (let i = 1; i < 8; i++) { const d = addDay(ymd, i); if (plannedOn(repeat, d)) return d; }
  return addDay(ymd, 1);
}
/** Ticks or unticks a day. Kept to a bit over two years, so the row stays small. */
export const toggleDay = (log: readonly string[] | undefined, ymd: string) => (log?.includes(ymd) ? log.filter((d) => d !== ymd) : [...(log ?? []), ymd].sort().slice(-800));

/** What changes when a day is ticked or unticked: the log, and the next time it asks. */
export function tick(h: Pick<Reminder, 'log' | 'repeat' | 'due_at'>, today: string, tz: string, day = today) {
  const log = toggleDay(h.log, day);
  if (!h.due_at) return { log };
  const t = localParts(new Date(h.due_at), tz);
  const [y, m, d] = (log.includes(today) || !plannedOn(h.repeat, today) ? nextPlanned(h.repeat, today) : today).split('-').map(Number);
  return { log, due_at: zonedToUtc(y, m, d, t.hh, t.mm, tz).toISOString() };
}
