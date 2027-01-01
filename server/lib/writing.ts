// What a connected app such as Claude can change, when the person allowed it. Nothing here deletes for good:
// a note goes to Recently deleted, and the rest can only be added, edited or ticked off.
import { db, profileOf } from './db.ts';
import { ID, saveChanges } from './save.ts';
import { docToPlain, hashtags, notePreview, titleFrom } from '../../shared/doc.ts';
import { fromMarkdown } from '../../shared/markdown.ts';
import { tick } from '../../shared/habits.ts';
import { CATEGORIES, MAX_AMOUNT } from '../../shared/money.ts';
import { nextDue } from '../../shared/recur.ts';
import { localIsoNow, localIsoToUtc } from '../../shared/time.ts';
import type { Change, Doc, DocNode, Folder, Note, Reminder, ReminderList, Repeat, Table } from '../../shared/types.ts';
import type { Person } from '../../shared/money.ts';

/** Something the person or Claude can put right. Its words are shown. */
export class Wrong extends Error {}
type Of = { notes: Note; reminders: Reminder; lists: ReminderList; folders: Folder; people: Person };
export type RemIn = { title?: string; due?: string | null; list?: string; notes?: string | null; repeat?: { freq: Repeat['freq']; interval?: number; days?: number[]; until?: string } | null; priority?: 'none' | 'low' | 'medium' | 'high'; flagged?: boolean };

