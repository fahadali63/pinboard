// Builds an iCalendar (RFC 5545) feed from reminders and dates, so any calendar app can subscribe.
import type { Repeat } from './types.ts';
import { dayNum, daysInMonth, endOfDay, fromDayNum, localParts, pad, tzOffset, ymdOf, zonedToUtc } from './time.ts';

export type FeedReminder = { id: string; title: string; due_at: string; all_day: boolean; repeat: Repeat | null; updated_at?: string };
export type FeedDate = { id: string; title: string; type: string; date: string; yearly: boolean };

const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const day = (ymd: string) => ymd.replace(/-/g, '');

const local = (d: Date, tz: string) => { const l = localParts(d, tz); return `${day(ymdOf(l))}T${pad(l.hh)}${pad(l.mm)}00`; };

/** Long lines must be folded at 75 bytes, counted in UTF-8 and never inside a character. */
function fold(line: string) {
  let out = '', bytes = 0;
  for (const ch of line) {
    const c = ch.codePointAt(0)!, n = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    if (bytes + n > 75) { out += '\r\n '; bytes = 1; }
    out += ch; bytes += n;
  }
  return out;
}

/** The clock changes of a time zone between two moments, so calendar apps agree with us on every local time. */
function vtimezone(tz: string, from: Date, to: Date) {
  const off = (n: number) => `${n < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(n) / 60))}${pad(Math.abs(n) % 60)}`;
  const part = (kind: string, start: string, a: number, b: number) => [`BEGIN:${kind}`, `DTSTART:${start}`, `TZOFFSETFROM:${off(a)}`, `TZOFFSETTO:${off(b)}`, `END:${kind}`];
  const week = 7 * 864e5;
  let t = from.getTime() - week, cur = tzOffset(new Date(t), tz);
  const lines = ['BEGIN:VTIMEZONE', `TZID:${tz}`, ...part('STANDARD', '19700101T000000', cur, cur)];
  for (; t < to.getTime(); t += week) {
    const next = tzOffset(new Date(t + week), tz);
    if (next === cur) continue;
    let lo = Math.floor(t / 60e3), hi = Math.floor((t + week) / 60e3); // the minute it changes
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (tzOffset(new Date(mid * 60e3), tz) === cur) lo = mid; else hi = mid; }
    lines.push(...part(next > cur ? 'DAYLIGHT' : 'STANDARD', stamp(new Date((hi + cur) * 60e3)).slice(0, -1), cur, next));
    cur = next;
  }
  return [...lines, 'END:VTIMEZONE'];
}
const known = (tz: string) => { try { tzOffset(new Date(), tz); return true; } catch { return false; } };

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
/** A day the month does not have becomes its last day, as in the app. Calendar apps would skip the month. */
const LAST = ';BYMONTHDAY=-1', LEAP_DAY = `;BYMONTH=2${LAST}`;
/** The same for the 29th and 30th, which only February can lack. No rule that every calendar app reads can say this, so they are listed. */
function shortFebruaries(r: Repeat, on: { y: number; m: number; d: number }, to: number) {
  const out: { y: number; m: number; d: number }[] = [];
  if (r.freq !== 'monthly' || (on.d !== 29 && on.d !== 30)) return out;
  for (let y = on.y; y <= to; y++) {
    const months = (y - on.y) * 12 + 2 - on.m, f = { y, m: 2, d: daysInMonth(y, 2) };
    if (months > 0 && months % Math.max(1, r.interval ?? 1) === 0 && f.d < on.d && !(r.until && ymdOf(f) > r.until)) out.push(f);
  }
  return out;
}
/** `on` is the first day, and `tz` where its days begin and end. */
export function rrule(r: Repeat | null, on?: { m: number; d: number }, tz = 'UTC', allDay = false): string | null {
  if (!r) return null;
  const parts: string[] = [];
  const n = r.interval && r.interval > 1 ? `;INTERVAL=${r.interval}` : '';
  if (r.freq === 'weekdays') parts.push('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
  else if (r.freq === 'weekly' && r.days?.length) parts.push(`FREQ=WEEKLY${n};BYDAY=${r.days.map((d) => DAYS[d]).join(',')}${n && ';WKST=SU'}`);
  else parts.push(`FREQ=${r.freq.toUpperCase()}${n}${r.freq === 'monthly' && on?.d === 31 ? LAST : r.freq === 'yearly' && on?.m === 2 && on.d === 29 ? LEAP_DAY : ''}`);
  if (r.until) parts.push(`UNTIL=${allDay ? day(r.until) : stamp(endOfDay(r.until, tz))}`);
  return `RRULE:${parts.join(';')}`;
}

/** `tz` is where the person is. Without it everything is in UTC. */
export function buildIcs(opts: { name: string; reminders: FeedReminder[]; dates: FeedDate[]; host: string; tz?: string }) {
  const now = stamp(new Date());
  const tz = opts.tz && known(opts.tz) ? opts.tz : 'UTC';
  // Repeats at a time of day follow the local clock. Hourly ones count real hours, so UTC is right for them.
  const follows = (r: FeedReminder) => tz !== 'UTC' && !r.all_day && !!r.repeat && r.repeat.freq !== 'hourly';
  const starts = opts.reminders.filter(follows).map((r) => Date.parse(r.due_at)).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pinboard//Reminders and Dates//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(opts.name)}`, 'X-PUBLISHED-TTL:PT1H', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    ...(starts.length ? vtimezone(tz, new Date(starts[0]), new Date(Math.max(Date.now(), starts.at(-1)!) + 5 * 366 * 864e5)) : []),
  ];
  for (const r of opts.reminders) {
    const start = new Date(r.due_at);
    if (Number.isNaN(start.getTime())) continue;
    lines.push('BEGIN:VEVENT', `UID:r-${r.id}@${opts.host}`, `DTSTAMP:${now}`, `SUMMARY:${esc(r.title)}`);
    const on = localParts(start, tz);
    if (r.all_day) {
      const next = fromDayNum(dayNum(on.y, on.m, on.d) + 1);
      lines.push(`DTSTART;VALUE=DATE:${day(ymdOf(on))}`, `DTEND;VALUE=DATE:${day(ymdOf(next))}`, 'TRANSP:TRANSPARENT');
    } else if (follows(r)) {
      lines.push(`DTSTART;TZID=${tz}:${local(start, tz)}`, 'DURATION:PT30M');
    } else {
      lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + 30 * 60e3))}`);
    }
    const rule = rrule(r.repeat, on, tz, r.all_day);
    if (rule) lines.push(rule);
    const extra = r.repeat ? shortFebruaries(r.repeat, on, Math.max(new Date().getUTCFullYear(), on.y) + 5) : [];
    if (extra.length) {
      const at = extra.map((f) => zonedToUtc(f.y, f.m, f.d, on.hh, on.mm, tz));
      lines.push(r.all_day ? `RDATE;VALUE=DATE:${extra.map((f) => day(ymdOf(f))).join(',')}` : follows(r) ? `RDATE;TZID=${tz}:${at.map((d) => local(d, tz)).join(',')}` : `RDATE:${at.map(stamp).join(',')}`);
    }
    if (r.updated_at) lines.push(`LAST-MODIFIED:${stamp(new Date(r.updated_at))}`);
    lines.push('CATEGORIES:Pinboard reminder', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(r.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  for (const d of opts.dates) {
    const [y, m, dd] = d.date.split('-');
    const start = `${y}${m}${dd}`;
    const nextDay = new Date(Date.UTC(+y, +m - 1, +dd + 1)).toISOString().slice(0, 10);
    lines.push('BEGIN:VEVENT', `UID:d-${d.id}@${opts.host}`, `DTSTAMP:${now}`, `SUMMARY:${esc(d.title)}`,
      `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${day(nextDay)}`, 'TRANSP:TRANSPARENT', `CATEGORIES:Pinboard ${esc(d.type)}`);
    if (d.yearly) lines.push(`RRULE:FREQ=YEARLY${m === '02' && dd === '29' ? LEAP_DAY : ''}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
