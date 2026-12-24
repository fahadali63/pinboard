// The person's own Google Calendar, Tasks and Gmail, read through the server.
// Kept in memory only: it is never written to this device or to the board.
import { useEffect, useState } from 'react';
import type { GoogleData, GoogleTask } from '../../shared/google.ts';
import { api, getSession } from './api';
import { isNative, openExternal, SITE } from './platform';
import { toast, useStore } from './store';

const FRESH = 5 * 60e3;
let cache: { user: string; at: number; data: GoogleData | null } = { user: '', at: 0, data: null };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const put = (next: Partial<typeof cache>) => { cache = { ...cache, ...next }; listeners.forEach((l) => l()); };

export function refreshGoogle(force = false) {
  const user = getSession()?.user.id ?? '';
  if (cache.user !== user) { inflight = null; put({ user, at: 0, data: null }); }
  if (!user || !navigator.onLine || (!force && (inflight || Date.now() - cache.at < FRESH))) return;
  const run = api<GoogleData>('/api/google')
    // An answer for someone who has since signed out is dropped. A failed read keeps what was there.
    .then((data) => { if (inflight === run && cache.user === user) put({ at: Date.now(), data }); }, () => { if (inflight === run) cache.at = Date.now() - FRESH + 60e3; })
    .finally(() => { if (inflight === run) inflight = null; });
  inflight = run;
}

/** null until it is known, and always null without an account. */
export function useGoogle(): GoogleData | null {
  const user = useStore((s) => (s.expired ? '' : s.session?.user.id ?? ''));
  const online = useStore((s) => s.online);
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    refreshGoogle();
    const t = setInterval(() => { if (document.visibilityState === 'visible') refreshGoogle(); }, 60e3);
    return () => { listeners.delete(l); clearInterval(t); };
  }, [user, online]);
  return user && cache.user === user ? cache.data : null;
}

export async function connectGoogle() {
  // Google asks for this in a normal browser. Connecting there covers every device of the account.
  if (isNative) { await openExternal(`${SITE}/app/#/settings/calendars`); return; }
  location.assign((await api<{ url: string }>('/api/google/start', {})).url);
}
export async function finishGoogle(code: string, state: string) {
  await api('/api/google/finish', { code, state });
  refreshGoogle(true);
}
export async function disconnectGoogle() {
  await api('/api/google', undefined, 'DELETE');
  put({ data: cache.data && { ...cache.data, connected: false, ended: false, parts: [], events: [], tasks: [], mail: [], failed: [] } });
  refreshGoogle(true);
}

const setTasks = (fn: (t: GoogleTask[]) => GoogleTask[]) => { if (cache.data) put({ data: { ...cache.data, tasks: fn(cache.data.tasks) } }); };
const without = (t: GoogleTask) => (all: GoogleTask[]) => all.filter((x) => x.id !== t.id);
const withIt = (t: GoogleTask) => (all: GoogleTask[]) => [...without(t)(all), t].sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
export async function tickTask(t: GoogleTask) {
  const send = (done: boolean) => api('/api/google/task', { list: t.list, id: t.id, done });
  setTasks(without(t));
  try { await send(true); } catch (e) { setTasks(withIt(t)); toast((e as Error).message); return; }
  toast(`Done in Google Tasks. ${t.title}`, { label: 'Undo', run: () => void send(false).then(() => setTasks(withIt(t)), (e: Error) => toast(e.message)) });
}
