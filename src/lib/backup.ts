// One file with everything, and the way back in. Nothing in a backup file is trusted: every field is checked.
import { categoryOf, MAX_AMOUNT } from '../../shared/money';
import { MONEY, type Folder, type Goal, type LaterTable, type TimeRow, type KeepDate, type MoneyTable, type Note, type Reminder, type ReminderList, type Table } from '../../shared/types';
import { docToPlain, hashtags, notePreview } from '../../shared/doc';
import { all, type FileRec } from './idb';
import { putFile, readFile } from './files';
import { state, write } from './store';

type Row = Record<string, unknown> & { id: string };
export type Backup = { app: 'pinboard'; exported_at: string; notes: Row[]; folders: Row[]; reminders: Row[]; lists: Row[]; dates: Row[]; people?: Row[]; entries?: Row[]; expenses?: Row[]; goals?: Row[]; times?: Row[]; settings?: { lockCheck?: LockCheck | null }; files?: { id: string; name: string; mime: string; kind: string; data: string }[] };
export type LockCheck = { salt: string; iv: string; data: string };
/** A bigger file than this cannot be read back in one go. */
export const MAX_FILES = 150_000_000;

const asData = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

/** `notes` are passed in, because locked ones may have been opened for the file. */
export async function makeBackup(notes: Note[]): Promise<{ blob: Blob; left: number }> {
  const s = state();
  const parts: BlobPart[] = [JSON.stringify({ app: 'pinboard', version: 2, exported_at: new Date().toISOString(), notes, folders: s.folders, reminders: s.reminders, lists: s.lists.map(({ shared: _s, ...l }) => l), dates: s.dates, people: s.people, entries: s.entries, expenses: s.expenses, goals: s.goals, times: s.times, settings: { lockCheck: s.profile.settings.lockCheck ?? null } }).slice(0, -1), ',"files":['];
  const want = [...new Set(notes.flatMap((n) => n.files ?? []))];
  let size = 0, left = 0, first = true;
  for (const id of want) {
    const f = await readFile(id).catch(() => null);
    if (!f || size + f.size > MAX_FILES) { left++; continue; }
    size += f.size;
    parts.push(`${first ? '' : ','}${JSON.stringify({ id, name: f.name, mime: f.mime, kind: f.kind }).slice(0, -1)},"data":"`, await asData(f.blob), '"}');
    first = false;
  }
  parts.push(']}');
  return { blob: new Blob(parts, { type: 'application/json' }), left };
}

// ── Reading one ──

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const strOr = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : null);
const idOr = (v: unknown) => (typeof v === 'string' && ID.test(v) ? v : null);
const when = (v: unknown) => (typeof v === 'string' && !isNaN(Date.parse(v)) ? v : null);
const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const strs = (v: unknown, n: number, max = 80) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, n).map((x) => x.slice(0, max)) : []);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
const now = () => new Date().toISOString();

