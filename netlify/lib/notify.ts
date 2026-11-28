import webpush from 'web-push';
import { db, env, optEnv, hmacHex } from './env.ts';
import { sendText, sendTemplate } from './whatsapp.ts';
import type { Profile } from '../../shared/types.ts';

let vapidReady = false;
function setupVapid() {
  if (vapidReady) return true;
  const pub = optEnv('VITE_VAPID_PUBLIC_KEY');
  const priv = optEnv('VAPID_PRIVATE_KEY');
  if (!pub || !priv) return false;
  webpush.setVapidDetails(optEnv('VAPID_SUBJECT', 'mailto:keepsake@example.com'), pub, priv);
  vapidReady = true;
  return true;
}

export const actionSecret = () => optEnv('CRON_SECRET') || env('VAPID_PRIVATE_KEY');
export const signAction = (id: string, action: string) => hmacHex(actionSecret(), `${id}:${action}`);

export type Alert = {
  title: string;
  body: string;
  tag: string;
  url?: string;
  reminderId?: string;
};

/** Sends to every device the user enabled, plus WhatsApp when allowed. Returns channels reached. */
export async function notifyUser(profile: Profile, alert: Alert) {
  const reached: string[] = [];
  const settings = profile.settings ?? {};

  if (settings.pushReminders !== false && setupVapid()) {
    const { data: subs } = await db().from('push_subscriptions').select('*').eq('user_id', profile.id);
    const payload: Record<string, unknown> = { ...alert };
    if (alert.reminderId) {
      payload.sig = {
        complete: await signAction(alert.reminderId, 'complete'),
        snooze: await signAction(alert.reminderId, 'snooze'),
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

  if (settings.waReminders !== false && profile.whatsapp_number && optEnv('WHATSAPP_ACCESS_TOKEN')) {
    const text = `${alert.title}${alert.body ? `\n${alert.body}` : ''}`;
    const inWindow = profile.wa_last_inbound && Date.now() - new Date(profile.wa_last_inbound).getTime() < 23.5 * 3600e3;
    try {
      if (inWindow) { await sendText(profile.whatsapp_number, `Reminder: ${text}\n\nReply "done" or "snooze 1 hour".`); reached.push('whatsapp'); }
      else if (optEnv('WHATSAPP_REMINDER_TEMPLATE')) { await sendTemplate(profile.whatsapp_number, optEnv('WHATSAPP_REMINDER_TEMPLATE'), [text.slice(0, 900)]); reached.push('whatsapp'); }
    } catch (e) { console.error('whatsapp reminder failed', (e as Error).message); }
  }
  return reached;
}
