// GET /api/control: owner-only Control center data (health checks, WhatsApp log, counts).
// Access: signed-in user whose email is in ADMIN_EMAIL (comma-separated).
import type { Config } from '@netlify/functions';
import { db, json, optEnv } from '../lib/env.ts';

async function check(name: string, fn: () => Promise<string>) {
  const t = Date.now();
  try { return { name, ok: true, detail: await fn(), ms: Date.now() - t }; }
  catch (e) { return { name, ok: false, detail: (e as Error).message.slice(0, 200), ms: Date.now() - t }; }
}

export default async (req: Request) => {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in first.' }, 401);
  const { data: u } = await db().auth.getUser(token);
  const admins = optEnv('ADMIN_EMAIL').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!u.user?.email || !admins.includes(u.user.email.toLowerCase())) return json({ error: 'Owner only.' }, 403);
  const uid = u.user.id;
  const sb = db();

  const health = await Promise.all([
    check('Database', async () => { const { error } = await sb.from('profiles').select('id', { head: true, count: 'exact' }); if (error) throw error; return 'Connected'; }),
    check('Gemini', async () => {
      const key = optEnv('GEMINI_API_KEY'); if (!key) throw new Error('GEMINI_API_KEY not set');
      const model = optEnv('GEMINI_MODEL', 'gemini-3.5-flash-lite');
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, { headers: { 'x-goog-api-key': key } });
      if (!r.ok) throw new Error(`${model}: HTTP ${r.status}`);
      return `${model} reachable · vision ${optEnv('GEMINI_VISION_MODEL', 'gemini-3.8-flash')}`;
    }),
    check('WhatsApp', async () => {
      const id = optEnv('WHATSAPP_PHONE_NUMBER_ID'); const tok = optEnv('WHATSAPP_ACCESS_TOKEN');
      if (!id || !tok) throw new Error('Phone number ID or access token not set');
      if (!optEnv('WHATSAPP_APP_SECRET')) throw new Error('WHATSAPP_APP_SECRET not set: incoming messages will be rejected');
      const r = await fetch(`https://graph.facebook.com/${optEnv('WHATSAPP_GRAPH_VERSION', 'v23.0')}/${id}?fields=display_phone_number,verified_name,quality_rating`, { headers: { authorization: `Bearer ${tok}` } });
      const j = await r.json(); if (!r.ok) throw new Error(j?.error?.message ?? `HTTP ${r.status}`);
      return `${j.verified_name ?? 'Bot'} · ${j.display_phone_number} · quality ${j.quality_rating ?? 'n/a'}`;
    }),
    check('Push', async () => {
      if (!optEnv('VITE_VAPID_PUBLIC_KEY') || !optEnv('VAPID_PRIVATE_KEY')) throw new Error('VAPID keys not set');
      const { count } = await sb.from('push_subscriptions').select('id', { head: true, count: 'exact' }).eq('user_id', uid);
      return `${count ?? 0} device(s) subscribed`;
    }),
  ]);

  const counts: Record<string, number> = {};
  for (const t of ['notes', 'reminders', 'dates', 'attachments', 'folders', 'reminder_lists']) {
    const { count } = await sb.from(t).select('id', { head: true, count: 'exact' }).eq('user_id', uid);
    counts[t] = count ?? 0;
  }
  const { count: openReminders } = await sb.from('reminders').select('id', { head: true, count: 'exact' }).eq('user_id', uid).is('completed_at', null);
  const { data: log } = await sb.from('wa_messages').select('id,from_number,body,reply,created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(50);
  const { data: unlinked } = await sb.from('wa_messages').select('from_number,created_at').is('user_id', null).order('created_at', { ascending: false }).limit(10);
  const { data: sentAlerts } = await sb.from('alerts_sent').select('key,sent_at').eq('user_id', uid).order('sent_at', { ascending: false }).limit(20);
  const { data: recent } = await sb.from('reminders').select('title,due_at,notified_at,source').eq('user_id', uid).not('notified_at', 'is', null).order('notified_at', { ascending: false }).limit(20);

  return json({
    health, counts: { ...counts, openReminders: openReminders ?? 0 },
    whatsapp: { log: log ?? [], unlinked: unlinked ?? [], webhook: new URL('/api/whatsapp', req.url).toString() },
    deliveries: { reminders: recent ?? [], specialDays: sentAlerts ?? [] },
  });
};

export const config: Config = { path: '/api/control' };
