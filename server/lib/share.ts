// Lists several people use. Everyone has their own copy of the rows, so syncing, alerts and offline use work as
// for any other list. What one person changes is written to the others' copies here.
import type { AnyBulkWriteOperation } from 'mongodb';
import { db, nextRev, profileOf, type RowDoc, type ShareDoc } from './db.ts';
import { readAvatar } from '../../shared/avatar.ts';
import type { Change, Sharing } from '../../shared/types.ts';

export const MAX_PEOPLE = 10;
const key = (user: string, t: string, id: string) => `${user}:${t}:${id}`;
/** Fields that belong to one person: a private note's id, and where the list sits in their own order. */
const forOthers = (data: Record<string, unknown>) => { const { note_id: _n, ...rest } = data; return rest; };
const listOf = (r: { deleted?: boolean; data?: Record<string, unknown> } | null | undefined) => (r && !r.deleted ? (r.data?.list_id as string | null) ?? null : null);

type Op = AnyBulkWriteOperation<RowDoc>;
/** Writes rows for one person, each with its own new revision, so their devices pick them up. */
async function put(user: string, make: ((rev: number, at: Date) => Op)[]) {
  if (!make.length) return;
  const first = await nextRev(user, make.length).catch(() => 0);
  if (!first) return; // the account is gone
  const at = new Date();
  await (await db()).rows.bulkWrite(make.map((m, i) => m(first + i, at)), { ordered: true });
}
const erase = (user: string, t: 'lists' | 'reminders', id: string, onlyIn?: string) => (rev: number, at: Date): Op =>
  ({ updateOne: { filter: { _id: key(user, t, id), deleted: { $ne: true }, ...(onlyIn ? { 'data.list_id': onlyIn } : {}) }, update: { $set: { rev, at, deleted: true, data: {} } } } });
const patchRow = (user: string, t: 'lists' | 'reminders', id: string, patch: Record<string, unknown>) => (rev: number, at: Date): Op =>
  ({ updateOne: { filter: { _id: key(user, t, id), deleted: { $ne: true } }, update: { $set: { rev, at, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [`data.${k}`, v])) } } } });
const whole = (user: string, t: 'lists' | 'reminders', id: string, data: Record<string, unknown>) => (rev: number, at: Date): Op =>
  ({ updateOne: { filter: { _id: key(user, t, id) }, update: { $set: { user, t, id, rev, at, deleted: false, data }, $unset: { sent: '', early: '' } }, upsert: true } });

/**
 * Call before writing `changes`; call what it returns afterwards.
 * Without a shared list in this account it costs one small lookup.
 */
export async function spreading(user: string, changes: Change[]): Promise<() => Promise<void>> {
  const nothing = async () => undefined;
  const touched = changes.filter((c) => c.t === 'reminders' || c.t === 'lists');
  if (!touched.length) return changes.some((c) => c.t === 'profile') ? () => introduce(user) : nothing;
  const d = await db();
  const shares = new Map((await d.shares.find({ members: user }).toArray()).map((s) => [s._id, s]));
  if (!shares.size) return nothing;
  const ids = [...new Set(touched.filter((c) => c.t === 'reminders').map((c) => c.id))];
  const mine = async () => new Map((await d.rows.find({ _id: { $in: ids.map((i) => key(user, 'reminders', i)) } }).toArray()).map((r) => [r.id, r]));
  const before = await mine();
  // Someone who deletes a list that is not theirs leaves it. The others keep everything in it.
  const left = new Set(changes.filter((c) => c.t === 'lists' && c.op === 'del' && shares.has(c.id) && shares.get(c.id)!.owner !== user).map((c) => c.id));
  const ended = new Set(changes.filter((c) => c.t === 'lists' && c.op === 'del' && shares.get(c.id)?.owner === user).map((c) => c.id));

  return async () => {
    const after = await mine();
    const work = new Map<string, ((rev: number, at: Date) => Op)[]>();
    const add = (who: string, op: (rev: number, at: Date) => Op) => work.set(who, [...(work.get(who) ?? []), op]);
    const people = [...new Set([...shares.values()].flatMap((s) => s.members))].filter((m) => m !== user);
    const theirs = new Map((await d.rows.find({ _id: { $in: people.flatMap((p) => ids.map((i) => key(p, 'reminders', i))) } }, { projection: { deleted: 1, 'data.list_id': 1 } }).toArray()).map((r) => [r._id, r]));

    for (const c of touched) {
      if (c.t === 'lists') {
        const s = shares.get(c.id);
        if (!s || c.op === 'del') continue;
        const { sort: _s, created_at: _c, ...patch } = c.patch ?? {};
        if (Object.keys(patch).length) for (const m of s.members) if (m !== user) add(m, patchRow(m, 'lists', c.id, patch));
        continue;
      }
      const from = shares.get(listOf(before.get(c.id)) ?? ''), to = shares.get(listOf(after.get(c.id)) ?? '');
      if (from && left.has(from._id)) continue;
      for (const m of new Set([...(from?.members ?? []), ...(to?.members ?? [])])) {
        if (m === user) continue;
        const has = theirs.get(key(m, 'reminders', c.id));
        const where = listOf(has);
        // A row with this id in one of their own lists is not ours to touch.
        if (has && !has.deleted && where !== from?._id && where !== to?._id) continue;
        if (!to?.members.includes(m)) add(m, erase(m, 'reminders', c.id, from!._id));
        else if (has && !has.deleted) add(m, patchRow(m, 'reminders', c.id, forOthers(c.patch ?? {})));
        else add(m, whole(m, 'reminders', c.id, { ...forOthers(after.get(c.id)!.data), note_id: null }));
      }
    }
    for (const [who, ops] of work) await put(who, ops);
    for (const id of left) await removeMember(id, user);
    for (const id of ended) await stop(id);
    if (changes.some((c) => c.t === 'profile')) await introduce(user);
  };
}

