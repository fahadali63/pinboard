// POST /api/search { q, count? } → { results: [{ kind, id, score }] }
// Finds notes, reminders and dates by meaning. New or edited items are embedded on the way.
import type { Config } from '@netlify/functions';
import { handler, json, quotaReply, requireUser, takeQuota } from '../lib/env.ts';
import { semanticSearch } from '../lib/semantic.ts';

export default handler(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const body = await req.json().catch(() => ({}));
  const q = typeof body.q === 'string' ? body.q.trim().slice(0, 500) : '';
  if (q.length < 2) return json({ results: [] });
  if (!process.env.GEMINI_API_KEY) return json({ error: 'Smart search is not set up on this Pinboard.', code: 'noai' }, 503);
  if (!(await takeQuota(user, 'search'))) return quotaReply();
  const count = Number.isInteger(body.count) ? Math.min(Math.max(body.count, 1), 30) : 12;
  try { return json({ results: await semanticSearch(user.id, q, { count }) }); }
  catch (e) { console.error('search', (e as Error).message); return json({ error: 'Smart search is unavailable right now. Text search still works.' }, 502); }
});

export const config: Config = { path: '/api/search' };
