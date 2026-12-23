import { localParts } from './time.ts';

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** True while quiet hours are on. "23:00" to "07:00" runs over midnight. */
export function inQuiet(q: { on: boolean; from: string; to: string } | undefined, tz: string, at: Date) {
  if (!q?.on || q.from === q.to) return false;
  const l = localParts(at, tz);
  const n = l.hh * 60 + l.mm, a = mins(q.from), b = mins(q.to);
  return a < b ? n >= a && n < b : n >= a || n < b;
}
