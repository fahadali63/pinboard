// Which kind each note and reminder belongs to. What the person chose wins; otherwise its words decide.
import { guessKind, isKind, kindOf, type KindId } from '../../shared/kinds';
import type { KeepDate, Note, Reminder } from '../../shared/types';
import { api } from './api';
import { liveNotes, saveNote, state, write } from './store';

const seen = new WeakMap<object, KindId | null>();
const once = (x: object, fn: () => KindId | null) => { if (!seen.has(x)) seen.set(x, fn()); return seen.get(x)!; };

/** Locked notes are left alone: their title should not say what is inside. */
export const noteKind = (n: Note): KindId | null => once(n, () => (isKind(n.kind) ? n.kind : n.kind === 'none' || n.locked ? null : guessKind(`${n.title}\n${n.plain}`, { list: !!n.preview?.checklist?.length })));
export const reminderKind = (r: Reminder): KindId | null => once(r, () => guessKind([r.title, r.notes, r.url].filter(Boolean).join('\n')));

export type Group = { notes: Note[]; reminders: Reminder[]; dates: KeepDate[] };
export function groupOf(id: KindId | null): Group {
  const s = state();
  return {
    notes: liveNotes(s.notes).filter((n) => noteKind(n) === id),
    reminders: id ? s.reminders.filter((r) => !r.completed_at && !r.parent_id && !r.habit && reminderKind(r) === id).sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9')) : [],
    dates: id === 'people' ? s.dates : [],
  };
}
/** How many notes each kind holds, most first. `null` is what could not be placed. */
export function countKinds(notes: Note[]) {
  const n = new Map<KindId | null, number>();
  for (const x of notes) n.set(noteKind(x), (n.get(noteKind(x)) ?? 0) + 1);
  return { kinds: [...n].filter((e): e is [KindId, number] => !!e[0]).sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ kind: kindOf(id)!, count })), unsorted: n.get(null) ?? 0 };
}
export const setKind = (id: string, kind: KindId | 'none' | null) => saveNote(id, { kind }, true);

/** Asks Gemini about the notes the words could not place. Returns how many found a home. */
export async function sortRest() {
  const items = liveNotes(state().notes).filter((n) => noteKind(n) === null && !n.locked && n.kind !== 'none' && (n.title || n.plain).trim()).slice(0, 40);
  if (!items.length) return 0;
  const { kinds } = await api<{ kinds: Record<string, string> }>('/api/organize', { items: items.map((n) => ({ id: n.id, text: `${n.title}\n${n.plain}`.slice(0, 500) })) });
  const found = Object.entries(kinds).filter(([id, k]) => isKind(k) && items.some((n) => n.id === id));
  write(found.map(([id, kind]) => ({ t: 'notes', id, patch: { kind } })));
  return found.length;
}
