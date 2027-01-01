// GET /api/me     the account, storage used, and a fresh session token now and then
// DELETE /api/me  deletes the account and everything in it
import { db } from '../lib/db.ts';
import { handler, json, requireUser, signSession } from '../lib/env.ts';
import { disconnect } from './google.ts';
import { forget } from '../lib/share.ts';
import { quotaBytes, removeFiles, usageOf } from '../lib/files.ts';

export default handler(async (req) => {
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const d = await db();
  if (req.method === 'DELETE') {
    const files = await d.files.find({ user: user.id }, { projection: { id: 1 } }).toArray();
    await disconnect(user.id);
    await forget(user.id);
    await removeFiles(user.id, files.map((f) => f.id));
    await Promise.all([d.rows, d.push, d.vectors, d.feeds, d.usage, d.alerts, d.chunks, d.grants, d.codes].map((c) => (c as typeof d.rows).deleteMany({ user: user.id })));
    await d.users.deleteOne({ _id: user.id });
    return json({ ok: true });
  }
  const [used, u] = await Promise.all([usageOf(user.id), d.users.findOne({ _id: user.id })]);
  return json({ user: { id: user.id, email: user.email, name: user.name, owner: user.owner }, storage: { used, limit: quotaBytes() }, ...(user.renew && u ? { token: await signSession(u) } : {}) });
});

export const paths = ['/api/me'];
