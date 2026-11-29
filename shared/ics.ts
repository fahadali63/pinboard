// Builds an iCalendar (RFC 5545) feed from reminders and dates, so any calendar app can subscribe.
import type { Repeat } from './types.ts';

export type FeedReminder = { id: string; title: string; due_at: string; all_day: boolean; repeat: Repeat | null; updated_at?: string };
export type FeedDate = { id: string; title: string; type: string; date: string; yearly: boolean };

const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const day = (ymd: string) => ymd.replace(/-/g, '');

/** Long lines must be folded at 75 octets (we fold at 73 characters, which is always safe). */
function fold(line: string) {
  const out: string[] = [];
  for (let i = 0; i < line.length; i += 73) out.push((i ? ' ' : '') + line.slice(i, i + 73));
  return out.join('\r\n');
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export function rrule(r: Repeat | null): string | null {
  if (!r) return null;
  const parts: string[] = [];
  const n = r.interval && r.interval > 1 ? `;INTERVAL=${r.interval}` : '';
  if (r.freq === 'weekdays') parts.push('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
  else if (r.freq === 'weekly' && r.days?.length) parts.push(`FREQ=WEEKLY${n};BYDAY=${r.days.map((d) => DAYS[d]).join(',')}`);
  else parts.push(`FREQ=${r.freq.toUpperCase()}${n}`);
  if (r.until) parts.push(`UNTIL=${day(r.until)}T235959Z`);
  return `RRULE:${parts.join(';')}`;
}

export function buildIcs(opts: { name: string; reminders: FeedReminder[]; dates: FeedDate[]; host: string }) {
  const now = stamp(new Date());
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pinboard//Reminders and Dates//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(opts.name)}`, 'X-PUBLISHED-TTL:PT1H', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
  ];
  for (const r of opts.reminders) {
    const start = new Date(r.due_at);
    if (Number.isNaN(start.getTime())) continue;
    lines.push('BEGIN:VEVENT', `UID:r-${r.id}@${opts.host}`, `DTSTAMP:${now}`, `SUMMARY:${esc(r.title)}`);
    if (r.all_day) {
      const d = start.toISOString().slice(0, 10);
      const next = new Date(start.getTime() + 864e5).toISOString().slice(0, 10);
      lines.push(`DTSTART;VALUE=DATE:${day(d)}`, `DTEND;VALUE=DATE:${day(next)}`, 'TRANSP:TRANSPARENT');
    } else {
      lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + 30 * 60e3))}`);
    }
    const rule = rrule(r.repeat);
    if (rule) lines.push(rule);
    if (r.updated_at) lines.push(`LAST-MODIFIED:${stamp(new Date(r.updated_at))}`);
    lines.push('CATEGORIES:Pinboard reminder', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(r.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  for (const d of opts.dates) {
    const [y, m, dd] = d.date.split('-');
    const start = `${y}${m}${dd}`;
    const nextDay = new Date(Date.UTC(+y, +m - 1, +dd + 1)).toISOString().slice(0, 10);
    lines.push('BEGIN:VEVENT', `UID:d-${d.id}@${opts.host}`, `DTSTAMP:${now}`, `SUMMARY:${esc(d.title)}`,
      `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${day(nextDay)}`, 'TRANSP:TRANSPARENT', `CATEGORIES:Pinboard ${esc(d.type)}`);
    if (d.yearly) lines.push('RRULE:FREQ=YEARLY');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
