import * as webpush from 'web-push';
import { db } from './db.ts';
import { hmacHex, optEnv, sessionSecret } from './env.ts';
import type { ProfileSettings } from '../../shared/types.ts';

let vapidReady = false;
function setupVapid() {
  if (vapidReady) return true;
  const pub = optEnv('VAPID_PUBLIC_KEY') || optEnv('VITE_VAPID_PUBLIC_KEY');
  const priv = optEnv('VAPID_PRIVATE_KEY');
  if (!pub || !priv) return false;
  webpush.setVapidDetails(optEnv('VAPID_SUBJECT', 'https://github.com/fahadali63/pinboard'), pub, priv);
  vapidReady = true;
  return true;
}

/** Notification buttons carry a signature that names the person and the reminder and expires after 7 days. */
export const signAction = (user: string, id: string, action: string, exp: number) => hmacHex(sessionSecret(), `action:${user}:${id}:${action}:${exp}`);

export type Alert = { title: string; body: string; tag: string; url?: string; reminderId?: string };

/** Sends to every browser the person turned alerts on for. Returns how many it reached. */
export async function notifyUser(user: string, settings: ProfileSettings, alert: Alert) {
  if (settings.pushReminders === false || !setupVapid()) return 0;
  const d = await db();
  const subs = await d.push.find({ user }).toArray();
  if (!subs.length) return 0;
  const payload: Record<string, unknown> = { ...alert };
  if (alert.reminderId) {
    const exp = Math.floor(Date.now() / 1000) + 7 * 86400;
    payload.user = user;
    payload.exp = exp;
    payload.snooze = settings.snoozeMinutes ?? 60;
    payload.sig = { complete: await signAction(user, alert.reminderId, 'complete', exp), snooze: await signAction(user, alert.reminderId, 'snooze', exp) };
  }
  let reached = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: 'high', timeout: 8000 });
      reached++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await d.push.deleteOne({ _id: s._id });
      else console.error('push failed', code, (e as Error).message);
    }
  }));
  await d.alerts.updateOne({ _id: `${user}:${alert.tag}:${Date.now()}` }, { $set: { user, title: alert.title, ok: reached > 0, at: new Date() } }, { upsert: true });
  return reached;
}
