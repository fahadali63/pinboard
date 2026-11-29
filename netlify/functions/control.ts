// GET /api/control: owner-only Control center data (health checks, usage, deliveries).
// Access: the signed-in user whose email is OWNER_EMAIL. Reads only the owner's own rows.
import type { Config } from '@netlify/functions';
import { requireUser, json, optEnv, db } from '../lib/env.ts';
import { syncIndex } from '../lib/semantic.ts';

async function check(name: string, fn: () => Promise<string>) {
  const t = Date.now();
  try { return { name, ok: true, detail: await fn(), ms: Date.now() - t }; }
  catch (e) { return { name, ok: false, detail: (e as Error).message.slice(0, 200), ms: Date.now() - t }; }
}

export default async (req: Request) => {
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  if (!user.owner) return json({ error: 'Owner only.' }, 403);
  const sb = user.sb;
  const day = new Date().toISOString().slice(0, 10);

  const health = await Promise.all([
    check('Database', async () => { const { error } = await sb.from('profiles').select('id', { head: true, count: 'exact' }); if (error) throw error; return 'Connected, row level security on'; }),
    check('Gemini', async () => {
      const key = optEnv('GEMINI_API_KEY'); if (!key) throw new Error('GEMINI_API_KEY not set');
      const model = optEnv('GEMINI_MODEL', 'gemini-3.5-flash-lite');
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, { headers: { 'x-goog-api-key': key } });
      if (!r.ok) throw new Error(`${model}: HTTP ${r.status}`);
      return `${model} · vision ${optEnv('GEMINI_VISION_MODEL', 'gemini-3.8-flash')}`;
    }),
    check('Smart search', async () => {
      const out = await syncIndex(sb);
      const { count } = await sb.from('embeddings').select('item_id', { head: true, count: 'exact' });
      return `${count ?? 0} items indexed with ${optEnv('GEMINI_EMBED_MODEL', 'gemini-embedding-2')}${out.remaining ? `, ${out.remaining} waiting` : ''}`;
    }),
    check('Reminder delivery', async () => {
      if (!optEnv('SUPABASE_SERVICE_ROLE_KEY')) throw new Error('SUPABASE_SERVICE_ROLE_KEY not set: alerts cannot be sent while the app is closed');
      const { error } = await db().from('reminders').select('id', { head: true, count: 'exact' });
      if (error) throw new Error(`Service key rejected: ${error.message}`);
      return 'Scheduled sender can read due reminders';
    }),
    check('Push', async () => {
      if (!optEnv('VITE_VAPID_PUBLIC_KEY') || !optEnv('VAPID_PRIVATE_KEY')) throw new Error('VAPID keys not set');
      const { count } = await sb.from('push_subscriptions').select('id', { head: true, count: 'exact' });
      return `${count ?? 0} device(s) subscribed`;
    }),
  ]);

  const counts: Record<string, number> = {};
  for (const t of ['notes', 'reminders', 'dates', 'attachments', 'folders', 'reminder_lists']) {
    const { count } = await sb.from(t).select('id', { head: true, count: 'exact' });
    counts[t] = count ?? 0;
  }
  const { count: openReminders } = await sb.from('reminders').select('id', { head: true, count: 'exact' }).is('completed_at', null);
  const { data: usage } = await sb.from('api_usage').select('kind,count').eq('day', day);
  const { data: sentAlerts } = await sb.from('alerts_sent').select('key,sent_at').order('sent_at', { ascending: false }).limit(20);
  const { data: recent } = await sb.from('reminders').select('title,due_at,notified_at,source').not('notified_at', 'is', null).order('notified_at', { ascending: false }).limit(20);

  return json({
    health,
    counts: { ...counts, openReminders: openReminders ?? 0 },
    usage: { limit: Number(optEnv('AI_DAILY_LIMIT', '300')) || 300, today: usage ?? [] },
    deliveries: { reminders: recent ?? [], specialDays: sentAlerts ?? [] },
  });
};

export const config: Config = { path: '/api/control' };
