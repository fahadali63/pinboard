// POST /api/push { subscription }  turns alerts on for this browser · DELETE { endpoint } turns them off
import type { Config } from '@netlify/functions';
import { db } from '../lib/db.ts';
import { handler, json, requireUser, sha256 } from '../lib/env.ts';

/** Only real push services: the server posts to this address, so it must not be anyone's choice. */
export function isPushEndpoint(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 1024) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.port && !u.username
      && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(u.hostname);
  } catch { return false; }
}

export default handler(async (req) => {
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const body = await req.json().catch(() => ({}));
  const { push } = await db();
  if (req.method === 'DELETE') {
    if (typeof body.endpoint === 'string') await push.deleteOne({ _id: await sha256(body.endpoint), user: user.id });
    return json({ ok: true });
  }
  if (req.method !== 'POST') return json({ error: 'POST or DELETE' }, 405);
  const s = body.subscription;
  const key = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_=-]{10,200}$/.test(v);
  if (!isPushEndpoint(s?.endpoint) || !key(s.keys?.p256dh) || !key(s.keys?.auth)) return json({ error: 'This browser gave an address Pinboard cannot send to.' }, 400);
  await push.updateOne({ _id: await sha256(s.endpoint) }, { $set: { user: user.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, at: new Date() } }, { upsert: true });
  return json({ ok: true });
});

export const config: Config = { path: '/api/push' };
