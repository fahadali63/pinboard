// Calendar connections.
// Out: a private link (/cal/<token>.ics) that calendar apps subscribe to.
// In: private iCal addresses of the person's own calendars, read by the server.
import { useEffect, useMemo, useState } from 'react';
import { api, getSession } from './api';
import { SITE } from './platform';
import { state, useStore } from './store';
import { useGoogle } from './google';

export type CalEvent = { calendar: string; color?: string; title: string; start: string; end: string; allDay: boolean; location?: string };
type Out = { events: CalEvent[]; errors: { id: string; error: string }[] };

export const feedUrl = (token: string) => `${SITE}/cal/${token}.ics`;
export const webcalUrl = (token: string) => feedUrl(token).replace(/^https?:/, 'webcal:');
export const googleAddUrl = (token: string) => `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(token))}`;
export const setFeed = async (on: boolean) => (await api<{ token: string | null }>('/api/calendar/feed', { on })).token;

/** Checks an address on the server before it is saved. Throws with a readable reason. */
export async function testCalendar(url: string) {
  const out = await api<Out>('/api/calendar/events', { test: url, days: 31 });
  if (out.errors.length) throw new Error(out.errors[0].error);
  return out.events.length;
}

let cache: { key: string; at: number } & Out = { key: '', at: 0, events: [], errors: [] };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function refreshCalendars(force = false) {
  const cals = state().profile.settings.calendars ?? [];
  const key = cals.map((c) => c.id + c.url).join('|');
  if (!getSession() || !cals.length) { if (cache.events.length || cache.errors.length) { cache = { key, at: Date.now(), events: [], errors: [] }; listeners.forEach((l) => l()); } return; }
  if (!force && cache.key === key && Date.now() - cache.at < 15 * 60e3) return;
  inflight ??= api<Out>('/api/calendar/events', { days: 31 })
    .then((out) => { cache = { key, at: Date.now(), ...out }; })
    .catch(() => { cache = { ...cache, key, at: Date.now() }; })
    .finally(() => { inflight = null; listeners.forEach((l) => l()); });
}

/** Calendars added by address, and Google Calendar when it is connected. An event in both is shown once. */
export function useCalendarEvents(): Out {
  const key = useStore((s) => (s.profile.settings.calendars ?? []).map((c) => c.url).join('|') + (s.session?.user.id ?? ''));
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    refreshCalendars();
    const t = setInterval(() => refreshCalendars(), 15 * 60e3);
    return () => { listeners.delete(l); clearInterval(t); };
  }, [key]);
  const google = useGoogle()?.events;
  const all = cache;
  return useMemo(() => {
    if (!google?.length) return all;
    const id = (e: CalEvent) => `${e.title}|${e.allDay ? e.start.slice(0, 10) : Date.parse(e.start)}`;
    const seen = new Set(all.events.map(id));
    return { events: [...all.events, ...google.filter((e) => !seen.has(id(e)))], errors: all.errors };
  }, [all, google]);
}

/** One date or reminder as a calendar file, for "Add to calendar" without an account. */
export { buildIcs } from '../../shared/ics';
