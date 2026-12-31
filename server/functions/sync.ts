// POST /api/sync { since, changes: [{ t, id, op, patch }], v } → { rows, cursor, more }   v 2 and up also gets Money, 3 and up goals, time and comments
// Saves what a device changed, then returns everything newer than `since`. Edits are merged field by
// field, so ticking an item on the phone and renaming the list on a laptop both survive.
import type { AnyBulkWriteOperation } from 'mongodb';
import { db, nextRev, type RowDoc } from '../lib/db.ts';
import { handler, json, requireUser } from '../lib/env.ts';
import { removeFiles } from '../lib/files.ts';
import { spreading } from '../lib/share.ts';
import { COMMENT_MAX, LATER, MONEY, TABLES, type Change } from '../../shared/types.ts';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const FIELD = /^[a-z][a-z0-9_]{0,40}$/;
const PAGE = 500;
const PAGE_BYTES = 3_500_000;

export function cleanChanges(input: unknown): Change[] | null {
  if (!Array.isArray(input) || input.length > 500) return null;
  const out: Change[] = [];
  for (const c of input as Change[]) {
    if (!c || !TABLES.includes(c.t) || typeof c.id !== 'string' || !ID.test(c.id) || (c.t === 'profile' && c.id !== 'me')) return null;
    if (c.op === 'del') { if (c.t !== 'profile') out.push({ t: c.t, id: c.id, op: 'del' }); continue; }
    if (c.op !== 'set' || !c.patch || typeof c.patch !== 'object' || Array.isArray(c.patch)) return null;
    if (!Object.keys(c.patch).every((k) => FIELD.test(k))) return null;
    // Who is in a shared list is decided in share.ts, not by a device.
    const { shared: _s, ...list } = c.patch, { done_by: _d, ...rem } = c.patch;
    out.push({ t: c.t, id: c.id, op: 'set', patch: c.t === 'lists' ? list : c.t === 'reminders' ? rem : c.patch });
  }
  return out;
}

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

export default handler(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const body = await req.json().catch(() => null) as { since?: number; changes?: unknown; v?: number } | null;
  const clean = cleanChanges(body?.changes ?? []);
  const since = Number.isInteger(body?.since) && body!.since! >= 0 ? body!.since! : 0;
  if (!body || !clean) return json({ error: 'Bad request' }, 400);
  const d = await db();
  const changes = await ownComments(user.id, clean);

  if (changes.length) {
    const spread = await spreading(user.id, changes);
    let rev = await nextRev(user.id, changes.length);
    const at = new Date();
    const ops: AnyBulkWriteOperation<RowDoc>[] = [];
    for (const c of changes) {
      const _id = `${user.id}:${c.t}:${c.id}`;
      if (c.op === 'del') {
        // Files of a deleted note go too.
        if (c.t === 'notes') {
          const n = await d.rows.findOne({ _id }, { projection: { 'data.files': 1 } });
          if (Array.isArray(n?.data?.files)) await removeFiles(user.id, n.data.files as string[]);
        }
        ops.push({ updateOne: { filter: { _id }, update: { $set: { rev: rev++, at, deleted: true, data: {} }, $setOnInsert: { user: user.id, t: c.t, id: c.id } }, upsert: true } });
        continue;
      }
      const set: Record<string, unknown> = { rev: rev++, at };
      for (const [k, v] of Object.entries(c.patch!)) set[`data.${k}`] = v;
      // A full row creates (or, after Undo, restores) it. A partial edit never brings a deleted row back.
      const whole = 'created_at' in c.patch! || c.t === 'profile';
      if (whole) set.deleted = false;
      ops.push({ updateOne: { filter: whole ? { _id } : { _id, deleted: { $ne: true } }, update: { $set: set, ...(whole ? { $setOnInsert: { user: user.id, t: c.t, id: c.id } } : {}) }, upsert: whole } });
    }
    await d.rows.bulkWrite(ops, { ordered: true });
    await spread();
  }

  // Two devices can save at the same moment and finish out of order. Rows written in the last minute
  // are sent again so none is skipped; the app ignores revisions it already has.
  const fresh = new Date(Date.now() - 60e3);
  const found = d.rows.find({ user: user.id, ...(Number(body.v) >= 3 ? {} : { t: { $nin: [...(Number(body.v) >= 2 ? [] : MONEY), ...LATER] } }), $or: [{ rev: { $gt: since } }, { rev: { $gt: since - 200 }, at: { $gt: fresh } }] }, { projection: { _id: 0, user: 0, at: 0, sent: 0, early: 0 } }).sort({ rev: 1 }).limit(PAGE + 1);
  const rows: Omit<RowDoc, '_id' | 'user' | 'at'>[] = [];
  let bytes = 0, more = false;
  for await (const r of found) {
    bytes += Buffer.byteLength(JSON.stringify(r.data));
    if (rows.length && (rows.length >= PAGE || bytes > PAGE_BYTES)) { more = true; break; }
    rows.push(r);
  }
  return json({ rows: rows.map((r) => (r.deleted ? { t: r.t, id: r.id, rev: r.rev, deleted: true } : { t: r.t, id: r.id, rev: r.rev, data: r.data })), cursor: Math.max(since, ...rows.map((r) => r.rev)), more });
});

export const paths = ['/api/sync'];
