// Reads a person's Google Calendar, Google Tasks and Gmail, after they connect it.
// Asks for as little as it can: events are read-only, and for Gmail only who, what and when. The text of an email can't be opened.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { GoogleData, GoogleMail, GoogleTask } from '../../shared/google.ts';
import { optEnv, sessionSecret } from './env.ts';

export const SCOPE = {
  calendar: 'https://www.googleapis.com/auth/calendar.events.readonly',
  tasks: 'https://www.googleapis.com/auth/tasks',
  mail: 'https://www.googleapis.com/auth/gmail.metadata',
};
export const clientId = () => optEnv('GOOGLE_CLIENT_ID') || optEnv('VITE_GOOGLE_CLIENT_ID');
export const googleReady = () => !!(clientId() && optEnv('GOOGLE_CLIENT_SECRET'));

// ── The saved sign-in is encrypted, so a copy of the database alone does not open anyone's Google ──

const key = () => createHash('sha256').update(`google:${sessionSecret()}`).digest();
/** `user` is bound in, so one person's record can't be moved to another. */
export function seal(text: string, user: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(user));
  return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64url');
}
export function unseal(box: string, user: string): string | null {
  try {
    const b = Buffer.from(box, 'base64url');
    const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(user)).setAuthTag(b.subarray(-16));
    return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
  } catch { return null; }
}

// ── Signing in to Google ──

export function authUrl(state: string, redirect: string) {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: clientId(), redirect_uri: redirect, response_type: 'code', access_type: 'offline', prompt: 'consent', scope: ['openid', 'email', ...Object.values(SCOPE)].join(' '), state })}`;
}
/** Google no longer accepts the saved sign-in: it was removed there, or it ran out. */
export class Ended extends Error {}

type Tokens = { access_token: string; expires_in: number; refresh_token?: string; scope?: string; id_token?: string };
async function token(body: Record<string, string>): Promise<Tokens> {
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(8000), body: new URLSearchParams({ client_id: clientId(), client_secret: optEnv('GOOGLE_CLIENT_SECRET'), ...body }) });
  const out = await res.json().catch(() => ({})) as Tokens & { error?: string };
  if (!res.ok) throw out.error === 'invalid_grant' ? new Ended('invalid_grant') : new Error(`Google sign-in ${res.status} ${out.error ?? ''}`);
  return out;
}
export async function exchange(code: string, redirect: string) {
  const t = await token({ grant_type: 'authorization_code', code, redirect_uri: redirect });
  // Straight from Google over TLS, so the address inside needs no signature check.
  const email = (JSON.parse(Buffer.from(t.id_token?.split('.')[1] ?? '', 'base64url').toString() || '{}') as { email?: string }).email ?? '';
  return { refresh: t.refresh_token ?? null, email, scopes: (t.scope ?? '').split(' ') };
}
export const accessToken = async (refresh: string) => (await token({ grant_type: 'refresh_token', refresh_token: refresh })).access_token;
export const revoke = (refresh: string) => fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', signal: AbortSignal.timeout(8000), body: new URLSearchParams({ token: refresh }) }).then(() => undefined, () => undefined);

// ── Reading ──

async function get<T>(url: string, access: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000), headers: { authorization: `Bearer ${access}`, ...(init.body ? { 'content-type': 'application/json' } : {}) } });
  if (!res.ok) throw new Error(`Google ${new URL(url).hostname} ${res.status}`);
  return res.json() as Promise<T>;
}

type GEvent = { status?: string; summary?: string; location?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string } };
export async function events(access: string, now = new Date()): Promise<GoogleData['events']> {
  // From yesterday, because "today" may have begun already where the person is.
  const q = new URLSearchParams({ timeMin: new Date(now.getTime() - 864e5).toISOString(), timeMax: new Date(now.getTime() + 31 * 864e5).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
  const { items = [] } = await get<{ items?: GEvent[] }>(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, access);
  return items.filter((e) => e.status !== 'cancelled' && (e.start?.dateTime || e.start?.date)).map((e) => {
    const start = (e.start!.dateTime ?? e.start!.date)!;
    return { calendar: 'Google Calendar', color: 'blue', title: e.summary || 'Busy', start, end: e.end?.dateTime ?? e.end?.date ?? start, allDay: !e.start!.dateTime, ...(e.location ? { location: e.location } : {}) };
  });
}

type GTask = { id: string; title?: string; due?: string; status?: string };
const TASKS = 'https://tasks.googleapis.com/tasks/v1';
export async function tasks(access: string): Promise<GoogleTask[]> {
  const { items: lists = [] } = await get<{ items?: { id: string; title: string }[] }>(`${TASKS}/users/@me/lists?maxResults=20`, access);
  const all = await Promise.all(lists.map(async (l) => ((await get<{ items?: GTask[] }>(`${TASKS}/lists/${encodeURIComponent(l.id)}/tasks?showCompleted=false&maxResults=100`, access)).items ?? [])
    // Google keeps only the day of a due date, written as midnight UTC.
    .filter((t) => t.title?.trim() && t.status !== 'completed').map((t): GoogleTask => ({ id: t.id, list: l.id, listName: l.title, title: t.title!, due: t.due?.slice(0, 10) ?? null }))));
  return all.flat().sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
}
export const setTask = (access: string, list: string, id: string, done: boolean) =>
  get(`${TASKS}/lists/${encodeURIComponent(list)}/tasks/${encodeURIComponent(id)}`, access, { method: 'PATCH', body: JSON.stringify(done ? { status: 'completed' } : { status: 'needsAction', completed: null }) });

type GMessage = { id: string; threadId: string; internalDate?: string; payload?: { headers?: { name: string; value: string }[] } };
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
/** Starred email, and unread email of the last week that Gmail marked important. */
export async function mail(access: string, now = new Date()): Promise<GoogleMail[]> {
  const list = async (...labels: string[]) => (await get<{ messages?: { id: string }[] }>(`${GMAIL}?maxResults=10&${labels.map((l) => `labelIds=${l}`).join('&')}`, access)).messages ?? [];
  const [starred, important] = await Promise.all([list('STARRED'), list('INBOX', 'IMPORTANT', 'UNREAD')]);
  const star = new Set(starred.map((m) => m.id));
  const got = await Promise.all([...new Set([...star, ...important.map((m) => m.id)])].map((id) => get<GMessage>(`${GMAIL}/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`, access)));
  return got.map((m): GoogleMail => {
    const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? '';
    const from = h('from');
    return { id: m.id, thread: m.threadId, subject: h('subject') || 'No subject', from: from.replace(/<[^>]*>/, '').replace(/"/g, '').trim() || from.replace(/[<>]/g, ''), at: new Date(Number(m.internalDate) || 0).toISOString(), starred: star.has(m.id) };
  }).filter((m) => m.starred || now.getTime() - Date.parse(m.at) < 7 * 864e5).sort((a, b) => b.at.localeCompare(a.at));
}
