// Scans, photos, recordings and PDFs, kept in MongoDB in parts.
import { Binary } from 'mongodb';
import { db } from './db.ts';
import { optEnv } from './env.ts';

export const PART = 4_000_000; // Vercel accepts about 4.5 MB per request
export const MAX_FILE = 25_000_000;
export const quotaBytes = () => (Number(optEnv('FILE_QUOTA_MB', '250')) || 250) * 1e6;

const key = (user: string, id: string, part: number) => `${user}/${id}/${part}`;

export async function putPart(user: string, id: string, part: number, bytes: Uint8Array) {
  await (await db()).chunks.updateOne({ _id: key(user, id, part) }, { $set: { user, bin: new Binary(bytes) } }, { upsert: true });
}

export async function getPart(user: string, id: string, part: number): Promise<Uint8Array | null> {
  const c = await (await db()).chunks.findOne({ _id: key(user, id, part) });
  return c ? new Uint8Array(c.bin.buffer) : null;
}

export async function removeFiles(user: string, ids: string[]) {
  if (!ids.length) return;
  const d = await db();
  const list = await d.files.find({ _id: { $in: ids.map((i) => `${user}/${i}`) } }).toArray();
  const keys = list.flatMap((f) => Array.from({ length: f.parts }, (_, i) => key(user, f.id, i)));
  await d.chunks.deleteMany({ _id: { $in: keys } });
  await d.files.deleteMany({ _id: { $in: list.map((f) => f._id) } });
}

export async function usageOf(user: string) {
  const r = await (await db()).files.aggregate<{ _id: string; n: number }>([{ $match: { user } }, { $group: { _id: '$kind', n: { $sum: '$size' } } }]).toArray();
  return Object.fromEntries(r.map((x) => [x._id, x.n])) as Record<string, number>;
}
