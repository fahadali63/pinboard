// Does what Capture understood, on the device, and says so in plain words.
import type { Action } from '../../shared/actions';
import { appendChecklistItems, appendNodes, docToPlain, hashtags, notePreview, textToNodes, titleFrom } from '../../shared/doc';
import { allDayItems, daysBetween, nextOccurrence, resolveDates, whenLabel } from '../../shared/dates';
import { describeRepeat } from '../../shared/recur';
import { localIsoToUtc, localParts } from '../../shared/time';
import type { Doc, Repeat } from '../../shared/types';
import { createDate, createFolder, createList, createNote, createReminder, deleteDate, deleteReminder, liveNotes, purgeNote, saveNote, saveReminder, sorted, state, toggleReminder, tzNow } from './store';
import { dayDiff, dueLabel, fmtWhen, isOverdue } from './format';
import { textSearch } from './search';

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
/** The row whose name fits `target` best: exact, then contained, then most words shared. */
export function best<T extends { title?: string; name?: string }>(rows: T[], target?: string | null): T | null {
  const q = norm(target ?? '');
  if (!q) return null;
  const words = q.split(' ');
  let top: T | null = null, score = 0;
  for (const r of rows) {
    const n = norm(r.title ?? r.name ?? '');
    if (!n) continue;
    const own = n.split(' ');
    const s = n === q ? 3 : n.includes(q) ? 2 : q.includes(n) ? 1.5 : words.filter((w) => own.includes(w)).length / words.length;
    if (s > score) { top = r; score = s; }
  }
  return score >= 0.5 ? top : null;
}
const openReminders = () => state().reminders.filter((r) => !r.completed_at && !r.parent_id);

export type Done = { text: string; ok: boolean; undo?: () => void; open?: string };

export function runAction(a: Action, source: 'app' | 'voice' = 'app'): Done {
  const s = state();
  const tz = tzNow();
  const due = a.due_local ? localIsoToUtc(a.due_local, tz) : null;
  const miss = (): Done => ({ ok: false, text: `Couldn't find a reminder called “${a.target ?? a.title ?? ''}”.` });
  const target = () => best(openReminders(), a.target ?? a.title);
  switch (a.type) {
    case 'create_reminder': {
      if (!a.title) return { ok: false, text: 'What should I remind you about?' };
      const repeat: Repeat | null = a.repeat_freq ? { freq: a.repeat_freq, interval: a.repeat_interval ?? 1, ...(a.repeat_days?.length ? { days: a.repeat_days } : {}) } : null;
      const list = a.list_name ? s.lists.find((l) => norm(l.name) === norm(a.list_name!)) ?? createList(a.list_name) : null;
      const r = createReminder({ title: a.title.slice(0, 300), notes: a.body ?? null, due_at: due?.toISOString() ?? null, all_day: !!a.all_day && !!due, repeat, early_minutes: a.early_minutes ?? 0, priority: a.priority ?? 0, flagged: !!a.flagged, ...(list ? { list_id: list.id } : {}), source });
      return { ok: true, text: due ? `Saved for ${fmtWhen(due, !!a.all_day)}${repeat ? `, ${describeRepeat(repeat).toLowerCase()}` : ''}.` : list ? `Added to ${list.name}.` : 'Saved to Reminders.', undo: () => deleteReminder(r.id), open: `reminders?open=${r.id}` };
    }
    case 'complete_reminder': { const r = target(); if (!r) return miss(); toggleReminder(r.id, true); return { ok: true, text: `Ticked off ${r.title}.`, undo: r.repeat ? undefined : () => saveReminder(r.id, { completed_at: null }) }; }
    case 'delete_reminder': { const r = target(); if (!r) return miss(); deleteReminder(r.id); return { ok: true, text: '' }; }
    case 'reschedule_reminder': {
      const r = target();
      if (!r) return miss();
      if (!due) return { ok: false, text: `When should ${r.title} move to?` };
      saveReminder(r.id, { due_at: due.toISOString(), all_day: !!a.all_day });
      return { ok: true, text: `${r.title} moved to ${fmtWhen(due, !!a.all_day)}.`, undo: () => saveReminder(r.id, { due_at: r.due_at, all_day: r.all_day }) };
    }
    case 'create_note': {
      let doc: Doc = { type: 'doc', content: [] };
      if (a.title) doc.content!.push({ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: a.title }] });
      if (a.body) doc = appendNodes(doc, textToNodes(a.body));
      if (a.checklist_items?.length) doc = appendChecklistItems(doc, a.checklist_items);
      const plain = docToPlain(doc);
      const folder = a.folder_name ? s.folders.find((f) => norm(f.name) === norm(a.folder_name!)) ?? createFolder(a.folder_name) : null;
      const n = createNote({ title: a.title || titleFrom(plain) || 'Note', content: doc, plain, labels: hashtags(plain), preview: notePreview(doc), ...(folder ? { folder_id: folder.id } : {}) });
      return { ok: true, text: 'Saved to your Board.', undo: () => purgeNote(n.id), open: `note/${n.id}` };
    }
    case 'append_note': {
      const hit = best(liveNotes(s.notes), a.target);
      if (!hit) return runAction({ ...a, type: 'create_note', title: a.target ?? a.title }, source);
      if (hit.locked) return { ok: false, text: `${hit.title} is locked. Open and unlock it to add to it.` };
      let doc = hit.content;
      if (a.checklist_items?.length) doc = appendChecklistItems(doc, a.checklist_items);
      if (a.body) doc = appendNodes(doc, textToNodes(a.body));
      const plain = docToPlain(doc);
      saveNote(hit.id, { content: doc, plain, labels: hashtags(plain), preview: notePreview(doc) });
      return { ok: true, text: `Added to ${hit.title}.`, undo: () => saveNote(hit.id, { content: hit.content, plain: hit.plain, labels: hit.labels, preview: hit.preview }), open: `note/${hit.id}` };
    }
    case 'add_date': {
      if (!a.title || !a.date) return { ok: false, text: "Couldn't read the date. Which day is it?" };
      const d = createDate({ title: a.title, type: a.date_type ?? 'other', date: a.date, know_year: a.know_year ?? !a.date.startsWith('2000-'), notes: a.body ?? null });
      return { ok: true, text: 'Saved to Dates, every year.', undo: () => deleteDate(d.id), open: `dates/day/${d.id}` };
    }
    default: return { ok: false, text: '' };
  }
}

