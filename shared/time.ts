// Timezone helpers that work the same in the browser and in the server.

export type LocalParts = { y: number; m: number; d: number; hh: number; mm: number; wd: number };

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as Record<string, number>;

export function localParts(date: Date, tz: string): LocalParts {
  const p: Record<string, string> = {};
  for (const part of fmt(tz).formatToParts(date)) p[part.type] = part.value;
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour % 24, mm: +p.minute, wd: WD[p.weekday] ?? 0 };
}

/** Offset of tz from UTC at the given instant, in minutes (e.g. +330 for India). */
export function tzOffset(date: Date, tz: string) {
  const l = localParts(date, tz);
  const asUtc = Date.UTC(l.y, l.m - 1, l.d, l.hh, l.mm);
  return Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);
}

/** Wall-clock time in tz → UTC instant. A time skipped by a clock change moves forward; one that happens twice is the first. */
export function zonedToUtc(y: number, m: number, d: number, hh: number, mm: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // The offsets a day earlier and a day later: they differ only around a clock change.
  const before = tzOffset(new Date(guess - 864e5), tz), after = tzOffset(new Date(guess + 864e5), tz);
  const first = new Date(guess - before * 60000), second = new Date(guess - after * 60000);
  return before !== after && tzOffset(first, tz) !== before && tzOffset(second, tz) === after ? second : first;
}

/** "2026-11-28T17:30" (local, no zone) → UTC Date */
export function localIsoToUtc(iso: string, tz: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return null;
  return zonedToUtc(+m[1], +m[2], +m[3], m[4] ? +m[4] : 9, m[5] ? +m[5] : 0, tz);
}

export const pad = (n: number) => String(n).padStart(2, '0');
export const ymdOf = (l: { y: number; m: number; d: number }) => `${l.y}-${pad(l.m)}-${pad(l.d)}`;

export function localIsoNow(tz: string, date = new Date()) {
  const l = localParts(date, tz);
  return `${ymdOf(l)}T${pad(l.hh)}:${pad(l.mm)}`;
}

export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Day number for calendar arithmetic on plain dates. */
export const dayNum = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m - 1, d) / 864e5);
export function fromDayNum(n: number) {
  const dt = new Date(n * 864e5);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), wd: dt.getUTCDay() };
}

/** The last second of a local day "2026-11-28". */
export function endOfDay(ymd: string, tz: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(zonedToUtc(y, m, d + 1, 0, 0, tz).getTime() - 1000);
}

export function guessTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}
