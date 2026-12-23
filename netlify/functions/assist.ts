// POST /api/assist { text?, audio?, tz? } → { reply, actions, related }
// Reads what the person typed or said and suggests what to save. The app does the saving.
import type { Config } from '@netlify/functions';
import { handler, json, quotaReply, requireUser, takeQuota } from '../lib/env.ts';
import { profileOf } from '../lib/db.ts';
import { cleanActions, loadContext, plan } from '../lib/assistant.ts';
import { semanticSearch } from '../lib/semantic.ts';

const AUDIO = /^audio\/(webm|ogg|mp4|mpeg|aac|wav|x-m4a|m4a)$/;

export default handler(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const body = await req.json().catch(() => ({}));
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 4000) : undefined;
  const mime = String(body.audio?.mime ?? '').split(';')[0];
  const audio = typeof body.audio?.data === 'string' && AUDIO.test(mime) ? { mime, data: body.audio.data as string } : undefined;
  if (!text && !audio) return json({ error: 'Type or say something first.' }, 400);
  if (audio && audio.data.length > 5.6e6) return json({ error: 'That recording is too long. Keep it under two minutes.' }, 413);
  if (!process.env.GEMINI_API_KEY) return json({ error: 'Smart capture is not set up on this Pinboard.', code: 'noai' }, 503);
  if (!(await takeQuota(user, 'assist'))) return quotaReply();
  const profile = await profileOf(user.id);
  let tz = profile.timezone;
  try { if (typeof body.tz === 'string') { new Intl.DateTimeFormat('en', { timeZone: body.tz }); tz = body.tz; } } catch { /* keep the saved zone */ }
  const p = await plan(await loadContext(user.id, tz, profile.settings.defaultTime ?? '09:00'), { text, audio });
  const actions = cleanActions(p.actions, true);
  // Things already saved that mean the same, so the person can spot a duplicate before saving.
  const fresh = actions.find((a) => a.type === 'create_reminder' || a.type === 'create_note');
  const related = fresh?.title ? await semanticSearch(user.id, fresh.title, { count: 3, minScore: 0.72 }).catch(() => []) : [];
  return json({ reply: p.reply ?? '', actions, related });
});

export const config: Config = { path: '/api/assist' };