export type Answer = { title: string; empty: string; reminders?: string[]; notes?: string[]; lines?: { text: string; detail: string; open?: string }[] };

/** Questions are answered from what is on the device. */
export function answer(a: Action): Answer | null {
  const s = state();
  if (a.type === 'query_reminders') {
    const range = a.range ?? 'today';
    const list = a.list_name ? best(s.lists, a.list_name) : null;
    const diff = (iso: string) => dayDiff(new Date(iso));
    const keep = openReminders().filter((r) => (!list || r.list_id === list.id) && (range === 'all' || (!!r.due_at && ({
      today: diff(r.due_at) <= 0, tomorrow: diff(r.due_at) === 1, week: diff(r.due_at) < 7, overdue: isOverdue(r), upcoming: Date.parse(r.due_at) >= Date.now(),
    } as Record<string, boolean>)[range]))).sort((x, y) => (x.due_at ?? '9').localeCompare(y.due_at ?? '9'));
    return { title: { today: 'Today', tomorrow: 'Tomorrow', week: 'Next 7 days', overdue: 'Overdue', upcoming: 'Coming up', all: 'All open reminders' }[range], empty: "Nothing here. You're clear.", reminders: keep.slice(0, 12).map((r) => r.id) };
  }
  if (a.type === 'upcoming_dates') {
    const today = localParts(new Date(), tzNow());
    const lines = allDayItems(s.dates, resolveDates(s.profile.settings)).map((i) => ({ i, o: nextOccurrence(i, today) })).filter((x) => x.o)
      .sort((x, y) => daysBetween(today, x.o!) - daysBetween(today, y.o!)).slice(0, 6)
      .map(({ i, o }) => ({ text: i.title, detail: whenLabel(daysBetween(today, o!)), ...(i.kind === 'mine' ? { open: `dates/day/${i.id}` } : {}) }));
    return { title: 'Coming up', empty: 'No dates yet. Add a birthday to start.', lines };
  }
  if (a.type === 'search_notes') {
    const q = (a.target ?? a.title ?? '').trim();
    const hits = textSearch(q);
    return { title: `Found for “${q}”`, empty: 'Nothing found. Try other words.', notes: hits.filter((h) => h.kind === 'note').slice(0, 6).map((h) => h.id), reminders: hits.filter((h) => h.kind === 'reminder').slice(0, 6).map((h) => h.id) };
  }
  return null;
}
export const listNames = () => sorted(state().lists).map((l) => l.name);
export { dueLabel };
