// POST /api/search { q, count? } → { results: [{ kind, id, title, detail, score }] }
// Finds notes, reminders and dates by meaning. New or edited items are embedded on the way.
import type { Config } from '@netlify/functions';
import { requireUser, json, takeQuota, quotaReply } from '../lib/env.ts';
import { semanticSearch } from '../lib/semantic.ts';
import { describeHits } from '../lib/assistant.ts';

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  try {
    const body = await req.json().catch(() => ({}));
    const q = typeof body.q === 'string' ? body.q.trim().slice(0, 500) : '';
    if (q.length < 2) return json({ results: [] });
    if (!(await takeQuota(user, 'search'))) return quotaReply();
    const count = Number.isInteger(body.count) ? Math.min(Math.max(body.count, 1), 30) : 12;
    const hits = await semanticSearch(user.sb, q, { count });
    return json({ results: await describeHits(user.sb, hits) });
  } catch (e) {
    console.error('search failed', e);
    return json({ error: 'Smart search is unavailable right now. Text search still works.' }, 500);
  }
};

export const config: Config = { path: '/api/search' };
