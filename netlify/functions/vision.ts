// POST /api/vision  { mode, data (base64), mime, hint? }
// modes: ocr (scan/photo text) · handwriting (ink → text) · corners (document edges) · transcribe (audio)
import type { Config } from '@netlify/functions';
import { requireUser, json } from '../lib/env.ts';
import { gemini, S, visionModel } from '../lib/gemini.ts';
import { readDocument } from '../lib/assistant.ts';

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  try {
    const { mode, data, mime, hint } = await req.json();
    if (!data || !mime) return json({ error: 'Nothing to read.' }, 400);
    const media = { inlineData: { mimeType: mime, data } };

    if (mode === 'ocr') return json(await readDocument({ mime, data }, hint));

    if (mode === 'handwriting') {
      return json(await gemini({
        model: visionModel(),
        system: 'Transcribe the handwriting exactly. Keep line breaks. Turn hand-drawn checkboxes into "- [ ] ". Return only what is written.',
        parts: [media, { text: 'Transcribe.' }],
        schema: S.obj({ text: S.str() }, ['text']),
      }));
    }

    if (mode === 'corners') {
      return json(await gemini({
        model: visionModel(),
        system: 'Find the four corners of the main paper document, receipt, card or whiteboard in the photo. Coordinates are normalised 0-1000 (x from left, y from top). Order: top-left, top-right, bottom-right, bottom-left. If no document is visible, return found=false.',
        parts: [media, { text: 'Locate the document corners.' }],
        schema: S.obj({ found: S.bool(), corners: S.arr(S.obj({ x: S.int(), y: S.int() }, ['x', 'y'])) }, ['found']),
        temperature: 0,
      }));
    }

    if (mode === 'transcribe') {
      return json(await gemini({
        model: visionModel(),
        system: 'Transcribe this voice recording word for word in its original language. Add a short title (max 6 words).',
        parts: [media, { text: 'Transcribe.' }],
        schema: S.obj({ title: S.str(), text: S.str() }, ['text']),
      }));
    }

    return json({ error: `Unknown mode ${mode}` }, 400);
  } catch (e) {
    console.error('vision failed', e);
    return json({ error: (e as Error).message.includes('GEMINI_API_KEY') ? 'Add your Gemini API key to turn on text recognition.' : 'Could not read that. Try a clearer photo or recording.' }, 500);
  }
};

export const config: Config = { path: '/api/vision' };
