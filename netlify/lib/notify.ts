import webpush from 'web-push';
import { db, env, optEnv, hmacHex } from './env.ts';
import type { Profile } from '../../shared/types.ts';

let vapidReady = false;
function setupVapid() {
  if (vapidReady) return true;
  const pub = optEnv('VITE_VAPID_PUBLIC_KEY');
  const priv = optEnv('VAPID_PRIVATE_KEY');
  if (!pub || !priv) return false;
  webpush.setVapidDetails(optEnv('VAPID_SUBJECT', 'mailto:owner@example.com'), pub, priv);
  vapidReady = true;
  return true;
}

export const actionSecret = () => optEnv('CRON_SECRET') || env('VAPID_PRIVATE_KEY');
/** Notification buttons carry a signature that expires after 7 days. */
export const signAction = (id: string, action: string, exp: number) => hmacHex(actionSecret(), `${id}:${action}:${exp}`);

export type Alert = {
  title: string;
  body: string;
  tag: string;
  url?: string;
  reminderId?: string;
};

/** Sends to every device the user turned notifications on for. Returns channels reached. */
export async function notifyUser(profile: Profile, alert: Alert) {
  const reached: string[] = [];
  const settings = profile.settings ?? {};

  if (settings.pushReminders !== false && setupVapid()) {
    const { data: subs } = await db().from('push_subscriptions').select('*').eq('user_id', profile.id);
    const payload: Record<string, unknown> = { ...alert };
    if (alert.reminderId) {
      const exp = Math.floor(Date.now() / 1000) + 7 * 86400;
      payload.exp = exp;
      payload.sig = {
        complete: await signAction(alert.reminderId, 'complete', exp),
        snooze: await signAction(alert.reminderId, 'snooze', exp),
      };
    }
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
        reached.push('push');
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db().from('push_subscriptions').delete().eq('id', s.id);
        else console.error('push failed', code, (e as Error).message);
      }
    }
  }

  return reached;
}
