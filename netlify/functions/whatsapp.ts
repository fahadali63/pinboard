// GET  /api/whatsapp  Meta webhook verification
// POST /api/whatsapp  Incoming messages: text, voice notes, photos, documents
import type { Config, Context } from '@netlify/functions';
import { db, json, optEnv } from '../lib/env.ts';
import { assist, readDocument } from '../lib/assistant.ts';
import { sendText, fetchMedia, verifySignature, markRead, digits } from '../lib/whatsapp.ts';
import { textToNodes, docToPlain, hashtags, notePreview } from '../../shared/doc.ts';
import type { Doc, Profile } from '../../shared/types.ts';

type WaMessage = {
  id: string;
  from: string;
  type: 'text' | 'audio' | 'image' | 'document' | 'video' | 'interactive' | 'button' | string;
  text?: { body: string };
  audio?: { id: string; mime_type: string; voice?: boolean };
  image?: { id: string; mime_type: string; caption?: string };
  document?: { id: string; mime_type: string; filename?: string; caption?: string };
  button?: { text: string };
  interactive?: { button_reply?: { title: string } };
};

const HELP = `This is Pinboard on WhatsApp. Send things like:
• remind me to bring onions tomorrow
• remind me to pay rent on the 1st every month
• add milk and eggs to my shopping list
• note: wifi password for the office is …
• what's on today?
• done with the onions
• find my note about passport
• her birthday is 14 March
Voice notes, photos and PDFs work too. Photos are saved to your Board as scans.`;

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe'
      && url.searchParams.get('hub.verify_token') === optEnv('WHATSAPP_VERIFY_TOKEN', '\u0000');
    return ok ? new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 }) : new Response('Forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get('x-hub-signature-256')))) {
    console.warn('whatsapp: bad or missing signature');
    return new Response('Bad signature', { status: 401 });
  }

  const payload = JSON.parse(raw);
  const messages: WaMessage[] = payload?.entry?.flatMap((e: any) => e.changes?.flatMap((c: any) => c.value?.messages ?? []) ?? []) ?? [];
  // Meta wants a fast 200; keep working after responding.
  context.waitUntil(Promise.all(messages.map(handle)).catch((e) => console.error('whatsapp handler', e)));
  return json({ ok: true });
};

async function handle(m: WaMessage) {
  const sb = db();
  // Meta retries deliveries; the primary key on wa_messages.id makes this idempotent.
  const { error: dupe } = await sb.from('wa_messages').insert({ id: m.id, from_number: m.from, body: m.text?.body ?? `[${m.type}]` });
  if (dupe) return;

  const from = digits(m.from);
  const { data: profile } = await sb.from('profiles').select('*').eq('whatsapp_number', from).maybeSingle<Profile>();
  if (!profile) {
    // A number is linked only by sending the one-time code shown in Settings, from that phone.
    const code = /^\s*link\s+(\d{6})\s*$/i.exec(m.text?.body ?? '')?.[1];
    if (code) {
      const { data: owner } = await sb.from('profiles').select('id,settings').eq('settings->waLink->>code', code)
        .gt('settings->waLink->>exp', String(Date.now())).maybeSingle();
      if (owner) {
        const settings = { ...(owner.settings ?? {}) };
        delete settings.waLink;
        const { error } = await sb.from('profiles').update({ whatsapp_number: from, wa_last_inbound: new Date().toISOString(), settings }).eq('id', owner.id);
        await sb.from('wa_messages').update({ user_id: owner.id, reply: error ? 'link failed' : 'linked' }).eq('id', m.id);
        await sendText(m.from, error ? "Couldn't link this number. It may already be linked to another account." : `Linked. This is Pinboard on WhatsApp.\n\n${HELP.split('\n').slice(1).join('\n')}`);
        return;
      }
    }
    await sendText(m.from, 'This number is not linked to Pinboard. Open Pinboard, go to Settings, then WhatsApp, and send the code shown there.');
    return;
  }
  await sb.from('profiles').update({ wa_last_inbound: new Date().toISOString() }).eq('id', profile.id);
  await sb.from('wa_messages').update({ user_id: profile.id }).eq('id', m.id);
  markRead(m.id);

  let reply: string;
  try {
    reply = await respond(profile, m);
  } catch (e) {
    console.error('whatsapp respond failed', e);
    reply = "Couldn't do that just now. Try again in a minute.";
  }
  await sb.from('wa_messages').update({ reply }).eq('id', m.id);
  await sendText(m.from, reply, m.id);
}

