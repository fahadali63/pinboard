// MongoDB. One `rows` collection holds everything that syncs; the rest is bookkeeping.
import { MongoClient, type Collection, type Binary } from 'mongodb';
import type { Table } from '../../shared/types.ts';

export type UserDoc = {
  _id: string; email: string; name?: string | null; google?: string;
  /** Raised to sign out every device. */
  session: number;
  /** Last revision handed out to this person's rows. */
  rev: number;
  created_at: Date;
};
export type RowDoc = {
  _id: string; user: string; t: Table; id: string; rev: number; at: Date; deleted?: boolean;
  data: Record<string, unknown>;
  /** Due times already alerted for, so one alert is sent once. Never synced. */
  sent?: string; early?: string;
};
export type FileDoc = { _id: string; user: string; id: string; name: string; mime: string; size: number; parts: number; kind: string; at: Date };
export type PushDoc = { _id: string; user: string; endpoint: string; p256dh: string; auth: string; at: Date };
export type VecDoc = { _id: string; user: string; kind: 'note' | 'reminder' | 'date'; id: string; hash: string; v: Binary };

/** A shared list, by the list's id. `token` is the hash of the current invitation. */
export type ShareDoc = { _id: string; owner: string; members: string[]; token?: string; until?: Date; at: Date; /** Invited by email address; seen in the Inbox of whoever signs in with it. */ invites?: { email: string; at: Date }[] };

/** An app that may use one person's Pinboard: read it and, with `write`, change it. Tokens are only kept as hashes. */
export type GrantDoc = { _id: string; user: string; session: number; client: string; name: string; money: boolean; write?: boolean; refresh: string; before?: string; beforeUntil?: Date; at: Date; used: Date; until: Date };

type Db = {
  grants: Collection<GrantDoc>;
  codes: Collection<{ _id: string; user: string; client: string; redirect: string; challenge: string; name: string; money: boolean; write?: boolean; until: Date }>;
  shares: Collection<ShareDoc>;
  users: Collection<UserDoc>;
  rows: Collection<RowDoc>;
  files: Collection<FileDoc>;
  chunks: Collection<{ _id: string; user: string; bin: Binary }>;
  push: Collection<PushDoc>;
  vectors: Collection<VecDoc>;
  feeds: Collection<{ _id: string; user: string }>;
  logins: Collection<{ _id: string; code: string; link: string; tries: number; until: Date }>;
  devices: Collection<{ _id: string; user: string | null; until: Date }>;
  /** One per person: their Google sign-in, encrypted. */
  google: Collection<{ _id: string; token: string; email: string; parts: import('../../shared/google.ts').GooglePart[]; at: Date }>;
  states: Collection<{ _id: string; user: string; until: Date }>;
  counters: Collection<{ _id: string; n: number; until: Date }>;
  usage: Collection<{ _id: string; user: string; day: string; kind: string; n: number; at: Date }>;
  alerts: Collection<{ _id: string; user: string; title: string; ok: boolean; at: Date }>;
};

let ready: Promise<Db> | null = null;

export function db(): Promise<Db> {
  return (ready ??= connect().catch((e) => { ready = null; throw e; }));
}

let client: MongoClient | null = null;
async function connect(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Missing environment variable MONGODB_URI');
  client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000, ignoreUndefined: true });
  await client.connect();
  const d = client.db(process.env.MONGODB_DB || 'pinboard');
  const out: Db = {
    users: d.collection('users'), rows: d.collection('rows'), files: d.collection('files'), chunks: d.collection('chunks'),
    push: d.collection('push'), vectors: d.collection('vectors'), feeds: d.collection('feeds'), logins: d.collection('logins'),
    devices: d.collection('devices'), counters: d.collection('counters'), usage: d.collection('usage'), alerts: d.collection('alerts'),
    shares: d.collection('shares'), google: d.collection('google'), states: d.collection('states'), grants: d.collection('grants'), codes: d.collection('codes'),
  };
  // Creating an index that exists is a no-op, so there is no schema step to run by hand.
  const ttl = { expireAfterSeconds: 0 };
  await Promise.all([
    out.users.createIndex({ email: 1 }, { unique: true }),
    out.rows.createIndex({ user: 1, rev: 1 }),
    out.rows.createIndex({ t: 1, 'data.due_at': 1 }, { partialFilterExpression: { t: 'reminders' } }),
    out.rows.createIndex({ t: 1, 'data.trashed_at': 1 }, { partialFilterExpression: { t: 'notes' }, name: 'trash' }),
    out.files.createIndex({ user: 1 }),
    out.chunks.createIndex({ user: 1 }),
    out.push.createIndex({ user: 1 }),
    out.vectors.createIndex({ user: 1 }),
    out.feeds.createIndex({ user: 1 }),
    out.logins.createIndex({ until: 1 }, ttl),
    out.logins.createIndex({ link: 1 }),
    out.shares.createIndex({ members: 1 }),
    out.shares.createIndex({ token: 1 }),
    out.devices.createIndex({ until: 1 }, ttl),
    out.grants.createIndex({ user: 1 }),
    out.grants.createIndex({ until: 1 }, ttl),
    out.codes.createIndex({ until: 1 }, ttl),
    out.states.createIndex({ until: 1 }, ttl),
    out.counters.createIndex({ until: 1 }, ttl),
    out.usage.createIndex({ at: 1 }, { expireAfterSeconds: 7 * 86400 }),
    out.alerts.createIndex({ user: 1, at: -1 }),
    out.alerts.createIndex({ at: 1 }, { expireAfterSeconds: 60 * 86400 }),
  ]);
  return out;
}

/** For tests and scripts; functions keep the connection open between calls. */
export async function closeDb() { await client?.close(); client = null; ready = null; }

/** Reserves `n` revisions and returns the first one. */
export async function nextRev(user: string, n = 1) {
  const u = await (await db()).users.findOneAndUpdate({ _id: user }, { $inc: { rev: n } }, { returnDocument: 'after', projection: { rev: 1 } });
  if (!u) throw new Error('Unknown user');
  return u.rev - n + 1;
}

/** A change made by the server (from a notification button, say) that every device should pick up. */
export async function serverPatch(user: string, t: Table, id: string, patch: Record<string, unknown>) {
  const rev = await nextRev(user);
  const set: Record<string, unknown> = { rev, at: new Date() };
  for (const [k, v] of Object.entries(patch)) set[`data.${k}`] = v;
  await (await db()).rows.updateOne({ _id: `${user}:${t}:${id}`, deleted: { $ne: true } }, { $set: set });
}

export async function profileOf(user: string) {
  const r = await (await db()).rows.findOne({ _id: `${user}:profile:me` });
  const data = (r?.data ?? {}) as { display_name?: string; timezone?: string; settings?: import('../../shared/types.ts').ProfileSettings };
  return { timezone: data.timezone || 'UTC', settings: data.settings ?? {}, name: data.display_name ?? null };
}
