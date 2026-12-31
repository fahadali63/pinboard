// Shared by every function: settings, JSON replies, sessions, limits and CORS for the native apps.
import type { Collection } from 'mongodb';
import { db, type UserDoc } from './db.ts';

export function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing environment variable ${name}`);
  return v;
}
export const optEnv = (name: string, fallback = '') => process.env[name] || fallback;

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Public address of this Pinboard. Never taken from the Host header in production, so links in emails can't be spoofed. */
export function siteUrl(req: Request) {
  const host = optEnv('VERCEL_PROJECT_PRODUCTION_URL');
  const u = optEnv('SITE_URL') || (host && `https://${host}`);
  return (u || new URL(req.url).origin).replace(/\/$/, '');
}

// ── Cross-origin: the Android and desktop apps call the API from their own origin ──

const APP_ORIGINS = new Set(['https://localhost', 'capacitor://localhost', 'app://pinboard']);

type Handler = (req: Request) => Promise<Response>;
/** Adds CORS for the native apps, catches errors and reports a missing database clearly. */
export function handler(fn: Handler): Handler {
  return async (req) => {
    const origin = req.headers.get('origin') ?? '';
    const cors = APP_ORIGINS.has(origin);
    let res: Response;
    if (req.method === 'OPTIONS') res = new Response(null, { status: 204 });
    else {
      try { res = await fn(req); }
      catch (e) {
        const msg = (e as Error).message ?? '';
        console.error(new URL(req.url).pathname, msg);
        res = /MONGODB_URI|SESSION_SECRET/.test(msg)
          ? json({ error: 'This Pinboard has no database yet, so accounts are off.', code: 'setup' }, 503)
          : json({ error: 'Something went wrong on our side. Try again in a moment.' }, 500);
      }
    }
    if (cors) {
      const h = new Headers(res.headers);
      h.set('access-control-allow-origin', origin);
      h.set('access-control-allow-headers', 'authorization, content-type');
      h.set('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
      h.set('access-control-max-age', '86400');
      h.set('vary', 'origin');
      res = new Response(res.body, { status: res.status, headers: h });
    }
    return res;
  };
}

// ── Who may use it ──

const emails = (name: string) => optEnv(name).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

/** The owner: OWNER_EMAIL (ADMIN_EMAIL is read too, for older setups). */
export function isOwner(email: string | undefined | null) {
  return !!email && [...emails('OWNER_EMAIL'), ...emails('ADMIN_EMAIL')].includes(email.toLowerCase());
}

/** ALLOWED_EMAILS (plus the owner) limits who can sign in. Without it anyone can make an account. */
export function isAllowed(email: string | undefined | null) {
  const allowed = emails('ALLOWED_EMAILS');
  return !allowed.length || isOwner(email) || (!!email && allowed.includes(email.toLowerCase()));
}

// ── Crypto helpers ──

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const randomToken = (bytes = 32) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ── Sessions: a signed token kept by the app and sent as "Authorization: Bearer" ──

const SESSION_DAYS = 90;
export function sessionSecret() {
  const s = env('SESSION_SECRET');
  if (s.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  return s;
}

export async function signSession(u: Pick<UserDoc, '_id' | 'session'>) {
  const body = Buffer.from(JSON.stringify({ u: u._id, s: u.session, e: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 })).toString('base64url');
  return `${body}.${await hmacHex(sessionSecret(), `session:${body}`)}`;
}

export type User = { id: string; email: string; name: string | null; owner: boolean; renew: boolean };

export async function requireUser(req: Request): Promise<User | Response> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const [body, sig] = token.split('.');
  if (!body || !sig || token.length > 1024) return json({ error: 'Sign in first.', code: 'signin' }, 401);
  const expired = () => json({ error: 'Your session ended. Sign in again.', code: 'signin' }, 401);
  if (!safeEqual(sig, await hmacHex(sessionSecret(), `session:${body}`))) return expired();
  let p: { u: string; s: number; e: number };
  try { p = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return expired(); }
  const now = Date.now() / 1000;
  if (!(p.e > now)) return expired();
  const u = await (await db()).users.findOne({ _id: p.u });
  if (!u || u.session !== p.s) return expired();
  if (!isAllowed(u.email)) return json({ error: 'This account is not allowed to use this Pinboard.', code: 'forbidden' }, 403);
  return { id: u._id, email: u.email, name: u.name ?? null, owner: isOwner(u.email), renew: p.e - now < (SESSION_DAYS - 7) * 86400 };
}

// ── Limits ──

/** Adds one to a counter that expires by itself. Returns false once `limit` is passed. */
export async function hit(key: string, limit: number, seconds: number) {
  const c = (await db()).counters as Collection<{ _id: string; n: number; until: Date }>;
  const slot = Math.floor(Date.now() / 1000 / seconds);
  const r = await c.findOneAndUpdate(
    { _id: `${key}:${slot}` },
    { $inc: { n: 1 }, $setOnInsert: { until: new Date((slot + 2) * seconds * 1000) } },
    { upsert: true, returnDocument: 'after' },
  );
  return (r?.n ?? 1) <= limit;
}

export type AiKind = 'assist' | 'vision' | 'search' | 'ask';
export const aiLimit = () => Number(optEnv('AI_DAILY_LIMIT', '50')) || 50;
export const today = () => new Date().toISOString().slice(0, 10);

/** Counts one AI request for today; false once the daily cap (AI_DAILY_LIMIT per kind) is reached. */
export async function takeQuota(user: User, kind: AiKind) {
  const { usage } = await db();
  const r = await usage.findOneAndUpdate(
    { _id: `${user.id}:${today()}:${kind}` },
    { $inc: { n: 1 }, $setOnInsert: { user: user.id, day: today(), kind, at: new Date() } },
    { upsert: true, returnDocument: 'after' },
  );
  return (r?.n ?? 1) <= aiLimit();
}
export const quotaReply = () => json({ error: `You've used today's ${aiLimit()} smart requests. They reset at midnight UTC.`, code: 'quota' }, 429);
