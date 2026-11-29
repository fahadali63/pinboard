// Guest mode: Pinboard without an account. Everything lives in this browser only (localStorage),
// with no backup. Signing in uploads it to the account automatically (see backupGuestData in store).
import type { Folder, Note, Reminder, ReminderList, KeepDate, Profile, Doc } from '../../shared/types';
import { guessTimezone } from '../../shared/time';

export const LOCAL_KEY = 'pinboard.local.v1';
export const MODE_KEY = 'pinboard.mode';
export const GUEST_ID = '00000000-0000-4000-8000-000000000000';

export type LocalNote = Note;
export type LocalData = {
  profile: Profile;
  folders: Folder[];
  notes: LocalNote[];
  reminders: Reminder[];
  lists: ReminderList[];
  dates: KeepDate[];
};
export type Table = 'folders' | 'notes' | 'reminders' | 'reminder_lists' | 'dates';
const key = { folders: 'folders', notes: 'notes', reminders: 'reminders', reminder_lists: 'lists', dates: 'dates' } as const;

export const isGuestMode = () => { try { return localStorage.getItem(MODE_KEY) === 'guest'; } catch { return false; } };
export const setGuestMode = (on: boolean) => { try { if (on) localStorage.setItem(MODE_KEY, 'guest'); else localStorage.removeItem(MODE_KEY); } catch { /* blocked */ } };

const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

function seed(): LocalData {
  const t = now();
  return {
    profile: { id: GUEST_ID, display_name: null, timezone: guessTimezone(), settings: {} },
    folders: [{ id: id(), user_id: GUEST_ID, name: 'Notes', parent_id: null, sort: 0, created_at: t }],
    lists: [
      { id: id(), user_id: GUEST_ID, name: 'Reminders', color: 'brass', sort: 0, created_at: t },
      { id: id(), user_id: GUEST_ID, name: 'Groceries', color: 'green', sort: 1, created_at: t },
    ],
    notes: [], reminders: [], dates: [],
  };
}

let mem: LocalData | null = null;
export function readLocal(): LocalData | null {
  try { const raw = localStorage.getItem(LOCAL_KEY); return raw ? JSON.parse(raw) as LocalData : null; } catch { return null; }
}
export function local(): LocalData {
  if (!mem) { mem = readLocal() ?? seed(); persist(); }
  return mem;
}
function persist() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(mem)); }
  catch { throw new Error('This browser is out of space for Pinboard. Sign in to keep your notes in your account.'); }
}
export function hasLocalContent(d: LocalData | null = readLocal()) {
  return !!d && (d.notes.length + d.reminders.length + d.dates.length > 0);
}
/** Keeps a copy after a successful upload, then starts fresh. */
export function retireLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) localStorage.setItem(`${LOCAL_KEY}.uploaded`, raw);
    localStorage.removeItem(LOCAL_KEY);
  } catch { /* ignore */ }
  mem = null;
}

const defaults: Record<Table, () => Record<string, unknown>> = {
  folders: () => ({ parent_id: null, sort: 0 }),
  reminder_lists: () => ({ color: 'blue', sort: 0 }),
  notes: () => ({ folder_id: null, title: '', content: null, plain: '', color: null, labels: [], pinned: false, archived: false, trashed_at: null, locked: false, cipher: null, paper: 'plain', preview: null }),
  reminders: () => ({ list_id: null, note_id: null, parent_id: null, notes: null, due_at: null, all_day: false, repeat: null, early_minutes: 0, priority: 0, flagged: false, tags: [], url: null, completed_at: null, notified_at: null, early_notified_at: null, source: 'app', sort: 0 }),
  dates: () => ({ type: 'other', yearly: true, know_year: true, notes: null, alerts: null, legacy_id: null }),
};

export function localInsert<T>(table: Table, row: Record<string, unknown>): T {
  const d = local();
  const t = now();
  const full = { ...defaults[table](), ...row, id: id(), user_id: GUEST_ID, created_at: t, ...(table === 'notes' || table === 'reminders' ? { updated_at: t } : {}) };
  (d[key[table]] as unknown as Record<string, unknown>[]).push(full);
  persist();
  return full as T;
}
export function localUpdate(table: Table, rowId: string, patch: Record<string, unknown>) {
  const d = local();
  const arr = d[key[table]] as unknown as Record<string, unknown>[];
  const i = arr.findIndex((x) => x.id === rowId);
  if (i >= 0) arr[i] = { ...arr[i], ...patch, ...(table === 'notes' || table === 'reminders' ? { updated_at: now() } : {}) };
  persist();
}
export function localDelete(table: Table, match: (row: Record<string, unknown>) => boolean) {
  const d = local();
  (d as unknown as Record<string, unknown[]>)[key[table]] = (d[key[table]] as unknown as Record<string, unknown>[]).filter((x) => !match(x));
  persist();
}
export function localProfile(patch: Partial<Profile>) {
  const d = local();
  d.profile = { ...d.profile, ...patch };
  persist();
}
export function localContent(noteId: string): Doc | null {
  return local().notes.find((n) => n.id === noteId)?.content ?? null;
}