export async function writing(user: string) {
  const { rows } = await db(), profile = await profileOf(user), tz = profile.timezone, now = () => new Date().toISOString(), today = localIsoNow(tz).slice(0, 10);
  const all = async <T extends keyof Of>(t: T) => (await rows.find({ user, t: t as Table, deleted: { $ne: true } }).limit(20_000).toArray()).map((r) => ({ ...r.data, id: r.id }) as unknown as Of[T]);
  const one = async <T extends 'notes' | 'reminders'>(t: T, id: string): Promise<Of[T]> => { const r = ID.test(id) ? await rows.findOne({ _id: `${user}:${t}:${id}`, deleted: { $ne: true } }) : null; if (!r) throw new Wrong('Nothing with that id. Search again for it.'); return { ...r.data, id } as unknown as Of[T]; };
  const save = (...c: Change[]) => saveChanges(user, c);
  const set = (t: Table, id: string, patch: Record<string, unknown>): Change => ({ t, id, op: 'set', patch });
  const add = (t: Table, patch: Record<string, unknown>) => { const id = crypto.randomUUID(); return { id, change: set(t, id, { ...patch, created_at: now() }) }; };
  const named = async (t: 'lists' | 'folders', name: string) => { const l = await all(t), hit = l.find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase()); if (!hit) throw new Wrong(`There is no ${t === 'lists' ? 'list' : 'folder'} called “${name}”. There are: ${l.map((x) => x.name).join(', ') || 'none yet'}.`); return hit.id; };
  const from = (doc: Doc) => { const plain = docToPlain(doc); return { content: doc, plain, title: titleFrom(plain), labels: hashtags(plain), preview: notePreview(doc) }; };
  /** A note that can be edited here. */
  const note = async (id: string) => { const n = await one('notes', id); if (n.locked) throw new Wrong('That note is locked. It can only be changed in Pinboard.'); if (n.trashed_at) throw new Wrong('That note is in Recently deleted. Bring it back first.'); return n; };
  const edit = async (id: string, doc: Doc) => { if (JSON.stringify(doc).length > 2_000_000) throw new Wrong('The note would get too long.'); await save(set('notes', id, { ...from(doc), updated_at: now() })); };
  const due = (v: string) => { const d = localIsoToUtc(v, tz); if (!d || isNaN(+d)) throw new Wrong('That day or time does not exist.'); return { due_at: d.toISOString(), all_day: v.length === 10 }; };
  const fields = async (x: RemIn): Promise<Partial<Reminder>> => ({
    ...(x.title !== undefined ? { title: x.title } : {}), ...(x.notes !== undefined ? { notes: x.notes } : {}), ...(x.flagged !== undefined ? { flagged: x.flagged } : {}), ...(x.priority ? { priority: ['none', 'low', 'medium', 'high'].indexOf(x.priority) } : {}),
    ...(x.list !== undefined ? { list_id: await named('lists', x.list) } : {}), ...(x.due === null ? { due_at: null, all_day: false, repeat: null, early_minutes: 0 } : x.due ? due(x.due) : {}), ...(x.repeat !== undefined ? { repeat: x.repeat && { interval: 1, ...x.repeat } } : {}),
  });

  return {
    async createNote(o: { text: string; title?: string; folder?: string; pinned?: boolean }) {
      const nodes = fromMarkdown(o.text), first = nodes[0];
      const head: DocNode[] = o.title && !(first?.type === 'heading' && docToPlain(first).trim() === o.title.trim()) ? [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: o.title.trim() }] }] : [];
      const doc: Doc = { type: 'doc', content: [...head, ...nodes] };
      if (!docToPlain(doc)) throw new Wrong('The note is empty.');
      const n = add('notes', { ...from(doc), folder_id: o.folder ? await named('folders', o.folder) : null, color: null, pinned: !!o.pinned, archived: false, trashed_at: null, locked: false, cipher: null, files: [], paper: 'plain', updated_at: now() });
      await save(n.change); return n.id;
    },
    async addToNote(id: string, text: string) {
      const n = await note(id), doc = structuredClone(n.content ?? { type: 'doc', content: [] }) as Doc, more = fromMarkdown(text), last = doc.content?.at(-1);
      // New items join the checklist or list the note ends with.
      if (last && more[0] && last.type === more[0].type && ['taskList', 'bulletList'].includes(last.type)) last.content = [...(last.content ?? []), ...(more.shift()!.content ?? [])];
      doc.content = [...(doc.content ?? []), ...more];
      await edit(id, doc);
    },
    async replaceInNote(id: string, find: string, put: string) {
      const n = await note(id), doc = structuredClone(n.content) as Doc | null;
      let times = 0;
      const walk = (x: DocNode) => { if (x.type === 'text' && x.text) { times += x.text.split(find).length - 1; if (x.text.includes(find)) x.text = x.text.replace(find, () => put); } if (x.content) { x.content.forEach(walk); x.content = x.content.filter((c) => c.type !== 'text' || c.text); } };
      if (doc) walk(doc);
      if (!times) throw new Wrong('Those words are not in the note, or they run over more than one line or style. Use get_note and copy a shorter piece exactly.');
      if (times > 1) throw new Wrong(`Those words are there ${times} times. Give a longer piece that is there once.`);
      await edit(id, doc!);
    },
    async checkItem(id: string, item: string, done: boolean) {
      const n = await note(id), doc = structuredClone(n.content) as Doc | null, hits: DocNode[] = [], same = (a: string) => a.trim().toLowerCase();
      const walk = (x: DocNode) => { if (x.type === 'taskItem') hits.push(x); x.content?.forEach(walk); };
      if (doc) walk(doc);
      const line = (x: DocNode) => docToPlain(x.content?.[0]), exact = hits.filter((x) => same(line(x)) === same(item)), some = exact.length ? exact : hits.filter((x) => same(line(x)).includes(same(item)));
      if (some.length !== 1) throw new Wrong(some.length ? `More than one item fits: ${some.slice(0, 8).map(line).join(', ')}.` : 'There is no such item in the checklists of this note.');
      some[0].attrs = { ...some[0].attrs, checked: done };
      await edit(id, doc!);
    },
    async organizeNote(id: string, o: { folder?: string | null; pinned?: boolean; archived?: boolean }) {
      await note(id); await save(set('notes', id, { ...(o.folder !== undefined ? { folder_id: o.folder === null ? null : await named('folders', o.folder) } : {}), ...(o.pinned !== undefined ? { pinned: o.pinned } : {}), ...(o.archived !== undefined ? { archived: o.archived } : {}) }));
    },
    async trashNote(id: string, back: boolean) { const n = await one('notes', id); await save(set('notes', id, back ? { trashed_at: null } : { trashed_at: now(), pinned: false })); return n.title || 'Untitled'; },

    async createReminder(x: RemIn & { title: string }) {
      const lists = (await all('lists')).sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at)), f = await fields(x);
      if (f.repeat && !f.due_at) throw new Wrong('A reminder that repeats needs a day to start from.');
      const r = add('reminders', { list_id: lists[0]?.id ?? null, note_id: null, parent_id: null, notes: null, due_at: null, all_day: false, repeat: null, early_minutes: 0, priority: 0, flagged: false, tags: [], url: null, completed_at: null, source: 'app', sort: 0, updated_at: now(), ...f });
      await save(r.change); return r.id;
    },
    async updateReminder(id: string, x: RemIn) {
      const r = await one('reminders', id), f = await fields(x);
      if (f.repeat && !(f.due_at ?? r.due_at)) throw new Wrong('A reminder that repeats needs a day to start from.');
      const steps = f.list_id ? await rows.find({ user, t: 'reminders', deleted: { $ne: true }, 'data.parent_id': id }, { projection: { id: 1 } }).toArray() : [];
      await save(set('reminders', id, { ...f, updated_at: now() }), ...steps.map((s) => set('reminders', s.id, { list_id: f.list_id })));
    },
    /** As in the app: one that repeats moves on, and a ticked copy stays in Done. */
    async completeReminder(id: string, done: boolean) {
      const r = await one('reminders', id), at = now();
      if (r.habit) throw new Wrong('That is a habit. Use tick_habit.');
      if (!done || r.completed_at) { if (done === !!r.completed_at) return; await save(set('reminders', id, { completed_at: done ? at : null, updated_at: at })); return; }
      const next = r.repeat && r.due_at ? nextDue(r.due_at, r.repeat, tz) : null;
      if (!next) { await save(set('reminders', id, { completed_at: at, updated_at: at })); return; }
      const { id: _id, done_by: _d, ...rest } = r, kids = await rows.find({ user, t: 'reminders', deleted: { $ne: true }, 'data.parent_id': id, 'data.completed_at': { $type: 'string' } }, { projection: { id: 1 } }).toArray();
      await save(set('reminders', id, { due_at: next.toISOString(), updated_at: at }), ...kids.map((k) => set('reminders', k.id, { completed_at: null })), ...(r.repeat!.freq === 'hourly' ? [] : [add('reminders', { ...rest, repeat: null, early_minutes: 0, completed_at: at, updated_at: at }).change]));
    },
    async tickHabit(id: string, day: string, done: boolean) {
      const h = await one('reminders', id);
      if (!h.habit) throw new Wrong('That is a reminder, not a habit. Use complete_reminder.');
      if (day > today) throw new Wrong('That day is still to come.');
      if (!!h.log?.includes(day) !== done) await save(set('reminders', id, { ...tick(h, today, tz, day), updated_at: now() }));
    },
    async createList(name: string) {
      const l = await all('lists'), twin = l.find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
      if (twin) throw new Wrong(`There is already a list called ${twin.name}.`);
      await save(add('lists', { name: name.trim(), color: ['blue', 'green', 'lilac', 'peach'][l.length % 4], sort: l.length }).change);
    },
    async createDate(o: { title: string; date: string; type: string; notes?: string }) {
      const known = o.date.length === 10, date = known ? o.date : `2000-${o.date}`;
      if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Wrong('That day does not exist.');
      const d = add('dates', { title: o.title, type: o.type, date, yearly: true, know_year: known, notes: o.notes ?? null, alerts: null }); await save(d.change); return d.id;
    },
    async addExpense(o: { what: string; amount: number; category: string; day?: string }) {
      const day = o.day ?? today; if (day > today) throw new Wrong('That day is still to come.');
      await save(add('expenses', { title: o.what, amount: o.amount, category: o.category, day, note: null, source: 'typed' }).change);
    },
    async addKhata(o: { person: string; amount: number; direction: 'i_gave' | 'i_got'; note?: string; day?: string; new_person?: boolean }) {
      const people = await all('people'), q = o.person.trim().toLowerCase(), exact = people.filter((p) => p.name.trim().toLowerCase() === q), some = exact.length ? exact : people.filter((p) => p.name.toLowerCase().split(/\s+/).includes(q));
      if (some.length > 1) throw new Wrong(`More than one person fits: ${some.map((p) => p.name).join(', ')}.`);
      if (!some.length && !o.new_person) throw new Wrong(`Nobody called ${o.person} is in Khata. Ask whether to add them, then call again with new_person. There are: ${people.map((p) => p.name).join(', ') || 'none yet'}.`);
      const fresh = some[0] ? null : add('people', { name: o.person.trim(), phone: null });
      await save(...(fresh ? [fresh.change] : []), add('entries', { person_id: some[0]?.id ?? fresh!.id, amount: o.direction === 'i_gave' ? o.amount : -o.amount, note: o.note ?? null, day: o.day ?? today }).change);
      return some[0]?.name ?? o.person.trim();
    },
  };
}
export const KINDS_OF_SPENDING = CATEGORIES.map((c) => c.id) as [string, ...string[]];
export { MAX_AMOUNT };
