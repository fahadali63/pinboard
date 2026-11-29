// GET /cal/<token>.ics : the private calendar link people subscribe to in Google Calendar,
// Apple Calendar or Outlook. The token is the only credential, so it is long, random, and stored
// only as a hash. The database function returns titles and times only.
import type { Config } from '@netlify/functions';
import { anonDb } from '../lib/env.ts';
import { buildIcs } from '../../shared/ics.ts';

export default async (req: Request) => {
  const token = new URL(req.url).pathname.split('/').pop()?.replace(/\.ics$/i, '') ?? '';
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return new Response('Not found', { status: 404 });
  const { data, error } = await anonDb().rpc('calendar_feed', { p_token: token });
  if (error) { console.error('calendar feed', error.message); return new Response('Calendar unavailable', { status: 503 }); }
  if (!data) return new Response('This calendar link was turned off. Make a new one in Pinboard Settings.', { status: 404 });
  const body = buildIcs({ name: 'Pinboard', reminders: data.reminders ?? [], dates: data.dates ?? [], host: new URL(req.url).host });
  return new Response(body, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="pinboard.ics"',
      'cache-control': 'private, max-age=300',
      'x-robots-tag': 'noindex',
      'referrer-policy': 'no-referrer',
    },
  });
};

export const config: Config = { path: '/cal/:token' };
