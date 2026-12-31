// Talks to the server, and keeps the session.
import { API_BASE } from './platform';

export type User = { id: string; email: string; name: string | null; owner: boolean };
export type Session = { token: string; user: User };
export type ServerConfig = { database: boolean; email: boolean; google: string | null; ai: boolean; push: string | null };

export class ApiError extends Error {
  status: number; code?: string;
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code; }
}

const KEY = 'pinboard.session';
let session: Session | null = null;
try { session = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* blocked storage: signed out */ }
export const getSession = () => session;
export function setSession(s: Session | null) {
  session = s;
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* kept in memory */ }
}
let onExpired = () => {};
export const whenExpired = (fn: () => void) => { onExpired = fn; };

const setup = () => new ApiError('Accounts are not switched on for this Pinboard yet. Everything still works on this device.', 503, 'setup');

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  const sent = session?.token;
  try { res = await fetch(API_BASE + path, { ...init, headers: { ...(sent ? { authorization: `Bearer ${sent}` } : {}), ...(init.headers as Record<string, string>) } }); }
  catch { throw new ApiError(navigator.onLine ? "Couldn't reach Pinboard. Try again in a moment." : "You're offline. Try again when you're connected.", 0, 'offline'); }
  const type = res.headers.get('content-type') ?? '';
  // A site without the functions answers with its own page.
  if (type.includes('text/html')) throw setup();
  if (!res.ok) {
    const b = await res.json().catch(() => ({})) as { error?: string; code?: string };
    if (res.status === 401 && b.code === 'signin' && sent && sent === session?.token) onExpired();
    throw new ApiError(b.error ?? `Something went wrong (${res.status}).`, res.status, b.code);
  }
  return res;
}

export async function api<T>(path: string, body?: unknown, opts: { signal?: AbortSignal } | string = {}): Promise<T> {
  const method = typeof opts === 'string' ? opts : body === undefined ? 'GET' : 'POST', signal = typeof opts === 'string' ? undefined : opts.signal;
  const res = await request(path, { method, ...(signal ? { signal } : {}), ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  return res.json();
}

export async function loadConfig(): Promise<ServerConfig> {
  try { return await api<ServerConfig>('/api/auth/config'); }
  catch (e) { if ((e as ApiError).code === 'offline') throw e; return { database: false, email: false, google: null, ai: false, push: null }; }
}

/** The largest photo, PDF or recording the server can read: 4.5 MB per request, and base64 adds a third. */
export const MAX_READ = 3_200_000;
export async function blobToBase64(b: Blob) {
  if (b.size > MAX_READ) throw new ApiError('That file is too large to read. Keep it under 3 MB.', 413);
  const u = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
export const sha256Hex = async (t: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const randomToken = (n = 32) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