async function respond(profile: Profile, m: WaMessage): Promise<string> {
  const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? '';
  if (/^\s*(help|hi|hello|start|\?)\s*$/i.test(text)) return HELP;

  if (m.type === 'audio' && m.audio) {
    const media = await fetchMedia(m.audio.id);
    const out = await assist(profile.id, { audio: { mime: media.mime, data: Buffer.from(media.bytes).toString('base64') } }, 'whatsapp');
    return out.reply;
  }

  if ((m.type === 'image' && m.image) || (m.type === 'document' && m.document)) {
    const info = (m.image ?? m.document)!;
    const caption = info.caption?.trim();
    const media = await fetchMedia(info.id);
    const ext = media.mime.split('/')[1]?.replace('jpeg', 'jpg') ?? 'bin';
    const name = m.document?.filename ?? `WhatsApp ${m.type} ${new Date().toISOString().slice(0, 10)}.${ext}`;
    const path = `${profile.id}/whatsapp/${m.id}.${ext}`;
    const up = await db().storage.from('attachments').upload(path, media.bytes, { contentType: media.mime, upsert: true });
    if (up.error) throw up.error;

    const readable = media.mime.startsWith('image/') || media.mime === 'application/pdf';
    const read = readable && media.bytes.length < 15e6 ? await readDocument({ mime: media.mime, data: Buffer.from(media.bytes).toString('base64') }, caption).catch(() => null) : null;
    const title = caption || read?.title || name;
    const kind = m.type === 'image' ? 'scan' : 'file';
    const doc: Doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] },
        { type: 'media', attrs: { path, kind, name, mime: media.mime, size: media.bytes.length, text: read?.text ?? '', pages: media.mime.startsWith('image/') ? [path] : null } },
        ...(read?.text ? textToNodes(read.text) : []),
      ],
    };
    const plain = docToPlain(doc);
    const { data: note, error } = await db().from('notes').insert({ user_id: profile.id, title, content: doc, plain, labels: hashtags(plain), color: kind === 'scan' ? 'sand' : null, preview: notePreview(doc) }).select('id').single();
    if (error) throw error;
    await db().from('attachments').insert({ user_id: profile.id, note_id: note.id, kind, name, mime: media.mime, size: media.bytes.length, path, text_content: read?.text ?? null });
    const preview = read?.text ? `\n\n${read.text.slice(0, 300)}${read.text.length > 300 ? '…' : ''}` : '';
    return `Saved to *Board* as "${title}".${preview}`;
  }

  if (!text) return 'Send text, a voice note, a photo or a PDF. Send "help" for examples.';

  // "snooze 1 hour" / "done" right after a reminder: act on the most recent notified reminder.
  const quick = /^\s*(done|completed?|snooze(?:\s+(\d+)\s*(min|minute|minutes|h|hr|hour|hours))?)\s*$/i.exec(text);
  if (quick) {
    const { data: last } = await db().from('reminders').select('*').eq('user_id', profile.id).is('completed_at', null)
      .not('notified_at', 'is', null).order('notified_at', { ascending: false }).limit(1).maybeSingle();
    if (last) {
      if (/^done|complete/i.test(quick[1])) {
        const out = await assist(profile.id, { text: `mark "${last.title}" as done` }, 'whatsapp');
        return out.reply;
      }
      const n = Number(quick[2] ?? 1);
      const mins = /^h/i.test(quick[3] ?? 'h') ? n * 60 : n;
      const due = new Date(Date.now() + mins * 60e3);
      await db().from('reminders').update({ due_at: due.toISOString(), all_day: false, notified_at: null }).eq('id', last.id);
      return `Done. *${last.title}* moved to ${due.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: profile.timezone || 'UTC' })}.`;
    }
  }

  const out = await assist(profile.id, { text }, 'whatsapp');
  return out.reply;
}

export const config: Config = { path: '/api/whatsapp' };
