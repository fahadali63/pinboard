// POST /api/sync { since, changes: [{ t, id, op, patch }], v } → { rows, cursor, more }   v 2 and up also gets Money, 3 and up goals, time and comments
// Saves what a device changed, then returns everything newer than `since`. Edits are merged field by
// field, so ticking an item on the phone and renaming the list on a laptop both survive.
import { db, type RowDoc } from '../lib/db.ts';
import { handler, json, requireUser } from '../lib/env.ts';
import { ID, saveChanges } from '../lib/save.ts';
import { LATER, MONEY, TABLES, type Change } from '../../shared/types.ts';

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

export default handler(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const body = await req.json().catch(() => null) as { since?: number; changes?: unknown; v?: number } | null;
  const clean = cleanChanges(body?.changes ?? []);
  const since = Number.isInteger(body?.since) && body!.since! >= 0 ? body!.since! : 0;
  if (!body || !clean) return json({ error: 'Bad request' }, 400);
  const d = await db();

  await saveChanges(user.id, clean);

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
