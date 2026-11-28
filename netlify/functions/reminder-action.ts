// POST /api/reminder-action { id, action: complete|snooze, sig }
// Called from notification buttons; the signature stands in for a login.
import type { Config } from '@netlify/functions';
import { db, json, safeEqual } from '../lib/env.ts';
import { signAction } from '../lib/notify.ts';
import { nextDue } from '../../shared/recur.ts';

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const { id, action, sig, exp } = await req.json().catch(() => ({}));
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id) || !['complete', 'snooze'].includes(action) || typeof sig !== 'string' || !Number.isInteger(exp)) return json({ error: 'Bad request' }, 400);
  if (exp < Date.now() / 1000) return json({ error: 'This notification has expired. Open Pinboard to update the reminder.' }, 410);
  if (!safeEqual(sig, await signAction(id, action, exp))) return json({ error: 'Bad signature' }, 403);

  const sb = db();
  const { data: r } = await sb.from('reminders').select('*').eq('id', id).single();
  if (!r) return json({ error: 'Not found' }, 404);

  if (action === 'snooze') {
    await sb.from('reminders').update({ due_at: new Date(Date.now() + 3600e3).toISOString(), all_day: false, notified_at: null }).eq('id', id);
    return json({ ok: true });
  }
  if (r.repeat && r.due_at) {
    const { data: p } = await sb.from('profiles').select('timezone').eq('id', r.user_id).single();
    const next = nextDue(r.due_at, r.repeat, p?.timezone ?? 'UTC');
    if (next) {
      await sb.from('reminders').update({ due_at: next.toISOString(), notified_at: null, early_notified_at: null }).eq('id', id);
      return json({ ok: true, next: next.toISOString() });
    }
  }
  await sb.from('reminders').update({ completed_at: new Date().toISOString() }).eq('id', id);
  return json({ ok: true });
};

export const config: Config = { path: '/api/reminder-action' };
