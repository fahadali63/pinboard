// Scans, photos, recordings and PDFs. Bytes go to Netlify Blobs when it is there, otherwise to MongoDB.
import { getStore } from '@netlify/blobs';
import { Binary } from 'mongodb';
import { db } from './db.ts';
import { optEnv } from './env.ts';

export const PART = 4_000_000; // Netlify functions accept about 6 MB per request, base64 included
export const MAX_FILE = 25_000_000;
export const quotaBytes = () => (Number(optEnv('FILE_QUOTA_MB', '250')) || 250) * 1e6;

const useBlobs = () => !!(process.env.NETLIFY_BLOBS_CONTEXT || (globalThis as { netlifyBlobsContext?: string }).netlifyBlobsContext) && optEnv('FILE_STORE') !== 'mongo';
const store = () => getStore({ name: 'files', consistency: 'strong' });
const key = (user: string, id: string, part: number) => `${user}/${id}/${part}`;

export async function putPart(user: string, id: string, part: number, bytes: Uint8Array) {
  if (useBlobs()) { await store().set(key(user, id, part), bytes.slice().buffer as ArrayBuffer); return; }
  await (await db()).chunks.updateOne({ _id: key(user, id, part) }, { $set: { user, bin: new Binary(bytes) } }, { upsert: true });
}

export async function getPart(user: string, id: string, part: number): Promise<Uint8Array | null> {
  if (useBlobs()) {
    const b = await store().get(key(user, id, part), { type: 'arrayBuffer' });
    return b ? new Uint8Array(b) : null;
  }
  const c = await (await db()).chunks.findOne({ _id: key(user, id, part) });
  return c ? new Uint8Array(c.bin.buffer) : null;
}

export async function removeFiles(user: string, ids: string[]) {
  if (!ids.length) return;
  const d = await db();
  const list = await d.files.find({ _id: { $in: ids.map((i) => `${user}/${i}`) } }).toArray();
  const keys = list.flatMap((f) => Array.from({ length: f.parts }, (_, i) => key(user, f.id, i)));
  if (useBlobs()) await Promise.all(keys.map((k) => store().delete(k)));
  else await d.chunks.deleteMany({ _id: { $in: keys } });
  await d.files.deleteMany({ _id: { $in: list.map((f) => f._id) } });
}

export async function usageOf(user: string) {
  const r = await (await db()).files.aggregate<{ _id: string; n: number }>([{ $match: { user } }, { $group: { _id: '$kind', n: { $sum: '$size' } } }]).toArray();
  return Object.fromEntries(r.map((x) => [x._id, x.n])) as Record<string, number>;
}