/** What the others in a list see of someone. */
const cardOf = async (id: string) => {
  const [u, p] = await Promise.all([(await db()).users.findOne({ _id: id }), profileOf(id)]);
  return { id, name: p.name || u?.name || u?.email.split('@')[0] || 'Someone', avatar: readAvatar(p.settings.avatar) };
};
/** After a change of name or picture, the lists this person shares show the new one. */
async function introduce(user: string) {
  const d = await db(), shares = await d.shares.find({ members: user }).toArray();
  if (!shares.length) return;
  const now = JSON.stringify(await cardOf(user));
  for (const s of shares) {
    const row = await d.rows.findOne({ _id: key(user, 'lists', s._id) }, { projection: { 'data.shared': 1 } });
    const was = (row?.data?.shared as Sharing | null | undefined)?.members.find((m) => m.id === user);
    if (was && JSON.stringify({ id: was.id, name: was.name, avatar: was.avatar ?? null }) !== now) await announce(s);
  }
}
/** Everyone's copy of the list says who is in it. */
async function announce(s: ShareDoc) {
  const members = await Promise.all(s.members.map(cardOf));
  const shared: Sharing | null = s.members.length > 1 ? { owner: s.owner, members } : null;
  for (const m of s.members) await put(m, [patchRow(m, 'lists', s._id, { shared })]);
}

export async function join(s: ShareDoc, user: string) {
  const d = await db();
  const list = await d.rows.findOne({ _id: key(s.owner, 'lists', s._id), deleted: { $ne: true } });
  if (!list) return null;
  const r = await d.shares.findOneAndUpdate({ _id: s._id, [`members.${MAX_PEOPLE - 1}`]: { $exists: false } }, { $addToSet: { members: user } }, { returnDocument: 'after' });
  if (!r) return null;
  const items = await d.rows.find({ user: s.owner, t: 'reminders', deleted: { $ne: true }, 'data.list_id': s._id }).toArray();
  const own = new Set((await d.rows.find({ _id: { $in: items.map((i) => key(user, 'reminders', i.id)) }, deleted: { $ne: true } }, { projection: { id: 1 } }).toArray()).map((x) => x.id));
  await put(user, [whole(user, 'lists', s._id, { ...list.data, sort: 1000 }), ...items.filter((i) => !own.has(i.id)).map((i) => whole(user, 'reminders', i.id, { ...forOthers(i.data), note_id: null }))]);
  await announce(r);
  return String(list.data.name ?? 'List');
}

async function clear(user: string, list: string) {
  const d = await db();
  const items = await d.rows.find({ user, t: 'reminders', deleted: { $ne: true }, 'data.list_id': list }, { projection: { id: 1 } }).toArray();
  await put(user, [...items.map((i) => erase(user, 'reminders', i.id, list)), erase(user, 'lists', list)]);
}
/** Takes someone out. The list goes from their account; the others keep it. */
export async function removeMember(list: string, user: string) {
  const s = await (await db()).shares.findOneAndUpdate({ _id: list, owner: { $ne: user } }, { $pull: { members: user } }, { returnDocument: 'after' });
  await clear(user, list);
  if (s) await announce(s);
}
/** Ends sharing: the owner keeps the list, it goes from everyone else. */
export async function stop(list: string) {
  const d = await db();
  const s = await d.shares.findOneAndDelete({ _id: list });
  if (!s) return;
  for (const m of s.members) if (m !== s.owner) await clear(m, list);
  await put(s.owner, [patchRow(s.owner, 'lists', list, { shared: null })]);
}
/** An account is being deleted. The others keep their copy of its lists, no longer shared. */
export async function forget(user: string) {
  const d = await db();
  for (const s of await d.shares.find({ members: user }).toArray()) {
    if (s.owner !== user) { const r = await d.shares.findOneAndUpdate({ _id: s._id }, { $pull: { members: user } }, { returnDocument: 'after' }); if (r) await announce(r); continue; }
    await d.shares.deleteOne({ _id: s._id });
    for (const m of s.members) if (m !== user) await put(m, [patchRow(m, 'lists', s._id, { shared: null })]);
  }
}
export { cardOf };
