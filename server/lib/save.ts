// The one way changes reach the database, from a device's sync or from a connected app. People who share a list get them too.
import type { AnyBulkWriteOperation } from 'mongodb';
import { db, nextRev, type RowDoc } from './db.ts';
import { removeFiles } from './files.ts';
import { spreading } from './share.ts';
import { COMMENT_MAX, type Change } from '../../shared/types.ts';

export const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** People write comments as themselves, whole, and only touch their own. */
async function ownComments(user: string, changes: Change[]): Promise<Change[]> {
  if (!changes.some((c) => c.t === 'comments')) return changes;
  const ids = changes.filter((c) => c.t === 'comments').map((c) => `${user}:comments:${c.id}`);
  const others = new Set((await (await db()).rows.find({ _id: { $in: ids }, 'data.by': { $exists: true, $ne: user } }, { projection: { id: 1 } }).toArray()).map((r) => r.id));
  return changes.flatMap((c): Change[] => {
    if (c.t !== 'comments') return [c];
    if (others.has(c.id)) return [];
    if (c.op === 'del') return [c];
    const { reminder_id, text, created_at } = c.patch!;
    if (typeof reminder_id !== 'string' || !ID.test(reminder_id) || typeof text !== 'string' || !text.trim()) return [];
    const at = Date.parse(String(created_at)), now = Date.now();
    return [{ ...c, patch: { reminder_id, by: user, text: text.trim().slice(0, COMMENT_MAX), created_at: new Date(at <= now ? at : now).toISOString() } }];
  });
}

export async function saveChanges(user: string, wanted: Change[]) {
  const d = await db(), changes = await ownComments(user, wanted);
  if (!changes.length) return;
  const spread = await spreading(user, changes);
  let rev = await nextRev(user, changes.length);
  const at = new Date();
  const ops: AnyBulkWriteOperation<RowDoc>[] = [];
  for (const c of changes) {
    const _id = `${user}:${c.t}:${c.id}`;
    if (c.op === 'del') {
      // Files of a deleted note go too.
      if (c.t === 'notes') {
        const n = await d.rows.findOne({ _id }, { projection: { 'data.files': 1 } });
        if (Array.isArray(n?.data?.files)) await removeFiles(user, n.data.files as string[]);
      }
      ops.push({ updateOne: { filter: { _id }, update: { $set: { rev: rev++, at, deleted: true, data: {} }, $setOnInsert: { user: user, t: c.t, id: c.id } }, upsert: true } });
      continue;
    }
    const set: Record<string, unknown> = { rev: rev++, at };
    for (const [k, v] of Object.entries(c.patch!)) set[`data.${k}`] = v;
    // A full row creates (or, after Undo, restores) it. A partial edit never brings a deleted row back.
    const whole = 'created_at' in c.patch! || c.t === 'profile';
    if (whole) set.deleted = false;
    ops.push({ updateOne: { filter: whole ? { _id } : { _id, deleted: { $ne: true } }, update: { $set: set, ...(whole ? { $setOnInsert: { user: user, t: c.t, id: c.id } } : {}) }, upsert: whole } });
  }
  await d.rows.bulkWrite(ops, { ordered: true });
  await spread();
}
