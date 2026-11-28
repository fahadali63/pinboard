// POST /api/assist  { text?, audio?: {mime,data}, tz? }  → { reply, created }
import type { Config } from '@netlify/functions';
import { requireUser, json } from '../lib/env.ts';
import { assist } from '../lib/assistant.ts';

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  try {
    const body = await req.json();
    const text = typeof body.text === 'string' ? body.text.slice(0, 4000) : undefined;
    if (!text && !body.audio) return json({ error: 'Say or type something first.' }, 400);
    const out = await assist(user.id, { text, audio: body.audio }, body.audio ? 'voice' : 'app', body.tz);
    return json(out);
  } catch (e) {
    console.error('assist failed', e);
    return json({ error: (e as Error).message.includes('GEMINI_API_KEY') ? 'Add your Gemini API key to turn on plain-language capture.' : 'Could not understand that right now. Try again.' }, 500);
  }
};

export const config: Config = { path: '/api/assist' };
