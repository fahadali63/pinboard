// Meta WhatsApp Cloud API helpers.
import { env, optEnv, hmacHex, safeEqual } from './env.ts';

const graph = () => `https://graph.facebook.com/${optEnv('WHATSAPP_GRAPH_VERSION', 'v23.0')}`;
const auth = () => ({ authorization: `Bearer ${env('WHATSAPP_ACCESS_TOKEN')}` });

async function post(body: Record<string, unknown>) {
  const res = await fetch(`${graph()}/${env('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
    method: 'POST',
    headers: { ...auth(), 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
  });
  if (!res.ok) throw new Error(`WhatsApp send failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

export const sendText = (to: string, text: string, replyTo?: string) =>
  post({ to, type: 'text', text: { body: text.slice(0, 4000), preview_url: false }, ...(replyTo ? { context: { message_id: replyTo } } : {}) });

export const sendTemplate = (to: string, name: string, params: string[], lang = 'en') =>
  post({ to, type: 'template', template: { name, language: { code: lang }, components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] } });

export const markRead = (messageId: string) =>
  post({ status: 'read', message_id: messageId }).catch(() => undefined);

/** Downloads media sent to the bot (voice notes, photos, documents). */
export async function fetchMedia(mediaId: string): Promise<{ mime: string; bytes: Uint8Array }> {
  const meta = await fetch(`${graph()}/${mediaId}`, { headers: auth() });
  if (!meta.ok) throw new Error(`WhatsApp media lookup failed ${meta.status}`);
  const { url, mime_type } = await meta.json();
  const file = await fetch(url, { headers: auth() });
  if (!file.ok) throw new Error(`WhatsApp media download failed ${file.status}`);
  return { mime: (mime_type as string).split(';')[0], bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** Rejects anything not signed by Meta with the app secret. */
export async function verifySignature(raw: string, header: string | null) {
  const secret = optEnv('WHATSAPP_APP_SECRET');
  if (!secret) return false;
  if (!header?.startsWith('sha256=')) return false;
  return safeEqual(header.slice(7), await hmacHex(secret, raw));
}

export const digits = (s: string) => s.replace(/\D/g, '');
