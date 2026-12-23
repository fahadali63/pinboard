// POST /api/reminder-action { user, id, action: complete|snooze, exp, sig, minutes? }
// Called from the buttons on a notification; the signature stands in for a login.
import type { Config } from '@netlify/functions';
import { db, profileOf, serverPatch } from '../lib/db.ts';
import { handler, json, safeEqual } from '../lib/env.ts';
import { signAction } from '../lib/notify.ts';
import { nextDue } from '../../shared/recur.ts';
import type { Reminder } from '../../shared/types.ts';

export default handler(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const { user, id, action, sig, exp } = await req.json().catch(() => ({}));
  if (![user, id].every((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(x)) || !['complete', 'snooze'].includes(action) || typeof sig !== 'string' || !Number.isInteger(exp)) return json({ error: 'Bad request' }, 400);
  if (exp < Date.now() / 1000) return json({ error: 'This notification has expired. Open Pinboard to update the reminder.' }, 410);
  if (!safeEqual(sig, await signAction(user, id, action, exp))) return json({ error: 'Bad signature' }, 403);
  const row = await (await db()).rows.findOne({ _id: `${user}:reminders:${id}`, deleted: { $ne: true } });
  if (!row) return json({ error: 'Not found' }, 404);
  const r = row.data as unknown as Reminder;
  const p = await profileOf(user);
  const now = new Date();
  if (action === 'snooze') {
    await serverPatch(user, 'reminders', id, { due_at: new Date(now.getTime() + (p.settings.snoozeMinutes ?? 60) * 60e3).toISOString(), all_day: false, updated_at: now.toISOString() });
    return json({ ok: true });
  }
  const next = r.repeat && r.due_at ? nextDue(r.due_at, r.repeat, p.timezone, now) : null;
  await serverPatch(user, 'reminders', id, { ...(next ? { due_at: next.toISOString() } : { completed_at: now.toISOString() }), updated_at: now.toISOString() });
  return json({ ok: true, next: next?.toISOString() ?? null });
});

export const config: Config = { path: '/api/reminder-action' };
