// Calendar connections.
// Out: a private iCal link (/cal/<token>.ics) that calendar apps subscribe to. Only its hash is stored.
// In: private iCal addresses of the person's own calendars, read by /api/calendar/events.
import { useEffect, useState } from 'react';
import { supabase, api } from './supabase';
import { useStore } from './store';

export type CalendarSource = { id: string; name: string; url: string; color?: string };
export type CalEvent = { calendar: string; color?: string; title: string; start: string; end: string; allDay: boolean; location?: string };

export const CAL_COLORS = ['#2F5FD0', '#2B7A4B', '#B54708', '#7A4FD0', '#B42318', '#5C5A55'];

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const feedUrl = (token: string) => `${location.origin}/cal/${token}.ics`;
export const webcalUrl = (token: string) => feedUrl(token).replace(/^https?:/, 'webcal:');
export const googleAddUrl = (token: string) => `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(token))}`;

/** Makes a new private link (replacing any old one) and returns its token. */
export async function createFeed(userId: string) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const { error } = await supabase.from('calendar_links').upsert({ user_id: userId, token_hash: await sha256Hex(token) }, { onConflict: 'user_id' });
  if (error) throw error;
  return token;
}

export async function removeFeed(userId: string) {
  const { error } = await supabase.from('calendar_links').delete().eq('user_id', userId);
  if (error) throw error;
}

/** Checks a calendar address on the server before it is saved. Throws with a readable reason. */
export async function testCalendar(url: string) {
  const out = await api<{ events: CalEvent[]; errors: { error: string }[] }>('/api/calendar/events', { test: url, days: 31 });
  if (out.errors.length) throw new Error(out.errors[0].error);
  return out.events.length;
}

// Events are fetched at most every 15 minutes and shared by every screen that shows them.
let cache: { key: string; at: number; events: CalEvent[]; errors: { id: string; error: string }[] } | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function refreshCalendars(force = false) {
  const s = useStore.getState();
  const cals = s.profile?.settings.calendars ?? [];
  const key = cals.map((c) => c.id + c.url).join('|');
  if (!s.session || s.guest || !cals.length) { cache = { key, at: Date.now(), events: [], errors: [] }; listeners.forEach((l) => l()); return; }
  if (!force && cache?.key === key && Date.now() - cache.at < 15 * 60e3) return;
  inflight ??= api<{ events: CalEvent[]; errors: { id: string; error: string }[] }>('/api/calendar/events', { days: 14 })
    .then((out) => { cache = { key, at: Date.now(), ...out }; })
    .catch(() => { cache = { key, at: Date.now(), events: cache?.events ?? [], errors: [] }; })
    .finally(() => { inflight = null; listeners.forEach((l) => l()); });
}

/** Upcoming events from connected calendars (empty when none are connected). */
export function useCalendarEvents() {
  const cals = useStore((s) => s.profile?.settings.calendars);
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    refreshCalendars();
    const t = setInterval(() => refreshCalendars(), 15 * 60e3);
    return () => { listeners.delete(l); clearInterval(t); };
  }, [cals?.length, cals?.map((c) => c.url).join('|')]);
  return { events: cache?.events ?? [], errors: cache?.errors ?? [] };
}

/** Today's events that have not ended yet. */
export function todaysEvents(events: CalEvent[], now = new Date()) {
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
  return events.filter((e) => new Date(e.start) <= end && new Date(e.end) > (e.allDay ? startOfDay : now));
}
