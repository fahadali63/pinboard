import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing environment variable ${name}`);
  return v;
}
export const optEnv = (name: string, fallback = '') => process.env[name] || fallback;

const supabaseUrl = () => env('VITE_SUPABASE_URL');
const anonKey = () => env('VITE_SUPABASE_ANON_KEY');

let admin: SupabaseClient | null = null;
/**
 * Service-role client. Bypasses row level security, so it is used only by the scheduled
 * reminder sender, which has to read every user's due reminders. Request handlers use userDb().
 */
export function db(): SupabaseClient {
  if (!admin) {
    admin = createClient(supabaseUrl(), env('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

let anon: SupabaseClient | null = null;
export const anonDb = () => (anon ??= createClient(supabaseUrl(), anonKey(), { auth: { persistSession: false, autoRefreshToken: false } }));

/** Client that acts as the signed-in user: every query is limited by row level security. */
export function userDb(token: string): SupabaseClient {
  return createClient(supabaseUrl(), anonKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const emails = (name: string) => optEnv(name).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

/** The owner: OWNER_EMAIL (ADMIN_EMAIL is read too, for older setups). */
export function isOwner(email: string | undefined | null) {
  const owners = [...emails('OWNER_EMAIL'), ...emails('ADMIN_EMAIL')];
  return !!email && owners.includes(email.toLowerCase());
}

/** The owner plus ALLOWED_EMAILS may use the server features. No list at all means anyone signed in. */
export function isAllowed(email: string | undefined | null) {
  const list = [...emails('OWNER_EMAIL'), ...emails('ALLOWED_EMAILS')];
  return !list.length || (!!email && list.includes(email.toLowerCase()));
}

export type User = { id: string; email?: string; sb: SupabaseClient; owner: boolean };

/** Verifies the Supabase access token sent by the app and returns a client scoped to that user. */
export async function requireUser(req: Request): Promise<User | Response> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token || token.length > 4096) return json({ error: 'Sign in first.' }, 401);
  // Check the token with a plain client: a client that already carries the token in its headers
  // would send it twice, and Supabase rejects that as an invalid bearer token.
  const { data, error } = await anonDb().auth.getUser(token);
  if (error || !data.user) {
    console.error('auth check failed', error?.status, error?.message);
    return json({ error: 'Your session expired. Sign in again.' }, 401);
  }
  if (!isAllowed(data.user.email)) return json({ error: 'This account is not allowed to use Pinboard.' }, 403);
  return { id: data.user.id, email: data.user.email, sb: userDb(token), owner: isOwner(data.user.email) };
}

/** Counts one AI call for today; false once the daily cap (AI_DAILY_LIMIT, default 300) is reached. */
export async function takeQuota(user: User, kind: string) {
  const limit = Number(optEnv('AI_DAILY_LIMIT', '300')) || 300;
  const { data, error } = await user.sb.rpc('take_quota', { p_kind: kind, p_limit: limit });
  if (error) { console.error('quota', error.message); return false; } // fail closed: no counter, no AI call
  return data === true;
}
export const quotaReply = () => json({ error: "You've reached today's limit for AI requests. It resets at midnight UTC." }, 429);

export async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
