// POST /api/calendar/events { days? } → { events, errors }
// Reads the calendars the person connected in Settings (their private iCal addresses) and returns
// the events of the next few days, recurring ones expanded. Only public https addresses are fetched.
import type { Config } from '@netlify/functions';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import ICAL from 'ical.js';
import { requireUser, json } from '../lib/env.ts';

type Cal = { id: string; name: string; url: string; color?: string };
export type CalEvent = { calendar: string; color?: string; title: string; start: string; end: string; allDay: boolean; location?: string };

const MAX_BYTES = 3_000_000;

function privateAddress(ip: string): boolean {
  if (ip.includes(':')) {
    const v = ip.toLowerCase();
    return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:') && privateAddress(v.slice(7));
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** Calendar addresses are https on public hosts only, never this network or the cloud's metadata service. */
export async function safeCalendarUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw.trim().replace(/^webcal:\/\//i, 'https://')); } catch { throw new Error('That is not a web address.'); }
  if (u.protocol !== 'https:') throw new Error('Use the https address of the calendar.');
  if (u.username || u.password) throw new Error('Addresses with a username or password are not supported.');
  if (u.port && u.port !== '443') throw new Error('Only standard https addresses are supported.');
  const host = u.hostname;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('That address is not reachable from the internet.');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateAddress(a.address))) throw new Error('That address is not reachable from the internet.');
  return u;
}

async function fetchCalendar(url: URL) {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000), headers: { accept: 'text/calendar, text/plain;q=0.5' } });
  if (!res.ok) throw new Error(res.status === 404 || res.status === 403 ? 'The calendar address was not found. It may have been reset.' : `The calendar answered with ${res.status}.`);
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > MAX_BYTES) throw new Error('That calendar is too large.');
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error('That calendar is too large.');
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('That address did not return a calendar.');
  return text;
}

/** Events between `from` and `to`, with repeating events expanded. */
export function eventsBetween(ics: string, from: Date, to: Date, cal: { name: string; color?: string }): CalEvent[] {
  const comp = new ICAL.Component(ICAL.parse(ics));
  for (const tz of comp.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);
  const out: CalEvent[] = [];
  const startT = ICAL.Time.fromJSDate(from, true), endT = ICAL.Time.fromJSDate(to, true);
  for (const v of comp.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(v);
    if (ev.isRecurrenceException()) continue;
    if (String(v.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') continue;
    const push = (s: ICAL.Time, e: ICAL.Time) => {
      out.push({ calendar: cal.name, color: cal.color, title: ev.summary || 'Busy', start: s.toJSDate().toISOString(), end: e.toJSDate().toISOString(), allDay: s.isDate, ...(ev.location ? { location: ev.location } : {}) });
    };
    if (ev.isRecurring()) {
      const it = ev.iterator();
      for (let i = 0, next = it.next(); next && i < 500; i++, next = it.next()) {
        if (next.compare(endT) > 0) break;
        const occ = ev.getOccurrenceDetails(next);
        if (occ.endDate.compare(startT) <= 0) continue;
        push(occ.startDate, occ.endDate);
      }
    } else if (ev.startDate && ev.startDate.compare(endT) < 0 && (ev.endDate ?? ev.startDate).compare(startT) > 0) {
      push(ev.startDate, ev.endDate ?? ev.startDate);
    }
  }
  return out;
}

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const body = await req.json().catch(() => ({}));
  const days = Number.isInteger(body.days) ? Math.min(Math.max(body.days, 1), 31) : 14;
  const { data: p } = await user.sb.from('profiles').select('settings').eq('id', user.id).single();
  const cals = ((p?.settings as { calendars?: Cal[] } | null)?.calendars ?? []).slice(0, 10);
  // A single address can also be checked before it is saved.
  if (typeof body.test === 'string') cals.splice(0, cals.length, { id: 'test', name: 'Test', url: body.test });

  const from = new Date(); from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + days * 864e5);
  const events: CalEvent[] = [];
  const errors: { id: string; error: string }[] = [];
  await Promise.all(cals.map(async (c) => {
    try { events.push(...eventsBetween(await fetchCalendar(await safeCalendarUrl(c.url)), from, to, c)); }
    catch (e) { errors.push({ id: c.id, error: (e as Error).message.slice(0, 160) }); }
  }));
  events.sort((a, b) => a.start.localeCompare(b.start));
  return json({ events: events.slice(0, 300), errors });
};

export const config: Config = { path: '/api/calendar/events' };
