// Text search on the device: every word must appear, titles first. Works offline and without an account.
import { state } from './store';

export type Hit = { kind: 'note' | 'reminder' | 'date'; id: string; score: number };
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

export function textSearch(q: string): Hit[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const s = state();
  const out: (Hit & { at: string })[] = [];
  const test = (kind: Hit['kind'], id: string, title: string, body: string, at: string) => {
    const t = norm(title), all = `${t}\n${norm(body)}`;
    if (!words.every((w) => all.includes(w))) return;
    out.push({ kind, id, at, score: words.filter((w) => t.includes(w)).length / words.length + (t.startsWith(words[0]) ? 0.5 : 0) });
  };
  for (const n of s.notes) if (!n.trashed_at) test('note', n.id, n.title, n.locked ? '' : `${n.plain} ${n.labels.map((l) => `#${l}`).join(' ')}`, n.updated_at);
  for (const r of s.reminders) if (!r.parent_id) test('reminder', r.id, r.title, `${r.notes ?? ''} ${s.lists.find((l) => l.id === r.list_id)?.name ?? ''}`, r.updated_at);
  for (const d of s.dates) test('date', d.id, d.title, d.notes ?? '', d.created_at);
  return out.sort((a, b) => b.score - a.score || b.at.localeCompare(a.at)).slice(0, 40);
}
