// POST /api/assist
//   { text?, audio?, tz? }                 → { reply, actions } preview (nothing saved, questions answered)
//   { confirm: actions[], tz?, source? }   → { reply, created } saves what the person confirmed
import type { Config } from '@netlify/functions';
import { requireUser, json, takeQuota, quotaReply } from '../lib/env.ts';
import { preview, confirm, cleanActions } from '../lib/assistant.ts';

const AUDIO = /^audio\/(webm|ogg|mp4|mpeg|aac|wav|x-m4a|m4a)$/;

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  try {
    const body = await req.json();
    if (Array.isArray(body.confirm)) {
      const actions = cleanActions(body.confirm);
      if (!actions.length) return json({ error: 'Nothing to save.' }, 400);
      const out = await confirm(user.sb, user.id, actions, body.source === 'voice' ? 'voice' : 'app', body.tz);
      return json({ reply: out.lines.join('\n'), created: out.created });
    }
    const text = typeof body.text === 'string' ? body.text.slice(0, 4000) : undefined;
    const audio = body.audio && typeof body.audio.data === 'string' && AUDIO.test(String(body.audio.mime).split(';')[0])
      ? { mime: String(body.audio.mime).split(';')[0], data: body.audio.data as string } : undefined;
    if (!text && !audio) return json({ error: 'Type or say something first.' }, 400);
    if (audio && audio.data.length > 5.6e6) return json({ error: 'That recording is too long. Keep it under two minutes.' }, 413);
    if (!(await takeQuota(user, 'assist'))) return quotaReply();
    return json(await preview(user.sb, user.id, { text, audio }, body.tz));
  } catch (e) {
    console.error('assist failed', e);
    return json({ error: (e as Error).message.includes('GEMINI_API_KEY') ? 'Add the Gemini API key to turn on plain-language capture.' : "Couldn't understand that just now. Try again in a moment." }, 500);
  }
};

export const config: Config = { path: '/api/assist' };