const clean: { [T in Exclude<Table, 'profile' | MoneyTable | LaterTable>]: (r: Row) => Record<string, unknown> | null } = {
  folders: (r) => ({ name: str(r.name, 60) || 'Folder', parent_id: null, sort: num(r.sort), created_at: when(r.created_at) ?? now() }) satisfies Omit<Folder, 'id'>,
  lists: (r) => ({ name: str(r.name, 60) || 'List', color: str(r.color, 20) || 'blue', sort: num(r.sort), created_at: when(r.created_at) ?? now() }) satisfies Omit<ReminderList, 'id'>,
  notes: (r) => {
    const c = obj(r.content);
    const cipher = strOr(r.cipher, 5_000_000);
    // A locked note stays locked, also when the file has its words in the open.
    const locked = r.locked === true && !!cipher;
    const content = !locked && c?.type === 'doc' ? c as Note['content'] : null;
    if (!content && !locked) return null;
    const plain = content ? docToPlain(content) : '';
    return { folder_id: idOr(r.folder_id), title: str(r.title, 300), content, plain, color: strOr(r.color, 20), labels: content ? hashtags(plain) : [], pinned: r.pinned === true, archived: r.archived === true, trashed_at: when(r.trashed_at), locked, cipher: locked ? cipher : null, files: strs(r.files, 200, 64).filter((x) => ID.test(x)), paper: str(r.paper, 20) || 'plain', preview: content ? notePreview(content) : null, kind: strOr(r.kind, 20), created_at: when(r.created_at) ?? now(), updated_at: when(r.updated_at) ?? now() } satisfies Omit<Note, 'id'>;
  },
  reminders: (r) => {
    const rep = obj(r.repeat);
    const freq = ['hourly', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'].find((f) => f === rep?.freq) as NonNullable<Reminder['repeat']>['freq'] | undefined;
    const interval = Math.round(num(rep?.interval, 1));
    const url = strOr(r.url, 2000);
    return { list_id: idOr(r.list_id), note_id: idOr(r.note_id), ...(idOr(r.goal_id) ? { goal_id: idOr(r.goal_id) } : {}), parent_id: idOr(r.parent_id), title: str(r.title, 300) || 'Reminder', notes: strOr(r.notes, 5000), due_at: when(r.due_at), all_day: r.all_day === true,
      repeat: freq ? { freq, interval: interval > 0 && interval < 1000 ? interval : 1, ...(Array.isArray(rep?.days) ? { days: rep.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) } : {}), ...(/^\d{4}-\d{2}-\d{2}$/.test(str(rep?.until)) ? { until: str(rep?.until) } : {}) } : null,
      early_minutes: Math.max(0, num(r.early_minutes)), priority: [1, 2, 3].includes(r.priority as number) ? r.priority as number : 0, flagged: r.flagged === true, tags: strs(r.tags, 50), url: url && /^https?:\/\//i.test(url) ? url : null,
      completed_at: when(r.completed_at), source: r.source === 'voice' ? 'voice' : 'app', ...(r.habit === true ? { habit: true, log: strs(r.log, 800, 10).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) } : {}), sort: num(r.sort), created_at: when(r.created_at) ?? now(), updated_at: when(r.updated_at) ?? now() } satisfies Omit<Reminder, 'id'>;
  },
  dates: (r) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str(r.date)) || isNaN(Date.parse(str(r.date)))) return null;
    const alerts = Array.isArray(r.alerts) ? r.alerts.filter((a) => Number.isInteger(a?.days) && a.days >= 0 && a.days <= 60 && /^\d{2}:\d{2}$/.test(a?.time)).slice(0, 6).map((a) => ({ days: a.days as number, time: a.time as string })) : null;
    return { title: str(r.title, 200) || 'Date', type: str(r.type, 20) || 'other', date: str(r.date), yearly: r.yearly !== false, know_year: r.know_year === true, notes: strOr(r.notes, 5000), alerts, created_at: when(r.created_at) ?? now() } satisfies Omit<KeepDate, 'id'>;
  },
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const rupees = (v: unknown, signed = false) => { const n = Math.round(num(v)); return n && Math.abs(n) <= MAX_AMOUNT && (signed || n > 0) ? n : null; };
const money: { [T in MoneyTable]: (r: Row) => Record<string, unknown> | null } = {
  people: (r) => (str(r.name).trim() ? { name: str(r.name, 80).trim(), phone: strOr(r.phone, 30), created_at: when(r.created_at) ?? now() } : null),
  entries: (r) => { const amount = rupees(r.amount, true), person_id = idOr(r.person_id); return amount && person_id && DAY.test(str(r.day)) ? { person_id, amount, note: strOr(r.note, 200), day: str(r.day), created_at: when(r.created_at) ?? now() } : null; },
  expenses: (r) => { const amount = rupees(r.amount); return amount && DAY.test(str(r.day)) ? { title: str(r.title, 80), amount, category: categoryOf(str(r.category)).id, day: str(r.day), note: strOr(r.note, 200), source: 'typed', created_at: when(r.created_at) ?? now() } : null; },
};

/** Goals and time. Comments belong to the people in a shared list, so they are not in a backup. */
const later: { [T in 'goals' | 'times']: (r: Row) => Record<string, unknown> | null } = {
  goals: (r) => { const target = num(r.target), has = (v: unknown, d: number) => Math.max(-1e9, Math.min(1e9, num(v, d))); return str(r.title).trim() && target > 0 && target <= 1e9 ? { title: str(r.title, 120).trim(), unit: str(r.unit, 30), money: r.money === true, target, done: has(r.done, 0), step: Math.max(0, has(r.step, 1)) || 1, color: str(r.color, 20) || 'lilac', created_at: when(r.created_at) ?? now() } satisfies Omit<Goal, 'id'> : null; },
  times: (r) => (str(r.title).trim() && DAY.test(str(r.day)) ? { title: str(r.title, 200).trim(), reminder_id: idOr(r.reminder_id), day: str(r.day), ms: Math.max(0, Math.min(864e5 * 2, num(r.ms))), running: null, open: false, created_at: when(r.created_at) ?? now() } satisfies Omit<TimeRow, 'id'> : null),
};

export function parseBackup(text: string): Backup {
  let b: Backup;
  try { b = JSON.parse(text); } catch { throw new Error("That file can't be read. Choose the one Pinboard made with Export everything."); }
  if (b?.app !== 'pinboard' || !Array.isArray(b.notes)) throw new Error("That isn't a Pinboard backup. Choose the file made with Export everything.");
  return b;
}

type Put = { t: Exclude<Table, 'profile'>; id: string; patch: Record<string, unknown>; whole: true };
export type Plan = { put: Put[]; added: Record<'notes' | 'reminders' | 'dates' | 'money', number>; updated: number; same: number; locked: Put[]; files: NonNullable<Backup['files']> };

