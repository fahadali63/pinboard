// PUT /api/files/:id?part=0&parts=1&name=…&kind=…   one part of a file, up to 4 MB
// GET /api/files/:id?part=0                          the part back (x-parts says how many there are)
// Only the person who uploaded a file can read it.
import type { Config } from '@netlify/functions';
import { db } from '../lib/db.ts';
import { handler, json, requireUser } from '../lib/env.ts';
import { getPart, MAX_FILE, PART, putPart, quotaBytes, usageOf } from '../lib/files.ts';

const KINDS = ['scan', 'image', 'audio', 'file'];

export default handler(async (req) => {
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const url = new URL(req.url);
  const id = url.pathname.split('/').pop() ?? '';
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return json({ error: 'Not found' }, 404);
  const part = Number(url.searchParams.get('part') ?? 0);
  const { files } = await db();
  const _id = `${user.id}/${id}`;

  if (req.method === 'GET') {
    const f = await files.findOne({ _id });
    const bytes = f && Number.isInteger(part) && part >= 0 && part < f.parts ? await getPart(user.id, id, part) : null;
    if (!f || !bytes) return json({ error: 'That file is not here.' }, 404);
    return new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { 'content-type': 'application/octet-stream', 'x-mime': encodeURIComponent(f.mime), 'x-name': encodeURIComponent(f.name), 'x-parts': String(f.parts), 'access-control-expose-headers': 'x-mime, x-name, x-parts', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
  }
  if (req.method !== 'PUT') return json({ error: 'GET or PUT' }, 405);

  const parts = Number(url.searchParams.get('parts') ?? 1);
  if (![part, parts].every(Number.isInteger) || part < 0 || part >= parts || parts > Math.ceil(MAX_FILE / PART)) return json({ error: 'Files can be up to 25 MB.' }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > PART) return json({ error: 'Files can be up to 25 MB.' }, 413);
  const used = Object.values(await usageOf(user.id)).reduce((a, b) => a + b, 0);
  if (used + bytes.length > quotaBytes()) return json({ error: 'Your storage is full. Delete some scans or recordings.', code: 'full' }, 413);
  const kind = url.searchParams.get('kind') ?? 'file';
  await putPart(user.id, id, part, bytes);
  // Written on the last part, so a half-finished upload is never listed. Every part but the last is full size.
  if (part === parts - 1) {
    await files.updateOne({ _id }, { $set: { user: user.id, id, name: (url.searchParams.get('name') ?? 'file').slice(0, 200), mime: (url.searchParams.get('mime') ?? 'application/octet-stream').slice(0, 100), size: (parts - 1) * PART + bytes.length, parts, kind: KINDS.includes(kind) ? kind : 'file', at: new Date() } }, { upsert: true });
  }
  return json({ ok: true });
});

export const config: Config = { path: '/api/files/:id' };
