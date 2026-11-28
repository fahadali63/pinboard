import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing environment variable ${name}`);
  return v;
}
export const optEnv = (name: string, fallback = '') => process.env[name] || fallback;

let admin: SupabaseClient | null = null;
/** Service-role client. Bypasses RLS, so every query below filters by user_id explicitly. */
export function db(): SupabaseClient {
  if (!admin) {
    admin = createClient(env('VITE_SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

/** Emails allowed to use the server features. Empty means anyone who can sign in. */
export function isAllowed(email: string | undefined | null) {
  const list = optEnv('ALLOWED_EMAILS').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return !list.length || (!!email && list.includes(email.toLowerCase()));
}

/** Verifies the Supabase access token sent by the app. */
export async function requireUser(req: Request): Promise<{ id: string; email?: string } | Response> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in first.' }, 401);
  const { data, error } = await db().auth.getUser(token);
  if (error || !data.user) return json({ error: 'Your session expired. Sign in again.' }, 401);
  if (!isAllowed(data.user.email)) return json({ error: 'This account is not on the Pinboard allowlist.' }, 403);
  return { id: data.user.id, email: data.user.email };
}

/** Counts one AI call for today; false once the daily cap (AI_DAILY_LIMIT, default 300) is reached. */
export async function takeQuota(userId: string, kind: string) {
  const limit = Number(optEnv('AI_DAILY_LIMIT', '300')) || 300;
  const { data, error } = await db().rpc('bump_usage', { p_user: userId, p_kind: kind, p_limit: limit });
  if (error) { console.error('quota', error.message); return true; } // never lock the owner out over a counter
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
