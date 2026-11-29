// Semantic search: Gemini embeddings stored in Supabase (pgvector), matched by meaning
// rather than exact words. "dentist" finds "teeth cleaning on Friday".
// Everything runs through the user's own Supabase client, so row level security applies.
import type { SupabaseClient } from '@supabase/supabase-js';
import { env, optEnv } from './env.ts';

export const DIMS = 768;
const model = () => optEnv('GEMINI_EMBED_MODEL', 'gemini-embedding-2');
type Task = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export async function embed(texts: string[], task: Task): Promise<number[][]> {
  if (!texts.length) return [];
  const m = model();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:batchEmbedContents`, {
    method: 'POST',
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
type Doc = { kind: Kind; id: string; text: string };

/** What gets embedded for each item. Locked and deleted notes are never sent anywhere. */
async function documents(sb: SupabaseClient): Promise<Doc[]> {
  const [n, r, d] = await Promise.all([
    sb.from('notes').select('id,title,plain').is('trashed_at', null).eq('locked', false).order('updated_at', { ascending: false }).limit(2000),
    sb.from('reminders').select('id,title,notes').order('updated_at', { ascending: false }).limit(2000),
    sb.from('dates').select('id,title,type,notes').limit(500),
  ]);
  const clip = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 6000);
  return [
    ...(n.data ?? []).map((x) => ({ kind: 'note' as const, id: x.id, text: clip(`${x.title}\n${x.plain}`) })),
    ...(r.data ?? []).map((x) => ({ kind: 'reminder' as const, id: x.id, text: clip(`Reminder: ${x.title}${x.notes ? `\n${x.notes}` : ''}`) })),
    ...(d.data ?? []).map((x) => ({ kind: 'date' as const, id: x.id, text: clip(`${x.type}: ${x.title}${x.notes ? `\n${x.notes}` : ''}`) })),
  ].filter((x) => x.text.length > 1);
}

/** Embeds new or changed items (up to `budget` per call) and drops vectors for deleted ones. */
export async function syncIndex(sb: SupabaseClient, budget = 200) {
  const [docs, existing] = await Promise.all([
    documents(sb),
    sb.from('embeddings').select('kind,item_id,hash').limit(10000),
  ]);
  if (existing.error) throw existing.error;
  const have = new Map((existing.data ?? []).map((e) => [`${e.kind}:${e.item_id}`, e.hash as string]));
  const live = new Set(docs.map((d) => `${d.kind}:${d.id}`));

  const stale: (Doc & { h: string })[] = [];
  for (const d of docs) {
    const h = await hash(d.text);
    if (have.get(`${d.kind}:${d.id}`) !== h) stale.push({ ...d, h });
  }
  const todo = stale.slice(0, budget);
  for (let i = 0; i < todo.length; i += 100) {
    const chunk = todo.slice(i, i + 100);
    const vecs = await embed(chunk.map((c) => c.text), 'RETRIEVAL_DOCUMENT');
    const { error } = await sb.from('embeddings').upsert(chunk.map((c, j) => ({
      kind: c.kind, item_id: c.id, hash: c.h, embedding: JSON.stringify(vecs[j]), updated_at: new Date().toISOString(),
    })), { onConflict: 'user_id,kind,item_id' });
    if (error) throw error;
  }
  const gone = [...have.keys()].filter((k) => !live.has(k));
  for (const k of gone.slice(0, 200)) {
    const [kind, id] = k.split(':');
    await sb.from('embeddings').delete().eq('kind', kind).eq('item_id', id);
  }
  return { embedded: todo.length, remaining: stale.length - todo.length, removed: Math.min(gone.length, 200) };
}

export type Hit = { kind: Kind; id: string; score: number };

/** Items closest in meaning to the query, best first. */
export async function semanticSearch(sb: SupabaseClient, q: string, opts: { count?: number; minScore?: number; kinds?: Kind[] } = {}): Promise<Hit[]> {
  await syncIndex(sb).catch((e) => console.error('index sync', (e as Error).message));
  const [vec] = await embed([q.slice(0, 2000)], 'RETRIEVAL_QUERY');
  const { data, error } = await sb.rpc('match_items', {
    query_embedding: JSON.stringify(vec),
    match_count: Math.min(opts.count ?? 12, 50),
    min_similarity: opts.minScore ?? 0.45,
  });
  if (error) throw error;
  return ((data ?? []) as { kind: Kind; item_id: string; similarity: number }[])
    .filter((x) => !opts.kinds || opts.kinds.includes(x.kind))
    .map((x) => ({ kind: x.kind, id: x.item_id, score: Math.round(x.similarity * 1000) / 1000 }));
}
