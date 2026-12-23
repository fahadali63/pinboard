// GET  /cal/<token>.ics   the private link people subscribe to in Google, Apple or Outlook calendars.
// POST /api/calendar/feed { on } → { token }   makes a new link (the old one stops) or turns it off.
// The token is the only key to the feed, so it is long, random and looked up by its hash.
import type { Config } from '@netlify/functions';
import { db } from '../lib/db.ts';
import { handler, json, randomToken, requireUser, sha256 } from '../lib/env.ts';
import { buildIcs, type FeedDate, type FeedReminder } from '../../shared/ics.ts';

export default handler(async (req) => {
  const url = new URL(req.url);
  const d = await db();
  if (req.method === 'POST') {
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    const { on } = await req.json().catch(() => ({}));
    await d.feeds.deleteMany({ user: user.id });
    if (!on) return json({ token: null });
    const token = randomToken();
    await d.feeds.insertOne({ _id: await sha256(token), user: user.id });
    return json({ token });
  }
  const token = url.pathname.split('/').pop()?.replace(/\.ics$/i, '') ?? '';
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return new Response('Not found', { status: 404 });
  const feed = await d.feeds.findOne({ _id: await sha256(token) });
  if (!feed) return new Response('This calendar link was turned off. Make a new one in Pinboard Settings.', { status: 404 });
  const live = { user: feed.user, deleted: { $ne: true } };
  const [rem, dates] = await Promise.all([
    d.rows.find({ ...live, t: 'reminders', 'data.completed_at': null, 'data.due_at': { $type: 'string' } }, { projection: { id: 1, 'data.title': 1, 'data.due_at': 1, 'data.all_day': 1, 'data.repeat': 1, 'data.updated_at': 1 } }).limit(2000).toArray(),
    d.rows.find({ ...live, t: 'dates' }, { projection: { id: 1, 'data.title': 1, 'data.type': 1, 'data.date': 1, 'data.yearly': 1 } }).limit(1000).toArray(),
  ]);
  const body = buildIcs({ name: 'Pinboard', host: url.host, reminders: rem.map((r) => ({ id: r.id, ...r.data }) as unknown as FeedReminder), dates: dates.map((r) => ({ id: r.id, ...r.data }) as unknown as FeedDate) });
  return new Response(body, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="pinboard.ics"', 'cache-control': 'private, max-age=300', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
});

export const config: Config = { path: ['/cal/:token', '/api/calendar/feed'] };
