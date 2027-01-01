// What a connected app such as Claude can read, as plain data. Every function here only looks things up.
// Locked notes give their title and nothing else: what is in them is encrypted, and never leaves the device readable.
import { db } from './db.ts';
import { localIsoNow, localParts } from '../../shared/time.ts';
import { allDayItems, daysBetween, nextOccurrence, resolveDates } from '../../shared/dates.ts';
import { describeRepeat } from '../../shared/recur.ts';
import { bestStreak, plannedOn, streak } from '../../shared/habits.ts';
import { reached, spent } from '../../shared/goals.ts';
import { khata, month, statement, type Entry, type Expense, type Person } from '../../shared/money.ts';
import { toMarkdown } from '../../shared/markdown.ts';
import { profileOf } from './db.ts';
import type { Comment, Doc, Folder, Goal, KeepDate, Note, Reminder, ReminderList, Table, TimeRow } from '../../shared/types.ts';

type Of = { notes: Note; reminders: Reminder; lists: ReminderList; folders: Folder; dates: KeepDate; goals: Goal; times: TimeRow; comments: Comment; people: Person; entries: Entry; expenses: Expense };
/** Never more than a page of an answer: a long board should not fill up a conversation. */
export const PAGE = 50, LONGEST = 60_000;

export async function reading(user: string) {
  const { rows } = await db();
  const all = async <T extends keyof Of>(t: T, where: object = {}, fields?: string[]): Promise<Of[T][]> =>
    (await rows.find({ user, t: t as Table, deleted: { $ne: true }, ...where }, { projection: { _id: 0, id: 1, ...(fields ? Object.fromEntries(fields.map((f) => [`data.${f}`, 1])) : { data: 1 }) } }).limit(20_000).toArray()).map((r) => ({ ...r.data, id: r.id }) as Of[T]);
  const profile = await profileOf(user), tz = profile.timezone, today = localIsoNow(tz).slice(0, 10);
  const local = (iso: string | null | undefined) => (iso && !isNaN(Date.parse(iso)) ? localIsoNow(tz, new Date(iso)).slice(0, 16) : null);
  const some = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== false && v !== '' && !(Array.isArray(v) && !v.length)));
  const page = <T>(list: T[], from = 0, n = PAGE) => ({ total: list.length, items: list.slice(from, from + n), ...(from + n < list.length ? { next_offset: from + n } : {}) });
  const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
  const has = (text: string, q: string) => { const t = text.toLowerCase(); return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w)); };

  const brief = (n: Note, folders: Map<string, string>) => some({ id: n.id, title: n.title || 'Untitled', locked: n.locked, preview: n.locked ? null : clip((n.plain ?? '').replace(/\s+/g, ' ').trim(), 240), folder: folders.get(n.folder_id ?? ''), tags: n.labels, pinned: n.pinned, archived: n.archived, edited: local(n.updated_at) });
  const row = (r: Reminder, lists: Map<string, string>) => some({ id: r.id, title: r.title, due: r.due_at && (r.all_day ? local(r.due_at)!.slice(0, 10) : local(r.due_at)), list: lists.get(r.list_id ?? ''), repeats: r.repeat && describeRepeat(r.repeat), priority: r.priority ? ['', 'low', 'medium', 'high'][r.priority] : null, flagged: r.flagged, late: late(r), done: local(r.completed_at) });
  const late = (r: Reminder) => !r.completed_at && !!r.due_at && (r.all_day ? local(r.due_at)!.slice(0, 10) < today : Date.parse(r.due_at) < Date.now());
  const names = async (t: 'lists' | 'folders') => new Map((await all(t, {}, ['name'])).map((x) => [x.id, x.name]));
  const noteFields = ['title', 'plain', 'locked', 'folder_id', 'labels', 'pinned', 'archived', 'trashed_at', 'updated_at'];
  const live = { 'data.trashed_at': null };

  return {
    tz, today,
    async overview() {
      const [notes, reminders, lists, folders, dates, goals] = await Promise.all([all('notes', live, ['labels', 'archived', 'locked']), all('reminders', { 'data.parent_id': null }, ['completed_at', 'due_at', 'all_day', 'list_id', 'habit']), all('lists'), all('folders'), all('dates', {}, ['title']), all('goals', {}, ['title'])]);
      const open = reminders.filter((r) => !r.completed_at && !r.habit), tags = new Map<string, number>();
      for (const n of notes) for (const l of n.labels ?? []) tags.set(l, (tags.get(l) ?? 0) + 1);
      return { now: localIsoNow(tz).slice(0, 16), timezone: tz, name: profile.name, notes: { total: notes.length, archived: notes.filter((n) => n.archived).length, locked: notes.filter((n) => n.locked).length }, reminders: { open: open.length, late: open.filter(late).length, due_today: open.filter((r) => local(r.due_at)?.startsWith(today)).length }, habits: reminders.filter((r) => r.habit).length, dates: dates.length, goals: goals.length,
        lists: lists.map((l) => some({ name: l.name, open: open.filter((r) => r.list_id === l.id).length, shared_with: l.shared?.members.map((m) => m.name) })), folders: folders.map((f) => f.name), tags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([t]) => t) };
    },
    async search(q: string, n: number) {
      const [notes, reminders, dates, lists, folders] = await Promise.all([all('notes', live, noteFields), all('reminders', {}, ['title', 'notes', 'due_at', 'all_day', 'list_id', 'completed_at', 'repeat', 'priority', 'flagged']), all('dates'), names('lists'), names('folders')]);
      const near = (text: string) => { const t = text.replace(/\s+/g, ' '), at = t.toLowerCase().indexOf(q.toLowerCase().split(/\s+/)[0]); return clip(t.slice(Math.max(0, at - 80)), 300); };
      // A locked note is found by its title alone.
      const a = notes.filter((x) => has(`${x.title} ${x.locked ? '' : x.plain ?? ''} ${(x.labels ?? []).join(' ')}`, q)).sort((x, y) => Number(has(y.title, q)) - Number(has(x.title, q)) || y.updated_at.localeCompare(x.updated_at));
      const b = reminders.filter((x) => has(`${x.title} ${x.notes ?? ''}`, q)).sort((x, y) => Number(!!x.completed_at) - Number(!!y.completed_at) || (y.due_at ?? '').localeCompare(x.due_at ?? ''));
      const c = dates.filter((x) => has(`${x.title} ${x.notes ?? ''}`, q));
      return { notes: { total: a.length, items: a.slice(0, n).map((x) => ({ ...brief(x, folders), ...(x.locked ? {} : { preview: near(x.plain ?? '') }) })) }, reminders: { total: b.length, items: b.slice(0, n).map((x) => row(x, lists)) }, dates: { total: c.length, items: c.slice(0, n).map((x) => ({ id: x.id, title: x.title, date: x.know_year ? x.date : x.date.slice(5) })) } };
    },
    async notes(o: { folder?: string; tag?: string; archived?: boolean; edited_after?: string; offset: number; limit: number }) {
      const folders = await names('folders'), same = (a: string | undefined, b: string) => a?.trim().toLowerCase() === b.trim().toLowerCase();
      const list = (await all('notes', live, noteFields)).filter((x) => !!x.archived === !!o.archived && (!o.folder || same(folders.get(x.folder_id ?? ''), o.folder)) && (!o.tag || (x.labels ?? []).some((l) => same(l, o.tag!.replace(/^#/, '')))) && (!o.edited_after || (local(x.updated_at) ?? '') >= o.edited_after));
      return page(list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at)).map((x) => brief(x, folders)), o.offset, o.limit);
    },
    async note(id: string, offset: number) {
      const [n] = await all('notes', { id, ...live });
      if (!n) return null;
      const folders = await names('folders'), { preview: _p, ...top } = brief(n, folders) as Record<string, unknown>;
      if (n.locked) return { ...top, text: null, why: 'This note is locked with a password. It can only be read in Pinboard.' };
      const text = n.content ? toMarkdown(n.content as Doc) : n.plain ?? '', part = text.slice(offset, offset + LONGEST);
      const linked = await all('reminders', { 'data.note_id': id }, ['title', 'due_at', 'all_day', 'completed_at']);
      return { ...top, created: local(n.created_at), text: part, ...(offset + LONGEST < text.length ? { next_offset: offset + LONGEST, length: text.length } : {}), ...(linked.length ? { reminders: linked.map((r) => row(r, new Map())) } : {}) };
    },
    async reminders(o: { show: 'open' | 'late' | 'today' | 'done' | 'all'; list?: string; from?: string; to?: string; offset: number; limit: number }) {
      const lists = await names('lists'), day = (r: Reminder) => local(o.show === 'done' ? r.completed_at : r.due_at)?.slice(0, 10) ?? '';
      const list = (await all('reminders', { 'data.parent_id': null })).filter((r) => !r.habit && (o.show === 'all' || (o.show === 'done' ? !!r.completed_at : !r.completed_at)) && (o.show !== 'late' || late(r)) && (o.show !== 'today' || (day(r) !== '' && day(r) <= today))
        && (!o.list || lists.get(r.list_id ?? '')?.toLowerCase() === o.list.trim().toLowerCase()) && (!o.from || (day(r) && day(r) >= o.from)) && (!o.to || (day(r) && day(r) <= o.to)));
      const sorted = o.show === 'done' ? list.sort((a, b) => b.completed_at!.localeCompare(a.completed_at!)) : list.sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9'));
      return page(sorted.map((r) => row(r, lists)), o.offset, o.limit);
    },
    async reminder(id: string) {
      const [r] = await all('reminders', { id });
      if (!r) return null;
      const [lists, steps, said, goals] = await Promise.all([all('lists'), all('reminders', { 'data.parent_id': id }), all('comments', { 'data.reminder_id': id }), r.goal_id ? all('goals', { id: r.goal_id }) : []]);
      const list = lists.find((l) => l.id === r.list_id), who = (x?: string | null) => (x === user ? 'You' : list?.shared?.members.find((m) => m.id === x)?.name ?? 'Someone');
      return { ...row(r, new Map(lists.map((l) => [l.id, l.name]))), ...some({ notes: r.notes, link: r.url, early_alert_minutes: r.early_minutes || null, note_id: r.note_id, goal: goals[0]?.title, done_by: r.completed_at && r.done_by ? who(r.done_by) : null, steps: steps.sort((a, b) => a.sort - b.sort).map((s) => ({ title: s.title, done: !!s.completed_at })), comments: list?.shared ? said.sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-100).map((c) => ({ by: who(c.by), at: local(c.created_at), text: c.text })) : null }) };
    },
    async dates(within: number) {
      const now = localParts(new Date(), tz), set = resolveDates(profile.settings), mine = await all('dates');
      const items = allDayItems(mine, set).filter((i) => i.kind === 'mine' || !!profile.settings.dates).flatMap((i) => { const o = nextOccurrence(i, now), d = o && daysBetween(now, o), x = mine.find((m) => m.id === i.id); return o && d! <= within ? [{ ...some({ id: x?.id, title: i.title, type: x?.type ?? 'special day', next: `${o.y}-${String(o.m).padStart(2, '0')}-${String(o.d).padStart(2, '0')}`, year_began: x?.know_year ? Number(x.date.slice(0, 4)) : null, notes: x?.notes }), in_days: d! }] : []; });
      return { today, items: items.sort((a, b) => a.in_days - b.in_days).slice(0, 200) };
    },
    async habits() {
      return { today, items: (await all('reminders', { 'data.habit': true })).map((h) => ({ id: h.id, title: h.title, repeats: h.repeat ? describeRepeat(h.repeat) : 'Every day', planned_today: plannedOn(h.repeat, today), done_today: !!h.log?.includes(today), days_in_a_row: streak(h.log ?? [], h.repeat, today), best: bestStreak(h.log ?? [], h.repeat), days_done: h.log?.length ?? 0, last_days_done: (h.log ?? []).slice(-31) })) };
    },
    async goals() {
      const [goals, reminders] = await Promise.all([all('goals'), all('reminders', { 'data.goal_id': { $type: 'string' } })]);
      return { items: goals.map((g) => { const n = reached(g, reminders); return { title: g.title, now: n, target: g.target, unit: g.money ? 'rupees' : g.unit, percent: Math.min(100, Math.round((n / g.target) * 100)), open_reminders: reminders.filter((r) => r.goal_id === g.id && !r.completed_at).map((r) => r.title).slice(0, 20) }; }) };
    },
    async time(from: string, to: string) {
      const list = (await all('times')).filter((t) => t.day >= from && t.day <= to), min = (t: TimeRow[]) => Math.round(t.reduce((n, x) => n + spent(x), 0) / 60e3), by = new Map<string, TimeRow[]>();
      for (const t of list) by.set(t.title, [...(by.get(t.title) ?? []), t]);
      return { from, to, minutes: min(list), running: list.find((t) => t.running)?.title ?? null, by_title: [...by].map(([title, t]) => ({ title, minutes: min(t) })).sort((a, b) => b.minutes - a.minutes).slice(0, 100), by_day: [...new Set(list.map((t) => t.day))].sort().slice(-62).map((d) => ({ day: d, minutes: min(list.filter((t) => t.day === d)) })) };
    },
    async spending(ym: string) {
      const m = month(await all('expenses'), ym, today), limits = profile.settings.limits ?? {};
      return { month: ym, currency: 'PKR', total: m.total, month_before: m.lastTotal, ...(limits.Everything ? { limit: limits.Everything } : {}), by_category: m.categories.map((c) => some({ category: c.id, spent: c.spent, month_before: c.last, limit: limits[c.id] })), expenses: m.list.slice(0, 200).map((e) => some({ day: e.day, what: e.title, category: e.category, amount: e.amount, note: e.note })), ...(m.list.length > 200 ? { left_out: m.list.length - 200 } : {}) };
    },
    async khata(name?: string) {
      const [people, entries] = await Promise.all([all('people'), all('entries')]), k = khata(people, entries), list = [...k.get, ...k.give, ...k.settled].filter((a) => !name || has(a.person.name, name));
      const one = name && list.length === 1 ? list[0].person : null;
      return { currency: 'PKR', how_to_read: 'A balance above zero is owed to the person who keeps this book. Below zero, they owe it.', owed_to_me: k.willGet, i_owe: k.haveToPay, people: list.slice(0, 200).map((a) => some({ name: a.person.name, balance: a.balance, last: a.last })), ...(one ? { history: statement(entries.filter((e) => e.person_id === one.id)).slice(-100).map(({ entry, label, after }) => some({ day: entry.day, what: label, amount: entry.amount, note: entry.note, balance_after: after })) } : {}) };
    },
  };
}
export type Reading = Awaited<ReturnType<typeof reading>>;
