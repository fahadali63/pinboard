// Smart search: Gemini embeddings kept in MongoDB and compared by meaning rather than exact words.
// "dentist" finds "teeth cleaning on Friday". A few thousand items per person compare in milliseconds
// right here, so no vector index is needed.
import { Binary } from 'mongodb';
import { db } from './db.ts';
import { env, optEnv } from './env.ts';

export const DIMS = 768;
const model = () => optEnv('GEMINI_EMBED_MODEL', 'gemini-embedding-2');
type Task = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export async function embed(texts: string[], task: Task): Promise<number[][]> {
  if (!texts.length) return [];
  const m = model();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:batchEmbedContents`, {
    method: 'POST',
    signal: AbortSignal.timeout(12000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
    body: JSON.stringify({
      requests: texts.map((text) => ({ model: `models/${m}`, content: { parts: [{ text }] }, taskType: task, outputDimensionality: DIMS })),
    }),
  });
  if (!res.ok) throw new Error(`Embedding ${m} returned ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const data = await res.json();
  return (data.embeddings ?? []).map((e: { values: number[] }) => e.values);
}

async function hash(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${model()}|${text}`));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type Kind = 'note' | 'reminder' | 'date';
type Item = { kind: Kind; id: string; text: string };
const TABLE = { notes: 'note', reminders: 'reminder', dates: 'date' } as const;

/** What gets embedded. Locked and deleted notes are never sent anywhere. */
async function documents(user: string): Promise<Item[]> {
  const { rows } = await db();
  const found = await rows.find(
    { user, t: { $in: ['notes', 'reminders', 'dates'] }, deleted: { $ne: true }, 'data.trashed_at': null, 'data.locked': { $ne: true } },
    { projection: { t: 1, id: 1, 'data.title': 1, 'data.plain': 1, 'data.notes': 1, 'data.type': 1 } },
  ).sort({ rev: -1 }).limit(4000).toArray();
  const clip = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 6000);
  return found.map((r) => {
    const x = r.data as Record<string, string | null>;
    const text = r.t === 'notes' ? `${x.title ?? ''}\n${x.plain ?? ''}` : r.t === 'reminders' ? `Reminder: ${x.title}\n${x.notes ?? ''}` : `${x.type}: ${x.title}\n${x.notes ?? ''}`;
    return { kind: TABLE[r.t as keyof typeof TABLE], id: r.id, text: clip(text) };
  }).filter((x) => x.text.length > 1);
}

const pack = (v: number[]) => { const f = new Float32Array(v); return new Binary(new Uint8Array(f.buffer)); };
const unpack = (b: Binary) => { const u = new Uint8Array(b.buffer.length); u.set(b.buffer); return new Float32Array(u.buffer); };

/** Embeds new or changed items (up to `budget` per call) and drops the ones that are gone. */
export async function syncIndex(user: string, budget = 100) {
  const { vectors } = await db();
  const [docs, have] = await Promise.all([documents(user), vectors.find({ user }, { projection: { hash: 1 } }).toArray()]);
  const known = new Map(have.map((h) => [h._id, h.hash]));
  const key = (d: Item) => `${user}:${d.kind}:${d.id}`;
  const stale: (Item & { h: string })[] = [];
  for (const d of docs) { const h = await hash(d.text); if (known.get(key(d)) !== h) stale.push({ ...d, h }); }
  const live = new Set(docs.map(key));
  const gone = [...known.keys()].filter((k) => !live.has(k));
  if (gone.length) await vectors.deleteMany({ _id: { $in: gone } });
  const todo = stale.slice(0, budget);
  if (todo.length) {
    const vecs = await embed(todo.map((c) => c.text), 'RETRIEVAL_DOCUMENT');
    await vectors.bulkWrite(todo.map((c, i) => ({ updateOne: { filter: { _id: key(c) }, update: { $set: { user, kind: c.kind, id: c.id, hash: c.h, v: pack(vecs[i]) } }, upsert: true } })));
  }
  return { total: docs.length, embedded: todo.length, remaining: stale.length - todo.length };
}

export type Hit = { kind: Kind; id: string; score: number };

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>) {
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return x && y ? d / Math.sqrt(x * y) : 0;
}

/** Items closest in meaning to the query, best first. */
export async function semanticSearch(user: string, q: string, opts: { count?: number; minScore?: number } = {}): Promise<Hit[]> {
  await syncIndex(user).catch((e) => console.error('index', (e as Error).message));
  const [vec] = await embed([q.slice(0, 2000)], 'RETRIEVAL_QUERY');
  const { vectors } = await db();
  const hits: Hit[] = [];
  for await (const r of vectors.find({ user })) {
    const score = cosine(vec, unpack(r.v));
    if (score >= (opts.minScore ?? 0.45)) hits.push({ kind: r.kind, id: r.id, score: Math.round(score * 1000) / 1000 });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, opts.count ?? 12);
}