/** Works out what the file would change. Newer things on this device are kept, and nothing is ever deleted. */
export function planRestore(b: Backup): Plan {
  const s = state();
  const plan: Plan = { put: [], added: { notes: 0, reminders: 0, dates: 0, money: 0 }, updated: 0, same: 0, locked: [], files: [] };
  const rows = (v: unknown) => (Array.isArray(v) ? v.slice(0, 50_000) : []).filter((r): r is Row => !!r && typeof r === 'object' && typeof r.id === 'string' && ID.test(r.id));
  const moved = new Map<string, string>();
  // A list or folder with the same name is the same one, also on a new device where it was made again.
  for (const t of ['lists', 'folders'] as const) for (const r of rows(b[t])) {
    if (s[t].some((x) => x.id === r.id)) continue;
    const row = clean[t](r)!;
    const twin = s[t].find((x) => x.name.trim().toLowerCase() === String(row.name).trim().toLowerCase());
    if (twin) moved.set(r.id, twin.id); else plan.put.push({ t, id: r.id, patch: row, whole: true });
  }
  const known = { folder_id: new Set([...s.folders.map((x) => x.id), ...plan.put.filter((p) => p.t === 'folders').map((p) => p.id)]), list_id: new Set([...s.lists.map((x) => x.id), ...plan.put.filter((p) => p.t === 'lists').map((p) => p.id)]) };
  for (const t of ['notes', 'reminders', 'dates'] as const) for (const r of rows(b[t])) {
    const row = clean[t](r);
    if (!row) continue;
    for (const k of ['folder_id', 'list_id'] as const) if (k in row) { const v = moved.get(row[k] as string) ?? row[k] as string | null; row[k] = v && known[k].has(v) ? v : k === 'list_id' ? s.lists[0]?.id ?? null : null; }
    const have = (s[t] as { id: string; updated_at?: string }[]).find((x) => x.id === r.id);
    if (have && (t === 'dates' || (have.updated_at ?? '') >= String(row.updated_at))) { plan.same++; continue; }
    if (have) plan.updated++; else if (!row.parent_id) plan.added[t]++;
    const put: Put = { t, id: r.id, patch: row, whole: true };
    plan.put.push(put);
    if (row.locked) plan.locked.push(put);
  }
  // Khata and expenses. Someone with the same name is the same person.
  for (const t of MONEY) for (const r of rows(b[t])) {
    const row = money[t](r);
    if (!row) continue;
    if ((s[t] as { id: string }[]).some((x) => x.id === r.id)) { plan.same++; continue; }
    if (t === 'people') { const twin = s.people.find((p) => p.name.toLowerCase() === String(row.name).toLowerCase()); if (twin) { moved.set(r.id, twin.id); continue; } }
    if (t === 'entries') row.person_id = moved.get(row.person_id as string) ?? row.person_id;
    if (t === 'entries' && ![...s.people, ...plan.put.filter((p) => p.t === 'people')].some((p) => p.id === row.person_id)) continue;
    if (t !== 'people') plan.added.money++;
    plan.put.push({ t, id: r.id, patch: row, whole: true });
  }
  for (const t of ['goals', 'times'] as const) for (const r of rows(b[t])) {
    const row = later[t](r);
    if (!row) continue;
    if (s[t].some((x) => x.id === r.id)) { plan.same++; continue; }
    plan.put.push({ t, id: r.id, patch: row, whole: true });
  }
  const wanted = new Set(plan.put.flatMap((p) => (p.t === 'notes' ? p.patch.files as string[] : [])));
  plan.files = (Array.isArray(b.files) ? b.files : []).filter((f) => f && typeof f.id === 'string' && wanted.has(f.id) && typeof f.data === 'string');
  return plan;
}

const KINDS = ['scan', 'image', 'audio', 'file'];
/** Saves the plan. Returns a way to take it back. */
export async function applyRestore(plan: Plan) {
  const s = state();
  const before = plan.put.map((p) => { const x = (s[p.t] as { id: string }[]).find((y) => y.id === p.id); const { id: _id, ...patch } = x ?? { id: '' }; return { t: p.t, id: p.id, patch: x ? patch as Record<string, unknown> : null, whole: true }; });
  const have = new Set((await all<FileRec>('files')).map((f) => f.id));
  for (const f of plan.files) {
    if (have.has(f.id)) continue;
    const bin = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
    await putFile({ id: f.id, name: str(f.name, 200) || 'file', mime: str(f.mime, 100) || 'application/octet-stream', kind: KINDS.includes(f.kind) ? f.kind : 'file', size: bin.length, blob: new Blob([bin], { type: str(f.mime, 100) }) });
  }
  write(plan.put);
  return () => write(before);
}
